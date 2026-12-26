const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const asset = name => readFileSync(join(__dirname, '../html', name), 'utf8');
const places = [
  {index:7, title:'碼頭', category:'港口', icon:'pin', x:3000, y:0},
  {index:3, title:'餐廳', category:'協會', icon:'restaurant', x:0, y:60},
  {index:12, title:'商店', category:'協會', icon:'pin', x:-80, y:0}
];

function element() {
  const target = new EventTarget();
  return Object.assign(target, {
    style: {setProperty(name, value) { this[name] = value; }},
    children: [], clientWidth:260, clientHeight:380,
    emit(type, fields) { this.dispatchEvent(Object.assign(new Event(type), fields)); },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(name, value) { this[name] = value; },
    focus() {}, scrollIntoView() {}, click() { this.emit('click'); }
  });
}

function ui(onPost = () => true) {
  const timers = new Set();
  const calls = [], nodes = {}, window = element(), document = element();
  for (const [tag,id] of asset('index.html').matchAll(/<[^>]*?\bid="([^"]+)"[^>]*>/g)) {
    nodes[id] = Object.assign(element(), {hidden: /\bhidden\b/.test(tag)});
  }
  document.getElementById = id => nodes[id];
  document.createElement = document.createElementNS = element;
  runInNewContext(asset('app.js'), {
    document, window, AbortController,
    setTimeout(fn, ms) {
      const timer = {fn, ms};
      timers.add(timer);
      return timer;
    },
    clearTimeout(timer) { timers.delete(timer); },
    GetParentResourceName: () => 'my_places',
    async fetch(url, options) {
      assert.equal(options.method, 'POST');
      const route = url.replace('https://my_places/','');
      calls.push([route, JSON.parse(options.body)]);
      const result = await onPost(route, options.signal);
      return {ok:true, json:async () => typeof result === 'boolean' ? {ok:result} : result};
    }
  });
  const send = data => window.emit('message',{data});
  const show = (items = places, id = 10) => send({action:'show', id, items, player:{x:0,y:0}});
  const key = key => document.emit('keydown',{key});
  return {calls, nodes, send, show, key, window, timers};
}

test('waits for a complete snapshot before acknowledging focus', () => {
  const {nodes,calls,show,send} = ui();
  send(null);
  show([]);
  show([{...places[0], x:NaN}]);
  assert.deepEqual(calls,[['ready',{}]]);
  assert.ok(nodes.panel.hidden);
  show();
  assert.equal(nodes.panel.hidden,false);
  assert.deepEqual(calls.at(-1),['rendered',{id:10}]);
  assert.equal(nodes.target.textContent,'餐廳');
  assert.equal(nodes.distance.textContent,'北方 · 60 m');
});

test('filters preserve the original index and never send coordinates', () => {
  const {nodes,calls,show} = ui();
  show();
  nodes.filters.children[1].click();
  assert.equal(nodes.places.children.length,1);
  assert.equal(nodes.distance.textContent,'東方 · 3.0 km');
  nodes.go.click();
  nodes.go.click();
  assert.deepEqual(calls.slice(2),[['waypoint',{id:10,index:7}]]);
});

test('a delayed startup retry cannot reset an active directory', async () => {
  const {nodes, show, calls, timers} = ui(route => route !== 'ready');
  await new Promise(setImmediate);
  const [retry] = timers;
  show();
  nodes.filters.children[1].click();
  retry.fn();
  nodes.go.click();
  assert.deepEqual(calls, [['ready',{}], ['rendered',{id:10}], ['waypoint',{id:10,index:7}]]);
});

test('detached rows, pins and old filters cannot redirect a new waypoint', () => {
  const {nodes, show, calls} = ui();
  show();
  const pin = nodes.pins.children.find(n => n.title === '商店');
  const oldCategory = nodes.filters.children[1];
  const row = nodes.places.children[0];
  oldCategory.click();
  row.click();
  assert.equal(nodes.target.textContent, '碼頭');
  show([places[1]], 11);
  pin.click();
  oldCategory.click();
  nodes.go.click();
  assert.deepEqual(calls.at(-1), ['waypoint',{id:11,index:3}]);
});

test('pin and list selections share a destination, Escape leaves GPS alone', () => {
  const {nodes,calls,show,key,send} = ui();
  show();
  nodes.pins.children.find(n=>n.title==='商店').click();
  assert.equal(nodes.target.textContent,'商店');
  assert.equal(nodes.places.children[1]['aria-pressed'],'true');
  assert.equal(nodes.distance.textContent,'西方 · 80 m');
  key('Escape');
  key('Escape');
  send({action:'close',id:10});
  key('Escape');
  assert.ok(nodes.panel.hidden);
  assert.deepEqual(calls.slice(2),[['close',{id:10}]]);
});

test('keyboard navigation wraps within the visible category', () => {
  const {nodes,show,key} = ui();
  show();
  nodes.filters.children[2].click();
  key('ArrowUp');
  assert.equal(nodes.target.textContent,'商店');
  key('ArrowDown');
  assert.equal(nodes.target.textContent,'餐廳');
});

test('overlapping markers move visually without changing the target', () => {
  const {nodes,show,calls} = ui();
  show(places.map(p=>({...p,x:0,y:0})));
  const pins = nodes.pins.children.filter(n=>n.className==='marker');
  assert.equal(new Set(pins.map(n=>n.style.marginLeft+','+n.style.marginTop)).size,3);
  assert.equal(nodes.distance.textContent,'目前位置 · 0 m');
  pins.find(n=>n.title==='碼頭').click();
  assert.equal(nodes.line.x2,50);
  assert.equal(nodes.line.y2,50);
  nodes.go.click();
  assert.deepEqual(calls.at(-1),['waypoint',{id:10,index:7}]);
});

