const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const cases = [];
function serial(name, fn) {
  cases.push({ name, fn });
}

const root = path.join(__dirname, '..');
const realSetTimeout = setTimeout;
const realClearTimeout = clearTimeout;
const realSetInterval = setInterval;
const realClearInterval = clearInterval;
const realSetImmediate = setImmediate;
const RealDate = Date;

const TARGET = { selector: '#go', pageX: 10, pageY: 20, tag: 'button', text: 'go' };

function makeTabs(n, windowId = 1) {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    index: i,
    windowId,
    status: 'complete',
    title: 'tab' + (i + 1),
    url: 'https://example.test/' + (i + 1)
  }));
}

function baseSettings(over = {}) {
  return {
    delaySec: 0,
    afterClickSec: 0,
    order: 'first',
    clickMode: 'element',
    coordFallback: true,
    onNotFound: 'stop',
    findTimeoutSec: 1,
    ...over
  };
}

function loadBackground({ tabs, settings, target = TARGET, targets, instant = true, notFound = [], throwOnce = [], notFoundTabs = [], onClick = null, attachError = null }) {
  const store = { settings, target, targets, run: null };
  const clicked = [];
  const clickedSteps = [];
  const removed = [];
  const windowsRemoved = [];
  const reloaded = [];
  const modes = [];
  const waits = [];
  const debug = { attached: [], detached: [], commands: [] };
  let lastSig = '';
  const intervals = new Set();
  const timeouts = new Set();
  const timerApi = createTimerApi({ instant, timeouts, intervals });

  const chrome = {
    storage: {
      local: {
        async get(keys) {
          const list = typeof keys === 'string' ? [keys] : keys;
          const out = {};
          for (const key of list) {
            out[key] = store[key] === undefined ? undefined : structuredClone(store[key]);
          }
          return out;
        },
        async set(obj) {
          if (obj.run && obj.run.running && typeof obj.run.waitMs === 'number') {
            const sig = obj.run.index + ':' + obj.run.phase + ':' + obj.run.waitMs + ':' + obj.run.nextAt;
            if (sig !== lastSig) {
              lastSig = sig;
              waits.push({ index: obj.run.index, phase: obj.run.phase, waitMs: obj.run.waitMs });
            }
          }
          Object.assign(store, obj);
        },
        async remove() {}
      }
    },
    action: {
      setBadgeBackgroundColor() {},
      setBadgeTextColor() {},
      setBadgeText() {}
    },
    alarms: {
      async create() {},
      async clear() {},
      onAlarm: { addListener() {} }
    },
    runtime: {
      onStartup: { addListener() {} },
      onMessage: { addListener() {} },
      getPlatformInfo(cb) { if (cb) cb({}); }
    },
    tabs: {
      async query(q) {
        return tabs.filter((tab) => {
          if (removed.includes(tab.id)) return false;
          if (q && q.windowId != null && tab.windowId !== q.windowId) return false;
          return true;
        }).map((tab) => ({ ...tab }));
      },
      async get(id) {
        if (removed.includes(id) || !tabs.some((tab) => tab.id === id)) {
          throw new Error('No tab with id: ' + id);
        }
        return { ...tabs.find((tab) => tab.id === id) };
      },
      async update(id) { return { ...tabs.find((tab) => tab.id === id) }; },
      async remove(id) { removed.push(id); },
      async reload(id) { reloaded.push(id); }
    },
    windows: {
      async update() {},
      async remove(id) { windowsRemoved.push(id); }
    },
    debugger: {
      async attach(t) { if (attachError) throw new Error(attachError); debug.attached.push(t.tabId); },
      async detach(t) { debug.detached.push(t.tabId); },
      async sendCommand(t, method, params) { debug.commands.push({ tabId: t.tabId, method, params }); },
      onDetach: { addListener() {} }
    },
    scripting: {
      async executeScript(details) {
        const a0 = details.args && details.args[0];
        const sel = a0 && (a0.selector || (a0.type === 'key' ? 'key:' + a0.key : undefined));
        const t = throwOnce.indexOf(sel);
        if (t >= 0) { throwOnce.splice(t, 1); throw new Error('Frame was removed'); }
        if (notFoundTabs.includes(details.target.tabId)) return [{ result: { ok: false, reason: 'missing' } }];
        if (onClick) onClick(details.target.tabId, removed);
        if (notFound.includes(sel)) return [{ result: { ok: false, reason: 'missing' } }];
        clicked.push(details.target.tabId);
        modes.push(details.args[1]);
        clickedSteps.push(details.target.tabId + ':' + sel);
        if (details.args[4]) debug.located = (debug.located || 0) + 1;
        return [{ result: { ok: true, method: 'test', x: 11, y: 22 } }];
      }
    }
  };

  const context = {
    chrome,
    console: { log() {}, info() {}, warn() {}, error() {} },
    Date, Math, Number, String, Boolean, Array, Object, Promise,
    RegExp, Error, TypeError, JSON, Symbol, parseInt, parseFloat,
    isNaN, isFinite, NaN, Infinity, undefined, structuredClone, queueMicrotask,
    ...timerApi
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'background.js'), 'utf8'), context, { filename: 'background.js' });

  return {
    context, store, clicked, clickedSteps, removed, windowsRemoved, reloaded, modes, waits, debug,
    cleanup() {
      timerApi.cleanup();
      for (const id of timeouts) realClearTimeout(id);
      for (const id of intervals) realClearInterval(id);
    }
  };
}

