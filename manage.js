// 설정 파일 관리: 사용자가 고른 폴더(File System Access API)에 단계·설정을 .json 파일로 저장하고 불러옵니다.
// 고른 폴더 핸들은 IndexedDB 에 기억해 두고, 다음에 열 때 권한만 다시 받습니다.

const FORMAT = 'macromium-config';
const $ = (id) => document.getElementById(id);
let dir = null;

// ---------- 파일 내용 (테스트 대상) ----------
function buildConfig(settings, targets) {
  return { format: FORMAT, version: 1, savedAt: new Date().toISOString(), settings: settings || {}, targets: targets || [] };
}

function parseConfig(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('JSON 형식이 아닙니다.'); }
  if (!data || data.format !== FORMAT) throw new Error('이 확장의 설정 파일이 아닙니다.');
  if (!Array.isArray(data.targets)) throw new Error('단계 목록이 없습니다.');
  return { settings: data.settings && typeof data.settings === 'object' ? data.settings : {}, targets: data.targets };
}

function safeFileName(name) {
  const base = String(name || '').trim().replace(/\.json$/i, '').replace(/[\\/:*?"<>|]/g, '_');
  return base ? base + '.json' : '';
}

// ---------- 폴더 핸들 기억 (IndexedDB) ----------
function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('macromium', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    };
  });
}
const saveHandle = (h) => idb('readwrite', (s) => s.put(h, 'dir'));
const loadHandle = () => idb('readonly', (s) => s.get('dir'));

// ---------- 화면 ----------
function say(msg, error) {
  $('status').textContent = msg;
  $('status').style.color = error ? 'var(--danger)' : 'var(--leaf)';
}

async function useFolder(handle) {
  dir = handle;
  $('folderName').textContent = handle.name;
  const ok = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
  $('regrant').hidden = ok;
  if (ok) await listFiles();
  else $('files').textContent = '[폴더 다시 열기]를 눌러 권한을 허용하세요.';
}

async function listFiles() {
  const box = $('files');
  box.textContent = '';
  const items = [];
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'file' && /\.json$/i.test(name)) {
      const f = await h.getFile();
      items.push({ name, h, time: f.lastModified });
    }
  }
  items.sort((a, b) => b.time - a.time);
  box.classList.toggle('empty', !items.length);
  if (!items.length) { box.textContent = '이 폴더에 .json 설정 파일이 없습니다.'; return; }
  for (const it of items) {
    const row = document.createElement('div');
    row.className = 'file';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = it.name.replace(/\.json$/i, '');
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = new Date(it.time).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
    const load = document.createElement('button');
    load.className = 'add';
    load.textContent = '불러오기';
    load.addEventListener('click', () => loadFile(it));
    const del = document.createElement('button');
    del.className = 'icon';
    del.textContent = '✕';
    del.title = '파일 삭제';
    del.addEventListener('click', () => deleteFile(it));
    row.append(name, meta, load, del);
    box.appendChild(row);
  }
}

async function loadFile(it) {
  try {
    const cfg = parseConfig(await (await it.h.getFile()).text());
    const { run } = await chrome.storage.local.get('run');
    if (run && run.running) { say('실행 중에는 불러올 수 없습니다. 먼저 중지하세요.', true); return; }
    await chrome.storage.local.set({ settings: cfg.settings, targets: cfg.targets });
    await chrome.storage.local.remove('target');
    $('fileName').value = it.name.replace(/\.json$/i, '');
    await showCount();
    say(`"${it.name}" 을(를) 불러왔습니다. 단계 ${cfg.targets.length}개.`);
  } catch (e) {
    say(`불러오지 못했습니다: ${e.message || e}`, true);
  }
}

async function deleteFile(it) {
  if (!confirm(`"${it.name}" 파일을 지울까요?`)) return;
  await dir.removeEntry(it.name);
  say(`"${it.name}" 을(를) 지웠습니다.`);
  await listFiles();
}

async function showCount() {
  const { targets } = await chrome.storage.local.get('targets');
  $('stepCount').textContent = Array.isArray(targets) ? targets.length : 0;
}

$('pickFolder').addEventListener('click', async () => {
  try {
    const handle = await window.showDirectoryPicker({ id: 'macromium', mode: 'readwrite' });
    await saveHandle(handle);
    await useFolder(handle);
    say('폴더를 선택했습니다.');
  } catch (e) {
    if (e && e.name !== 'AbortError') say('폴더를 열지 못했습니다: ' + (e.message || e), true);
  }
});

$('regrant').addEventListener('click', async () => {
  if ((await dir.requestPermission({ mode: 'readwrite' })) === 'granted') await useFolder(dir);
});

$('saveFile').addEventListener('click', async () => {
  if (!dir) { say('먼저 폴더를 선택하세요.', true); return; }
  const name = safeFileName($('fileName').value);
  if (!name) { say('파일 이름을 넣어 주세요.', true); return; }
  const { settings, targets } = await chrome.storage.local.get(['settings', 'targets']);
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(buildConfig(settings, targets), null, 2));
  await w.close();
  say(`"${name}" 에 저장했습니다.`);
  await listFiles();
});

$('refresh').addEventListener('click', () => dir && listFiles());

showCount();
loadHandle().then((h) => h && useFolder(h)).catch(() => {});
