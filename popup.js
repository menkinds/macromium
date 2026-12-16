const DEFAULTS = {
  initialDelaySec: 0,
  delaySec: 5,
  afterClickSec: 1,
  stepDelaySec: 1,
  order: 'current',
  clickMode: 'element',
  coordFallback: true,
  onNotFound: 'stop',
  findTimeoutSec: 5
};
const FIELDS = ['initialDelaySec', 'delaySec', 'afterClickSec', 'stepDelaySec', 'findTimeoutSec', 'order', 'clickMode', 'coordFallback', 'onNotFound'];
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
  renderTargets(Array.isArray(targets) ? targets : (target ? [target] : []));
  renderRun(run);
}

async function saveSettings() {
  const s = {};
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
  $('pick').textContent = currentTargets.length ? '단계 추가' : '위치 지정';
  if (!currentTargets.length) {
    box.textContent = '저장된 단계 없음 — [위치 지정]으로 클릭할 곳을 고르거나, 키·새로고침 단계를 추가하세요.';
    return;
  }
  currentTargets.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'step';
    const text = document.createElement('span');
    text.textContent = `${i + 1}. ${describeStep(t)}`;
    const up = document.createElement('button');
    up.className = 'link';
    up.textContent = '↑';
    up.title = `${i + 1}단계를 위로`;
    up.disabled = i === 0;
    up.addEventListener('click', () => moveTarget(i, -1));
    const down = document.createElement('button');
    down.className = 'link';
    down.textContent = '↓';
    down.title = `${i + 1}단계를 아래로`;
    down.disabled = i === currentTargets.length - 1;
    down.addEventListener('click', () => moveTarget(i, 1));
    const del = document.createElement('button');
    del.className = 'link';
    del.textContent = '삭제';
    del.title = `${i + 1}단계 삭제`;
    del.addEventListener('click', () => removeTarget(i));
    const tools = document.createElement('span');
    tools.className = 'tools';
    tools.append(up, down, del);
    row.append(text, tools);
    box.appendChild(row);
  });
}

function comboName(k) {
  const key = k.key.length === 1 ? k.key.toUpperCase() : k.key === ' ' ? 'Space' : k.key;
  return [k.ctrl && 'Ctrl', k.alt && 'Alt', k.shift && 'Shift', k.meta && 'Meta', key].filter(Boolean).join('+');
}

function describeStep(t) {
  if (t.type === 'reload') return '새로고침';
  if (t.type === 'key') return '키 ' + comboName(t);
  const desc = t.text ? ` "${t.text}"` : '';
  return `클릭 ${t.selector}\n   (${t.pageX}, ${t.pageY}) <${t.tag}>${desc}`;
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

$('pick').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['picker.js'] });
    window.close(); // 페이지를 클릭할 수 있도록 팝업 닫기
  } catch (e) {
    showError('이 페이지에서는 위치를 지정할 수 없습니다. (' + (e.message || e) + ')');
  }
});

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

$('stop').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'stop' });
});

for (const f of FIELDS) $(f).addEventListener('change', saveSettings);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.targets) renderTargets(changes.targets.newValue);
  if (changes.run) renderRun(changes.run.newValue);
});

loadAll();