function createTimerApi({ instant, timeouts, intervals }) {
  if (!instant) {
    return {
      setTimeout(fn, ms, ...args) {
        const id = realSetTimeout(fn, ms, ...args);
        timeouts.add(id);
        return id;
      },
      clearTimeout(id) {
        timeouts.delete(id);
        return realClearTimeout(id);
      },
      setInterval(fn, ms, ...args) {
        const id = realSetInterval(fn, ms, ...args);
        intervals.add(id);
        return id;
      },
      clearInterval(id) {
        intervals.delete(id);
        return realClearInterval(id);
      },
      cleanup() {}
    };
  }

  let now = RealDate.now();
  let seq = 1;
  let pumping = false;
  let stopped = false;
  let fired = 0;
  const queue = [];

  function FakeDate(...args) {
    if (!new.target) return RealDate(...args);
    if (args.length === 0) return new RealDate(now);
    return new RealDate(...args);
  }
  FakeDate.now = () => now;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  FakeDate.prototype = RealDate.prototype;

  async function pump() {
    if (pumping || stopped) return;
    pumping = true;
    let idle = 0;
    try {
      while (!stopped && idle < 40) {
        if (queue.length) {
          idle = 0;
          queue.sort((a, b) => a.at - b.at);
          const next = queue.shift();
          if (++fired > 10000) throw new Error('too many timers');
          now = Math.max(now, next.at);
          next.fn();
        } else {
          idle += 1;
        }
        await new Promise((resolve) => realSetImmediate(resolve));
      }
    } finally {
      pumping = false;
      if (!stopped && queue.length) startPump();
    }
  }

  function startPump() {
    pump().catch(() => {
      stopped = true;
      queue.length = 0;
    });
  }

  return {
    Date: FakeDate,
    setTimeout(fn, ms) {
      const id = seq++;
      queue.push({ id, fn, at: now + Math.max(0, Number(ms) || 0) });
      startPump();
      return id;
    },
    clearTimeout(id) {
      const index = queue.findIndex((item) => item.id === id);
      if (index >= 0) queue.splice(index, 1);
    },
    setInterval() { return seq++; },
    clearInterval() {},
    cleanup() {
      stopped = true;
      queue.length = 0;
    }
  };
}

async function waitUntil(fn, label, ms = 4000) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > ms) throw new Error('timeout: ' + label);
    await new Promise((resolve) => realSetTimeout(resolve, 5));
  }
}

