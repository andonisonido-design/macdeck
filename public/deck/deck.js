import { renderIcon } from '/shared/icons.js';

const connDot = document.getElementById('conn-dot');
const hostLabel = document.getElementById('host-label');
const pageTabsEl = document.getElementById('page-tabs');
const deckGridEl = document.getElementById('deck-grid');
const toastEl = document.getElementById('toast');
const authOverlay = document.getElementById('auth-overlay');
const authMessage = document.getElementById('auth-message');
const tokenForm = document.getElementById('token-form');
const tokenInput = document.getElementById('token-input');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnWakeLock = document.getElementById('btn-wakelock');

// Extract & persist pairing token from QR URL
const params = new URLSearchParams(window.location.search);
let token = params.get('token') || localStorage.getItem('macdeck_token') || '';
if (params.get('token')) {
  localStorage.setItem('macdeck_token', params.get('token'));
  // Clean URL bar while keeping token saved
  try {
    const cleanUrl = `${window.location.pathname}`;
    window.history.replaceState({}, '', cleanUrl);
  } catch {}
}

const state = {
  pages: [],
  appearance: { haptics: true, keepAwake: true, showLabels: true },
  activePageId: localStorage.getItem('macdeck_page') || null,
  telemetry: null,
  obs: null,
  hostname: 'Mac',
  connected: false
};

let ws = null;
let reconnectTimer = null;
let toastTimer = null;
let wakeLockSentinel = null;
let keepAwakeWanted = true;

// Register service worker for PWA installability
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/deck/sw.js').catch(() => {});
}

function getDeviceName() {
  const ua = navigator.userAgent || '';
  const m = ua.match(/Android[^;]*;\s*([^)]+)/i);
  if (m && m[1]) return m[1].split('Build')[0].trim().slice(0, 32);
  return 'Android';
}

function vibrate(pattern = 14) {
  if (state.appearance?.haptics !== false && navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch {}
  }
}

function showToast(text, isError = false) {
  toastEl.textContent = text;
  toastEl.classList.toggle('err', isError);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2100);
}

async function requestWakeLock() {
  if (!keepAwakeWanted || !('wakeLock' in navigator)) return;
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    btnWakeLock.classList.add('active');
    wakeLockSentinel.addEventListener('release', () => {
      btnWakeLock.classList.remove('active');
    });
  } catch {
    btnWakeLock.classList.remove('active');
  }
}

async function releaseWakeLock() {
  if (wakeLockSentinel) {
    try { await wakeLockSentinel.release(); } catch {}
    wakeLockSentinel = null;
  }
  btnWakeLock.classList.remove('active');
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && keepAwakeWanted) {
    requestWakeLock();
  }
});

btnWakeLock.addEventListener('click', () => {
  keepAwakeWanted = !keepAwakeWanted;
  if (keepAwakeWanted) {
    requestWakeLock();
    showToast('Pantalla activa activada');
  } else {
    releaseWakeLock();
    showToast('Pantalla activa desactivada');
  }
});

btnFullscreen.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      btnFullscreen.classList.add('active');
    } else {
      await document.exitFullscreen();
      btnFullscreen.classList.remove('active');
    }
  } catch {
    showToast('Añade a pantalla de inicio para pantalla completa');
  }
});

function getActivePage() {
  if (!state.pages.length) return null;
  return state.pages.find((p) => p.id === state.activePageId) || state.pages[0];
}

function selectPage(pageId) {
  if (!state.pages.some((p) => p.id === pageId)) return;
  state.activePageId = pageId;
  localStorage.setItem('macdeck_page', pageId);
  renderTabs();
  renderGrid();
}

