// Share the Blade picker's display-only island insets and the published shapes.
// Each destination is a real HTML link, including administrative wards.
import {prefectureLayout} from '/blade/prefecture-layout.mjs';
import {drawFrames} from '/blade/map-annotations.mjs';

const base = '/play/municipality/';
const ns = 'http://www.w3.org/2000/svg';
const panel = document.querySelector('.municipal-picker');
const scope = panel.dataset.scope;
const map = panel.querySelector('#selection-map');
const caption = panel.querySelector('#map-caption');
const field = panel.querySelector('#region-search');
const list = panel.querySelector('.course-list');
const wholes = panel.querySelector('.whole-list'); // 全国・県全体・市全体. Not on the map.
const cards = Array.from(panel.querySelectorAll('.whole-list a, .course-list a'));
const byShapeName = new Map(cards.map(card => [card.dataset.mapName, card]));
const results = panel.querySelector('#picker-results');
const searchStatus = panel.querySelector('#picker-search-status');
const national = scope === '';
let displayed = [];
let compact = false;
let namesRequest;
let drawVersion = 0;
let camera;
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g,
  char => String.fromCharCode(char.charCodeAt(0) - 96)).replace(/\s/g, '');

function boundsOf(regions) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const {polygons} of regions) {
    for (const ring of polygons) for (const [x, y] of ring) {
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  const pad = Math.max(right - left, bottom - top) * .04;
  return [left - pad, top - pad, right - left + 2 * pad, bottom - top + 2 * pad];
}

function svgNode(tag, attributes, text) {
  const el = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  if (text) el.textContent = text;
  return el;
}

// Use the SVG's own coordinates so pinch and pan also work with island insets.
const controls = document.createElement('div');
controls.className = 'picker-zoom';
controls.innerHTML = `<button type="button" aria-label="選択地図を拡大">＋</button>
  <button type="button" aria-label="選択地図を縮小">−</button>
  <button type="button">全体</button>`;
const [plus, minus, fit] = controls.children;
const contacts = new Map();
let whole, view, moved = false;

function updateView(scale, centerX, centerY) {
  const [left, top, width, height] = whole;
  const factor = Math.max(1, Math.min(16, scale));
  const w = width / factor, h = height / factor;
  view = [
    Math.max(left, Math.min(left + width - w, centerX - w/2)),
    Math.max(top, Math.min(top + height - h, centerY - h/2)), w, h
  ];
  map.setAttribute('viewBox', view.join(' '));
  map.classList.toggle('magnified', factor > 1);
  plus.disabled = factor >= 16;
  minus.disabled = fit.disabled = factor === 1;
}
function resetView() {
  contacts.clear();
  whole = map.getAttribute('viewBox').split(/\s+/).map(Number);
  caption.before(controls);
  updateView(1, 0, 0);
}
function zoomBy(ratio) {
  updateView(whole[2] / view[2] * ratio, view[0] + view[2]/2, view[1] + view[3]/2);
}
plus.onclick = () => zoomBy(2);
minus.onclick = () => zoomBy(.5);
fit.onclick = () => updateView(1, 0, 0);
if (scope.length === 5) resetView(); // Ward maps ship inline.

function gesture() {
  const [a, b = a] = contacts.values();
  return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.hypot(a.x-b.x, a.y-b.y)};
}
map.addEventListener('pointerdown', event => {
  if (!whole || event.button !== 0 || contacts.size >= 2) return;
  moved = contacts.size > 0;
  contacts.set(event.pointerId, {x:event.clientX, y:event.clientY});
});
map.addEventListener('pointermove', event => {
  const last = contacts.get(event.pointerId);
  if (!last) return;
  const x = event.clientX, y = event.clientY;
  if (!moved && Math.hypot(x-last.x, y-last.y) < 6) return;
  moved = true;
  map.setPointerCapture(event.pointerId);
  const before = gesture();
  contacts.set(event.pointerId, {x, y});
  const after = gesture();
  const ratio = before.distance > 1 ? after.distance / before.distance : 1;
  const scale = Math.max(1, Math.min(16, whole[2] / view[2] * ratio));
  const inverse = map.getScreenCTM().inverse();
  const anchor = new DOMPoint(before.x, before.y).matrixTransform(inverse);
  const rect = map.getBoundingClientRect();
  const units = inverse.a * whole[2] / view[2] / scale;
  updateView(scale, anchor.x - (after.x-rect.left-rect.width/2)*units,
                    anchor.y - (after.y-rect.top-rect.height/2)*units);
});
function release(event) {
  contacts.delete(event.pointerId);
}
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
window.addEventListener('blur', () => contacts.clear());
map.addEventListener('click', event => {
  if (moved && event.detail) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);

function renderMap() {
  compact = map.clientWidth < 500;
  const layout = !national && prefectureLayout(displayed, scope, {compact});
  const items = layout?.regions ?? displayed;
  map.setAttribute('viewBox', (layout?.bounds ?? boundsOf(items)).join(' '));
  resetView();
  map.replaceChildren();
  if (layout) drawFrames(map, layout.frames);
  for (const item of items) {
    const card = byShapeName.get(item.name);
    if (!card) continue;
    const a = svgNode('a', {href: card.href, 'data-name': card.dataset.name,
      'aria-label': card.dataset.name + 'を選ぶ'});
    a.append(svgNode('title', {}, card.dataset.name));
    for (const ring of item.polygons) {
      a.append(svgNode('polygon', {points: ring.map(point => point.join(',')).join(' ')}));
    }
    map.append(a);
  }
  if (scope === '13' && layout) {
    for (const item of items.filter(item => item.frameId !== 'mainland')) {
      const [x, y] = item.namePoint;
      map.append(svgNode('text', {class: 'island-name', x, y, 'font-size': compact ? 21 : 15,
        'text-anchor': 'middle', 'aria-hidden': true}, item.name));
    }
  }
  caption.textContent = layout ? '離島は位置と縮尺を変えて枠内に表示しています。' : '';
}

async function loadMap() {
  if (scope.length === 5) return; // Ward paths are in this city's HTML.
  const url = national ? '/blade/selection-map.json' : '/blade/selection-maps/' + scope + '.json';
  const version = ++drawVersion;
  try {
    const response = await fetch(url);
    if (!response.ok) throw Error('map');
    const data = await response.json();
    if (version !== drawVersion) return;
    displayed = national ? data.prefectures : data;
    renderMap();
    if (!national) new ResizeObserver(() => {
      if (compact !== (map.clientWidth < 500)) renderMap();
    }).observe(map);
  } catch {
    caption.textContent = '地図を読み込めませんでした。地域名の一覧から選べます。';
  }
}

function clearCamera() {
  if (camera) cancelAnimationFrame(camera);
  camera = undefined;
}

// Same eased viewBox movement as the Blade picker before entering the prefecture.
panel.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!national || !displayed.length || !link || event.defaultPrevented ||
      event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const region = displayed.find(item => link.href?.baseVal === base + 'pref/' + item.code + '/' ||
    link.getAttribute('href') === base + 'pref/' + item.code + '/' ||
    link.getAttribute('href') === location.origin + base + 'pref/' + item.code + '/');
  if (!region) return;
  event.preventDefault();
  clearCamera();
  const from = map.getAttribute('viewBox').split(' ').map(Number);
  const to = boundsOf([region]);
  const start = performance.now();
  const step = now => {
    const t = Math.min(1, (now - start) / 240);
    const ease = t * t * (3 - 2 * t);
    map.setAttribute('viewBox', from.map((v, i) => v + (to[i] - v) * ease).join(' '));
    if (t < 1) camera = requestAnimationFrame(step);
    else location.assign(base + 'pref/' + region.code + '/');
  };
  camera = requestAnimationFrame(step);
});
window.addEventListener('pagehide', clearCamera);
window.addEventListener('pageshow', event => {
  if (event.persisted && displayed.length) renderMap();
});
map.addEventListener('keydown', event => {
  const anchor = event.target.closest('a');
  if (anchor && event.key === ' ') {
    event.preventDefault();
    anchor.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, view: window}));
  }
});