function loadPopup(settings) {
  const store = { settings: settings || {}, target: null, run: null };
  const elements = {};
  const intervals = new Set();
  const injected = [];
  function make(id, type) {
    elements[id] = {
      id,
      type,
      value: '',
      checked: false,
      disabled: false,
      textContent: '',
      style: {},
      scrollTop: 0,
      scrollHeight: 0,
      classList: { add() {}, remove() {} },
      listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; },
      append() {},
      appendChild() {}
    };
  }
  for (const id of ['delaySec', 'afterClickSec', 'findTimeoutSec', 'initialDelaySec', 'stepDelaySec', 'waitSec']) make(id, 'number');
  for (const id of ['order', 'onNotFound']) make(id, 'select');
  make('coordFallback', 'checkbox');
  make('realInput', 'checkbox');
  for (const id of ['target', 'start', 'stop', 'progress', 'progressBar', 'status', 'log', 'countdown', 'countLabel', 'ringBar', 'pick', 'pickCoords', 'clearTarget', 'keyCombo', 'addKey', 'addReload', 'addWait', 'openFiles', 'addPause', 'resume']) {
    make(id, 'text');
  }

  const chrome = {
    storage: {
      local: {
        async get(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          for (const key of list) out[key] = store[key];
          return out;
        },
        async set(obj) { Object.assign(store, obj); },
        async remove(key) { delete store[key]; }
      },
      onChanged: { addListener() {} }
    },
    tabs: { async query() { return [{ id: 7, windowId: 1 }]; } },
    scripting: { async executeScript(details) { injected.push(details); } },
    runtime: { async sendMessage() { return { ok: true }; } }
  };

  const context = {
    chrome,
    console,
    window: { close() {} },
    document: {
      getElementById: (id) => elements[id],
      createElement: () => ({ style: {}, append() {}, appendChild() {}, addEventListener() {} })
    },
    Date, Math, Number, parseFloat, parseInt, Object, Array, Promise, isFinite,
    setInterval(fn, ms, ...args) {
      const id = realSetInterval(fn, ms, ...args);
      intervals.add(id);
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
      return realClearInterval(id);
    }
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'popup.js'), 'utf8'), context, { filename: 'popup.js' });
  return {
    context, elements, store, injected,
    cleanup() { for (const id of intervals) realClearInterval(id); }
  };
}

serial('click every open tab and leave only the last one open', async (t) => {
  for (const count of [2, 6]) {
    await t.test(count + ' tabs', async () => {
      const tabs = makeTabs(count);
      const env = loadBackground({ tabs, settings: baseSettings({ initialDelaySec: 0, order: 'first' }) });
      t.after(() => env.cleanup());
      try {
        const started = await env.context.start(1, 1);
        assert.equal(started.ok, true);
        await waitUntil(() => env.store.run && env.store.run.running === false, count + ' tabs did not finish');
        assert.deepEqual(env.clicked, tabs.map((tab) => tab.id));
        assert.deepEqual(env.removed, tabs.slice(0, -1).map((tab) => tab.id));
        assert.equal(env.windowsRemoved.length, 0);
        assert.equal(env.store.run.total, count);
        assert.equal(env.store.run.done, count);
        const stillOpen = tabs.filter((tab) => !env.removed.includes(tab.id)).map((tab) => tab.id);
        assert.deepEqual(stillOpen, [tabs[tabs.length - 1].id]);
      } finally {
        env.cleanup();
      }
    });
  }
});

serial('current-tab order clicks the wrapped last tab and does not close it', async () => {
  const tabs = makeTabs(6);
  const env = loadBackground({ tabs, settings: baseSettings({ order: 'current', initialDelaySec: 0 }) });
  try {
    const started = await env.context.start(1, 4);
    assert.equal(started.ok, true);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'rotated run did not finish');
    assert.deepEqual(env.clicked, [4, 5, 6, 1, 2, 3]);
    assert.deepEqual(env.removed, [4, 5, 6, 1, 2]);
    assert.equal(env.windowsRemoved.length, 0);
  } finally {
    env.cleanup();
  }
});

