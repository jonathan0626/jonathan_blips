'use strict';

const el = id => document.getElementById(id);
const chart = el('chart');
const panel = el('panel');
const colors = new Map([
  ['restaurant', '#ffc477'], ['pickaxe', '#94ccff'], ['island', '#66e6d3'],
  ['mount', '#c9b2ff'], ['bear', '#c9b2ff'], ['horse', '#c9b2ff'], ['pin', '#94ccff']
]);
const bearings = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
let view;

async function post(route, data) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch('https://' + GetParentResourceName() + '/' + route, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data), signal: controller.signal
    });
    const result = await response.json();
    if (!response.ok || !result?.ok) throw new Error(route);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

function formatDistance(metres) {
  return metres < 1000 ? Math.round(metres) + ' m' : (metres / 1000).toFixed(1) + ' km';
}

function locate(player, place) {
  const east = place.x - player.x;
  const north = place.y - player.y;
  const metres = Math.hypot(east, north);
  const direction = Math.round(Math.atan2(east, north) * 4 / Math.PI);
  return {metres, bearing: metres < 1 ? '目前位置' : bearings[(direction + 8) % 8] + '方'};
}

// Use one scale for both axes. Categories never change the spatial reference.
function project(player, places) {
  const xs = [player.x, ...places.map(p => p.x)];
  const ys = [player.y, ...places.map(p => p.y)];
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const factor = 100 / Math.max(xMax - xMin, yMax - yMin, 1);
  return point => ({
    left: 50 + (point.x - (xMin + xMax) / 2) * factor,
    top: 50 - (point.y - (yMin + yMax) / 2) * factor
  });
}

function position(element, point) {
  element.style.left = point.left + '%';
  element.style.top = point.top + '%';
}

