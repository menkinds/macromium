const DEFAULTS = {
  initialDelaySec: 0,
  delaySec: 5,
  afterClickSec: 1,
  stepDelaySec: 1,
  order: 'current',
  clickMode: 'element',
  coordFallback: true,
  onNotFound: 'stop',
  findTimeoutSec: 5,
  realInput: false
};
// clickMode 는 화면에서 고르지 않습니다(요소 찾기·위치 지정 버튼이 단계마다 mode 를 정함). mode 없는 예전 단계용으로만 남겨 둡니다.
const FIELDS = ['initialDelaySec', 'delaySec', 'afterClickSec', 'stepDelaySec', 'findTimeoutSec', 'order', 'coordFallback', 'onNotFound', 'realInput'];
const $ = (id) => document.getElementById(id);
let currentRun = null;

async function loadAll() {
  const { settings, targets, target, run } = await chrome.storage.local.get(['settings', 'targets', 'target', 'run']);
  const s = { ...DEFAULTS, ...(settings || {}) };
  for (const f of FIELDS) {
    const el = $(f);
    if (el.type === 'checkbox') el.checked = !!s[f];
    else el.value = s[f];
  }
  defaultMode = s.clickMode;
  renderTargets(Array.isArray(targets) ? targets : (target ? [target] : []));
  renderRun(run);
}

async function saveSettings() {
  const { settings: old } = await chrome.storage.local.get('settings');
  const s = { ...(old || {}) };
  for (const f of FIELDS) {
    const el = $(f);
    if (el.type === 'checkbox') s[f] = el.checked;
    else if (el.type === 'number') {
      const n = parseFloat(el.value);
      s[f] = Number.isFinite(n) && n >= 0 ? n : DEFAULTS[f];
    } else s[f] = el.value;
  }
  await chrome.storage.local.set({ settings: s });
}

let currentTargets = [];
function renderTargets(list) {
  currentTargets = list || [];
  const box = $('target');
  box.textContent = '';
  if (!currentTargets.length) {
    box.textContent = '단계가 없습니다. 아래에서 클릭 위치·대기·키·새로고침을 추가하세요.';
    box.classList.add('empty');
    return;
  }
  box.classList.remove('empty');
  currentTargets.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'step';
    const no = document.createElement('span');
    no.className = 'no';
    no.textContent = i + 1;
    const badge = document.createElement('span');
    badge.className = 'badge ' + stepKind(t) + (stepKind(t) === 'click' ? ' ' + effectiveMode(t) : '');
    badge.textContent = stepLabel(t);
    const body = document.createElement('span');
    body.className = 'body';
    body.textContent = describeStep(t);
    const tools = document.createElement('span');
    tools.className = 'tools';
    tools.append(
      iconButton('↑', `${i + 1}단계를 위로`, i === 0, () => moveTarget(i, -1)),
      iconButton('↓', `${i + 1}단계를 아래로`, i === currentTargets.length - 1, () => moveTarget(i, 1)),
      iconButton('✕', `${i + 1}단계 삭제`, false, () => removeTarget(i))
    );
    row.append(no, badge, body, tools);
    box.appendChild(row);
  });
}

function iconButton(text, title, disabled, onClick) {
  const b = document.createElement('button');
  b.className = 'icon';
  b.textContent = text;
  b.title = title;
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

function stepKind(t) {
  return t.type === 'reload' || t.type === 'key' || t.type === 'wait' || t.type === 'pause' ? t.type : 'click';
}

let defaultMode = 'element';
function effectiveMode(t) {
  return t.mode || defaultMode;
}

function stepLabel(t) {
  const kind = stepKind(t);
  if (kind === 'reload') return '새로고침';
  if (kind === 'key') return '키';
  if (kind === 'wait') return '대기';
  if (kind === 'pause') return '확인';
  return effectiveMode(t) === 'coords' ? '좌표' : '요소';
}

function comboName(k) {
  const key = k.key.length === 1 ? k.key.toUpperCase() : k.key === ' ' ? 'Space' : k.key;
  return [k.ctrl && 'Ctrl', k.alt && 'Alt', k.shift && 'Shift', k.meta && 'Meta', key].filter(Boolean).join('+');
}

function describeStep(t) {
  const kind = stepKind(t);
  if (kind === 'reload') return '로딩까지 대기';
  if (kind === 'key') return comboName(t);
  if (kind === 'wait') return `${Number(t.sec) || 0}초 기다리기`;
  if (kind === 'pause') return '직접 처리 후 [계속]';
  if (effectiveMode(t) === 'coords') return `(${t.pageX}, ${t.pageY})`;
  const desc = t.text ? ` "${t.text}"` : '';
  return `${t.selector}${desc}`;
}

async function saveTargets(targets) {
  await chrome.storage.local.set({ targets });
  await chrome.storage.local.remove('target');
}

async function moveTarget(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= currentTargets.length) return;
  const targets = currentTargets.slice();
  [targets[i], targets[j]] = [targets[j], targets[i]];
  await saveTargets(targets);
}

async function addStep(step) {
  await saveTargets(currentTargets.concat(step));
}