serial('initial delay is configurable and defaults to no wait before the first click', async () => {
  const tabs = makeTabs(6);

  const custom = loadBackground({
    tabs,
    settings: baseSettings({ initialDelaySec: 2.5, delaySec: 8, afterClickSec: 2 }),
    instant: false
  });
  try {
    const started = await custom.context.start(1, 1);
    assert.equal(started.ok, true);
    assert.equal(custom.clicked.length, 0);
    assert.equal(custom.store.run.phase, 'click');
    assert.equal(custom.store.run.index, 0);
    assert.deepEqual(custom.store.run.queue, [1, 2, 3, 4, 5, 6]);
    assert.equal(custom.store.run.waitMs, 2500);
    const remaining = custom.store.run.nextAt - Date.now();
    assert.ok(remaining >= 2000 && remaining <= 3000, 'remaining was ' + remaining);
  } finally {
    await custom.context.stop();
    custom.cleanup();
  }

  const defaults = loadBackground({
    tabs,
    settings: baseSettings(),
    instant: false
  });
  try {
    await defaults.context.start(1, 1);
    assert.equal(defaults.clicked.length, 0);
    assert.equal(defaults.store.run.waitMs, 0);
    assert.deepEqual(defaults.store.run.queue, [1, 2, 3, 4, 5, 6]);
  } finally {
    await defaults.context.stop();
    defaults.cleanup();
  }

  const negative = loadBackground({
    tabs,
    settings: baseSettings({ initialDelaySec: -4 }),
    instant: false
  });
  try {
    await negative.context.start(1, 1);
    assert.equal(negative.store.run.waitMs, 0);
  } finally {
    await negative.context.stop();
    negative.cleanup();
  }
});

serial('initial delay is only before the first click; later tabs use the between-tab delay', async () => {
  const tabs = makeTabs(6);
  const env = loadBackground({
    tabs,
    settings: baseSettings({ initialDelaySec: 4, delaySec: 8, afterClickSec: 2 })
  });
  try {
    const started = await env.context.start(1, 1);
    assert.equal(started.ok, true);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'timed run did not finish');
    assert.deepEqual(env.waits, [
      { index: 0, phase: 'click', waitMs: 4000 },
      { index: 0, phase: 'close', waitMs: 2000 },
      { index: 1, phase: 'click', waitMs: 8000 },
      { index: 1, phase: 'close', waitMs: 2000 },
      { index: 2, phase: 'click', waitMs: 8000 },
      { index: 2, phase: 'close', waitMs: 2000 },
      { index: 3, phase: 'click', waitMs: 8000 },
      { index: 3, phase: 'close', waitMs: 2000 },
      { index: 4, phase: 'click', waitMs: 8000 },
      { index: 4, phase: 'close', waitMs: 2000 },
      { index: 5, phase: 'click', waitMs: 8000 }
    ]);
    assert.equal(env.waits.some((wait) => wait.index === 5 && wait.phase === 'close'), false);
    assert.deepEqual(env.clicked, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(env.removed, [1, 2, 3, 4, 5]);
  } finally {
    env.cleanup();
  }
});

serial('settings popup has a first-click delay field defaulting to 0 seconds', async () => {
  const html = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  assert.match(html, /첫 클릭 전 대기[\s\S]{0,160}id="initialDelaySec"/);

  const env = loadPopup({});
  try {
    await new Promise((resolve) => realSetTimeout(resolve, 0));
    await new Promise((resolve) => realSetTimeout(resolve, 0));
    assert.equal(env.elements.initialDelaySec.value, 0);
    env.elements.initialDelaySec.value = '1.5';
    await env.context.saveSettings();
    assert.equal(env.store.settings.initialDelaySec, 1.5);
    env.elements.initialDelaySec.value = '-2';
    await env.context.saveSettings();
    assert.equal(env.store.settings.initialDelaySec, 0);
  } finally {
    env.cleanup();
  }
});

serial('a single open tab is clicked and kept open', async () => {
  const tabs = makeTabs(1);
  const env = loadBackground({ tabs, settings: baseSettings() });
  try {
    const started = await env.context.start(1, 1);
    assert.equal(started.ok, true);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'single tab did not finish');
    assert.deepEqual(env.clicked, [1]);
    assert.deepEqual(env.removed, []);
    assert.equal(env.store.run.done, 1);
  } finally {
    env.cleanup();
  }
});