async function namesIndex() {
  if (!namesRequest) {
    namesRequest = fetch(base + 'picker-names.json').then(response => {
      if (!response.ok) throw Error('names');
      return response.json();
    }).catch(error => {
      namesRequest = undefined;
      throw error;
    });
  }
  return namesRequest;
}

let searchVersion = 0;
async function search() {
  const version = ++searchVersion;
  const query = normalize(field.value);
  results.replaceChildren();
  searchStatus.hidden = !query;
  results.hidden = true;
  list.hidden = wholes.hidden = false;
  if (!query || !national) {
    let count = 0;
    for (const card of cards) {
      const label = normalize(card.dataset.name + ' ' + card.dataset.reading);
      const matched = !query || label.includes(query);
      card.closest('li').hidden = !matched;
      if (matched) count++;
    }
    searchStatus.textContent = count ? count + '件' : '一致する地域はありません。';
    return;
  }

  searchStatus.textContent = '検索中…';
  list.hidden = wholes.hidden = true;
  try {
    const rows = await namesIndex();
    if (version !== searchVersion) return;
    const matched = rows.filter(([, name, reading, pref]) =>
      normalize(pref + name).includes(query) || normalize(reading).includes(query));
    if (!matched.length) {
      list.hidden = wholes.hidden = false;
      searchStatus.textContent = '0件です。町名は検索できません。市区町村名で検索するか、地図や一覧から選んでください。';
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const [code, name, reading, pref] of matched.slice(0, 100)) {
      const li = document.createElement('li');
      const anchor = document.createElement('a');
      anchor.href = code.startsWith('/') ? code : base + code + '/';
      for (const [tag, text] of [['small', pref], ['strong', name], ['small', reading]]) {
        if (!text) continue;
        const node = document.createElement(tag);
        node.textContent = text;
        anchor.append(node);
      }
      li.append(anchor);
      fragment.append(li);
    }
    results.append(fragment);
    results.hidden = false;
    searchStatus.textContent = matched.length > 100 ?
      matched.length + '件中100件を表示。地名を続けて入力してください。' : matched.length + '件';
  } catch {
    if (version !== searchVersion) return;
    list.hidden = wholes.hidden = false;
    searchStatus.textContent = '全国検索を読み込めませんでした。都道府県から選べます。';
  }
}
field.closest('label').hidden = false;
// Keep the last results while the IME is converting a name, including during a pending fetch.
let composing = false;
field.addEventListener('compositionstart', () => {
  composing = true;
  searchVersion++;
});
field.addEventListener('compositionend', () => {
  composing = false;
  search();
});
field.addEventListener('input', event => {
  if (!composing && !event.isComposing) search();
});
window.addEventListener('pageshow', () => { if (field.value) search(); });
loadMap();
