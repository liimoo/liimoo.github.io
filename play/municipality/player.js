// The map puzzle of every web page: prefectures, city wards and municipalities.
// The page shows the outline and a start button. Starting covers the whole window with a
// game screen that never scrolls, laid out like the app's (scripts/puzzle.gd).
(() => {
  "use strict";
  const game = document.getElementById("game");
  if (!game) return;

  const sound = window.PuzzleSound;
  const svgNS = "http://www.w3.org/2000/svg";
  // Same feel as the app: a finger holds the piece below it, a mouse holds it directly.
  const fingerLift = 72;
  const holdMs = 200;
  // Holding a finger on the tray in the automatic mode places pieces faster and faster.
  const autoSteps = [{from: 64, wait: 30, db: -15}, {from: 16, wait: 50, db: -10}, {from: 0, wait: 200, db: 0}];
  const autoPenaltyMs = 30000;
  const manyPieces = 100;
  const colors = ["#4dabf7", "#ea705f", "#159d84", "#e29b24", "#8b6bce", "#d674a6",
                  "#56a546", "#5287bf", "#d08751", "#3aa7b4", "#bf705f", "#8975b3"];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const eventName = game.dataset.event || "municipal_puzzle";
  const courseName = game.dataset.name || document.querySelector("h1")?.textContent || "地図パズル";
  const picker = Array.from(document.querySelectorAll(".crumb a")).pop(); // the page that lists this course

  game.innerHTML = `<div class="entry-buttons">
      <a class="back" id="game-back" hidden>‹ もどる</a>
      <button type="button" class="primary" id="game-start">パズルを始める</button></div>
    <button type="button" id="game-restart" hidden>最初から遊ぶ</button>
    <p role="status" id="load-message"></p>
    <svg id="map-preview" role="img" aria-label="これから組み立てる地図"></svg>`;
  game.dataset.state = "idle";
  const start = document.getElementById("game-start");
  const restart = document.getElementById("game-restart");
  const loadMessage = document.getElementById("load-message");
  const preview = document.getElementById("map-preview");
  if (picker) {
    const back = document.getElementById("game-back");
    back.href = picker.href;
    back.setAttribute("aria-label", `選ぶ画面（${picker.textContent}）にもどる`);
    back.hidden = false;
    // Coming from the list, really go back: the list is still scrolled to the same place.
    back.addEventListener("click", event => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (document.referrer !== picker.href || history.length < 2 || history.state?.puzzle) return;
      event.preventDefault();
      history.back();
    });
  }

  let course = null;
  async function fetchCourse() {
    const inline = document.getElementById("course-data");
    let data;
    if (inline) data = JSON.parse(inline.textContent);
    else {
      const response = await fetch(game.dataset.src || "./data.json");
      if (!response.ok) throw new Error("Map load failed");
      data = await response.json();
    }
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
  function drawPieces(layer, pieces, placed) {
    const shapes = pieces.map((piece, index) => {
      const path = document.createElementNS(svgNS, "path");
      path.dataset.slot = index;
      path.style.setProperty("--piece-color", colors[index % colors.length]);
      path.setAttribute("fill-rule", "evenodd");
      path.setAttribute("d", piece.d);
      path.classList.toggle("solved", placed.has(index));
      return path;
    });
    const drawing = document.createDocumentFragment();
    // Draw enclaves on top of the containing polygon.
    pieces.map((_, i) => i).sort((a, b) => (pieces[a].nested || 0) - (pieces[b].nested || 0))
      .forEach(index => drawing.append(shapes[index]));
    layer.replaceChildren(drawing);
    return shapes;
  }

  function showEntry({pieces, box}) {
    const placed = savedPieces(pieces), complete = placed.size === pieces.length;
    const padding = Math.max(box[2], box[3]) * .035;
    preview.setAttribute("viewBox", [box[0]-padding, box[1]-padding, box[2]+2*padding, box[3]+2*padding].join(" "));
    drawPieces(preview, pieces, placed);
    preview.toggleAttribute("hidden", false);
    start.innerHTML = complete ? "もう一度遊ぶ"
      : placed.size ? `つづきから遊ぶ<span>（${placed.size} / ${pieces.length}）</span>` : "パズルを始める";
    restart.hidden = !placed.size || complete;
  }
  loadCourse().then(data => {
    if (game.dataset.state === "idle") showEntry(data);
  }).catch(() => {
    // Starting the game retries and reports the problem.
    if (game.dataset.state === "idle") preview.toggleAttribute("hidden", true);
  });

  async function open(fresh) {
    if (start.disabled) return;
    sound.unlock();  // only inside a tap or a key press
    start.disabled = restart.disabled = true;
    game.dataset.state = "loading";
    loadMessage.textContent = "地図を読み込み中…";
    try {
      const data = await loadCourse();
      loadMessage.textContent = "";
      play(data, fresh);
    } catch (error) {
      loadMessage.textContent = "地図を読み込めませんでした。通信を確認してください。";
      start.textContent = "もう一度読み込む";
      game.dataset.state = "error";
      if (course) throw error;  // not a network problem
    } finally {
      start.disabled = restart.disabled = false;
    }
  }
  start.addEventListener("click", () => open(false));
  restart.addEventListener("click", () => open(true));
  preview.addEventListener("click", () => open(false));

  function clockText(ms) {
    const tenths = Math.floor(ms / 100), two = n => String(n).padStart(2, "0");
    const seconds = Math.floor(tenths / 10), minutes = Math.floor(seconds / 60);
    if (minutes >= 60) return `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(seconds % 60)}`;
    return `${two(minutes)}:${two(seconds % 60)}.${tenths % 10}`;
  }

  function play({pieces, box}, fresh) {
    const closing = new AbortController(), signal = closing.signal;
    const on = (target, type, handler, options) => target.addEventListener(type, handler, {signal, ...options});

    // ---- The screen. The page behind it stays where it is and cannot be reached.
    const screen = document.createElement("div");
    screen.id = "puzzle-screen";
    screen.innerHTML = `
      <header class="play-head">
        <button type="button" id="game-close" aria-label="ページにもどる">‹ もどる</button>
        <p class="play-info"><strong id="play-name"></strong>
          <span><span id="puzzle-progress"></span><span id="puzzle-time"></span></span></p>
        <button type="button" id="auto-mode" aria-pressed="false">自動</button>
        <button type="button" id="piece-hint">ヒント</button>
        <button type="button" id="show-result" hidden>結果</button>
        <button type="button" id="game-menu">メニュー</button>
      </header>
      <div class="play-map">
        <div class="board-frame"><svg id="puzzle-board" tabindex="0" role="group" aria-label="配置する地図"
          aria-description="ピースを選んでEnter、左右キーで置く場所を選んでEnter"><g id="map-layer"></g><g id="map-names"></g></svg></div>
        <p id="piece-status" role="status"></p>
        <div class="map-tools">
          <button type="button" id="puzzle-sound" class="round" aria-pressed="true" aria-label="音"></button>
          <button type="button" id="zoom-in" class="round" aria-label="地図を拡大">＋</button>
          <button type="button" id="zoom-out" class="round" aria-label="地図を縮小">−</button>
          <button type="button" id="map-fit" class="round" aria-label="地図全体を表示">全体</button>
        </div>
      </div>
      <div id="piece-tray" role="group" aria-label="ピースのトレイ"></div>`;
    const outside = [...document.body.children].filter(element => !element.inert);
    document.body.append(screen);
    outside.forEach(element => { element.inert = true; });
    document.documentElement.classList.add("puzzle-open");
    // Undo a page zoom. Inside the game two fingers belong to the map.
    const viewport = document.querySelector('meta[name="viewport"]'), viewportContent = viewport?.content;
    if (viewport) viewport.content = "width=device-width, initial-scale=1, maximum-scale=1";

    const el = id => document.getElementById(id);
    const head = screen.querySelector(".play-head"), map = screen.querySelector(".play-map");
    const board = el("puzzle-board"), layer = el("map-layer"), names = el("map-names");
    const status = el("piece-status"), tray = el("piece-tray");
    el("play-name").textContent = courseName;
    screen.setAttribute("aria-label", courseName);

    const storageKey = storageKeyFor(pieces), elapsedKey = storageKey + ":elapsed", autoKey = storageKey + ":auto";
    const placed = savedPieces(pieces);
    let mode = fresh || placed.size === pieces.length ? "restart" : placed.size ? "resume" : "new";
    let selected = null;
    let hinted = null;
    let keyboardTarget = null;
    let auto = false;
    let autoUsed = false;
    const boardPointers = new Map();
    let boardGesture = null;
    let trayPointer = null;
    let trayGlide = 0;

    // ---- Time and progress
    let elapsed = 0;
    let runningSince = null;
    let timer = null;
    let saving = 0;
    if (mode === "restart") {
      placed.clear();
      forget();
    }
    try {
      elapsed = Math.max(0, Number(localStorage.getItem(elapsedKey)) || 0);
      autoUsed = localStorage.getItem(autoKey) === "1";
    } catch { /* Progress also works in memory. */ }

    function forget() {
      try { [storageKey, elapsedKey, autoKey].forEach(key => localStorage.removeItem(key)); } catch { /* optional */ }
    }
    function timeMs() {
      return elapsed + (runningSince === null ? 0 : performance.now() - runningSince);
    }
    function renderTime() {
      el("puzzle-time").textContent = clockText(timeMs());
    }
    function startTime() {
      if (runningSince !== null || panel || document.hidden || placed.size === pieces.length) return;
      runningSince = performance.now();
      timer = setInterval(renderTime, 100);
    }
    function stopTime() {
      const running = runningSince !== null;
      elapsed = timeMs();
      runningSince = null;
      clearInterval(timer);
      renderTime();
      return running;
    }
    function saveNow() {
      clearTimeout(saving);
      saving = 0;
      try {
        localStorage.setItem(elapsedKey, String(timeMs()));
        if (autoUsed) localStorage.setItem(autoKey, "1");
        localStorage.setItem(storageKey, JSON.stringify(Array.from(placed, i => [i, pieces[i].name])));
      } catch { /* Gameplay also works without persistence. */ }
    }
    // The automatic mode places up to 30 pieces a second.
    function save() {
      if (!auto) saveNow();
      else saving ||= setTimeout(saveNow, 400);
    }
    let resumeTime = false;
    on(document, "visibilitychange", () => {
      if (document.hidden) {
        cancelDrag();
        resumeTime = stopTime();
        saveNow();
        sound.pause();
      } else {
        sound.resume();
        if (resumeTime) startTime();
        resumeTime = false;
      }
    });
    on(window, "pagehide", saveNow);

    function track(suffix) {
      try {
        window.gtag?.("event", eventName + suffix, {
          course_code: game.dataset.course, piece_count: pieces.length,
          page_path: location.pathname, play_mode: mode, auto_used: autoUsed
        });
      } catch { /* Measurement must never interrupt a game. */ }
    }

    // ---- Messages
    let statusTimer = 0;
    function say(text) {
      status.textContent = text;
      status.classList.remove("faded");
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => status.classList.add("faded"), 4000);
    }
    let panel = null;
    let panelTime = false;
    let panelFocus = null;
    function openPanel(id, html, label) {
      closePanel();
      cancelDrag();
      panelTime = stopTime();
      panelFocus = document.activeElement;
      panel = document.createElement("div");
      panel.className = "play-panel";
      panel.id = id;
      panel.innerHTML = `<div class="play-card" role="dialog" aria-modal="true" aria-label="${label}">${html}</div>`;
      [head, map, tray].forEach(part => { part.inert = true; });
      screen.append(panel);
      panel.querySelector("button.primary")?.focus({preventScroll: true});
      return panel;
    }
    function closePanel() {
      if (!panel) return;
      panel.remove();
      panel = null;
      [head, map, tray].forEach(part => { part.inert = false; });
      if (screen.contains(panelFocus)) panelFocus.focus({preventScroll: true});
      if (panelTime) startTime();
    }
    const click = (id, handler) => { el(id).onclick = handler; };

    const wide = matchMedia("(orientation: landscape)");  // the tray stands at the left

    // ---- The map. The camera turns map coordinates into pixels of the board.
    let shapes = drawPieces(layer, pieces, placed);
    let size = [1, 1];
    let fit = {scale: 1, x: 0, y: 0};
    let camera = {...fit};
    let assisted = false;
    const focusOf = piece => piece.focusBox || piece.box;

    function measure() {
      size = [board.clientWidth || 1, board.clientHeight || 1];
      // The whole map stays clear of the buttons: below it, or at the right of a wide screen.
      const tools = screen.querySelector(".map-tools"), [width, height] = wide.matches
        ? [size[0] - tools.offsetWidth, size[1]] : [size[0], size[1] - tools.offsetHeight];
      const pad = Math.min(18, width * .04, height * .04);
      const scale = Math.min((width - 2*pad) / box[2], (height - 2*pad) / box[3]);
      fit = {scale, x: (width - box[2]*scale) / 2 - box[0]*scale, y: (height - box[3]*scale) / 2 - box[1]*scale};
    }
    let labelScale = 0;
    function drawView() {
      camera.scale = Math.min(fit.scale * 65536, Math.max(fit.scale, camera.scale));
      const zoomed = camera.scale > fit.scale * 1.0001;
      for (const [axis, k] of [["x", 0], ["y", 1]]) {
        if (!zoomed) { camera[axis] = fit[axis]; continue; }
        // Every part of the map can come out from under the buttons, but never gets lost.
        const slack = size[k] * .35, length = box[k+2] * camera.scale, before = box[k] * camera.scale;
        const low = size[k] - slack - length - before, high = slack - before;
        camera[axis] = low > high ? (size[k] - length) / 2 - before : Math.min(high, Math.max(low, camera[axis]));
      }
      layer.setAttribute("transform", `matrix(${camera.scale} 0 0 ${camera.scale} ${camera.x} ${camera.y})`);
      names.setAttribute("transform", `translate(${camera.x} ${camera.y})`);
      board.classList.toggle("zoomed", zoomed);
      el("zoom-out").disabled = el("map-fit").disabled = !zoomed;
      if (labelScale !== camera.scale) {
        labelScale = camera.scale;
        labels.forEach(fitLabel);
      }
    }
    function zoomAt(factor, x = size[0] / 2, y = size[1] / 2) {
      const scale = Math.min(fit.scale * 65536, Math.max(fit.scale, camera.scale * factor));
      const ratio = scale / camera.scale;
      camera = {scale, x: x - (x - camera.x) * ratio, y: y - (y - camera.y) * ratio};
      assisted = false;
      drawView();
    }
    // Show a box of the map in the middle, `times` as large as the box itself.
    function lookAt([x, y, w, h], times, least = 1) {
      const scale = Math.max(fit.scale * least, Math.min(size[0] / w, size[1] / h) / times);
      camera = {scale, x: size[0]/2 - (x + w/2) * scale, y: size[1]/2 - (y + h/2) * scale};
      assisted = true;
      drawView();
    }
    function fitMap() {
      assisted = false;
      camera = {...fit};
      drawView();
    }
    click("zoom-in", () => zoomAt(2));
    click("zoom-out", () => zoomAt(.5));
    click("map-fit", fitMap);
    on(board, "wheel", event => {
      event.preventDefault();
      const rect = board.getBoundingClientRect();
      const step = event.deltaMode === 1 ? event.deltaY * 24 : event.deltaY;
      zoomAt(Math.exp(-Math.max(-240, Math.min(240, step)) * (event.ctrlKey ? .01 : .0022)),
        event.clientX - rect.left, event.clientY - rect.top);
    }, {passive: false});
    const toMap = (x, y) => new DOMPoint(x, y).matrixTransform(layer.getScreenCTM().inverse());
    const toScreen = (x, y) => new DOMPoint(x, y).matrixTransform(layer.getScreenCTM());

    // Names appear on placed pieces wherever they fit, so zooming in reveals more of them.
    const labels = new Map();
    function addLabel(index) {
      if (!pieces[index].label) return;
      const label = document.createElementNS(svgNS, "text");
      const reading = document.createElementNS(svgNS, "tspan"), name = document.createElementNS(svgNS, "tspan");
      reading.textContent = pieces[index].kana || "";
      name.textContent = pieces[index].label;
      reading.setAttribute("class", "kana");
      label.append(reading, name);
      labels.set(index, label);
      names.append(label);
      fitLabel(label, index);
    }
    function fitLabel(label, index) {
      const {label: text, kana = "", ...piece} = pieces[index], [x, y, w, h] = focusOf(piece), s = camera.scale;
      // Leave room around a name. The outline of a piece is smaller than its box.
      const font = Math.min(18, w * s * .72 / text.length, h * s * .5);
      label.toggleAttribute("hidden", font < 9);
      if (font < 9) return;
      const kanaFont = Math.min(font * .6, w * s / Math.max(1, kana.length));
      const both = kana && kana !== text && kanaFont >= 6.5 && h * s > font * 2.8;
      const [reading, name] = label.children;
      reading.toggleAttribute("hidden", !both);
      for (const [part, partSize, dy] of [[reading, kanaFont, -font * .62], [name, font, both ? font * .5 : font * .35]]) {
        part.setAttribute("font-size", partSize);
        part.setAttribute("x", (x + w/2) * s);
        part.setAttribute("y", (y + h/2) * s + dy);
      }
    }

    // ---- The tray: one line of all the pieces that are left, in random order
    const scrollSide = () => wide.matches ? "scrollTop" : "scrollLeft";
    function fillButton(button) {
      const piece = pieces[button.dataset.piece];
      const name = document.createElement("b"), reading = document.createElement("small");
      name.textContent = piece.name;
      name.style.fontSize = Math.min(15, Math.max(10.5, 84 / piece.name.length)) + "px";
      if (piece.reading && piece.reading !== piece.name) {
        reading.textContent = piece.reading;
        reading.style.fontSize = Math.min(10, Math.max(7, 80 / piece.reading.length)) + "px";
      }
      const thumbnail = document.createElementNS(svgNS, "svg");
      thumbnail.setAttribute("viewBox", focusOf(piece).join(" "));
      thumbnail.setAttribute("aria-hidden", "true");
      // Safari paints a <use> of the slot in the colour of the empty slot.
      const shape = document.createElementNS(svgNS, "path");
      shape.setAttribute("d", piece.d);
      shape.setAttribute("fill-rule", "evenodd");
      thumbnail.append(shape);
      const label = document.createElement("span");
      label.append(reading, name);
      button.append(label, thumbnail);
    }
    const buttons = pieces.map((piece, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.piece = index;
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", piece.reading && piece.reading !== piece.name
        ? `${piece.name}（${piece.reading}）` : piece.name);
      button.style.setProperty("--piece-color", colors[index % colors.length]);
      return button;
    });
    // Large courses have more than a thousand pieces. Draw the ones that come into sight.
    const visible = new IntersectionObserver(entries => {
      for (const {isIntersecting, target} of entries) {
        if (!isIntersecting) continue;
        visible.unobserve(target);
        fillButton(target);
      }
    }, {root: tray, rootMargin: "400px"});
    buttons.forEach(button => visible.observe(button));
    function dealTray() {
      const order = pieces.map((_, index) => index);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      buttons.forEach((button, index) => { button.hidden = placed.has(index); });
      tray.replaceChildren(...order.map(index => buttons[index]));
      tray.scrollLeft = tray.scrollTop = 0;
    }
    const firstLeft = () => {
      for (const button of tray.children) if (!button.hidden) return button;
      return null;
    };

    // ---- Selecting, hints and placing
    function clearHint() {
      if (hinted !== null) shapes[hinted].classList.remove("hint");
      hinted = null;
    }
    function clearKeyboard() {
      if (keyboardTarget !== null) shapes[keyboardTarget].classList.remove("keyboard-target");
      keyboardTarget = null;
    }
    let spoken = null;
    function readName(index) {
      if (spoken === index) return;
      spoken = index;
      // As in the app: some voices read a lone は as わ.
      sound.speak((pieces[index].reading || pieces[index].name).replaceAll("は", "ハ"));
    }
    function select(index) {
      if (selected !== index) clearHint();
      clearKeyboard();
      if (selected !== null) buttons[selected].setAttribute("aria-pressed", "false");
      selected = index;
      startTime();
      if (index === null) return;
      buttons[index].setAttribute("aria-pressed", "true");
      say(pieces[index].name + "を地図に置いてください。");
      readName(index);
    }
    click("piece-hint", () => {
      if (placed.size === pieces.length) return;
      if (selected === null) {
        const button = firstLeft();
        select(Number(button.dataset.piece));
        button.scrollIntoView({block: "nearest", inline: "nearest"});
      }
      const piece = pieces[selected];
      // Give small town polygons enough screen space even on the largest courses.
      lookAt(focusOf(piece), 3);
      shapes[selected].classList.add("hint");
      hinted = selected;
      sound.hint();
      say(piece.name + (piece.focusBox ? "の主な部分を拡大しました。" : "の場所を色で示しました。"));
    });
    // A tap on a piece selects it. Tiny pieces also bring their surroundings closer.
    function tapPiece(index) {
      select(index);
      if (assisted) fitMap();
      if (camera.scale > fit.scale * 1.0001) return;
      const area = focusOf(pieces[index]);
      if (Math.min(area[2], area[3]) * camera.scale >= 24) return;
      // Show the surrounding area. The exact outline stays hidden until ヒント.
      lookAt(area, 6, 2);
      say(pieces[index].name + "の周辺を拡大しました。");
    }

    function renderProgress() {
      el("puzzle-progress").textContent = placed.size + " / " + pieces.length;
    }
    function place(index, autoCount = 0) {
      if (placed.has(index)) return;
      const step = autoCount && autoSteps.find(({from}) => autoCount > from);
      if (selected === index) select(null);
      clearHint();
      clearKeyboard();
      startTime();
      placed.add(index);
      shapes[index].classList.add("solved");
      buttons[index].hidden = true;
      addLabel(index);
      renderProgress();
      burst(index, autoCount);
      const complete = placed.size === pieces.length;
      // The clear sound follows the last piece at once.
      if (!complete) sound.chime(placed.size, step ? step.db : 0);
      save();
      if (!autoCount) say(pieces[index].name + "が入りました。");
      if (complete) finish();
    }
    function burst(index, autoCount) {
      if (calm.matches || autoCount > 64 && autoCount % 3) return;
      const [x, y, w, h] = focusOf(pieces[index]);
      const spark = document.createElement("i");
      spark.className = "place-burst";
      spark.style.left = (x + w/2) * camera.scale + camera.x + "px";
      spark.style.top = (y + h/2) * camera.scale + camera.y + "px";
      spark.innerHTML = Array.from({length: 10}, (_, i) =>
        `<b style="--a:${i * 36 + 10}deg;--d:${44 + i % 3 * 5}px"></b>`).join("");
      spark.onanimationend = event => { if (event.target === spark) spark.remove(); };
      map.append(spark);
    }

    // ---- The automatic mode: a tap places the piece for 30 seconds, holding goes on
    function setAuto(value) {
      auto = value;
      const button = el("auto-mode");
      button.setAttribute("aria-pressed", String(auto));
      button.textContent = auto ? "自動 ON" : "自動";
      el("piece-hint").hidden = auto;
      screen.classList.toggle("auto", auto);
      if (auto) {
        select(null);
        status.classList.add("faded");
      } else if (saving) saveNow();
    }
    // After clearing there is nothing left to place, only the result to look at.
    function setComplete(value) {
      el("auto-mode").hidden = el("piece-hint").hidden = value;
      el("show-result").hidden = !value;
    }
    const autoText = '自動をONにしました。<br>トレイをタップすると、ピースがはまります。<br><em>長押し</em>すると、続けてはまります。'
      + '<br>（1ピースごとに +30秒）';
    function turnAutoOn() {
      setAuto(true);
      sound.speak("自動モードを オンにしました。");
      openPanel("auto-panel", `<p>${autoText}</p><div class="play-buttons">
        <button type="button" class="primary" id="auto-ok">OK</button></div>`, "自動モード");
      click("auto-ok", closePanel);
    }
    click("auto-mode", () => auto ? setAuto(false) : turnAutoOn());
    let penaltyShown = 0;
    function placeAutomatically(index, count) {
      if (placed.has(index)) return;
      const from = buttons[index].querySelector("svg")?.getBoundingClientRect();
      autoUsed = true;
      elapsed += autoPenaltyMs;
      const now = performance.now();
      if (now - penaltyShown > 220) {
        penaltyShown = now;
        const note = document.createElement("i");
        note.className = "time-penalty";
        note.textContent = "+30秒";
        note.onanimationend = () => note.remove();
        head.append(note);
      }
      if (from) fly(index, from);
      place(index, count);
      renderTime();
    }
    function fly(index, from) {
      if (calm.matches || !from.width) return;
      const [x, y, w, h] = focusOf(pieces[index]);
      const a = toScreen(x, y), b = toScreen(x + w, y + h);
      const flying = buttons[index].querySelector("svg").cloneNode(true);
      flying.setAttribute("class", "piece-flying");
      flying.style.setProperty("--piece-color", colors[index % colors.length]);
      Object.assign(flying.style, {left: a.x + "px", top: a.y + "px", width: b.x - a.x + "px", height: b.y - a.y + "px"});
      screen.append(flying);
      const zoom = Math.min(from.width / (b.x - a.x), from.height / (b.y - a.y));
      const dx = from.left + from.width/2 - (a.x + b.x)/2, dy = from.top + from.height/2 - (a.y + b.y)/2;
      flying.animate([{transform: `translate(${dx}px,${dy}px) scale(${zoom})`}, {transform: "none"}],
        {duration: 110, easing: "ease-out"}).onfinish = () => flying.remove();
    }
    function holdTray(drag) {
      let last = performance.now();
      const next = now => {
        if (trayPointer !== drag || !auto || drag.scrolling) return;
        const {wait} = autoSteps.find(({from}) => drag.count >= from);
        if (now - last >= wait) {
          const rect = tray.getBoundingClientRect(), x = drag.toX, y = drag.toY;
          if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
            last = now;
            // The tray closes up, so the next piece slides under the finger.
            const button = document.elementFromPoint(x, y)?.closest("button[data-piece]") || firstLeft();
            if (button) placeAutomatically(Number(button.dataset.piece), ++drag.count);
          }
        }
        if (placed.size < pieces.length) requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    }

    // ---- Clearing
    function finish() {
      stopTime();
      saveNow();
      game.dataset.state = "complete";
      setAuto(false);
      setComplete(true);
      cancelDrag();
      fitMap();
      sound.stopBgm(.15);
      sound.clear();
      setTimeout(() => { if (!signal.aborted) sound.speak("完成しました！", 1.05); }, 550);
      say("完成！ " + pieces.length + "ピースの地図がそろいました。");
      track("_complete");
      confetti();
      setTimeout(() => { if (!signal.aborted && placed.size === pieces.length) showClear(); }, calm.matches ? 0 : 1500);
    }
    function confetti() {
      if (calm.matches) return;
      const party = document.createElement("div");
      party.className = "confetti";
      party.innerHTML = Array.from({length: 44}, (_, i) =>
        `<i style="left:${Math.random() * 100}%;--c:${colors[i % colors.length]};--s:${.8 + Math.random() * .7};--t:${Math.random() * .7}s;--x:${Math.random() * 120 - 60}px"></i>`).join("");
      screen.append(party);
      setTimeout(() => party.remove(), 4000);
    }
    function showClear() {
      const card = openPanel("puzzle-clear", `<p class="clear-title">クリア！🎉</p>
        <p id="clear-time"></p>
        <div class="play-buttons"><button type="button" class="primary" id="again">もう一度</button>
          <button type="button" id="see-map">地図を見る</button>
          ${picker ? '<button type="button" id="clear-next">ほかのパズルを選ぶ</button>' : ""}</div>`, "クリア");
      el("clear-time").textContent = "タイム " + clockText(elapsed) + (autoUsed ? "（自動モード使用）" : "");
      const promo = document.getElementById("clear-promo");
      if (promo) card.firstElementChild.append(promo.content.cloneNode(true));
      click("again", () => { closePanel(); reset(); });
      click("see-map", closePanel);
      // Take the place of the game in the history, so that going back shows this page and not the game.
      if (picker) click("clear-next", () => { close(); location.replace(picker.href); });
    }
    function reset() {
      setAuto(false);
      setComplete(false);
      cancelDrag();
      clearTimeout(saving);
      saving = 0;
      placed.clear();
      stopTime();
      elapsed = 0;
      autoUsed = false;
      panelTime = false;
      forget();
      renderTime();
      select(null);
      stopTime();
      elapsed = 0;
      spoken = null;
      shapes = drawPieces(layer, pieces, placed);
      labels.clear();
      names.replaceChildren();
      dealTray();
      renderProgress();
      fitMap();
      game.dataset.state = "playing";
      mode = "restart";
      track("_start");
      renderTime();
      sound.startBgm();
      say("ピースを地図へドラッグしよう");
    }

    click("show-result", showClear);

    // ---- The menu
    const soundButton = el("puzzle-sound");
    function renderSound() {
      soundButton.textContent = sound.settings.muted ? "🔇" : "🔊";
      soundButton.setAttribute("aria-pressed", String(!sound.settings.muted));
    }
    soundButton.onclick = () => {
      sound.set("muted", !sound.settings.muted);
      renderSound();
      sound.chime(1);
    };
    click("game-menu", () => {
      const card = openPanel("menu-panel", `<p class="play-title">メニュー</p>
        <fieldset><legend>音</legend>
          <label><input type="checkbox" data-sound="bgm"> BGM</label>
          <label><input type="checkbox" data-sound="effects"> 効果音</label>
          <label><input type="checkbox" data-sound="voice"> よみあげ</label></fieldset>
        <details><summary>遊び方</summary><p>トレイからピースを選び、同じ形の場所へドラッグします。ピースをタップしてから、地図をタップしても置けます。</p>
          <p>地図は2本指（パソコンではホイール）で拡大できます。拡大すると、小さなピースも置きやすくなります。</p>
          <p>「自動」をONにすると、タップだけでピースがはまります（1ピースごとに +30秒）。途中でやめても、次は続きから遊べます。</p></details>
        <div class="play-buttons"><button type="button" class="primary" id="menu-close">つづける</button>
          <button type="button" id="game-reset">最初からやり直す</button></div>
        <p class="credit">BGM：<a href="https://music.storyinvention.com/" target="_blank" rel="noopener">もみじばミュージック</a></p>`, "メニュー");
      for (const box of card.querySelectorAll("[data-sound]")) {
        const name = box.dataset.sound;
        box.checked = sound.settings[name] && !sound.settings.muted;
        box.onchange = () => {
          // Choosing a sound while everything is muted brings back that sound only.
          if (sound.settings.muted) {
            for (const other of card.querySelectorAll("[data-sound]")) sound.set(other.dataset.sound, other.checked);
            sound.set("muted", false);
          } else sound.set(name, box.checked);
          renderSound();
          if (name === "effects") sound.chime(1);
          if (name === "voice") sound.speak("よみあげを オンにしました。");
        };
      }
      click("menu-close", closePanel);
      click("game-reset", () => {
        if (!placed.size) { closePanel(); reset(); return; }
        const time = panelTime;
        openPanel("reset-panel", `<p>このコースを最初から遊びますか？</p><div class="play-buttons">
          <button type="button" class="primary" id="reset-no">つづける</button>
          <button type="button" id="reset-yes">最初から遊ぶ</button></div>`, "やり直しの確認");
        panelTime = time;
        click("reset-no", closePanel);
        click("reset-yes", () => { closePanel(); reset(); });
      });
    });

    // ---- Fingers and the mouse on the map
    // A tap places the selected shape, one finger pans and two fingers zoom.
    function placeAt(clientX, clientY, touch) {
      if (selected === null) return;
      if (tapFits(selected, clientX, clientY, touch)) place(selected);
      else say("もう少し！ " + pieces[selected].name + "と同じ形を探しましょう。");
    }
    function boardFingers() {
      const [a, b = a] = boardPointers.values();
      return {x: (a.x+b.x)/2, y: (a.y+b.y)/2, spread: a === b ? 1 : Math.max(20, Math.hypot(a.x-b.x, a.y-b.y))};
    }
    // Start again from the current view whenever a finger is added or lifted.
    function beginBoardGesture() {
      if (!boardPointers.size) { boardGesture = null; return; }
      const rect = board.getBoundingClientRect();
      boardGesture = {...boardFingers(), camera: {...camera}, left: rect.left, top: rect.top,
        moved: boardPointers.size > 1 || Boolean(boardGesture?.moved)};
    }
    board.onpointerdown = event => {
      if (event.isPrimary) { boardPointers.clear(); boardGesture = null; }  // a new first finger
      if (boardPointers.size > 1 || trayPointer || event.button !== 0) return;
      boardPointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
      board.setPointerCapture(event.pointerId);
      beginBoardGesture();
    };
    board.onpointermove = event => {
      if (!boardPointers.has(event.pointerId)) return;
      boardPointers.set(event.pointerId, {x: event.clientX, y: event.clientY});
      const from = boardGesture, to = boardFingers();
      if (!from.moved && Math.hypot(to.x-from.x, to.y-from.y) < 5) return;
      from.moved = true;
      const scale = Math.min(fit.scale * 65536, Math.max(fit.scale, from.camera.scale * to.spread / from.spread));
      const ratio = scale / from.camera.scale;
      // The place between the fingers stays between them.
      camera = {scale, x: to.x - from.left - (from.x - from.left - from.camera.x) * ratio,
        y: to.y - from.top - (from.y - from.top - from.camera.y) * ratio};
      assisted = false;
      drawView();
    };
    board.onpointerup = event => {
      if (!boardPointers.delete(event.pointerId)) return;
      const tap = !boardGesture.moved;
      beginBoardGesture();
      if (tap) placeAt(event.clientX, event.clientY, event.pointerType !== "mouse");
    };
    board.onpointercancel = board.onlostpointercapture = event => {
      if (boardPointers.delete(event.pointerId)) beginBoardGesture();
    };

    // ---- The keyboard
    function chooseSlot(step) {
      if (selected === null) return;
      let index = keyboardTarget ?? -1;
      clearKeyboard();
      do { index = (index + step + pieces.length) % pieces.length; } while (placed.has(index));
      keyboardTarget = index;
      shapes[index].classList.add("keyboard-target");
      say(pieces[selected].name + "の置き場所：" + pieces[index].name + "。Enterで決定");
      const [x, y, w, h] = focusOf(pieces[index]), s = camera.scale;
      const left = x*s + camera.x, top = y*s + camera.y;
      if (left < 0 || top < 0 || left + w*s > size[0] || top + h*s > size[1]) {
        const scale = Math.min(s, size[0] / w / 2, size[1] / h / 2);
        camera = {scale, x: size[0]/2 - (x + w/2)*scale, y: size[1]/2 - (y + h/2)*scale};
        drawView();
      }
    }
    // A pointer is handled below. This is the keyboard and assistive technology.
    tray.onclick = event => {
      const button = event.target.closest("button[data-piece]");
      if (!button || event.detail) return;
      const index = Number(button.dataset.piece);
      if (auto) {
        placeAutomatically(index, 1);
        firstLeft()?.focus();
        return;
      }
      tapPiece(index);
      if (button !== document.activeElement) return;
      chooseSlot(1);
      board.focus();
    };
    board.onkeydown = event => {
      if (selected !== null && ["ArrowLeft", "ArrowRight", "Enter", " ", "Escape"].includes(event.key)) {
        event.preventDefault();
        if (event.key === "Escape") {
          clearKeyboard();
          buttons[selected].focus();
        } else if (event.key.startsWith("Arrow")) {
          chooseSlot(event.key === "ArrowLeft" ? -1 : 1);
        } else if (keyboardTarget === null) {
          chooseSlot(1);
        } else if (keyboardTarget === selected) {
          place(selected);
          firstLeft()?.focus();
        } else {
          say("もう少し！ 左右キーで別の場所を選んでください。");
        }
        return;
      }
      const pan = {ArrowLeft: ["x", 0, 1], ArrowRight: ["x", 0, -1], ArrowUp: ["y", 1, 1], ArrowDown: ["y", 1, -1]}[event.key];
      if (!pan) return;
      event.preventDefault();
      camera[pan[0]] += pan[2] * size[pan[1]] * .15;
      drawView();
    };
    on(document, "keydown", event => {
      if (event.key === "Escape" && panel && panel.id !== "puzzle-clear") closePanel();
    });

    // ---- Dragging a piece out of the tray
    // How far from its place a piece still snaps in. As in the app this is a distance on the
    // map, so zooming in makes it easier: a share of the way to the nearest neighbour, with a
    // minimum for crowded courses. The web zooms in much further than the app, so the cap
    // stops a piece from snapping in from well beyond the slots around it.
    const centers = pieces.map(piece => {
      const [x, y, w, h] = focusOf(piece);
      return [x + w/2, y + h/2];
    });
    const neighbors = centers.map(([x, y], i) => {
      let nearest = Infinity;
      centers.forEach(([a, b], j) => { if (i !== j) nearest = Math.min(nearest, (a-x)**2 + (b-y)**2); });
      return Math.sqrt(nearest);
    });
    const typicalNeighbor = [...neighbors].sort((a, b) => a - b)[pieces.length >> 1];
    function snapDistance(index, touch) {
      const [, , w, h] = focusOf(pieces[index]), scale = camera.scale;
      const minimum = Math.min(32 * Math.sqrt(20 / pieces.length) / fit.scale, typicalNeighbor * 1.5);
      const near = pieces.length > 1 ? Math.max(neighbors[index] * .35, minimum) * scale : 0;
      return Math.max(near, touch ? 12 : 4, Math.min(26, Math.min(w, h) * scale * .32));
    }
    // The web has no ranking, so it forgives more than the app: up to half as far again, and more
    // for a large piece. Only while the right slot is the nearest empty one of about its size or
    // larger; widening the distance alone lets twice as many wrong neighbours through.
    const extents = pieces.map(piece => { const [, , w, h] = focusOf(piece); return Math.sqrt(w * h); });
    function nearestSlot(index, dx, dy, touch) {
      const scale = camera.scale, off = Math.hypot(dx, dy);
      const reach = Math.min(72, Math.max(snapDistance(index, touch) * 1.5, extents[index] * scale * .35));
      if (off > Math.max(reach, touch ? 20 : 12)) return false;
      const x = centers[index][0] + dx / scale, y = centers[index][1] + dy / scale;
      return !centers.some(([a, b], i) => i !== index && !placed.has(i) && extents[i] >= extents[index] * .5
        && Math.hypot(a - x, b - y) * scale <= off);
    }
    // A tap may also land just outside the shape, but not on another empty slot.
    function tapFits(index, clientX, clientY, touch) {
      const inside = (i, x, y) => shapes[i].isPointInFill(toMap(x, y));
      if (inside(index, clientX, clientY)) return true;
      const at = toScreen(...centers[index]);
      if (nearestSlot(index, clientX - at.x, clientY - at.y, touch)) return true;
      const around = Array.from({length: 24}, (_, i) => {
        const angle = i * Math.PI / 6, reach = (touch ? 14 : 6) * (i < 12 ? .5 : 1);
        return [clientX + Math.cos(angle) * reach, clientY + Math.sin(angle) * reach];
      });
      return around.some(([x, y]) => inside(index, x, y))
        && !pieces.some((_, i) => i !== index && !placed.has(i) && inside(i, clientX, clientY));
    }
    function anchorAt(thumbnail, piece, event) {
      const [x, y, w, h] = focusOf(piece);
      if (thumbnail && !event.touch) {
        const point = new DOMPoint(event.x, event.y).matrixTransform(thumbnail.getScreenCTM().inverse());
        if (point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h) return point;
      }
      return new DOMPoint(x + w / 2, y + h / 2);
    }
    function beginDrag(drag) {
      select(drag.index);
      const piece = pieces[drag.index];
      const holder = document.createElement("div");
      holder.className = "piece-drag-layer";
      holder.setAttribute("aria-hidden", "true");
      const ghost = document.createElementNS(svgNS, "svg");
      ghost.id = "piece-ghost";
      ghost.dataset.piece = drag.index;
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", piece.d);
      path.setAttribute("fill", colors[drag.index % colors.length]);
      path.setAttribute("fill-rule", "evenodd");
      path.setAttribute("vector-effect", "non-scaling-stroke");
      ghost.append(path);
      holder.append(ghost);
      screen.append(holder);
      Object.assign(drag, {holder, ghost});
      drag.button.classList.add("held");
      sound.pick();
      if (drag.touch && sound.settings.effects && !sound.settings.muted) navigator.vibrate?.(30);
      moveGhost(drag);
    }
    function moveGhost(drag) {
      const [x, y, w, h] = pieces[drag.index].box;
      const scale = camera.scale;
      // Translate all islands by the same amount as the grabbed point. Crop the
      // SVG viewport to the visible screen at high zoom, never its map scale.
      const originX = drag.toX - (drag.anchor.x - x) * scale;
      const originY = drag.toY - drag.lift - (drag.anchor.y - y) * scale;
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
      clearTimeout(drag.hold);
      drag.holder?.remove();
      screen.classList.remove("carrying");
      drag.button?.classList.remove("held");
      if (tray.hasPointerCapture(drag.id)) tray.releasePointerCapture(drag.id);
    }
    // While a piece rests near the edge of an enlarged map, the map moves on. As in the app.
    function scrollEdges(drag) {
      let last = performance.now(), waited = 0, armed = false;
      const step = now => {
        if (trayPointer !== drag) return;
        const seconds = Math.min(.05, (now - last) / 1000), rect = board.getBoundingClientRect();
        last = now;
        const zone = Math.min(rect.width, rect.height) * .07, x = drag.toX, y = drag.toY - drag.lift;
        // The finger, not the piece above it, reaches the lower edge.
        const depth = Math.min(1, Math.max(0, 1 - Math.min(x - rect.left, rect.right - x, y - rect.top, rect.bottom - drag.toY) / zone));
        if (!depth) armed = true;
        waited = depth && armed && camera.scale > fit.scale * 1.02 ? waited + seconds : 0;
        if (waited > .2) {
          const dx = x - rect.left - rect.width/2, dy = drag.toY - rect.top - rect.height/2, length = Math.hypot(dx, dy) || 1;
          camera.x -= dx / length * depth * 480 * seconds;
          camera.y -= dy / length * depth * 480 * seconds;
          drawView();
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    // Fingers scroll the tray from here, not through the browser. Safari on an iPhone
    // otherwise takes a diagonal drag for scrolling and drops the piece just picked up.
    function stopTrayGlide() {
      cancelAnimationFrame(trayGlide);
    }
    function scrollTray(drag, time) {
      const to = drag.scrollFrom + (wide.matches ? drag.y - drag.toY : drag.x - drag.toX), passed = time - drag.time;
      if (passed > 0) drag.speed = (drag.speed + (to - drag.scrollTo) / passed) / 2;
      drag.scrollTo = to;
      drag.time = time;
      tray[scrollSide()] = to;
    }
    function glideTray(speed) {
      const side = scrollSide();
      let last = performance.now(), at = tray[side];
      const step = now => {
        // Stop at either end, or when anything else scrolls the tray.
        if (signal.aborted || Math.abs(speed) < .02 || Math.abs(tray[side] - at) > 1) return;
        const passed = Math.min(50, Math.max(0, now - last));
        last = now;
        at += speed * passed;
        speed *= .94 ** (passed * .06);
        tray[side] = at;
        trayGlide = requestAnimationFrame(step);
      };
      trayGlide = requestAnimationFrame(step);
    }
    function fits(drag) {
      const x = drag.toX, y = drag.toY - drag.lift, rect = board.getBoundingClientRect();
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return false;
      const target = drag.anchor.matrixTransform(layer.getScreenCTM());
      const dx = x - target.x, dy = y - target.y;
      return Math.hypot(dx, dy) <= snapDistance(drag.index, drag.touch) || nearestSlot(drag.index, dx, dy, drag.touch);
    }
    tray.onpointerdown = event => {
      const button = event.target.closest("button[data-piece]");
      const touch = event.pointerType !== "mouse";
      if ((!button && !touch) || event.button !== 0 || !event.isPrimary || trayPointer || boardPointers.size) return;
      stopTrayGlide();
      const drag = trayPointer = {button, touch, id: event.pointerId, moved: false, count: 0,
        x: event.clientX, y: event.clientY, toX: event.clientX, toY: event.clientY,
        lift: event.pointerType === "touch" ? fingerLift : 0,
        scrollFrom: tray[scrollSide()], scrollTo: tray[scrollSide()], speed: 0, time: event.timeStamp};
      // The tray, not the piece: a placed piece disappears from under the finger.
      tray.setPointerCapture(event.pointerId);
      if (!button) return;
      drag.index = Number(button.dataset.piece);
      if (auto) { holdTray(drag); return; }
      drag.anchor = anchorAt(button.querySelector("svg"), pieces[drag.index], {touch, x: event.clientX, y: event.clientY});
      // After a short hold the piece follows the finger in every direction.
      if (touch) drag.hold = setTimeout(() => beginDrag(drag), holdMs);
    };
    tray.onpointermove = event => {
      const drag = trayPointer;
      if (drag?.id !== event.pointerId) return;
      drag.toX = event.clientX;
      drag.toY = event.clientY;
      if (drag.count) return;  // the automatic mode is placing pieces
      if (!drag.moved) {
        const dx = Math.abs(drag.toX - drag.x), dy = Math.abs(drag.toY - drag.y);
        if (drag.touch ? Math.hypot(dx, dy) < 8 : Math.max(dx, dy) < 3) return;
        if (auto && !drag.touch) return;
        clearTimeout(drag.hold);
        drag.moved = true;
        // A swipe along the tray scrolls it, unless the piece is already held.
        const [along, across] = wide.matches ? [dy, dx] : [dx, dy];
        drag.scrolling = drag.touch && !drag.ghost && (auto || !drag.button || along >= across * 1.5);
        if (!drag.scrolling) {
          if (!drag.ghost) beginDrag(drag);
          // The map also covers the tray while a finger carries a piece over it.
          if (drag.touch) screen.classList.add("carrying");
          scrollEdges(drag);
        }
      }
      if (drag.scrolling) scrollTray(drag, event.timeStamp);
      else moveGhost(drag);
    };
    tray.onpointerup = event => {
      const drag = trayPointer;
      if (drag?.id !== event.pointerId) return;
      drag.toX = event.clientX;
      drag.toY = event.clientY;
      const fit = drag.ghost && drag.moved && fits(drag);
      cancelDrag();
      if (drag.count) return;
      if (drag.scrolling) {
        // Resting before lifting the finger stops the tray where it is.
        if (event.timeStamp - drag.time < 80) glideTray(drag.speed);
      } else if (fit) {
        if (drag.touch && sound.settings.effects && !sound.settings.muted) navigator.vibrate?.(50);
        place(drag.index);
      } else if (drag.moved) say(pieces[drag.index].name + "をもう一度ドラッグしてみましょう。");
      else if (drag.button) auto ? placeAutomatically(drag.index, 1) : tapPiece(drag.index);
    };
    tray.onpointercancel = tray.onlostpointercapture = event => {
      if (trayPointer?.id === event.pointerId) cancelDrag();
    };
    on(tray, "wheel", event => {
      // An ordinary mouse wheel moves the horizontal tray as well.
      if (wide.matches || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      tray.scrollLeft += event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY;
    }, {passive: false});
    on(screen, "contextmenu", event => event.preventDefault());
    on(window, "blur", cancelDrag);
    // Safari would start its own gestures here: back at the left edge, zoom on a double tap.
    for (const part of [board, tray]) {
      on(part, "touchstart", event => { if (event.cancelable) event.preventDefault(); }, {passive: false});
    }

    // ---- Leaving. The browser's back button closes the game, not the page.
    function close() {
      if (signal.aborted) return;
      cancelDrag();
      stopTrayGlide();
      stopTime();
      saveNow();
      closing.abort();
      clearTimeout(statusTimer);
      sound.stopBgm();
      sound.quiet();
      visible.disconnect();
      resized.disconnect();
      screen.remove();
      outside.forEach(element => { element.inert = false; });
      document.documentElement.classList.remove("puzzle-open");
      if (viewport) viewport.content = viewportContent;
      game.dataset.state = "idle";
      showEntry({pieces, box});
      start.focus({preventScroll: true});
    }
    function leave() {
      if (history.state?.puzzle) history.back();
      else close();
    }
    click("game-close", leave);
    on(window, "popstate", close);
    try {
      if (!history.state?.puzzle) history.pushState({puzzle: true}, "");
    } catch { /* The button in the game still works. */ }

    // Keep the same place in the middle when the window or the phone turns.
    const resized = new ResizeObserver(() => {
      if (screen.classList.contains("carrying")) return;
      const [width, height] = [board.clientWidth, board.clientHeight];
      if (!width || !height || (width === size[0] && height === size[1])) return;
      const zoom = camera.scale / fit.scale;
      const x = (size[0]/2 - camera.x) / camera.scale, y = (size[1]/2 - camera.y) / camera.scale;
      measure();
      camera = zoom > 1.0001 ? {scale: fit.scale * zoom, x: size[0]/2 - x * fit.scale * zoom,
        y: size[1]/2 - y * fit.scale * zoom} : {...fit};
      drawView();
    });

    measure();
    fitMap();
    resized.observe(board);
    dealTray();
    placed.forEach(addLabel);
    renderSound();
    renderProgress();
    renderTime();
    game.dataset.state = "playing";
    sound.startBgm();
    track("_start");
    board.focus({preventScroll: true});
    say("ピースを地図へドラッグしよう");
    if (!placed.size && pieces.length >= manyPieces) {
      openPanel("many-panel", `<p>このパズルは ${pieces.length.toLocaleString()} ピース。むずかしいよ！</p>
        <p>「自動モード」を使うと、タップだけで完成できます。<br>（1ピースごとに +30秒）</p><div class="play-buttons">
        <button type="button" class="primary" id="many-manual">このまま始める</button>
        <button type="button" id="many-auto">自動ONで始める</button></div>`, "むずかしいパズル");
      click("many-manual", () => { closePanel(); sound.speak("スタート！", 1.2); });
      click("many-auto", turnAutoOn);
    } else sound.speak("スタート！", 1.2);
  }
})();
