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
    box.textContent = '저장된 위치 없음 — [위치 지정]을 눌러 페이지에서 클릭할 곳을 선택하세요.';
    return;
  }
  currentTargets.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'step';
    const text = document.createElement('span');
    const desc = t.text ? ` "${t.text}"` : '';
    text.textContent = `${i + 1}. ${t.selector}\n   (${t.pageX}, ${t.pageY}) <${t.tag}>${desc}`;
    const del = document.createElement('button');
    del.className = 'link';
    del.textContent = '삭제';
    del.title = `${i + 1}단계 삭제`;
    del.addEventListener('click', () => removeTarget(i));
    row.append(text, del);
    box.appendChild(row);
  });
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
    $('countdown').textContent = run && run.total && run.done === run.total ? '✓' : '–';
    $('countLabel').textContent = run && !run.running && run.total ? '멈춤' : '대기 중';
    if (run && run.total && run.done === run.total) $('countLabel').textContent = '완료';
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
