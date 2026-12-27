(() => {
  "use strict";
  const game = document.getElementById("game");
  if (!game) return;

  const svgNS = "http://www.w3.org/2000/svg";
  const pageSize = 12;
  game.innerHTML = '<button type="button" class="primary" id="game-start">パズルを始める</button><p role="status" id="load-message"></p>';
  game.dataset.state = "idle";
  const start = document.getElementById("game-start");
  start.addEventListener("click", async () => {
    if (start.disabled) return;
    start.disabled = true;
    game.dataset.state = "loading";
    document.getElementById("load-message").textContent = "地図を読み込み中…";
    try {
      const response = await fetch(game.dataset.src || "./data.json");
      if (!response.ok) throw new Error("Map load failed");
      const data = await response.json();
      if (!data.pieces.length) throw new Error("Empty map");
      play(data);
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
        <button type="button" id="game-reset">やり直す</button></div>
      <p class="map-instructions">ピースを選び、地図の同じ形をタップ。拡大した地図はなぞると移動できます。</p>
      <svg id="puzzle-board" role="img" aria-label="配置する地図" tabindex="0"></svg>
      <div class="map-tools">
        <button type="button" id="zoom-in" aria-label="地図を拡大">＋</button>
        <button type="button" id="zoom-out" aria-label="地図を縮小">−</button>
        <button type="button" id="map-fit">全体</button>
        <button type="button" id="piece-hint">ヒント</button>
      </div>
      <p id="piece-status" role="status"></p>
      <div class="tray-head"><strong>ピース</strong>
        <div class="tray-pages"><button type="button" id="tray-prev" aria-label="前のピース一覧">‹</button>
        <span id="tray-page"></span><button type="button" id="tray-next" aria-label="次のピース一覧">›</button></div></div>
      <div id="piece-tray"></div>
      <div class="reset-panel" hidden><p>このコースを最初から遊びますか？</p>
        <button type="button" id="reset-yes">最初から遊ぶ</button>
        <button type="button" id="reset-no">続ける</button></div>`;
    const el = id => document.getElementById(id);
    const board = el("puzzle-board");
    const status = el("piece-status");
    const tray = el("piece-tray");
    const resetPanel = game.querySelector(".reset-panel");
    const totalPages = Math.ceil(pieces.length / pageSize);
    const storageKey = "municipal-map:1:" + location.pathname + ":" + pieces.length;
    const placed = new Set();
    // Store names as well as indices so that a future name/order correction cannot
    // accidentally mark another town as completed.
    try {
      for (const [index, name] of JSON.parse(localStorage.getItem(storageKey) || "[]")) {
        if (pieces[index]?.name === name) placed.add(index);
      }
    } catch { /* Storage is optional in private and restricted browsers. */ }
    let page = 0;
    let selected = null;
    let hinted = null;
    let boardPointer = null;
    let trayPointer = null;

    const [left, top, width, height] = box;
    const padding = Math.max(width, height) * 0.035;
    const world = [left-padding, top-padding, width+2*padding, height+2*padding];
    let view = [...world];
    const shapes = pieces.map((piece, index) => {
      const path = document.createElementNS(svgNS, "path");
      path.id = "municipal-piece-" + index;
      path.dataset.slot = index;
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
    el("zoom-in").onclick = () => zoom(0.5);
    el("zoom-out").onclick = () => zoom(2);
    el("map-fit").onclick = () => { view = [...world]; drawView(); };

    function clearHint() {
      if (hinted !== null) shapes[hinted].classList.remove("hint");
      hinted = null;
    }
    function select(index) {
      clearHint();
      selected = index;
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
      // Give small town polygons enough screen space even on the largest courses.
      const fraction = Math.min(1, Math.max(w/world[2], h/world[3]) * 3);
      zoom(fraction * world[2] / view[2], x+w/2, y+h/2);
      shapes[selected].classList.add("hint");
      hinted = selected;
      // A phone user may have scrolled to the tray. Bring the whole board back
      // into view; WebKit scrollIntoView on an SVG can use its artwork bounds.
      const rect = board.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > innerHeight) {
        window.scrollBy(0, rect.top - Math.max(8, (innerHeight - rect.height) / 2));
      }
      status.textContent = piece.name + (piece.focusBox ? "の主な部分を拡大しました。" : "の場所を色で示しました。");
    };

    function goToPage(nextPage) {
      page = nextPage;
      selected = null;
      clearHint();
      el("piece-hint").disabled = true;
      status.textContent = "下のピースから一つ選んでください。";
      const fragment = document.createDocumentFragment();
      for (let i = page*pageSize; i < Math.min((page+1)*pageSize, pieces.length); i++) {
        const piece = pieces[i];
        const button = document.createElement("button");
        button.type = "button";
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
      el("tray-page").textContent = (page+1) + " / " + totalPages;
      el("tray-prev").disabled = page === 0;
      el("tray-next").disabled = page+1 === totalPages;
      game.querySelector(".tray-pages").hidden = totalPages === 1;
    }
    el("tray-prev").onclick = () => goToPage(page-1);
    el("tray-next").onclick = () => goToPage(page+1);
    tray.onclick = event => {
      const button = event.target.closest("button[data-piece]");
      if (button && !button.disabled) select(Number(button.dataset.piece));
    };

    function updateProgress() {
      const complete = placed.size === pieces.length;
      game.dataset.state = complete ? "complete" : "playing";
      el("puzzle-progress").textContent = placed.size + " / " + pieces.length + " ピース";
      if (complete) {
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
      clearHint();
      placed.add(index);
      try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(placed, i => [i, pieces[i].name])));
      } catch { /* Gameplay also works without persistence. */ }
      shapes[index].classList.add("solved");
      const next = pieces.findIndex((_, i) => !placed.has(i));
      const remainingOnPage = Array.from(tray.children).some(b => !placed.has(Number(b.dataset.piece)));
      goToPage(remainingOnPage || next < 0 ? page : Math.floor(next/pageSize));
      status.textContent = pieces[index].name + "が入りました。次のピースを選んでください。";
      updateProgress();
    }
    // A tap places the selected shape; dragging the map pans instead.
    board.onpointerdown = event => {
      if (boardPointer || event.button !== 0) return;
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
    board.onkeydown = event => {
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
    tray.onpointerdown = event => {
      const button = event.target.closest("button[data-piece]");
      if (!button || button.disabled || event.button !== 0 || trayPointer) return;
      trayPointer = {button,id:event.pointerId,x:event.clientX,y:event.clientY};
      button.setPointerCapture(event.pointerId);
      select(Number(button.dataset.piece));
    };
    tray.onpointerup = event => {
      if (trayPointer?.id !== event.pointerId) return;
      const dragged = Math.hypot(event.clientX-trayPointer.x,event.clientY-trayPointer.y) > 6;
      trayPointer = null;
      if (dragged) placeAt(event.clientX,event.clientY);
    };
    tray.onpointercancel = () => { trayPointer = null; };

    el("game-reset").onclick = () => { resetPanel.hidden = false; el("reset-no").focus(); };
    el("reset-no").onclick = () => { resetPanel.hidden = true; el("game-reset").focus(); };
    el("reset-yes").onclick = () => {
      resetPanel.hidden = true;
      placed.clear();
      try { localStorage.removeItem(storageKey); } catch { /* optional */ }
      shapes.forEach(path => path.classList.remove("solved"));
      view = [...world];
      drawView();
      goToPage(0);
      updateProgress();
      el("game-reset").focus();
    };
    drawView();
    const first = pieces.findIndex((_, i) => !placed.has(i));
    goToPage(first < 0 ? 0 : Math.floor(first/pageSize));
    updateProgress();
  }
})();
