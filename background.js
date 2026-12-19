// 탭 클릭 후 닫기 - 서비스 워커
// 실행 상태는 chrome.storage.local 의 'run' 에 저장되어, 서비스 워커가 잠들었다 깨어나도 이어서 진행합니다.

const ALARM = 'tcc-step';
const DEFAULT_SETTINGS = {
  initialDelaySec: 0,   // 시작 후 첫 클릭 전에만 기다리는 시간
  delaySec: 5,          // 단계(탭) 사이 대기 시간
  afterClickSec: 1,     // 클릭 후 닫기 전 대기 시간
  stepDelaySec: 1,      // 한 탭 안에서 클릭 단계 사이 대기 시간
  order: 'current',     // 'current' = 현재 탭부터 오른쪽으로 / 'first' = 맨 왼쪽 탭부터
  clickMode: 'element', // 'element' | 'coords'
  coordFallback: true,  // 요소 모드에서 요소를 못 찾으면 좌표로 클릭
  onNotFound: 'stop',   // 'stop' | 'skip'
  findTimeoutSec: 5,    // 요소가 나타날 때까지 기다리는 최대 시간
  realInput: false      // true = chrome.debugger 로 진짜 마우스·키 입력 (isTrusted, iframe 위 좌표도 클릭)
};

function secondsToMs(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n * 1000;
}

let timer = null;
let keepAlive = null;
let stepping = false;
let badgeTimer = null;
let badgeNextAt = 0;

// ---------- 저장소 헬퍼 ----------
async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}
// 클릭 단계 목록. 예전 버전의 단일 'target' 도 1단계로 읽습니다.
async function getTargets() {
  const { targets, target } = await chrome.storage.local.get(['targets', 'target']);
  if (Array.isArray(targets)) return targets;
  return target ? [target] : [];
}
async function getRun() {
  const { run } = await chrome.storage.local.get('run');
  return run || null;
}
async function setRun(run) {
  // 다른 곳(중지 버튼)에서 이미 중지된 실행을 오래된 객체가 다시 살리지 않도록 보호
  const stored = await getRun();
  if (stored && stored.startedAt === run.startedAt && stored.stopped && !run.stopped) {
    run.running = false;
    run.stopped = true;
  }
  await chrome.storage.local.set({ run });
  if (!run.running) clearBadge();
}
async function log(run, msg) {
  const t = new Date().toLocaleTimeString('ko-KR', { hour12: false });
  const line = `[${t}] ${msg}`;
  console.log('[탭클릭닫기]', line);
  run.log = (run.log || []).concat(line).slice(-50);
  run.status = msg;
  await setRun(run);
}

// ---------- 아이콘 배지: 다음 실행까지 남은 초 ----------
// 1초마다 확장 API를 호출하므로 대기 중에도 서비스 워커가 잠들지 않습니다.
chrome.action.setBadgeBackgroundColor({ color: '#2F7A2C' });
if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({ color: '#FFFFFF' });

function badgeText() {
  if (badgeNextAt === 'paused') return 'II'; // 사람 확인 대기
  const sec = Math.ceil((badgeNextAt - Date.now()) / 1000);
  if (sec <= 0) return '…'; // 지금 클릭/닫기 중
  if (sec < 100) return String(sec);
  return Math.ceil(sec / 60) + 'm';
}
function startBadge(nextAt) {
  badgeNextAt = nextAt;
  chrome.action.setBadgeText({ text: badgeText() });
  if (!badgeTimer) badgeTimer = setInterval(() => chrome.action.setBadgeText({ text: badgeText() }), 1000);
}
function clearBadge() {
  if (badgeTimer) { clearInterval(badgeTimer); badgeTimer = null; }
  chrome.action.setBadgeText({ text: '' });
}

// 서비스 워커가 다시 깨어났을 때 배지 복구
getRun().then((run) => {
  if (run && run.running) startBadge(run.paused ? 'paused' : run.nextAt);
  else clearBadge();
});