serial('each tab runs every click step in order before closing', async () => {
  const tabs = makeTabs(3);
  const targets = [
    { selector: '#a', pageX: 1, pageY: 1 },
    { selector: '#b', pageX: 2, pageY: 2 },
    { selector: '#c', pageX: 3, pageY: 3 }
  ];
  const env = loadBackground({
    tabs, targets, target: null,
    settings: baseSettings({ delaySec: 5, afterClickSec: 2, stepDelaySec: 1.5 })
  });
  try {
    const started = await env.context.start(1, 1);
    assert.equal(started.ok, true);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'multi-step did not finish');
    assert.deepEqual(env.clickedSteps, [
      '1:#a', '1:#b', '1:#c', '2:#a', '2:#b', '2:#c', '3:#a', '3:#b', '3:#c'
    ]);
    assert.deepEqual(env.removed, [1, 2]);
    assert.deepEqual(env.waits.slice(0, 5).map((w) => w.phase + ':' + w.waitMs), [
      'click:0', 'click:1500', 'click:1500', 'close:2000', 'click:5000'
    ]);
  } finally {
    env.cleanup();
  }
});

serial('a missing later step with skip keeps that tab and moves on', async () => {
  const tabs = makeTabs(3);
  const targets = [{ selector: '#a' }, { selector: '#gone' }];
  const env = loadBackground({
    tabs, targets, target: null, notFound: ['#gone'],
    settings: baseSettings({ onNotFound: 'skip' })
  });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'skip run did not finish');
    assert.deepEqual(env.clickedSteps, ['1:#a', '2:#a', '3:#a']);
    assert.deepEqual(env.removed, []);
    assert.equal(env.store.run.skipped, 3);
    assert.equal(env.store.run.done, 3);
  } finally {
    env.cleanup();
  }
});

serial('a tab whose target is missing is skipped but counted as done', async () => {
  const tabs = makeTabs(3);
  const env = loadBackground({
    tabs, notFoundTabs: [2],
    settings: baseSettings({ onNotFound: 'skip', initialDelaySec: 0 })
  });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'skip run did not finish');
    assert.equal(env.store.run.done, env.store.run.total);
    assert.equal(env.store.run.skipped, 1);
    assert.equal(env.removed.includes(2), false);
  } finally {
    env.cleanup();
  }
});

serial('a tab that is already closed is skipped but counted as done', async () => {
  const tabs = makeTabs(3);
  const env = loadBackground({
    tabs,
    onClick: (id, removed) => { if (id === 1) removed.push(2); },
    settings: baseSettings({ onNotFound: 'skip', initialDelaySec: 0 })
  });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'closed-tab run did not finish');
    assert.equal(env.store.run.done, env.store.run.total);
    assert.equal(env.store.run.skipped, 1);
    assert.deepEqual(env.clicked, [1, 3]);
  } finally {
    env.cleanup();
  }
});

serial('editing the step list mid-run does not change the running steps', async () => {
  const tabs = makeTabs(3);
  const targets = [{ selector: '#a' }, { selector: '#b' }];
  const env = loadBackground({ tabs, targets, target: null, settings: baseSettings() });
  try {
    await env.context.start(1, 1);
    env.store.targets = [{ selector: '#x' }];
    await waitUntil(() => env.store.run && env.store.run.running === false, 'edited run did not finish');
    assert.deepEqual(env.clickedSteps, ['1:#a', '1:#b', '2:#a', '2:#b', '3:#a', '3:#b']);
    assert.deepEqual(env.removed, [1, 2]);
  } finally {
    env.cleanup();
  }
});

serial('a later step retries when the page was navigating', async () => {
  const tabs = makeTabs(2);
  const targets = [{ selector: '#a' }, { selector: '#b' }];
  const env = loadBackground({ tabs, targets, target: null, throwOnce: ['#b'], settings: baseSettings() });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'retry run did not finish');
    assert.deepEqual(env.clickedSteps, ['1:#a', '1:#b', '2:#a', '2:#b']);
    assert.deepEqual(env.removed, [1]);
  } finally {
    env.cleanup();
  }
});

serial('start fails without any click step', async () => {
  const env = loadBackground({ tabs: makeTabs(2), targets: [], target: null, settings: baseSettings() });
  try {
    const res = await env.context.start(1, 1);
    assert.equal(res.ok, false);
  } finally {
    env.cleanup();
  }
});

serial('a second start while running is refused and keeps the run', async () => {
  const env = loadBackground({ tabs: makeTabs(3), settings: baseSettings(), instant: false });
  try {
    const first = await env.context.start(1, 1);
    assert.equal(first.ok, true);
    const startedAt = env.store.run.startedAt;
    const second = await env.context.start(1, 1);
    assert.equal(second.ok, false);
    assert.equal(second.error, '이미 실행 중입니다. 먼저 중지하세요.');
    assert.equal(env.store.run.running, true);
    assert.equal(env.store.run.startedAt, startedAt);
  } finally {
    env.cleanup();
  }
});