function renderTabs() {
  const active = getActivePage();
  pageTabsEl.innerHTML = state.pages
    .map(
      (p) => `
      <button class="page-tab ${active && p.id === active.id ? 'active' : ''}" data-page-id="${p.id}">
        ${renderIcon(p.icon || 'grid', 'tab-icon')}
        <span>${escapeHtml(p.name)}</span>
      </button>
    `
    )
    .join('');

  for (const el of pageTabsEl.querySelectorAll('.page-tab')) {
    el.addEventListener('click', () => {
      vibrate(8);
      selectPage(el.dataset.pageId);
    });
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildWidgetContent(btn) {
  const tel = state.telemetry;
  const obs = state.obs;
  const showLabels = state.appearance?.showLabels !== false;

  if (btn.widget === 'cpu' && tel) {
    return {
      html: `
        <span class="live-badge">CPU</span>
        <div class="widget-value">${tel.cpu}%</div>
        <div class="widget-bar"><span style="width:${tel.cpu}%"></span></div>
        ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || 'CPU')}</div>` : ''}
      `
    };
  }

  if (btn.widget === 'ram' && tel) {
    const pct = tel.ram?.percent ?? 0;
    return {
      html: `
        <span class="live-badge">RAM</span>
        <div class="widget-value">${pct}%</div>
        <div class="widget-bar"><span style="width:${pct}%"></span></div>
        <div class="widget-sub">${tel.ram?.usedGb ?? 0} / ${tel.ram?.totalGb ?? 0} GB</div>
      `
    };
  }

  if (btn.widget === 'battery' && tel) {
    const batt = tel.battery;
    const pct = batt?.present && batt.percent !== null ? batt.percent : null;
    return {
      html: `
        <span class="live-badge ${batt?.charging ? 'green' : ''}">${batt?.charging ? '⚡ CARGA' : 'MAC'}</span>
        <div class="widget-value">${pct !== null ? `${pct}%` : 'AC'}</div>
        ${pct !== null ? `<div class="widget-bar"><span style="width:${pct}%"></span></div>` : ''}
        ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || 'Batería')}</div>` : ''}
      `
    };
  }

  if (btn.widget === 'volume' && tel) {
    const v = tel.volume || { percent: 0, muted: false };
    return {
      html: `
        <span class="live-badge ${v.muted ? 'red' : ''}">${v.muted ? 'MUTE' : 'VOL'}</span>
        <div class="widget-value">${v.muted ? '0%' : `${v.percent}%`}</div>
        <div class="widget-bar"><span style="width:${v.muted ? 0 : v.percent}%"></span></div>
        ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || 'Volumen')}</div>` : ''}
      `
    };
  }

  if (btn.widget === 'now_playing' && tel) {
    const np = tel.nowPlaying || {};
    const hasTrack = Boolean(np.title);
    return {
      html: `
        <span class="live-badge ${np.playing ? 'green' : ''}">${np.playing ? '▶ PLAY' : np.app || 'MEDIA'}</span>
        <div class="key-icon-wrap">${renderIcon(btn.icon || 'music')}</div>
        <div class="key-label">${escapeHtml(hasTrack ? np.title : btn.label || 'Sin música')}</div>
        ${hasTrack ? `<div class="widget-sub">${escapeHtml(np.artist || np.app)}</div>` : ''}
      `
    };
  }

  if (btn.widget === 'clock') {
    const nowStr =
      tel?.clock || new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
    return {
      html: `
        <div class="widget-value">${escapeHtml(nowStr)}</div>
        ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || 'Reloj')}</div>` : ''}
      `
    };
  }

  if (btn.widget === 'obs_status') {
    const online = Boolean(obs?.connected);
    return {
      extraClass: online ? 'live-active' : '',
      html: `
        <span class="live-badge ${online ? 'green' : ''}">${online ? 'OBS ON' : 'OFF'}</span>
        <div class="key-icon-wrap">${renderIcon(btn.icon || 'radio')}</div>
        <div class="key-label">${escapeHtml(online && obs.currentScene ? obs.currentScene : btn.label || 'OBS')}</div>
      `
    };
  }

  if (btn.widget === 'obs_stream') {
    const live = Boolean(obs?.streaming);
    return {
      extraClass: live ? 'live-alert' : '',
      html: `
        <span class="live-badge ${live ? 'red' : ''}">${live ? 'EN VIVO' : 'OFF'}</span>
        <div class="key-icon-wrap">${renderIcon(btn.icon || 'broadcast')}</div>
        ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || 'Directo')}</div>` : ''}
      `
    };
  }

  if (btn.widget === 'obs_record') {
    const rec = Boolean(obs?.recording);
    return {
      extraClass: rec ? 'live-alert' : '',
      html: `
        <span class="live-badge ${rec ? 'red' : ''}">${rec ? 'REC' : 'STOP'}</span>
        <div class="key-icon-wrap">${renderIcon(btn.icon || 'circle-dot')}</div>
        ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || 'Grabar')}</div>` : ''}
      `
    };
  }

  if (btn.widget === 'obs_scene') {
    const activeScene = obs?.connected && obs.currentScene && obs.currentScene === btn.action?.sceneName;
    return {
      extraClass: activeScene ? 'live-active' : '',
      html: `
        ${activeScene ? '<span class="live-badge green">ACTIVA</span>' : ''}
        <div class="key-icon-wrap">${renderIcon(btn.icon || 'layers')}</div>
        ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || btn.action?.sceneName || 'Escena')}</div>` : ''}
      `
    };
  }

  return {
    html: `
      <div class="key-icon-wrap">${renderIcon(btn.icon || 'zap')}</div>
      ${showLabels ? `<div class="key-label">${escapeHtml(btn.label || '')}</div>` : ''}
    `
  };
}

function getResponsiveGridDimensions(page) {
  const baseCols = Math.max(2, Math.min(6, Number(page.cols) || 4));
  const baseRows = Math.max(2, Math.min(5, Number(page.rows) || 3));
  const isPortrait = window.innerHeight > window.innerWidth * 1.05;
  // Swap cols/rows on portrait phones so buttons remain large and ergonomic
  if (isPortrait && baseCols > baseRows) {
    return { cols: baseRows, rows: baseCols };
  }
  return { cols: baseCols, rows: baseRows };
}

function renderGrid() {
  const page = getActivePage();
  if (!page) {
    deckGridEl.innerHTML = '';
    return;
  }

  const { cols, rows } = getResponsiveGridDimensions(page);
  const totalSlots = (Number(page.cols) || 4) * (Number(page.rows) || 3);
  deckGridEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  deckGridEl.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;

  const bySlot = new Map();
  for (const b of page.buttons || []) {
    bySlot.set(Number(b.slot), b);
  }

  const fragment = document.createDocumentFragment();
  for (let slot = 0; slot < totalSlots; slot++) {
    const btn = bySlot.get(slot);
    const el = document.createElement('button');
    el.type = 'button';

    if (!btn) {
      el.className = 'deck-key empty';
      fragment.appendChild(el);
      continue;
    }

    const rendered = buildWidgetContent(btn);
    el.className = `deck-key ${rendered.extraClass || ''}`;
    el.dataset.buttonId = btn.id;
    el.style.setProperty('--accent', btn.color || '#334155');
    el.innerHTML = rendered.html;

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('pressed');
      vibrate(14);
      triggerButton(page.id, btn);
    });
    const release = () => el.classList.remove('pressed');
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);

    fragment.appendChild(el);
  }

  deckGridEl.innerHTML = '';
  deckGridEl.appendChild(fragment);
}

function updateWidgetsInPlace() {
  const page = getActivePage();
  if (!page) return;
  for (const btn of page.buttons || []) {
    if (!btn.widget) continue;
    const el = deckGridEl.querySelector(`[data-button-id="${CSS.escape(btn.id)}"]`);
    if (!el) continue;
    const rendered = buildWidgetContent(btn);
    el.classList.toggle('live-alert', rendered.extraClass === 'live-alert');
    el.classList.toggle('live-active', rendered.extraClass === 'live-active');
    el.innerHTML = rendered.html;
  }
}

function triggerButton(pageId, btn) {
  if (btn.action?.type === 'navigate') {
    if (btn.action.pageId) {
      selectPage(btn.action.pageId);
    }
    return;
  }

  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showToast('Sin conexión con el Mac', true);
    return;
  }

  ws.send(JSON.stringify({
    type: 'trigger',
    payload: { pageId, buttonId: btn.id }
  }));
}

function flashButton(buttonId, ok) {
  const el = deckGridEl.querySelector(`[data-button-id="${CSS.escape(buttonId)}"]`);
  if (!el) return;
  const cls = ok ? 'flash-ok' : 'flash-err';
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 340);
}

// Swipe left/right to switch pages
let touchStartX = 0;
let touchStartY = 0;
document.getElementById('deck-stage').addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) return;
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
}, { passive: true });

document.getElementById('deck-stage').addEventListener('touchend', (e) => {
  if (!e.changedTouches.length || state.pages.length < 2) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) {
    const idx = state.pages.findIndex((p) => p.id === getActivePage()?.id);
    const nextIdx = dx < 0
      ? (idx + 1) % state.pages.length
      : (idx - 1 + state.pages.length) % state.pages.length;
    vibrate(10);
    selectPage(state.pages[nextIdx].id);
  }
}, { passive: true });

window.addEventListener('resize', () => renderGrid());

function connect() {
  clearTimeout(reconnectTimer);
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const qs = new URLSearchParams({
    role: 'deck',
    token,
    device: getDeviceName()
  });
  const url = `${proto}//${window.location.host}/ws?${qs.toString()}`;

  ws = new WebSocket(url);

  ws.addEventListener('open', () => {
    state.connected = true;
    connDot.className = 'status-dot online';
    authOverlay.classList.add('hidden');
    requestWakeLock();
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }

    if (msg.type === 'auth_error') {
      authMessage.textContent = msg.payload?.message || 'Token inválido.';
      authOverlay.classList.remove('hidden');
      return;
    }

    if (msg.type === 'init') {
      state.pages = msg.payload.pages || [];
      state.appearance = msg.payload.appearance || state.appearance;
      state.telemetry = msg.payload.telemetry || null;
      state.obs = msg.payload.obs || null;
      state.hostname = msg.payload.hostname || 'Mac';
      hostLabel.textContent = state.hostname;
      if (!state.activePageId || !state.pages.some((p) => p.id === state.activePageId)) {
        state.activePageId = state.pages[0]?.id || null;
      }
      renderTabs();
      renderGrid();
      return;
    }

    if (msg.type === 'config') {
      state.pages = msg.payload.pages || [];
      state.appearance = msg.payload.appearance || state.appearance;
      if (!state.pages.some((p) => p.id === state.activePageId)) {
        state.activePageId = state.pages[0]?.id || null;
      }
      renderTabs();
      renderGrid();
      return;
    }

    if (msg.type === 'telemetry') {
      state.telemetry = msg.payload;
      updateWidgetsInPlace();
      return;
    }

    if (msg.type === 'obs_state') {
      state.obs = msg.payload;
      updateWidgetsInPlace();
      return;
    }

    if (msg.type === 'action_result') {
      const { buttonId, ok, message } = msg.payload || {};
      flashButton(buttonId, ok);
      if (!ok) vibrate([25, 40, 25]);
      if (message) showToast(message, !ok);
    }
  });

  ws.addEventListener('close', (e) => {
    state.connected = false;
    connDot.className = 'status-dot offline';
    hostLabel.textContent = 'Reconectando…';
    if (e.code !== 4001) {
      reconnectTimer = setTimeout(connect, 2000);
    }
  });

  ws.addEventListener('error', () => {
    try { ws.close(); } catch {}
  });
}

tokenForm.addEventListener('submit', (e) => {
  e.preventDefault();
  token = tokenInput.value.trim();
  if (!token) return;
  localStorage.setItem('macdeck_token', token);
  authOverlay.classList.add('hidden');
  connect();
});

connect();