// ---------- 스케줄링 ----------
// 30초 미만: setTimeout + keep-alive(20초마다 확장 API 호출) + 백업 알람
// 30초 이상: chrome.alarms 로 예약 (서비스 워커가 잠들어도 깨움)
function clearTimers() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (keepAlive) { clearInterval(keepAlive); keepAlive = null; }
}

async function schedule(run, ms) {
  clearTimers();
  run.nextAt = Date.now() + ms;
  run.waitMs = ms; // 팝업의 진행 링 표시용
  await setRun(run);
  if (!run.running) return;
  startBadge(run.nextAt);
  if (ms >= 30000) {
    await chrome.alarms.create(ALARM, { when: run.nextAt });
  } else {
    // 서비스 워커가 종료된 경우를 대비한 백업 알람 (최소 30초)
    await chrome.alarms.create(ALARM, { when: Math.max(run.nextAt + 2000, Date.now() + 30000) });
    keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);
    timer = setTimeout(() => { timer = null; tick(); }, ms);
  }
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === ALARM) tick();
});

// 브라우저 재시작 시 이전 실행은 무효 (탭 ID가 바뀜)
chrome.runtime.onStartup.addListener(async () => {
  const run = await getRun();
  if (run && run.running) {
    run.running = false;
    await log(run, '브라우저가 다시 시작되어 실행이 중지되었습니다.');
  }
});

// ---------- 시작/중지 ----------
async function start(windowId, activeTabId) {
  const current = await getRun();
  if (current && current.running) return { ok: false, error: '이미 실행 중입니다. 먼저 중지하세요.' };

  const settings = await getSettings();
  const targets = await getTargets();
  if (!targets.length) return { ok: false, error: '먼저 [위치 지정]으로 클릭할 위치를 선택하세요.' };

  const tabs = (await chrome.tabs.query({ windowId })).sort((a, b) => a.index - b.index);
  if (!tabs.length) return { ok: false, error: '탭이 없습니다.' };

  let ordered = tabs;
  if (settings.order === 'current') {
    const i = Math.max(0, tabs.findIndex((t) => t.id === activeTabId));
    ordered = tabs.slice(i).concat(tabs.slice(0, i)); // 현재 탭 → 오른쪽 끝 → 맨 왼쪽부터 이어서
  }
  const queue = ordered.map((t) => t.id); // 마지막 탭까지 클릭하고, 그 탭만 닫지 않음
  const keepTabId = queue[queue.length - 1];

  clearTimers();
  await chrome.alarms.clear(ALARM);
  const run = {
    running: true,
    windowId,
    queue,
    keepTabId,
    index: 0,
    step: 0,         // 지금 탭에서 몇 번째 클릭 단계인지 (0부터)
    steps: targets.length,
    targets,         // 시작 시점의 단계 목록 (실행 중 목록을 바꿔도 이번 실행에는 영향 없음)
    phase: 'click', // 'click' → (afterClick 대기) → 'close' → (delay 대기) → 다음 탭 'click'
    // 마지막 탭은 click 뒤 닫지 않고 끝낸다. 첫 click 전 대기는 initialDelaySec.
    done: 0,
    closed: 0,
    skipped: 0,
    total: queue.length,
    nextAt: 0,
    // 직전 실행과 같은 밀리초에 시작해도 startedAt 이 겹치지 않게 함 (setRun 의 중지 보호가 새 실행을 끄지 않도록)
    startedAt: current && current.startedAt >= Date.now() ? current.startedAt + 1 : Date.now(),
    log: []
  };
  await log(run, `시작: 탭 ${queue.length}개 × ${targets.length}단계, ${queue.length - 1}개 닫기 예정 (마지막 탭은 클릭 후 유지)`);
  await schedule(run, secondsToMs(settings.initialDelaySec));
  return { ok: true };
}

async function stop(reason) {
  clearTimers();
  await chrome.alarms.clear(ALARM);
  const run = await getRun();
  if (run) {
    const wasRunning = run.running;
    run.running = false;
    run.stopped = true;
    run.paused = false;
    run.nextAt = 0;
    await detachAll(run);
    await log(run, reason || (wasRunning ? '사용자가 중지했습니다.' : '중지됨'));
  }
}