async function removeTarget(i) {
  const targets = currentTargets.filter((_, k) => k !== i);
  await chrome.storage.local.set({ targets });
  await chrome.storage.local.remove('target');
}

function renderRun(run) {
  currentRun = run || null;
  const running = !!(run && run.running);
  $('start').disabled = running;
  $('stop').disabled = !running;
  $('resume').hidden = !(running && run.paused);
  renderCountdown();
  if (!run) {
    $('progress').textContent = '대기 중'; $('progressBar').style.width = '0';
    $('status').textContent = ''; $('log').textContent = ''; return;
  }
  $('progress').textContent = `${run.done}/${run.total} 완료` + (running ? ' · 실행 중' : '');
  $('progressBar').style.width = (run.total ? (run.done / run.total) * 100 : 0) + '%';
  $('status').textContent = run.status || '';
  $('status').classList.remove('error');
  $('log').textContent = (run.log || []).join('\n');
  $('log').scrollTop = $('log').scrollHeight;
}

// 다음 실행까지 남은 시간 (링 + 숫자)
function renderCountdown() {
  const run = currentRun;
  const bar = $('ringBar');
  if (!run || !run.running) {
    $('countdown').textContent = run && run.total && run.done >= run.total ? '✓' : '–';
    $('countLabel').textContent = run && !run.running && run.total ? '멈춤' : '대기 중';
    if (run && run.total && run.done >= run.total) $('countLabel').textContent = '완료';
    bar.style.strokeDashoffset = 100;
    return;
  }
  if (run.paused) {
    $('countdown').textContent = 'II';
    $('countLabel').textContent = '확인 대기';
    bar.style.strokeDashoffset = 0;
    return;
  }
  const left = Math.max(0, run.nextAt - Date.now());
  const stepNo = run.steps > 1 && run.phase !== 'close' ? ` ${(run.step || 0) + 1}/${run.steps}` : '';
  if (left <= 0) {
    $('countdown').textContent = '…';
    $('countLabel').textContent = run.phase === 'close' ? '닫는 중' : '클릭 중' + stepNo;
    bar.style.strokeDashoffset = 0;
    return;
  }
  $('countdown').textContent = Math.ceil(left / 1000);
  $('countLabel').textContent = run.phase === 'close' ? '초 뒤 닫기' : '초 뒤 클릭' + stepNo;
  const total = run.waitMs || left;
  bar.style.strokeDashoffset = (left / total) * 100;
}
setInterval(renderCountdown, 200);

function showError(msg) {
  $('status').textContent = msg;
  $('status').classList.add('error');
}

// 요소 찾기(pick)와 위치 지정(pickCoords)은 서로 다른 고르기 화면을 띄웁니다.
async function startPicker(mode) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (m) => { window.__tccPickMode = m; },
      args: [mode]
    });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['picker.js'] });
    window.close(); // 페이지를 클릭할 수 있도록 팝업 닫기
  } catch (e) {
    showError('이 페이지에서는 고를 수 없습니다. (' + (e.message || e) + ')');
  }
}
$('pick').addEventListener('click', () => startPicker('element'));
$('pickCoords').addEventListener('click', () => startPicker('coords'));

// 키 입력칸: 누른 조합을 기억해 두었다가 [키 추가]로 단계에 넣음
let pendingKey = null;
$('keyCombo').addEventListener('keydown', (e) => {
  e.preventDefault();
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
  pendingKey = { type: 'key', key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey };
  $('keyCombo').value = comboName(pendingKey);
});

$('addKey').addEventListener('click', async () => {
  if (!pendingKey) { showError('키 입력칸을 누르고 보낼 키를 눌러 주세요.'); return; }
  await addStep(pendingKey);
  pendingKey = null;
  $('keyCombo').value = '';
});

$('addReload').addEventListener('click', () => addStep({ type: 'reload' }));
$('addPause').addEventListener('click', () => addStep({ type: 'pause' }));

$('addWait').addEventListener('click', async () => {
  const sec = parseFloat($('waitSec').value);
  if (!Number.isFinite(sec) || sec <= 0) { showError('대기 시간을 0보다 큰 초로 넣어 주세요.'); return; }
  await addStep({ type: 'wait', sec });
});

$('openFiles').addEventListener('click', () => chrome.tabs.create({ url: 'manage.html' }));

$('clearTarget').addEventListener('click', async () => {
  await chrome.storage.local.set({ targets: [] });
  await chrome.storage.local.remove('target');
});

$('start').addEventListener('click', async () => {
  await saveSettings();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const res = await chrome.runtime.sendMessage({ type: 'start', windowId: tab.windowId, activeTabId: tab.id });
  if (!res || !res.ok) showError((res && res.error) || '시작하지 못했습니다.');
});

$('resume').addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'resume' });
  if (!res || !res.ok) showError((res && res.error) || '이어서 하지 못했습니다.');
});

$('stop').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'stop' });
});

for (const f of FIELDS) $(f).addEventListener('change', saveSettings);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.settings && changes.settings.newValue) {
    defaultMode = changes.settings.newValue.clickMode || 'element';
    renderTargets(currentTargets);
  }
  if (changes.targets) renderTargets(changes.targets.newValue);
  if (changes.run) renderRun(changes.run.newValue);
});

loadAll();
