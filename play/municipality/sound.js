// The sounds of every map puzzle on the web, matched to the app.
// Chimes use the formulas of scripts/place_chime.gd and scripts/hint_chime.gd.
window.PuzzleSound = (() => {
  "use strict";
  const folder = new URL("../audio/", document.currentScript.src);
  // [file, seconds of the original loop, app's level correction in dB]. Made by tools/build_web_audio.py.
  const tracks = [
    ["osanpo-hamster", 50.037, -2.5],
    ["kitchen-piano", 48.306, -3],
    ["skip-princess", 58.478, 0],
    ["techi-techi-seikatsu", 69.173, -2.5],
  ];
  const settingsKey = "map-puzzle:sound", trackKey = "map-puzzle:track";
  const settings = {muted: false, bgm: true, effects: true, voice: true};
  try {
    // The mute choice of the earlier player still counts.
    settings.muted = localStorage.getItem("municipal-map:muted") === "1";
    const saved = JSON.parse(localStorage.getItem(settingsKey) || "{}");
    for (const name of Object.keys(settings)) if (typeof saved[name] === "boolean") settings[name] = saved[name];
  } catch { /* Sound also works without storage. */ }

  let context = null;
  let music = null;        // {source, gain} while a track plays
  let musicWanted = false;
  let musicRequest = 0;
  let utterance = null;    // Chrome drops the voice when this is collected.
  const buffers = new Map();
  const gainOf = db => 10 ** (db / 20);

  // Browsers allow sound only from a tap or a key. Call this directly from one.
  function unlock() {
    try {
      context ||= new (window.AudioContext || window.webkitAudioContext)();
      if (context.state !== "running") context.resume().catch(() => {});
    } catch { /* Sound is optional. */ }
  }

  function synthesize(name, seconds, sample) {
    if (buffers.has(name)) return buffers.get(name);
    const rate = 22050, buffer = context.createBuffer(1, Math.floor(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.max(-1, Math.min(1, sample(i / rate)));
    buffers.set(name, buffer);
    return buffer;
  }
  const wave = (frequency, t) => Math.sin(2 * Math.PI * frequency * t);

  function start(buffer, db) {
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = gainOf(db);
    source.connect(gain).connect(context.destination);
    source.start();
    return {source, gain};
  }
  function effect(build, db) {
    if (settings.muted || !settings.effects || !context) return;
    unlock();
    try { start(build(), db); } catch { /* optional */ }
  }

  // ド レ ミ ファ ソ ラ シ ド, one step up for every piece placed.
  const scale = [0, 2, 4, 5, 7, 9, 11, 12];
  function chime(count, db = 0) {
    const step = Math.max(0, count - 1) % 8;
    effect(() => synthesize("chime" + step, .34, t => {
      const frequency = 523.25 * 2 ** (scale[step] / 12);
      const bell = (wave(frequency, t) + .35 * wave(frequency * 2.01, t)) * Math.exp(-t * 12);
      const impact = wave(145, t) * Math.exp(-t * 38);
      return (bell * .48 + impact * .3) * Math.min(1, (.34 - t) / .012);
    }), -4 + db);
  }
  function hint() {
    effect(() => synthesize("hint", .4, time => {
      let sample = 0;
      for (const [frequency, from, level] of [[1047, 0, .5], [1319, .075, .52], [1568, .15, .6]]) {
        const t = time - from;
        if (t < 0) continue;
        sample += (wave(frequency, t) + .38 * wave(frequency * 2.01, t) + .12 * wave(frequency * 3, t))
          * Math.exp(-t * 26) * level;
      }
      return sample * .42;
    }), -4);
  }
  function pick() {
    effect(() => synthesize("pick", .07, t => wave(330, t) * Math.min(1, t / .006) * Math.exp(-t * 60)), -14);
  }

  async function load(name) {
    if (!buffers.has(name)) {
      const response = await fetch(new URL(name + ".mp3", folder));
      if (!response.ok) throw new Error("Sound load failed");
      buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()));
    }
    return buffers.get(name);
  }
  function clear() {
    if (settings.muted || !settings.effects || !context) return;
    unlock();
    load("clear").then(buffer => start(buffer, -6)).catch(() => {});
  }

  function nextTrack() {
    let index = Math.floor(Math.random() * tracks.length);
    try {
      const last = localStorage.getItem(trackKey);
      if (last !== null) index = (Number(last) + 1) % tracks.length || 0;
      localStorage.setItem(trackKey, String(index));
    } catch { /* optional */ }
    return tracks[index];
  }
  async function playMusic() {
    if (!musicWanted || music || settings.muted || !settings.bgm || !context) return;
    if (navigator.connection?.saveData) return;
    const request = ++musicRequest, [name, seconds, level] = nextTrack();
    try {
      const buffer = await load(name);
      // Stopped, muted or started again while the track was loading.
      if (request !== musicRequest || !musicWanted || music || settings.muted || !settings.bgm) return;
      const db = -18 + level;
      music = start(buffer, db);
      music.gain.gain.setValueAtTime(.0001, context.currentTime);
      music.gain.gain.linearRampToValueAtTime(gainOf(db), context.currentTime + .8);
      // MP3 pads both ends with silence. Skip it so that the loop has no gap.
      const padding = buffer.duration - seconds, lead = padding > .03 ? 1105 / 44100 : 0;
      music.source.loop = true;
      music.source.loopStart = lead;
      music.source.loopEnd = Math.min(buffer.duration, lead + seconds);
    } catch { /* The puzzle also works in silence. */ }
  }
  function stopMusic(seconds = .4) {
    musicRequest++;
    if (!music) return;
    const {source, gain} = music, now = context.currentTime;
    music = null;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(.0001, now + seconds);
    source.stop(now + seconds + .05);
  }

  function speak(text, rate = 1.15) {
    const voices = window.speechSynthesis;
    if (!voices || settings.muted || !settings.voice || !text) return;
    try {
      const all = voices.getVoices(), japanese = all.filter(v => /^ja/i.test(v.lang));
      if (all.length && !japanese.length) return;  // Another language would misread it.
      if (voices.speaking || voices.pending) voices.cancel();
      utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ja-JP";
      utterance.voice = japanese.find(v => v.localService) || japanese[0] || null;
      utterance.rate = rate;
      utterance.pitch = 1.1;
      voices.speak(utterance);
    } catch { /* optional */ }
  }
  function quiet() {
    try { window.speechSynthesis?.cancel(); } catch { /* optional */ }
  }

  function set(name, value) {
    settings[name] = value;
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)); } catch { /* optional */ }
    if (settings.muted || !settings.voice) quiet();
    if (settings.muted || !settings.bgm) stopMusic(.15);
    else { unlock(); playMusic(); }
  }
  return {
    settings, set, unlock, chime, hint, pick, clear, speak, quiet,
    startBgm() { musicWanted = true; playMusic(); },
    stopBgm(seconds) { musicWanted = false; stopMusic(seconds); },
    pause() { quiet(); context?.suspend().catch(() => {}); },
    resume() { if (context && context.state !== "running") context.resume().catch(() => {}); },
    // For tests and support: what would be heard right now.
    get state() { return {context: context?.state || "none", bgm: Boolean(music)}; },
  };
})();