async function finish(run) {
  clearTimers();
  await chrome.alarms.clear(ALARM);
  run.running = false;
  run.nextAt = 0;
  await detachAll(run);
  const closed = run.closed || 0;
  await log(run, `완료: ${run.done}/${run.total} 처리 (건너뜀 ${run.skipped || 0}), ${closed}개 닫음` + ' (마지막 탭은 닫지 않음)');
}

// ---------- 한 단계 실행 ----------
async function tick() {
  if (stepping) return;
  stepping = true;
  try {
    const run = await getRun();
    if (!run || !run.running) { clearTimers(); return; }
    if (run.paused) { clearTimers(); return; } // 사람 확인 대기: [계속]을 눌러야 진행
    if (Date.now() < run.nextAt - 100) {
      // 아직 시간이 안 됨 (중복 호출) → 남은 시간으로 재예약
      if (!timer) await schedule(run, run.nextAt - Date.now());
      return;
    }
    if (run.phase === 'close') await doClose(run);
    else await doClick(run);
  } catch (e) {
    const run = await getRun();
    if (run && run.running) {
      run.running = false;
      await detachAll(run);
      await log(run, '오류로 중지: ' + (e && e.message ? e.message : e));
    }
    clearTimers();
    await chrome.alarms.clear(ALARM);
  } finally {
    stepping = false;
  }
}

async function isStillRunning(run) {
  const cur = await getRun();
  return !!(cur && cur.running && cur.startedAt === run.startedAt);
}

async function tabExists(tabId) {
  try { return await chrome.tabs.get(tabId); } catch (e) { return null; }
}

