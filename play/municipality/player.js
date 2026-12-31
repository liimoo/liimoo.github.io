(() => {
  "use strict";
  const game = document.getElementById("game");
  if (!game) return;

  const svgNS = "http://www.w3.org/2000/svg";
  const pageSize = 12;
  const colors = ["#4dabf7", "#ea705f", "#159d84", "#e29b24", "#8b6bce", "#d674a6",
                  "#56a546", "#5287bf", "#d08751", "#3aa7b4", "#bf705f", "#8975b3"];
  // The finished outline is visible before the game starts, in the same frame as the game.
  game.innerHTML = `<button type="button" class="primary" id="game-start">パズルを始める</button>
    <p role="status" id="load-message"></p>
    <div class="board-frame"><svg id="puzzle-board" role="img" aria-label="これから組み立てる地図" style="touch-action:manipulation"></svg></div>`;
  game.dataset.state = "idle";
  const start = document.getElementById("game-start");

  let course = null;
  async function fetchCourse() {
    const response = await fetch(game.dataset.src || "./data.json");
    if (!response.ok) throw new Error("Map load failed");
    const data = await response.json();
    if (!data.pieces.length) throw new Error("Empty map");
    return data;
  }
  // The preview and the game share one download. A failed one can be tried again.
  function loadCourse() {
    return course ||= fetchCourse().catch(error => { course = null; throw error; });
  }
  const storageKeyFor = pieces => "municipal-map:1:" + location.pathname + ":" + pieces.length;
  function savedPieces(pieces) {
    const placed = new Set();
    // Store names as well as indices so that a future name/order correction cannot
    // accidentally mark another town as completed.
    try {
      for (const [index, name] of JSON.parse(localStorage.getItem(storageKeyFor(pieces)) || "[]")) {
        if (pieces[index]?.name === name) placed.add(index);
      }
    } catch { /* Storage is optional in private and restricted browsers. */ }
    return placed;
  }
  function worldView([left, top, width, height]) {
    const padding = Math.max(width, height) * 0.035;
    return [left-padding, top-padding, width+2*padding, height+2*padding];
  }
  function drawPieces(board, pieces, placed) {
    const shapes = pieces.map((piece, index) => {
      const path = document.createElementNS(svgNS, "path");
      path.id = "municipal-piece-" + index;
      path.dataset.slot = index;
      path.style.setProperty("--piece-color", colors[index % colors.length]);
      path.setAttribute("fill-rule", "evenodd");
      path.setAttribute("d", piece.d);
      path.classList.toggle("solved", placed.has(index));
      return path;
    });
    const layer = document.createDocumentFragment();
    // Draw enclaves on top of the containing polygon.
    pieces.map((_, i) => i).sort((a, b) => (pieces[a].nested || 0) - (pieces[b].nested || 0))
      .forEach(index => layer.append(shapes[index]));
    board.append(layer);
    return shapes;
  }

  loadCourse().then(({pieces, box}) => {
    if (game.dataset.state !== "idle") return;
    const board = document.getElementById("puzzle-board");
    board.setAttribute("viewBox", worldView(box).join(" "));
    drawPieces(board, pieces, savedPieces(pieces));
  }).catch(() => {
    // Starting the game retries and reports the problem.
    if (game.dataset.state === "idle") game.querySelector(".board-frame").hidden = true;
  });

  start.addEventListener("click", async () => {
    if (start.disabled) return;
    start.disabled = true;
    game.dataset.state = "loading";
    document.getElementById("load-message").textContent = "地図を読み込み中…";
    try {
      play(await loadCourse());
    } catch {
      game.innerHTML = '<p role="alert">地図を読み込めませんでした。通信を確認してください。</p>';
      game.append(start);
      start.textContent = "もう一度読み込む";
      const status = document.createElement("p");
      status.id = "load-message";
      status.setAttribute("role", "status");
      game.append(status);
      start.disabled = false;
      game.dataset.state = "error";
    }
  });

  function play({pieces, box}) {
    game.innerHTML = `
      <div class="game-head"><strong id="puzzle-progress"></strong>
        <span class="clock">タイム <strong id="puzzle-time">0.0秒</strong></span>
        <button type="button" id="puzzle-sound" aria-pressed="true">音オン</button>
        <button type="button" id="game-reset">やり直す</button></div>
      <div class="board-frame"><svg id="puzzle-board" tabindex="0" role="group" aria-label="配置する地図" aria-describedby="puzzle-help"></svg>
        <div id="puzzle-clear" role="status" hidden><strong>クリア！</strong><span id="clear-time"></span></div></div>
      <div class="map-tools">
        <button type="button" id="zoom-in" aria-label="地図を拡大">＋</button>
        <button type="button" id="zoom-out" aria-label="地図を縮小">−</button>
        <button type="button" id="map-fit">全体</button>
        <button type="button" id="piece-hint">ヒント</button>
      </div>
      <div class="tray-head"><p id="piece-status" role="status"></p>
        <div class="tray-pages"><button type="button" id="tray-prev" aria-label="前のピース一覧">‹</button>
        <span id="tray-page"></span><button type="button" id="tray-next" aria-label="次のピース一覧">›</button></div></div>
      <div id="piece-tray" aria-label="ピースのトレイ"></div>
      <p id="puzzle-help" class="map-instructions">トレイを横に送ってピースを探し、上の地図へドラッグ。タップでも置けます。キーボードではピースを選んで Enter、左右キーで置く場所を選んで Enter。</p>
      <div class="reset-panel" hidden><p>このコースを最初から遊びますか？</p>
        <button type="button" id="reset-yes">最初から遊ぶ</button>
        <button type="button" id="reset-no">続ける</button></div>`;
    const el = id => document.getElementById(id);
    const board = el("puzzle-board");
    const status = el("piece-status");
    const tray = el("piece-tray");
    const resetPanel = game.querySelector(".reset-panel");
    const totalPages = Math.ceil(pieces.length / pageSize);
    const storageKey = storageKeyFor(pieces);
    const placed = savedPieces(pieces);
    let page = 0;
    let selected = null;
    let hinted = null;
    let boardPointer = null;
    let trayPointer = null;
    let trayGesture = null;
    let keyboardTarget = null;
    let audio = null;
    let muted = false;
    let elapsed = 0;
    let runningSince = null;
    let timer = null;
    const elapsedKey = storageKey + ":elapsed";
    try {
      elapsed = Math.max(0, Number(localStorage.getItem(elapsedKey)) || 0);
      muted = localStorage.getItem("municipal-map:muted") === "1";
    } catch { /* Preferences and progress also work in memory. */ }

    function timeMs() {
      return elapsed + (runningSince === null ? 0 : performance.now() - runningSince);
    }
    function renderTime() {
      el("puzzle-time").textContent = (timeMs() / 1000).toFixed(1) + "秒";
    }
    function startTime() {
      if (runningSince !== null || placed.size === pieces.length) return;
      runningSince = performance.now();
      timer = setInterval(renderTime, 100);
    }
    function stopTime() {
      elapsed = timeMs();
      runningSince = null;
      clearInterval(timer);
      renderTime();
    }
    function saveTime() {
      try { localStorage.setItem(elapsedKey, String(timeMs())); } catch { /* optional */ }
    }
    let pausedByVisibility = false;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && runningSince !== null) {
        pausedByVisibility = true;
        stopTime();
        saveTime();
      } else if (!document.hidden && pausedByVisibility) {
        pausedByVisibility = false;
        startTime();
      }
    });
    window.addEventListener("pagehide", saveTime);

    function sound(freq, duration, delay = 0) {
      if (muted) return;
      try {
        audio ||= new (window.AudioContext || window.webkitAudioContext)();
        if (audio.state === "suspended") audio.resume().catch(() => {});
        const oscillator = audio.createOscillator(), gain = audio.createGain();
        const t = audio.currentTime + delay;
        oscillator.frequency.value = freq;
        gain.gain.setValueAtTime(.0001, t);
        gain.gain.linearRampToValueAtTime(.12, t + .01);
        gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
        oscillator.connect(gain);
        gain.connect(audio.destination);
        oscillator.start(t);
        oscillator.stop(t + duration + .01);
      } catch { /* Sound is optional. */ }
    }
    function updateSound() {
      el("puzzle-sound").textContent = muted ? "音オフ" : "音オン";
      el("puzzle-sound").setAttribute("aria-pressed", String(!muted));
    }
    el("puzzle-sound").onclick = () => {
      muted = !muted;
      updateSound();
      try { localStorage.setItem("municipal-map:muted", muted ? "1" : "0"); } catch { /* optional */ }
      sound(620, .08);
    };
    updateSound();
    renderTime();

    const world = worldView(box);
    let view = [...world];
    let assisted = false;

    // Scroll only when needed, keeping both ends of a drag visible.
    function showPlayArea() {
      const top = game.getBoundingClientRect().top;
      const bottom = tray.getBoundingClientRect().bottom;
      const height = window.visualViewport?.height || innerHeight;
      if (top >= 0 && bottom <= height - 6) return;
      const boardTop = board.getBoundingClientRect().top;
      const first = bottom - top <= height - 12 ? top : boardTop;
      window.scrollBy(0, first - Math.max(6, (height - (bottom - first)) / 2));
    }
    const shapes = drawPieces(board, pieces, placed);

    function drawView() {
      // Clamp to the whole course so panning never loses the map.
      view[0] = Math.max(world[0], Math.min(world[0]+world[2]-view[2], view[0]));
      view[1] = Math.max(world[1], Math.min(world[1]+world[3]-view[3], view[1]));
      board.setAttribute("viewBox", view.join(" "));
      board.classList.toggle("zoomed", view[2] < world[2]);
      el("zoom-out").disabled = view[2] >= world[2];
      el("zoom-in").disabled = view[2] <= world[2] / 65536;
    }
    function zoom(scale, x = view[0]+view[2]/2, y = view[1]+view[3]/2) {
      const fraction = Math.min(1, Math.max(1/65536, view[2] / world[2] * scale));
      view = [x-world[2]*fraction/2, y-world[3]*fraction/2, world[2]*fraction, world[3]*fraction];
      drawView();
    }
    function fitMap() {
      assisted = false;
      view = [...world];
      drawView();
    }
    el("zoom-in").onclick = () => zoom(0.5);
    el("zoom-out").onclick = () => zoom(2);
    el("map-fit").onclick = fitMap;

    function clearHint() {
      if (hinted !== null) shapes[hinted].classList.remove("hint");
      hinted = null;
    }
    function select(index) {
      if (selected !== index) clearHint();
      clearKeyboard();
      selected = index;
      startTime();
      for (const button of tray.children) {
        button.setAttribute("aria-pressed", String(Number(button.dataset.piece) === index));
      }
      el("piece-hint").disabled = false;
      status.textContent = pieces[index].name + "を地図に置いてください。";
    }
    el("piece-hint").onclick = () => {
      if (selected === null) return;
      const piece = pieces[selected];
      const [x,y,w,h] = piece.focusBox || piece.box;
      assisted = true;
      // Give small town polygons enough screen space even on the largest courses.
      const fraction = Math.min(1, Math.max(w/world[2], h/world[3]) * 3);
      zoom(fraction * world[2] / view[2], x+w/2, y+h/2);
      shapes[selected].classList.add("hint");
      hinted = selected;
      status.textContent = piece.name + (piece.focusBox ? "の主な部分を拡大しました。" : "の場所を色で示しました。");
      showPlayArea();
    };

    function goToPage(nextPage) {
      const scrollLeft = page === nextPage ? tray.scrollLeft : 0;
      if (assisted) fitMap();
      page = nextPage;
      selected = null;
      clearHint();
      clearKeyboard();
      el("piece-hint").disabled = true;
      status.textContent = pieces.length > 100 && matchMedia("(pointer: coarse)").matches
        ? "小さなピースはタップで拡大" : "ピースを地図へドラッグ";
      const fragment = document.createDocumentFragment();
      for (let i = page*pageSize; i < Math.min((page+1)*pageSize, pieces.length); i++) {
        const piece = pieces[i];
        const button = document.createElement("button");
        button.type = "button";
        button.style.setProperty("--piece-color", colors[i % colors.length]);
        button.dataset.piece = i;
        button.disabled = placed.has(i);
        button.setAttribute("aria-pressed", "false");
        const thumbnail = document.createElementNS(svgNS, "svg");
        thumbnail.setAttribute("viewBox", (piece.focusBox || piece.box).join(" "));
        thumbnail.setAttribute("aria-hidden", "true");
        const use = document.createElementNS(svgNS, "use");
        use.setAttribute("href", "#" + shapes[i].id);
        thumbnail.append(use);
        const label = document.createElement("span");
        label.textContent = piece.name;
        if (piece.reading && piece.reading !== piece.name) {
          const ruby = document.createElement("ruby");
          const reading = document.createElement("rt");
          reading.textContent = piece.reading;
          ruby.append(label.textContent, reading);
          label.replaceChildren(ruby);
        }
        button.append(thumbnail, label);
        fragment.append(button);
      }
      tray.replaceChildren(fragment);
      tray.scrollLeft = scrollLeft;
      el("tray-page").textContent = (page+1) + " / " + totalPages;
      el("tray-prev").disabled = page === 0;
      el("tray-next").disabled = page+1 === totalPages;
      game.querySelector(".tray-pages").hidden = totalPages === 1;
    }
    el("tray-prev").onclick = () => goToPage(page-1);
    el("tray-next").onclick = () => goToPage(page+1);
    tray.onclick = event => {
      const button = event.target.closest("button[data-piece]");
      if (!button || button.disabled || (event.detail && trayGesture === "drag")) return;
      const index = Number(button.dataset.piece);
      select(index);
      // Only a tap can reframe the board. A drag must retain its original scale.
      // WebKit may send a compatibility mouse click after a touch pointer.
      if (!event.detail || trayGesture !== "touch") return;
      if (assisted) fitMap();
      if (view[2] < world[2]) return;
      const piece = pieces[index];
      const [x, y, w, h] = piece.focusBox || piece.box;
      if (Math.min(w, h) * board.getScreenCTM().a >= 24) return;
      // Show the surrounding area. The exact outline stays hidden until ヒント.
      const fraction = Math.min(.5, Math.max(w/world[2], h/world[3]) * 6);
      zoom(fraction, x+w/2, y+h/2);
      assisted = true;
      status.textContent = piece.name + "の周辺を拡大しました。";
      showPlayArea();
    };

    function track(eventName, mode) {
      try {
        window.gtag?.("event", eventName, {
          course_code: game.dataset.course, piece_count: pieces.length,
          page_path: location.pathname, play_mode: mode
        });
      } catch { /* Measurement must never interrupt a game. */ }
    }

    let mode = placed.size ? "resume" : "new";
    function updateProgress() {
      const complete = placed.size === pieces.length;
      game.dataset.state = complete ? "complete" : "playing";
      el("puzzle-progress").textContent = placed.size + " / " + pieces.length + " ピース";
      el("puzzle-clear").hidden = !complete;
      if (complete) {
        stopTime();
        el("clear-time").textContent = "完成タイム " + el("puzzle-time").textContent;
        view = [...world];
        drawView();
        status.textContent = "完成！ " + pieces.length + "ピースの地図がそろいました。";
      }
    }
    function placeAt(clientX, clientY) {
      if (selected === null) return;
      if (!board.contains(document.elementFromPoint(clientX, clientY))) return;
      const point = new DOMPoint(clientX,clientY).matrixTransform(board.getScreenCTM().inverse());
      const index = selected;
      if (!shapes[index].isPointInFill(point)) {
        status.textContent = "もう少し！ " + pieces[index].name + "と同じ形を探しましょう。";
        return;
      }
      place(index);
    }
    function place(index) {
      if (placed.has(index)) return;
      clearHint();
      placed.add(index);
      saveTime();
      sound(620, .08);
      sound(880, .12, .055);
      if (placed.size === pieces.length) sound(1180, .18, .14);
      try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(placed, i => [i, pieces[i].name])));
      } catch { /* Gameplay also works without persistence. */ }
      shapes[index].classList.add("solved");
      const next = pieces.findIndex((_, i) => !placed.has(i));
      const remainingOnPage = Array.from(tray.children).some(b => !placed.has(Number(b.dataset.piece)));
      goToPage(remainingOnPage || next < 0 ? page : Math.floor(next/pageSize));
      status.textContent = pieces[index].name + "が入りました。次のピースを選んでください。";
      updateProgress();
      if (placed.size === pieces.length) track("municipal_puzzle_complete", mode);
    }
    // A tap places the selected shape; dragging the map pans instead.
    board.onpointerdown = event => {
      if (boardPointer || trayPointer || event.button !== 0) return;
      boardPointer = {id:event.pointerId,x:event.clientX,y:event.clientY,view:[...view],moved:false};
      board.setPointerCapture(event.pointerId);
    };
    board.onpointermove = event => {
      if (boardPointer?.id !== event.pointerId) return;
      const dx = event.clientX-boardPointer.x, dy = event.clientY-boardPointer.y;
      if (!boardPointer.moved && Math.hypot(dx,dy) < 5) return;
      boardPointer.moved = true;
      const pxPerUnit = board.getScreenCTM().a;
      view[0] = boardPointer.view[0] - dx/pxPerUnit;
      view[1] = boardPointer.view[1] - dy/pxPerUnit;
      drawView();
    };
    board.onpointerup = event => {
      if (boardPointer?.id !== event.pointerId) return;
      const tap = !boardPointer.moved;
      boardPointer = null;
      if (tap) placeAt(event.clientX, event.clientY);
    };
    board.onpointercancel = () => { boardPointer = null; };
    function clearKeyboard() {
      if (keyboardTarget !== null) shapes[keyboardTarget].classList.remove("keyboard-target");
      keyboardTarget = null;
    }
    function chooseSlot(step) {
      if (selected === null) return;
      let index = keyboardTarget ?? -1;
      clearKeyboard();
      do { index = (index + step + pieces.length) % pieces.length; } while (placed.has(index));
      keyboardTarget = index;
      shapes[index].classList.add("keyboard-target");
      status.textContent = pieces[selected].name + "の置き場所：" + pieces[index].name + "。Enterで決定";
      const [x, y, w, h] = pieces[index].focusBox || pieces[index].box;
      if (x < view[0] || y < view[1] || x + w > view[0] + view[2] || y + h > view[1] + view[3]) {
        zoom(Math.max(1, w * 2 / view[2], h * 2 / view[3]), x + w / 2, y + h / 2);
      }
    }
    tray.onkeydown = event => {
      const button = event.target.closest("button[data-piece]");
      if (!button || button.disabled || !["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      select(Number(button.dataset.piece));
      chooseSlot(1);
      board.focus();
    };
    board.onkeydown = event => {
      if (selected !== null && ["ArrowLeft", "ArrowRight", "Enter", " ", "Escape"].includes(event.key)) {
        event.preventDefault();
        if (event.key === "Escape") {
          clearKeyboard();
          tray.querySelector('[aria-pressed="true"]')?.focus();
        } else if (event.key.startsWith("Arrow")) {
          chooseSlot(event.key === "ArrowLeft" ? -1 : 1);
        } else if (keyboardTarget === null) {
          chooseSlot(1);
        } else if (keyboardTarget === selected) {
          place(selected);
          (tray.querySelector("button:enabled") || el("game-reset")).focus();
        } else {
          status.textContent = "もう少し！ 左右キーで別の場所を選んでください。";
        }
        return;
      }
      const step = 0.15;
      switch (event.key) {
        case "ArrowLeft": view[0] -= step*view[2]; break;
        case "ArrowRight": view[0] += step*view[2]; break;
        case "ArrowUp": view[1] -= step*view[3]; break;
        case "ArrowDown": view[1] += step*view[3]; break;
        default: return;
      }
      event.preventDefault();
      drawView();
    };

    function anchorAt(thumbnail, piece, event) {
      const [x, y, w, h] = piece.focusBox || piece.box;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(thumbnail.getScreenCTM().inverse());
      if (point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h) return point;
      return new DOMPoint(x + w / 2, y + h / 2);
    }
    function beginDrag(drag) {
      select(drag.index);
      const piece = pieces[drag.index];
      const layer = document.createElement("div");
      layer.className = "piece-drag-layer";
      layer.setAttribute("aria-hidden", "true");
      const ghost = document.createElementNS(svgNS, "svg");
      ghost.id = "piece-ghost";
      ghost.dataset.piece = drag.index;
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", piece.d);
      path.setAttribute("fill", colors[drag.index % colors.length]);
      path.setAttribute("fill-rule", "evenodd");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      ghost.append(path);
      layer.append(ghost);
      document.body.append(layer);
      drag.layer = layer;
      drag.ghost = ghost;
      drag.button.classList.add("held");
      sound(300, .06);
    }
    function moveGhost(drag, event) {
      const [x, y, w, h] = pieces[drag.index].box;
      const scale = board.getScreenCTM().a;
      // Translate all islands by the same amount as the grabbed point. Crop the
      // SVG viewport to the visible screen at high zoom, never its map scale.
      const originX = event.clientX - (drag.anchor.x - x) * scale;
      const originY = event.clientY - (drag.anchor.y - y) * scale;
      const left = Math.max(0, originX - 2), top = Math.max(0, originY - 2);
      const width = Math.max(.01, Math.min(innerWidth, originX + w * scale + 2) - left);
      const height = Math.max(.01, Math.min(innerHeight, originY + h * scale + 2) - top);
      drag.ghost.setAttribute("viewBox", [x + (left-originX)/scale, y + (top-originY)/scale,
        width/scale, height/scale].join(" "));
      Object.assign(drag.ghost.style, {
        width: width + "px", height: height + "px", left: left + "px", top: top + "px"
      });
    }
    function cancelDrag() {
      const drag = trayPointer;
      trayPointer = null;
      if (!drag) return;
      drag.layer?.remove();
      drag.button.classList.remove("held");
      if (drag.button.hasPointerCapture(drag.id)) drag.button.releasePointerCapture(drag.id);
    }
    function drop(drag, event) {
      if (!board.contains(document.elementFromPoint(event.clientX, event.clientY))) return false;
      const transform = board.getScreenCTM();
      const target = drag.anchor.matrixTransform(transform);
      const [, , w, h] = pieces[drag.index].focusBox || pieces[drag.index].box;
      const minimum = event.pointerType === "touch" ? 12 : 4;
      const tolerance = Math.min(26, Math.max(minimum, Math.min(w, h) * transform.a * .32));
      if (Math.hypot(event.clientX-target.x, event.clientY-target.y) > tolerance) return false;
      place(drag.index);
      return true;
    }
    tray.onpointerdown = event => {
      const button = event.target.closest("button[data-piece]");
      if (!button || button.disabled || event.button !== 0 || !event.isPrimary || trayPointer || boardPointer) return;
      const index = Number(button.dataset.piece);
      trayGesture = event.pointerType;
      trayPointer = {button, index, id:event.pointerId, x:event.clientX, y:event.clientY,
        anchor:anchorAt(button.querySelector("svg"), pieces[index], event)};
      button.setPointerCapture(event.pointerId);
    };
    tray.onpointermove = event => {
      const drag = trayPointer;
      if (drag?.id !== event.pointerId) return;
      if (!drag.ghost) {
        const dx = Math.abs(event.clientX - drag.x), dy = Math.abs(event.clientY - drag.y);
        if (event.pointerType === "touch" && dx > 8 && dx > dy) { cancelDrag(); return; }
        if (Math.max(dx, dy) < (event.pointerType === "touch" ? 7 : 3)) return;
        trayGesture = "drag";
        beginDrag(drag);
      }
      moveGhost(drag, event);
    };
    tray.onpointerup = event => {
      const drag = trayPointer;
      if (drag?.id !== event.pointerId) return;
      cancelDrag();
      if (drag.ghost && !drop(drag, event)) {
        status.textContent = pieces[drag.index].name + "をもう一度ドラッグしてみましょう。";
      }
    };
    tray.onpointercancel = tray.onlostpointercapture = event => {
      if (trayPointer?.id === event.pointerId) cancelDrag();
    };
    window.addEventListener("blur", cancelDrag);

    el("game-reset").onclick = () => { resetPanel.hidden = false; el("reset-no").focus(); };
    el("reset-no").onclick = () => { resetPanel.hidden = true; el("game-reset").focus(); };
    el("reset-yes").onclick = () => {
      resetPanel.hidden = true;
      cancelDrag();
      placed.clear();
      stopTime();
      elapsed = 0;
      pausedByVisibility = false;
      renderTime();
      saveTime();
      try { localStorage.removeItem(storageKey); } catch { /* optional */ }
      shapes.forEach(path => path.classList.remove("solved"));
      fitMap();
      goToPage(0);
      updateProgress();
      mode = "restart";
      track("municipal_puzzle_start", mode);
      el("game-reset").focus();
    };
    drawView();
    const first = pieces.findIndex((_, i) => !placed.has(i));
    goToPage(first < 0 ? 0 : Math.floor(first/pageSize));
    updateProgress();
    showPlayArea();
    if (placed.size < pieces.length) track("municipal_puzzle_start", mode);
  }
})();