serial('start works again after stop', async () => {
  const env = loadBackground({ tabs: makeTabs(3), settings: baseSettings(), instant: false });
  try {
    assert.equal((await env.context.start(1, 1)).ok, true);
    await env.context.stop();
    assert.equal(env.store.run.running, false);
    const again = await env.context.start(1, 1);
    assert.equal(again.ok, true);
    assert.equal(env.store.run.running, true);
  } finally {
    env.cleanup();
  }
});

serial('reload and key steps run in order with click steps', async () => {
  const tabs = makeTabs(2);
  const targets = [
    { selector: '#a' },
    { type: 'reload' },
    { type: 'key', key: 'Enter', ctrl: true }
  ];
  const env = loadBackground({ tabs, targets, target: null, settings: baseSettings() });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'mixed run did not finish');
    assert.deepEqual(env.clickedSteps, ['1:#a', '1:key:Enter', '2:#a', '2:key:Enter']);
    assert.deepEqual(env.reloaded, [1, 2]);
    assert.deepEqual(env.removed, [1]);
    assert.equal(env.store.run.done, 2);
  } finally {
    env.cleanup();
  }
});

serial('popup moves a step up and down', async () => {
  const env = loadPopup({});
  try {
    const a = { selector: '#a' }, b = { selector: '#b' }, c = { selector: '#c' };
    env.context.renderTargets([a, b, c]);
    await env.context.moveTarget(2, -1);
    assert.deepEqual(env.store.targets.map((t) => t.selector), ['#a', '#c', '#b']);
    env.context.renderTargets(env.store.targets);
    await env.context.moveTarget(0, 1);
    assert.deepEqual(env.store.targets.map((t) => t.selector), ['#c', '#a', '#b']);
    env.context.renderTargets(env.store.targets);
    await env.context.moveTarget(0, -1); // 맨 위는 그대로
    assert.deepEqual(env.store.targets.map((t) => t.selector), ['#c', '#a', '#b']);
  } finally {
    env.cleanup();
  }
});

serial('popup adds key and reload steps', async () => {
  const env = loadPopup({});
  try {
    env.context.renderTargets([{ selector: '#a' }]);
    const ev = { key: 'k', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, preventDefault() {} };
    env.elements.keyCombo.listeners.keydown(ev);
    assert.equal(env.elements.keyCombo.value, 'Ctrl+Shift+K');
    await env.elements.addKey.listeners.click();
    assert.deepEqual(JSON.parse(JSON.stringify(env.store.targets[1])), { type: 'key', key: 'k', ctrl: true, shift: true, alt: false, meta: false });
    env.context.renderTargets(env.store.targets);
    await env.elements.addReload.listeners.click();
    assert.deepEqual(JSON.parse(JSON.stringify(env.store.targets[2])), { type: 'reload' });
  } finally {
    env.cleanup();
  }
});

serial('a wait step replaces the between-step delay with its own seconds', async () => {
  const tabs = makeTabs(2);
  const targets = [{ selector: '#a' }, { type: 'wait', sec: 3 }, { selector: '#b' }, { type: 'wait', sec: 4 }];
  const env = loadBackground({
    tabs, targets, target: null,
    settings: baseSettings({ stepDelaySec: 1, afterClickSec: 2, delaySec: 5 })
  });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'wait run did not finish');
    assert.deepEqual(env.clickedSteps, ['1:#a', '1:#b', '2:#a', '2:#b']);
    assert.deepEqual(env.waits.slice(0, 6).map((w) => w.phase + ':' + w.waitMs), [
      'click:0', 'click:0', 'click:3000', 'click:0', 'close:4000', 'click:5000'
    ]);
    assert.deepEqual(env.removed, [1]);
  } finally {
    env.cleanup();
  }
});