async function waitForComplete(tabId, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const t = await tabExists(tabId);
    if (!t) return false;
    if (t.status === 'complete') return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function advance(run, settings) {
  run.index += 1;
  run.step = 0;
  run.phase = 'click';
  if (run.index >= run.queue.length) return finish(run);
  await schedule(run, secondsToMs(settings.delaySec));
}

async function doClick(run) {
  const settings = await getSettings();
  const targets = run.targets || (await getTargets());
  const step = run.step || 0;
  const target = targets[step];
  const tabId = run.queue[run.index];
  const steps = targets.length;
  const no = run.index + 1;
  const label = steps > 1 ? `탭 ${no} 단계 ${step + 1}/${steps}` : `탭 ${no}`;

  const tab = await tabExists(tabId);
  if (!tab) {
    await log(run, `탭 ${no}: 이미 닫혀 있어 건너뜁니다.`);
    run.skipped += 1;
    run.done += 1;
    return advance(run, { ...settings, delaySec: 0 });
  }
  const title = (tab.title || tab.url || '').slice(0, 40);

  // 대기 단계: 페이지는 건드리지 않고, 다음 단계(또는 닫기)까지 지정한 시간만큼 기다림
  if (target && target.type === 'wait') {
    const waitMs = secondsToMs(target.sec);
    return afterStep(run, settings, step, steps, label, title, `대기 ${Number(target.sec) || 0}초`, waitMs);
  }

  // 탭 활성화 후 로딩 대기
  await chrome.tabs.update(tabId, { active: true });
  try { await chrome.windows.update(tab.windowId, { focused: true }); } catch (e) {}
  await waitForComplete(tabId, 30000);
  await new Promise((r) => setTimeout(r, 300));
  if (!(await isStillRunning(run))) return;

  // 사람 확인 단계: 멈추고 사용자가 직접 처리(캡차 등)한 뒤 팝업의 [계속]을 누르면 다음 단계로
  if (target && target.type === 'pause') {
    clearTimers();
    await chrome.alarms.clear(ALARM);
    run.paused = true;
    run.nextAt = 0;
    run.waitMs = 0;
    await log(run, `${label} "${title}": 사람 확인 대기 — 직접 처리한 뒤 팝업에서 [계속]을 누르세요`);
    startBadge('paused');
    return;
  }

  // 진짜 입력: 디버거를 먼저 붙임 (붙으면 "디버깅 중" 띠가 생겨 화면이 줄어드므로 좌표는 그 뒤에 계산)
  const real = !!settings.realInput && target && target.type !== 'reload';
  if (real) {
    try {
      await attachDebugger(tabId);
    } catch (e) {
      run = (await getRun()) || run;
      run.running = false;
      await log(run, `${label} "${title}": 진짜 입력을 쓸 수 없음 (${e.message || e}) → 중지`);
      await detachAll(run);
      return;
    }
    if (!(await isStillRunning(run))) return;
  }

  // 2단계부터는 앞 단계 클릭으로 페이지가 바뀌는 중일 수 있어, 스크립트가 끊기면 로딩을 기다렸다 다시 시도
  const tries = step > 0 ? 4 : 1;
  let result;
  if (target && target.type === 'reload') {
    await chrome.tabs.reload(tabId);
    await new Promise((r) => setTimeout(r, 500));
    await waitForComplete(tabId, 30000);
    if (!(await isStillRunning(run))) return;
    result = { ok: true, method: '새로고침' };
  }
  for (let i = 0; !result && i < tries; i++) {
    try {
      const [res] = await chrome.scripting.executeScript({
        target: { tabId },
        func: target && target.type === 'key' ? keyInPage : clickInPage,
        args: [target, target && target.mode ? target.mode : settings.clickMode, settings.coordFallback, settings.findTimeoutSec * 1000, real]
      });
      result = res && res.result ? res.result : { ok: false, reason: '스크립트 결과 없음' };
      // 진짜 입력: 페이지 스크립트는 위치만 찾고, 입력은 디버거로 보냄
      if (real && result.ok) result = await realInputAt(tabId, target, result);
    } catch (e) {
      result = { ok: false, reason: '스크립트 실행 불가 (' + (e.message || e) + ')' };
      if (i + 1 >= tries || !(await tabExists(tabId))) break;
      await new Promise((r) => setTimeout(r, 500));
      await waitForComplete(tabId, 30000);
      if (!(await isStillRunning(run))) return;
      result = null;
    }
  }

  run = (await getRun()) || run; // 실행 중 중지되었는지 확인
  if (!run.running) return;

  if (!result.ok) {
    if (settings.onNotFound === 'skip') {
      run.skipped += 1;
      run.done += 1;
      await log(run, `${label} "${title}": 대상 못 찾음 (${result.reason}) → 건너뜀 (탭 유지)`);
      return advance(run, settings);
    }
    run.running = false;
    clearTimers();
    await chrome.alarms.clear(ALARM);
    await log(run, `${label} "${title}": 대상 못 찾음 (${result.reason}) → 중지`);
    return;
  }

  return afterStep(run, settings, step, steps, label, title, result.method);
}

// 한 단계가 끝난 뒤: 같은 탭의 다음 단계, 또는 닫기 예약. waitMs 가 있으면(대기 단계) 기본 대기 대신 그 시간을 씀
async function afterStep(run, settings, step, steps, label, title, method, waitMs) {
  const custom = typeof waitMs === 'number';
  if (step + 1 < steps) {
    await log(run, `${label} "${title}": 완료 (${method})`);
    run.step = step + 1;
    const targets = run.targets || [];
    const nextIsWait = targets[step + 1] && targets[step + 1].type === 'wait';
    // 다음이 대기 단계면 기본 대기를 더하지 않음 (대기 단계의 초만큼만 기다리도록)
    return schedule(run, custom ? waitMs : nextIsWait ? 0 : secondsToMs(settings.stepDelaySec));
  }

  const isLast = run.index === run.queue.length - 1;
  await log(run, `${label} "${title}": 완료 (${method})` + (isLast ? ' — 마지막 탭이라 닫지 않음' : ''));
  if (isLast) {
    run.done += 1;
    return finish(run);
  }
  run.phase = 'close';
  await schedule(run, custom ? waitMs : secondsToMs(settings.afterClickSec));
}

async function doClose(run) {
  const settings = await getSettings();
  const tabId = run.queue[run.index];
  const no = run.index + 1;

  if (tabId === run.keepTabId || run.index === run.queue.length - 1) {
    await log(run, '마지막 탭은 닫지 않고 종료합니다.');
    return finish(run);
  }

  const tab = await tabExists(tabId);
  if (tab) {
    // 안전장치: 창에 탭이 1개만 남았다면 절대 닫지 않음
    const remaining = await chrome.tabs.query({ windowId: tab.windowId });
    if (remaining.length <= 1) {
      run.running = false;
      await log(run, '창에 탭이 1개만 남아 닫지 않고 종료합니다.');
      clearTimers();
      await chrome.alarms.clear(ALARM);
      return;
    }
    if (!(await isStillRunning(run))) return;
    await chrome.tabs.remove(tabId);
    run.done += 1;
    run.closed = (run.closed || 0) + 1;
    await log(run, `탭 ${no} 닫음 — ${run.done}/${run.total} 완료`);
  } else {
    run.done += 1;
    run.closed = (run.closed || 0) + 1;
    await log(run, `탭 ${no}: 이미 닫혀 있음 — ${run.done}/${run.total} 완료`);
  }
  return advance(run, settings);
}

// ---------- 진짜 입력 (chrome.debugger) ----------
// 개발자 도구와 같은 방식(Input.dispatch*)으로 보낸 입력은 브라우저가 사람이 한 입력처럼 처리합니다(isTrusted = true).
// 좌표는 탭 화면 기준이라 다른 사이트 iframe 위도 그대로 누릅니다. 붙어 있는 동안 탭 위에 "디버깅 중" 띠가 뜹니다.
const attachedTabs = new Set();

async function attachDebugger(tabId) {
  if (attachedTabs.has(tabId)) return;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (e) {
    // 서비스 워커가 다시 깨어나면 Set 은 비어 있지만 디버거는 붙어 있을 수 있음
    if (!/already attached/i.test(String(e && e.message))) throw e;
  }
  attachedTabs.add(tabId);
  await new Promise((r) => setTimeout(r, 500)); // 띠가 생겨 화면 크기가 바뀔 때까지
}

async function detachAll(run) {
  const ids = new Set(attachedTabs);
  for (const id of (run && run.queue) || []) ids.add(id);
  attachedTabs.clear();
  for (const tabId of ids) {
    try { await chrome.debugger.detach({ tabId }); } catch (e) {}
  }
}

if (chrome.debugger && chrome.debugger.onDetach) {
  // 사용자가 띠의 [취소]를 누르거나 탭을 닫으면 떨어짐 → 다음 단계에서 다시 붙임
  chrome.debugger.onDetach.addListener((source) => attachedTabs.delete(source.tabId));
}

function sendCommand(tabId, method, params) {
  return chrome.debugger.sendCommand({ tabId }, method, params);
}

// 키 단계 → Input.dispatchKeyEvent 인자 (keyDown / keyUp)
function keyEventParams(target) {
  const key = target.key;
  const modifiers = (target.alt ? 1 : 0) | (target.ctrl ? 2 : 0) | (target.meta ? 4 : 0) | (target.shift ? 8 : 0);
  const named = {
    Enter: 13, Tab: 9, Backspace: 8, Escape: 27, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Insert: 45, Delete: 46
  };
  let code = key;
  let vk = named[key] || 0;
  if (key.length === 1 && key !== ' ') {
    if (/[a-z]/i.test(key)) { code = 'Key' + key.toUpperCase(); vk = key.toUpperCase().charCodeAt(0); }
    else if (/[0-9]/.test(key)) { code = 'Digit' + key; vk = key.charCodeAt(0); }
    else code = '';
  } else if (key === ' ') code = 'Space';
  const m = /^F([1-9]|1[0-2])$/.exec(key);
  if (m) vk = 111 + Number(m[1]);
  // 글자가 입력되는 키(수정키 없이 누른 글자, Enter)는 text 를 넣어야 입력칸에 들어감
  const plain = !target.ctrl && !target.alt && !target.meta;
  const text = key === 'Enter' ? '\r' : plain && key.length === 1 ? key : '';
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  return [
    { ...base, type: text ? 'keyDown' : 'rawKeyDown', ...(text ? { text, unmodifiedText: text } : {}) },
    { ...base, type: 'keyUp' }
  ];
}

async function realInputAt(tabId, target, located) {
  try {
    if (target.type === 'key') {
      for (const p of keyEventParams(target)) await sendCommand(tabId, 'Input.dispatchKeyEvent', p);
      return { ok: true, method: located.method + ' (진짜 입력)' };
    }
    const x = located.x, y = located.y;
    await sendCommand(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
    await new Promise((r) => setTimeout(r, 50));
    await sendCommand(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await new Promise((r) => setTimeout(r, 60));
    await sendCommand(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    return { ok: true, method: located.method + ` (진짜 클릭 ${x}, ${y})` };
  } catch (e) {
    attachedTabs.delete(tabId);
    return { ok: false, reason: '진짜 입력 실패 (' + (e.message || e) + ')' };
  }
}

// 사람 확인 단계에서 멈춘 실행을 이어감
async function resume() {
  const run = await getRun();
  if (!run || !run.running || !run.paused) return { ok: false, error: '확인을 기다리는 실행이 없습니다.' };
  const settings = await getSettings();
  const steps = (run.targets || []).length;
  const step = run.step || 0;
  const no = run.index + 1;
  const label = steps > 1 ? `탭 ${no} 단계 ${step + 1}/${steps}` : `탭 ${no}`;
  const tab = await tabExists(run.queue[run.index]);
  const title = tab ? (tab.title || tab.url || '').slice(0, 40) : '';
  run.paused = false;
  await afterStep(run, settings, step, steps, label, title, '사람 확인 완료');
  return { ok: true };
}

// ---------- 페이지 안에서 실행되는 클릭 함수 (executeScript 로 주입) ----------
// 주의: 이 함수는 직렬화되어 페이지에서 실행되므로 외부 변수를 참조하면 안 됩니다.
// locateOnly = true 면 클릭하지 않고 클릭할 화면 좌표(x, y)만 돌려줌 (진짜 입력용)
async function clickInPage(target, mode, coordFallback, timeoutMs, locateOnly) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function fire(el, x, y) {
    const base = { bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, screenX: x, screenY: y, button: 0 };
    const P = window.PointerEvent || MouseEvent;
    try { el.dispatchEvent(new P('pointerover', { ...base, pointerType: 'mouse', isPrimary: true })); } catch (e) {}
    el.dispatchEvent(new MouseEvent('mouseover', base));
    try { el.dispatchEvent(new P('pointerdown', { ...base, pointerType: 'mouse', isPrimary: true, buttons: 1 })); } catch (e) {}
    el.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
    if (typeof el.focus === 'function') { try { el.focus({ preventScroll: true }); } catch (e) {} }
    try { el.dispatchEvent(new P('pointerup', { ...base, pointerType: 'mouse', isPrimary: true })); } catch (e) {}
    el.dispatchEvent(new MouseEvent('mouseup', base));
    if (typeof el.click === 'function') el.click(); // click 이벤트는 여기서 1회 발생
    else el.dispatchEvent(new MouseEvent('click', base));
  }

  async function byElement() {
    if (!target.selector) return null;
    const end = Date.now() + timeoutMs;
    let el = null;
    while (true) {
      try { el = document.querySelector(target.selector); } catch (e) { return null; }
      if (el) break;
      if (Date.now() >= end) return null;
      await sleep(250);
    }
    el.scrollIntoView({ block: 'center', inline: 'center' });
    await sleep(100);
    const r = el.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2);
    const y = Math.round(r.top + r.height / 2);
    // 요소 위에 다른 요소가 덮고 있으면 그 지점의 실제 요소(자식 등)에 이벤트 발생
    const hit = document.elementFromPoint(x, y);
    const dest = hit && (hit === el || el.contains(hit)) ? hit : el;
    if (!locateOnly) fire(dest, x, y);
    return { ok: true, x, y, method: '요소: ' + target.selector };
  }

  async function byCoords() {
    if (typeof target.pageX !== 'number') return null;
    window.scrollTo(target.scrollX || 0, target.scrollY || 0);
    await sleep(100);
    let x = target.pageX - window.scrollX;
    let y = target.pageY - window.scrollY;
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) {
      window.scrollTo(target.pageX - window.innerWidth / 2, target.pageY - window.innerHeight / 2);
      await sleep(100);
      x = target.pageX - window.scrollX;
      y = target.pageY - window.scrollY;
    }
    const end = Date.now() + timeoutMs;
    let el = null;
    while (!(el = document.elementFromPoint(x, y))) {
      if (Date.now() >= end) return null;
      await sleep(250);
    }
    if (!locateOnly) fire(el, x, y);
    return { ok: true, x, y, method: `좌표 (${target.pageX}, ${target.pageY}) → <${el.tagName.toLowerCase()}>` };
  }

  if (!target) return { ok: false, reason: '저장된 대상 없음' };
  let res = null;
  if (mode === 'coords') {
    res = await byCoords();
    if (!res) return { ok: false, reason: '좌표 위치에 요소 없음' };
    return res;
  }
  res = await byElement();
  if (res) return res;
  if (coordFallback) {
    res = await byCoords();
    if (res) { res.method += ' (요소를 못 찾아 좌표로 대체)'; return res; }
  }
  return { ok: false, reason: '선택자에 맞는 요소 없음: ' + target.selector };
}

// 키보드 단축키를 페이지의 포커스된 요소에 보냅니다 (executeScript 로 주입, 외부 변수 참조 금지).
// 페이지가 듣는 키 이벤트만 동작하며, 브라우저 자체 단축키(Ctrl+T 등)는 보낼 수 없습니다.
// locateOnly = true 면 보내지 않고 포커스된 요소만 알려 줌 (진짜 입력은 디버거가 보냄)
function keyInPage(target, mode, coordFallback, timeoutMs, locateOnly) {
  if (!target || !target.key) return { ok: false, reason: '키가 지정되지 않음' };
  const el = document.activeElement && document.activeElement !== document.documentElement
    ? document.activeElement : document.body;
  const key = target.key;
  const name = [target.ctrl && 'Ctrl', target.alt && 'Alt', target.shift && 'Shift', target.meta && 'Meta', key]
    .filter(Boolean).join('+');
  if (locateOnly) return { ok: true, method: '키 ' + name + ' → <' + el.tagName.toLowerCase() + '>' };
  const code = key.length === 1
    ? (/[a-z]/i.test(key) ? 'Key' + key.toUpperCase() : /[0-9]/.test(key) ? 'Digit' + key : '')
    : key;
  const init = { key, code, bubbles: true, cancelable: true, composed: true,
    ctrlKey: !!target.ctrl, shiftKey: !!target.shift, altKey: !!target.alt, metaKey: !!target.meta };
  const notCancelled = el.dispatchEvent(new KeyboardEvent('keydown', init));
  if (key.length === 1 || key === 'Enter') el.dispatchEvent(new KeyboardEvent('keypress', init));
  el.dispatchEvent(new KeyboardEvent('keyup', init));
  // 가짜 Enter 는 폼을 보내지 않으므로, 입력칸에서 Enter 면 폼 제출을 대신 해 줌
  if (notCancelled && key === 'Enter' && !target.ctrl && !target.alt && !target.meta && el.form
      && el.tagName === 'INPUT' && typeof el.form.requestSubmit === 'function') {
    el.form.requestSubmit();
  }
  return { ok: true, method: '키 ' + name + ' → <' + el.tagName.toLowerCase() + '>' };
}

// ---------- 메시지 ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === 'start') {
      sendResponse(await start(msg.windowId, msg.activeTabId));
    } else if (msg.type === 'resume') {
      sendResponse(await resume());
    } else if (msg.type === 'stop') {
      await stop();
      sendResponse({ ok: true });
    } else if (msg.type === 'pickResult') {
      // 고른 위치를 다음 단계로 추가
      const targets = (await getTargets()).concat(msg.target);
      await chrome.storage.local.set({ targets });
      await chrome.storage.local.remove('target');
      sendResponse({ ok: true });
    } else {
      sendResponse({ ok: false });
    }
  })();
  return true;
});