test('unknown icons and custom labels use safe local graphics and plain text', () => {
  const {nodes,show} = ui();
  show([{...places[0],title:'<b>camp</b>',icon:'../path'}]);
  assert.equal(nodes.target.textContent,'<b>camp</b>');
  const badge = nodes.places.children[0].children[0];
  assert.equal(badge.children[0].children[0].href,'#pin');
});

test('a failed waypoint callback can be retried', async () => {
  const {nodes,show} = ui(route=>route!=='waypoint');
  show();
  nodes.go.click();
  await new Promise(setImmediate);
  assert.equal(nodes.go.disabled,false);
  assert.match(nodes.distance.textContent,/失敗/);
});

test('an old callback cannot unlock a pending request in a new view', async () => {
  let fail;
  const {nodes,show} = ui(route=>route==='waypoint' ? new Promise(resolve=>{fail=resolve;}) : true);
  show();
  nodes.go.click();
  await new Promise(setImmediate);
  const old = fail;
  show(places,11);
  nodes.go.click();
  old(false);
  await new Promise(setImmediate);
  assert.equal(nodes.go.disabled,true);
  fail(false);
  await new Promise(setImmediate);
  assert.equal(nodes.go.disabled,false);
});

test('refresh sorts in place and preserves the category, selected pin and original GPS index', async () => {
  const {nodes, show, key, calls} = ui(route => route === 'position'
    ? {ok:true, player:{x:0, y:70}} : true);
  show();
  nodes.filters.children[2].click();
  const row = nodes.places.children[1];
  row.click();
  key('r');
  nodes.refresh.click();
  await new Promise(setImmediate);
  assert.deepEqual(calls.slice(2), [['position',{id:10}]]);
  assert.equal(nodes.places.children.length,2);
  assert.equal(nodes.places.children[1],row);
  assert.equal(row['aria-pressed'],'true');
  assert.equal(nodes.distance.textContent,'西南方 · 106 m');
  assert.equal(nodes.places.children[0].children[2].textContent,'10 m');
  assert.ok(nodes.line.y1 < nodes.line.y2);
  assert.ok(nodes.line.x1 > nodes.line.x2);
  nodes.go.click();
  assert.deepEqual(calls.at(-1),['waypoint',{id:10,index:12}]);
});

test('moving towards a different destination updates the bearing while the nearest row changes', async () => {
  const {nodes, show, key} = ui(route => route === 'position'
    ? {ok:true, player:{x:2995,y:0}} : true);
  show();
  const selected = nodes.places.children[0];
  key('R');
  await new Promise(setImmediate);
  assert.equal(nodes.places.children[0].children[1].textContent, '碼頭');
  assert.equal(nodes.places.children[1], selected);
  assert.equal(nodes.target.textContent, '餐廳');
  assert.equal(nodes.distance.textContent, '西方 · 3.0 km');
});

test('an old close and delayed refresh cannot change a new directory', async () => {
  let resolve;
  const {nodes, show, send} = ui(route => route === 'position' ? new Promise(r => {resolve=r;}) : true);
  show();
  nodes.refresh.click();
  show(places,11);
  send({action:'close', id:10});
  resolve({ok:true, player:{x:0, y:60}});
  await new Promise(setImmediate);
  assert.equal(nodes.panel.hidden,false);
  assert.equal(nodes.refresh.disabled,false);
  assert.equal(nodes.distance.textContent,'北方 · 60 m');
});

test('an invalid refresh keeps the current route and can be retried', async () => {
  const {nodes,show} = ui(() => ({ok:true, player:{x:null, y:10}}));
  show();
  const first = nodes.places.children[0];
  nodes.refresh.click();
  await new Promise(setImmediate);
  assert.equal(nodes.places.children[0], first);
  assert.equal(nodes.refresh.disabled, false);
  assert.match(nodes.distance.textContent,/更新失敗/);
});

test('a failed close cannot re-enable a waypoint that is still pending', async () => {
  let finish;
  const {show,nodes,key,calls} = ui(route => route === 'waypoint'
    ? new Promise(resolve => {finish=resolve;}) : route !== 'close');
  show();
  nodes.go.click();
  key('Escape');
  await new Promise(setImmediate);
  key('ArrowDown');
  nodes.filters.children[1].click();
  nodes.go.click();
  assert.equal(nodes.go.disabled,true);
  assert.equal(nodes.target.textContent,'餐廳');
  assert.equal(calls.filter(([action])=>action==='waypoint').length,1);
  finish(false);
  await new Promise(setImmediate);
  assert.equal(nodes.go.disabled,false);
});

test('a stalled callback expires and lets the player retry or close', async () => {
  for (const action of ['position','waypoint','close']) {
    let stall = true;
    const {nodes,show,timers,calls} = ui((route,signal) => {
      if (!stall || route !== action) return true;
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    });
    show();
    const button = nodes[{position:'refresh', waypoint:'go', close:'exit'}[action]];
    button.click();
    await new Promise(setImmediate);
    assert.equal(timers.size,1);
    const [timer] = timers;
    assert.equal(timer.ms,5000);
    timer.fn();
    await new Promise(setImmediate);
    assert.equal(timers.size,0);
    assert.equal(button.disabled || false,false);
    assert.match(nodes.distance.textContent,/失敗/);
    stall = false;
    nodes.exit.click();
    await new Promise(setImmediate);
    assert.deepEqual(calls.at(-1),['close',{id:10}]);
    assert.equal(nodes.panel.hidden,true);
  }
});