serial('a step can click by coordinates while the default is element', async () => {
  const targets = [{ selector: '#a' }, { selector: '#b', mode: 'coords', pageX: 5, pageY: 6 }];
  const env = loadBackground({ tabs: makeTabs(1), targets, target: null, settings: baseSettings({ clickMode: 'element' }) });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'coords run did not finish');
    assert.deepEqual(env.modes, ['element', 'coords']);
  } finally {
    env.cleanup();
  }
});

serial('popup element finder and position picker open different pickers', async () => {
  const env = loadPopup({});
  try {
    for (const [button, mode] of [['pick', 'element'], ['pickCoords', 'coords']]) {
      env.injected.length = 0;
      await env.elements[button].listeners.click();
      assert.equal(env.injected.length, 2);
      assert.equal(typeof env.injected[0].func, 'function');
      assert.deepEqual(Array.from(env.injected[0].args), [mode]);
      assert.deepEqual(Array.from(env.injected[1].files), ['picker.js']);
    }
    assert.equal(env.context.stepLabel({ mode: 'coords', pageX: 1, pageY: 2 }), '좌표');
    assert.equal(env.context.stepLabel({ mode: 'element', selector: '#a' }), '요소');
    assert.equal(env.context.describeStep({ mode: 'coords', pageX: 1, pageY: 2 }), '(1, 2)');
  } finally {
    env.cleanup();
  }
});

serial('popup settings save keeps the hidden legacy clickMode', async () => {
  const env = loadPopup({ clickMode: 'coords' });
  try {
    await env.context.saveSettings();
    assert.equal(env.store.settings.clickMode, 'coords');
  } finally {
    env.cleanup();
  }
});

serial('popup adds a wait step', async () => {
  const env = loadPopup({});
  try {
    env.context.renderTargets([{ selector: '#a', pageX: 1, pageY: 2 }]);
    env.elements.waitSec.value = '2.5';
    await env.elements.addWait.listeners.click();
    assert.deepEqual(JSON.parse(JSON.stringify(env.store.targets[1])), { type: 'wait', sec: 2.5 });
    const before = env.store.targets.length;
    env.elements.waitSec.value = '0';
    await env.elements.addWait.listeners.click();
    assert.equal(env.store.targets.length, before);
  } finally {
    env.cleanup();
  }
});

serial('settings file round-trips and rejects foreign files', async () => {
  const ctx = { document: { getElementById: () => ({ addEventListener() {}, textContent: '' }) },
    chrome: { storage: { local: { async get() { return {}; } } } },
    indexedDB: { open() { return {}; } }, window: {}, Date, JSON, Array, String, Error, Promise, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'manage.js'), 'utf8'), ctx, { filename: 'manage.js' });
  const text = JSON.stringify(ctx.buildConfig({ delaySec: 3 }, [{ type: 'wait', sec: 1 }]));
  const cfg = ctx.parseConfig(text);
  assert.equal(cfg.settings.delaySec, 3);
  assert.equal(cfg.targets[0].type, 'wait');
  assert.throws(() => ctx.parseConfig('{"a":1}'), /설정 파일이 아닙니다/);
  assert.throws(() => ctx.parseConfig('nope'), /JSON/);
  assert.equal(ctx.safeFileName(' 주문/확인 '), '주문_확인.json');
  assert.equal(ctx.safeFileName('a.json'), 'a.json');
  assert.equal(ctx.safeFileName('  '), '');
});

serial('real input mode clicks and types through the debugger and detaches at the end', async () => {
  const targets = [{ selector: '#a' }, { type: 'key', key: 'a' }, { type: 'reload' }];
  const env = loadBackground({ tabs: makeTabs(2), targets, target: null, settings: baseSettings({ realInput: true }) });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'real run did not finish');
    assert.equal(env.store.run.done, 2);
    assert.deepEqual(env.debug.attached, [1, 2]); // 탭마다 한 번만 붙임
    assert.equal(env.debug.located, 4); // 클릭·키 단계는 위치만 찾고 페이지 이벤트는 만들지 않음
    const mouse = env.debug.commands.filter((c) => c.method === 'Input.dispatchMouseEvent' && c.tabId === 1);
    assert.deepEqual(mouse.map((c) => c.params.type + '@' + c.params.x + ',' + c.params.y),
      ['mouseMoved@11,22', 'mousePressed@11,22', 'mouseReleased@11,22']);
    const keys = env.debug.commands.filter((c) => c.method === 'Input.dispatchKeyEvent' && c.tabId === 1);
    assert.deepEqual(keys.map((c) => c.params.type), ['keyDown', 'keyUp']);
    assert.equal(keys[0].params.text, 'a');
    assert.deepEqual(env.reloaded, [1, 2]);
    assert.ok(env.debug.detached.includes(2));
  } finally {
    env.cleanup();
  }
});