// Shift only the icon artwork. The route and waypoint use the real location.
function separate(points, origin, span) {
  const anchors = [origin, ...points].map(p => ({
    x: p.left * span / 100, y: p.top * span / 100
  }));
  const placed = anchors.map(p => ({...p}));
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (let i = 1; i < placed.length; i++) {
      const a = placed[i];
      for (let j = 0; j < i; j++) {
        const b = placed[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const min = j === 0 ? 36 : 44;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
        const gap = Math.hypot(dx, dy);
        if (gap >= min - 0.1) continue;
        const angle = gap ? Math.atan2(dy, dx) : i * 2.4;
        const move = (min - gap) / (j === 0 ? 1 : 2);
        a.x += Math.cos(angle) * move;
        a.y += Math.sin(angle) * move;
        if (j) {
          b.x -= Math.cos(angle) * move;
          b.y -= Math.sin(angle) * move;
        }
        changed = true;
      }
    }
    if (!changed) break;
  }
  return placed.slice(1).map((p, i) => ({
    x: Math.min(span + 13, Math.max(-13, p.x)) - anchors[i + 1].x,
    y: Math.min(span + 13, Math.max(-13, p.y)) - anchors[i + 1].y
  }));
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#' + (colors.has(name) ? name : 'pin'));
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

function node(tag, css, text) {
  const element = document.createElement(tag);
  element.className = css;
  if (text) element.textContent = text;
  return element;
}

function press(button, active) {
  button.setAttribute('aria-pressed', String(active));
}

function select(place, reveal = false) {
  if (!view || view.pending || view.closing || !view.visible.includes(place)) return;
  if (view.selected && view.selected !== place) {
    press(view.selected.row, false);
    press(view.selected.pin, false);
  }
  view.selected = place;
  press(place.row, true);
  press(place.pin, true);
  if (reveal) place.row.scrollIntoView({block:'nearest'});
  el('line').setAttribute('x2', place.point.left);
  el('line').setAttribute('y2', place.point.top);
  el('target').textContent = place.title;
  el('distance').textContent = place.bearing + ' · ' + formatDistance(place.metres);
  el('coords').textContent = 'X ' + Math.round(place.x) + '   Y ' + Math.round(place.y);
}

function filter(category) {
  if (!view || view.pending || view.closing) return;
  view.category = category;
  const visible = view.entries.filter(p => !category || p.category === category);
  for (const [key, button] of view.filters) press(button, key === category);
  el('places').replaceChildren(...visible.map(p => p.row));
  el('places').scrollTop = 0;
  el('count').textContent = visible.length + ' 處地標';
  view.visible = visible;
  layoutPins();
  select(visible.includes(view.selected) ? view.selected : visible[0], true);
}

function layoutPins() {
  const {visible} = view;
  const pins = el('pins');
  pins.replaceChildren();
  const span = el('plot').clientWidth;
  if (span) {
    // Skip the pairwise layout on large custom catalogues.
    const shifts = visible.length <= 100 ? separate(visible.map(p => p.point), view.origin, span) : [];
    for (const [i, place] of visible.entries()) {
      const {x,y} = shifts[i] || {x:0, y:0};
      place.pin.style.marginLeft = x + 'px';
      place.pin.style.marginTop = y + 'px';
      const length = Math.hypot(x,y);
      if (length < 18) continue;
      const leader = node('span', 'leader');
      position(leader, place.point);
      leader.style.width = length + 'px';
      leader.style.transform = 'rotate(' + Math.atan2(y,x) + 'rad)';
      pins.append(leader);
    }
    pins.append(...visible.map(p => p.pin));
  }
}

function entry(place) {
  const row = node('button', 'place');
  const badge = node('span', 'icon');
  const pin = node('button', 'marker');
  const range = node('span', 'range');
  const tone = colors.get(place.icon) ?? colors.get('pin');
  badge.style.setProperty('--tone', tone);
  badge.style.setProperty('--wash', tone + '19');
  badge.append(icon(place.icon));
  row.append(badge, node('span', 'name', place.title), range);
  pin.style.setProperty('--tone', tone);
  pin.setAttribute('aria-label', place.title);
  pin.title = place.title;
  pin.append(icon(place.icon));
  press(row, false);
  press(pin, false);
  const item = {...place, row, pin, range};
  row.addEventListener('click', () => select(item));
  pin.addEventListener('click', () => select(item, true));
  return item;
}

function resize() {
  if (view) {
    chart.style.setProperty('--span', Math.max(0, chart.clientHeight - 122) + 'px');
    if (view.visible) layoutPins();
  }
}

function validPosition(player) {
  return Number.isFinite(player?.x) && Number.isFinite(player.y);
}

// Reuse buttons and their original config indices when the order changes.
function updatePosition(player) {
  const focus = document.activeElement;
  const projectPoint = project(player, view.entries);
  const origin = projectPoint(player);
  view.origin = origin;
  position(el('player'), origin);
  position(el('rings'), origin);
  el('line').setAttribute('x1', origin.left);
  el('line').setAttribute('y1', origin.top);
  for (const place of view.entries) {
    Object.assign(place, locate(player, place));
    place.range.textContent = formatDistance(place.metres);
    place.point = projectPoint(place);
    position(place.pin, place.point);
  }
  view.entries.sort((a,b) => a.metres - b.metres || a.index - b.index);
  filter(view.category);
  if (focus && view.visible.some(p => p.row === focus || p.pin === focus)) {
    focus.focus({preventScroll:true});
  }
}

function show(data) {
  const {id, player, items} = data;
  if (!Number.isSafeInteger(id) || !validPosition(player) ||
      !Array.isArray(items) || !items.length || !items.every(item => item &&
        Number.isSafeInteger(item.index) && typeof item.category === 'string' && item.category &&
        typeof item.title === 'string' && validPosition(item))) return;
  const filters = new Map();
  for (const category of new Set(['', ...items.map(p => p.category)])) {
    const button = node('button', '', category || '全部');
    button.addEventListener('click', () => {
      if (view?.filters === filters) filter(category);
    });
    filters.set(category, button);
  }
  view = {
    id, entries:items.map(entry), filters, category:'',
    pending:false, closing:false, refreshing:false
  };
  el('filters').replaceChildren(...filters.values());
  el('filters').scrollLeft = 0;
  el('refresh').disabled = el('go').disabled = false;
  panel.hidden = false;
  resize();
  updatePosition(player);
  post('rendered', {id}).catch(() => {});
}

async function refresh() {
  if (!view || view.closing || view.pending || view.refreshing) return;
  const session = view;
  session.refreshing = el('refresh').disabled = true;
  try {
    const {player} = await post('position', {id: session.id});
    if (session !== view || session.closing || session.pending) return;
    if (!validPosition(player)) throw new Error('Invalid position');
    updatePosition(player);
  } catch {
    if (session === view && !session.closing && !session.pending) {
      el('distance').textContent = '更新失敗，請再試一次。';
    }
  } finally {
    if (session === view) session.refreshing = el('refresh').disabled = false;
  }
}

function hide(id) {
  if (view?.id !== id) return;
  view = undefined;
  panel.hidden = true;
}

async function request(action) {
  if (!view || view.closing || (action === 'waypoint' && view.pending)) return;
  const session = view;
  const data = {id:session.id};
  if (action === 'waypoint') {
    session.pending = true;
    data.index = session.selected.index;
    el('go').disabled = true;
  } else session.closing = true;
  try {
    await post(action, data);
    hide(session.id);
  } catch {
    if (session !== view) return;
    if (action === 'waypoint') session.pending = false;
    else session.closing = false;
    el('go').disabled = session.pending || session.closing;
    if (session.closing) return;
    el('distance').textContent = '操作失敗，請再試一次。';
  }
}

el('refresh').addEventListener('click', refresh);
el('exit').addEventListener('click', () => request('close'));
el('go').addEventListener('click', () => request('waypoint'));
document.addEventListener('keydown', e => {
  if (!view || e.repeat || e.isComposing) return;
  if (e.key === 'Escape') return request('close');
  if (view.closing || view.pending) return;
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'r' || e.key === 'R') return refresh();
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const options = view.visible;
  const offset = e.key === 'ArrowDown' ? 1 : -1;
  const index = (options.indexOf(view.selected) + offset + options.length) % options.length;
  select(options[index], true);
  options[index].row.focus();
});
window.addEventListener('resize', resize);
window.addEventListener('message', ({data}) => {
  if (data?.action === 'show') show(data);
  if (data?.action === 'close') hide(data.id);
});

function ready(retries = 3) {
  // Lua reopens the directory on ready. A late retry must not reset a live route.
  if (view) return;
  post('ready', {}).catch(() => {
    if (retries) setTimeout(() => ready(retries - 1), 500);
  });
}
if (typeof GetParentResourceName === 'function') ready();
