// 페이지에 주입되어 클릭할 곳을 고릅니다. 고르는 방식은 window.__tccPickMode 로 정합니다.
//  'element': 요소 찾기 — 마우스 아래 요소를 강조하고, 클릭한 요소의 선택자를 저장
//  'coords' : 위치 지정 — 십자선만 보이고, 클릭한 지점의 좌표만 저장 (요소 정보 없음)
(() => {
  if (window.__tccPickerActive) return;
  window.__tccPickerActive = true;
  const MODE = window.__tccPickMode === 'coords' ? 'coords' : 'element';

  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #dc2626;' +
    'background:rgba(220,38,38,0.12);border-radius:2px;transition:all 40ms;display:none;';
  const tip = document.createElement('div');
  tip.textContent = MODE === 'coords'
    ? '위치 지정: 클릭할 지점을 누르세요 (Esc: 취소)'
    : '요소 찾기: 클릭할 요소를 누르세요 (Esc: 취소)';
  tip.style.cssText =
    'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;' +
    'background:#111827;color:#fff;font:13px/1.4 sans-serif;padding:6px 12px;border-radius:6px;' +
    'pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.3);';
  // 위치 지정용 십자선과 좌표 표시
  const lineCss = 'position:fixed;pointer-events:none;z-index:2147483647;background:rgba(37,99,235,.8);display:none;';
  const hLine = document.createElement('div');
  hLine.style.cssText = lineCss + 'left:0;right:0;height:1px;';
  const vLine = document.createElement('div');
  vLine.style.cssText = lineCss + 'top:0;bottom:0;width:1px;';
  const coordTip = document.createElement('div');
  coordTip.style.cssText =
    'position:fixed;pointer-events:none;z-index:2147483647;background:#1d4ed8;color:#fff;' +
    'font:12px/1.3 monospace;padding:2px 6px;border-radius:4px;display:none;';
  // 위치 지정: 화면 전체를 덮는 투명 판. 다른 사이트 iframe(캡차 등) 위에서도 마우스 위치를 받기 위함
  const catcher = document.createElement('div');
  catcher.style.cssText =
    'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483646;background:transparent;cursor:crosshair;';
  const overlays = MODE === 'coords' ? [catcher, hLine, vLine, coordTip] : [box];
  const prevCursor = document.documentElement.style.cursor;
  if (MODE === 'coords') document.documentElement.style.cursor = 'crosshair';
  for (const el of overlays.concat(tip)) document.documentElement.appendChild(el);

  function isUnique(sel) {
    try { return document.querySelectorAll(sel).length === 1; } catch (e) { return false; }
  }

  function buildSelector(el) {
    if (!(el instanceof Element)) return null;
    const tag = el.tagName.toLowerCase();
    // 1) id
    if (el.id) {
      const s = '#' + CSS.escape(el.id);
      if (isUnique(s)) return s;
    }
    // 2) 고유한 속성
    const attrs = ['data-testid', 'data-test', 'data-qa', 'data-cy', 'data-id', 'name',
      'aria-label', 'title', 'alt', 'href', 'value', 'type', 'role', 'placeholder'];
    for (const a of attrs) {
      const v = el.getAttribute(a);
      if (v == null || v === '' || v.length > 200) continue;
      const s = `${tag}[${a}="${CSS.escape(v)}"]`;
      if (isUnique(s)) return s;
    }
    // 3) nth-of-type 경로 (고유 id를 가진 조상이 있으면 거기서 시작)
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      if (cur !== el && cur.id && isUnique('#' + CSS.escape(cur.id))) {
        parts.unshift('#' + CSS.escape(cur.id));
        break;
      }
      const t = cur.tagName.toLowerCase();
      let part = t;
      const parent = cur.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      const sel = parts.join(' > ');
      if (isUnique(sel) && document.querySelector(sel) === el) return sel;
      cur = parent;
    }
    const sel = parts.join(' > ');
    return sel || tag;
  }

  function onMove(e) {
    if (MODE === 'coords') {
      const x = Math.round(e.clientX), y = Math.round(e.clientY);
      hLine.style.display = vLine.style.display = coordTip.style.display = 'block';
      hLine.style.top = y + 'px';
      vLine.style.left = x + 'px';
      coordTip.textContent = `(${Math.round(x + window.scrollX)}, ${Math.round(y + window.scrollY)})`;
      coordTip.style.left = (x + 12) + 'px';
      coordTip.style.top = (y + 12) + 'px';
      return;
    }
    const el = e.target;
    if (!(el instanceof Element)) return;
    const r = el.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
  }

  function block(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }

  function cleanup() {
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('mousedown', block, true);
    window.removeEventListener('mouseup', block, true);
    window.removeEventListener('pointerdown', block, true);
    window.removeEventListener('pointerup', block, true);
    window.removeEventListener('keydown', onKey, true);
    for (const el of overlays.concat(tip)) el.remove();
    document.documentElement.style.cursor = prevCursor;
    window.__tccPickerActive = false;
  }

  function onClick(e) {
    block(e);
    const pos = {
      clientX: Math.round(e.clientX),
      clientY: Math.round(e.clientY),
      pageX: Math.round(e.clientX + window.scrollX),
      pageY: Math.round(e.clientY + window.scrollY),
      scrollX: Math.round(window.scrollX),
      scrollY: Math.round(window.scrollY),
      url: location.href,
      pickedAt: Date.now()
    };
    let target, label;
    if (MODE === 'coords') {
      target = { mode: 'coords', ...pos };
      label = `좌표 (${pos.pageX}, ${pos.pageY})`;
    } else {
      const el = e.target;
      const selector = buildSelector(el);
      const text = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 60);
      // 좌표는 '요소를 못 찾으면 좌표로 클릭' 설정을 켰을 때만 쓰입니다.
      target = { mode: 'element', selector, tag: el.tagName ? el.tagName.toLowerCase() : '', text, ...pos };
      label = '요소 ' + selector;
    }
    cleanup();
    chrome.runtime.sendMessage({ type: 'pickResult', target });
    const done = document.createElement('div');
    done.textContent = '저장되었습니다: ' + label;
    done.style.cssText = tip.style.cssText + 'background:#065f46;';
    document.documentElement.appendChild(done);
    setTimeout(() => done.remove(), 2000);
  }

  function onKey(e) {
    if (e.key === 'Escape') { block(e); cleanup(); }
  }

  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('mousedown', block, true);
  window.addEventListener('mouseup', block, true);
  window.addEventListener('pointerdown', block, true);
  window.addEventListener('pointerup', block, true);
  window.addEventListener('keydown', onKey, true);
})();