serial('script mode never touches the debugger', async () => {
  const env = loadBackground({ tabs: makeTabs(2), settings: baseSettings() });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'script run did not finish');
    assert.equal(env.debug.attached.length, 0);
    assert.equal(env.debug.commands.length, 0);
  } finally {
    env.cleanup();
  }
});

serial('real input stops with a message when the debugger cannot attach', async () => {
  const env = loadBackground({ tabs: makeTabs(2), settings: baseSettings({ realInput: true }), attachError: 'Cannot access a chrome:// URL' });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.running === false, 'attach failure did not stop');
    assert.match(env.store.run.status, /진짜 입력을 쓸 수 없음/);
    assert.deepEqual(env.clicked, []);
  } finally {
    env.cleanup();
  }
});

serial('key event params carry modifiers, virtual key codes and text', () => {
  const env = loadBackground({ tabs: makeTabs(1), settings: baseSettings() });
  try {
    const [down, up] = env.context.keyEventParams({ key: 'k', ctrl: true, shift: true });
    assert.equal(down.type, 'rawKeyDown');
    assert.equal(down.modifiers, 2 | 8);
    assert.equal(down.windowsVirtualKeyCode, 75);
    assert.equal(down.code, 'KeyK');
    assert.equal(down.text, undefined);
    assert.equal(up.type, 'keyUp');
    const [enter] = env.context.keyEventParams({ key: 'Enter' });
    assert.equal(enter.type, 'keyDown');
    assert.equal(enter.text, '\r');
    assert.equal(enter.windowsVirtualKeyCode, 13);
    assert.equal(env.context.keyEventParams({ key: 'F5' })[0].windowsVirtualKeyCode, 116);
    assert.equal(env.context.keyEventParams({ key: 'Escape' })[0].type, 'rawKeyDown');
  } finally {
    env.cleanup();
  }
});

serial('pause step waits for resume, then continues with the next step', async () => {
  const targets = [{ selector: '#a' }, { type: 'pause' }, { selector: '#b' }];
  const env = loadBackground({ tabs: makeTabs(2), targets, target: null, settings: baseSettings() });
  try {
    await env.context.start(1, 1);
    await waitUntil(() => env.store.run && env.store.run.paused, 'did not pause');
    await new Promise((r) => realSetTimeout(r, 50));
    assert.deepEqual(env.clickedSteps, ['1:#a']);
    assert.equal(env.store.run.running, true);
    assert.deepEqual(env.removed, []);
    await env.context.tick(); // 알람이 와도 멈춘 채로 있음
    assert.deepEqual(env.clickedSteps, ['1:#a']);
    assert.equal((await env.context.resume()).ok, true);
    await waitUntil(() => env.store.run.paused && env.store.run.index === 1, 'second tab did not pause');
    assert.deepEqual(env.clickedSteps, ['1:#a', '1:#b', '2:#a']);
    assert.deepEqual(env.removed, [1]);
    await env.context.resume();
    await waitUntil(() => env.store.run.running === false, 'did not finish after resume');
    assert.deepEqual(env.clickedSteps, ['1:#a', '1:#b', '2:#a', '2:#b']);
    assert.equal((await env.context.resume()).ok, false);
  } finally {
    env.cleanup();
  }
});

serial('popup adds a pause step and saves the real input setting', async () => {
  const env = loadPopup({});
  try {
    await env.elements.addPause.listeners.click();
    assert.equal(env.store.targets[0].type, 'pause');
    assert.equal(env.context.stepLabel({ type: 'pause' }), '확인');
    env.elements.realInput.checked = true;
    await env.context.saveSettings();
    assert.equal(env.store.settings.realInput, true);
  } finally {
    env.cleanup();
  }
});

test('macro behavior', async (t) => {
  for (const item of cases) await t.test(item.name, item.fn);
});
