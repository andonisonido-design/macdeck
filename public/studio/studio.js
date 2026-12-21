import { ICON_LIST, renderIcon } from '/shared/icons.js';

const SWATCH_COLORS = [
  '#2563eb', '#0ea5e9', '#0891b2', '#10b981', '#22c55e',
  '#f59e0b', '#ea580c', '#ef4444', '#e11d48', '#ec4899',
  '#8b5cf6', '#6366f1', '#334155', '#1e293b'
];

const appState = {
  config: null,
  serverInfo: null,
  telemetry: null,
  obs: null,
  midi: null,
  midiLearning: false,
  midiControlLearnId: null,
  midiActiveTab: 'devices',
  editingMidiTrigger: null,
  clients: [],
  apps: [],
  lunaCommands: [],
  lunaProfiles: [],
  lunaProfile: 'luna',
  proToolsCommands: [],
  activePageId: null,
  selectedSlot: null,
  dragSourceSlot: null
};

// Elements
const hostSub = document.getElementById('host-sub');
const mCpu = document.getElementById('m-cpu');
const mRam = document.getElementById('m-ram');
const mVol = document.getElementById('m-vol');
const midiDot = document.getElementById('midi-dot');
const midiCount = document.getElementById('midi-count');
const obsDot = document.getElementById('obs-dot');
const clientsDot = document.getElementById('clients-dot');
const clientsCount = document.getElementById('clients-count');
const pagesListEl = document.getElementById('pages-list');
const studioGridEl = document.getElementById('studio-grid');
const pageNameInput = document.getElementById('page-name-input');
const pageGridSelect = document.getElementById('page-grid-select');
const qrMiniImg = document.getElementById('qr-mini-img');
const qrLargeImg = document.getElementById('qr-large-img');
const pairingUrlText = document.getElementById('pairing-url-text');
const qrModalUrl = document.getElementById('qr-modal-url');
const clientsListEl = document.getElementById('clients-list');

const inspectorEmpty = document.getElementById('inspector-empty');
const inspectorForm = document.getElementById('inspector-form');
const inspectorTitle = document.getElementById('inspector-title');
const fLabel = document.getElementById('f-label');
const fColor = document.getElementById('f-color');
const fIcon = document.getElementById('f-icon');
const fWidget = document.getElementById('f-widget');
const fActionType = document.getElementById('f-action-type');
const actionParamsEl = document.getElementById('action-params');
const btnMidiLearn = document.getElementById('btn-midi-learn');
const btnMidiClear = document.getElementById('btn-midi-clear');
const midiTriggerDisplay = document.getElementById('midi-trigger-display');
const swatchesEl = document.getElementById('color-swatches');
const iconPickerEl = document.getElementById('icon-picker');

const toastEl = document.getElementById('toast');
let toastTimer = null;

function showToast(msg, isErr = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle('err', isErr);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getActivePage() {
  if (!appState.config?.pages?.length) return null;
  return appState.config.pages.find((p) => p.id === appState.activePageId) || appState.config.pages[0];
}

function getButtonAtSlot(page, slot) {
  return (page?.buttons || []).find((b) => Number(b.slot) === Number(slot)) || null;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Error de servidor');
  return data;
}

async function persistConfig(quiet = false) {
  await api('/api/config', {
    method: 'PUT',
    body: JSON.stringify(appState.config)
  });
  if (!quiet) showToast('Cambios guardados y sincronizados');
}

// Render Swatches & Icon Picker
function initStaticPickers() {
  swatchesEl.innerHTML = SWATCH_COLORS.map(
    (c) => `<button type="button" class="swatch" data-color="${c}" style="background:${c}" title="${c}"></button>`
  ).join('');
  swatchesEl.addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (!sw) return;
    fColor.value = sw.dataset.color;
    highlightSwatch(sw.dataset.color);
  });

  iconPickerEl.innerHTML = ICON_LIST.map(
    (name) => `<button type="button" class="icon-option" data-icon="${name}" title="${name}">${renderIcon(name)}</button>`
  ).join('');
  iconPickerEl.addEventListener('click', (e) => {
    const opt = e.target.closest('.icon-option');
    if (!opt) return;
    fIcon.value = opt.dataset.icon;
    highlightIconOption(opt.dataset.icon);
  });

  document.getElementById('btn-toggle-icons').addEventListener('click', () => {
    iconPickerEl.classList.toggle('hidden');
  });
}

function highlightSwatch(color) {
  for (const el of swatchesEl.querySelectorAll('.swatch')) {
    el.classList.toggle('active', el.dataset.color.toLowerCase() === String(color).toLowerCase());
  }
}

function highlightIconOption(iconName) {
  for (const el of iconPickerEl.querySelectorAll('.icon-option')) {
    el.classList.toggle('active', el.dataset.icon === iconName);
  }
}

function renderHeaderMetrics() {
  const t = appState.telemetry;
  if (t) {
    mCpu.textContent = `CPU ${t.cpu}%`;
    mRam.textContent = `RAM ${t.ram?.percent ?? 0}%`;
    mVol.textContent = t.volume?.muted ? 'Vol MUTE' : `Vol ${t.volume?.percent ?? 0}%`;
  }
  const count = appState.clients.length;
  clientsCount.textContent = String(count);
  clientsDot.classList.toggle('online', count > 0);
  obsDot.classList.toggle('online', Boolean(appState.obs?.connected));

  const midiDevicesCount = appState.midi?.devices?.length || 0;
  if (midiCount) midiCount.textContent = String(midiDevicesCount);
  if (midiDot) midiDot.classList.toggle('online', Boolean(appState.midi?.ready) && (midiDevicesCount > 0 || Boolean(appState.midi?.virtualOut)));

  if (appState.obs?.scenes?.length) {
    document.getElementById('obs-scenes-list').innerHTML = appState.obs.scenes
      .map((s) => `<option value="${escapeHtml(s)}"></option>`)
      .join('');
  }
  if (appState.obs?.inputs?.length) {
    const obsInputsEl = document.getElementById('obs-inputs-list');
    if (obsInputsEl) {
      obsInputsEl.innerHTML = appState.obs.inputs
        .map((s) => `<option value="${escapeHtml(s)}"></option>`)
        .join('');
    }
  }

  const obsBox = document.getElementById('obs-status-box');
  if (obsBox && appState.obs) {
    if (appState.obs.connected) {
      obsBox.textContent = `Conectado a OBS · Escena actual: ${appState.obs.currentScene || '—'} (${appState.obs.scenes.length} escenas)`;
    } else if (appState.obs.enabled) {
      obsBox.textContent = `Desconectado: ${appState.obs.error || 'Esperando a OBS Studio…'}`;
    } else {
      obsBox.textContent = 'Estado: Desactivado';
    }
  }
}

function renderClientsList() {
  if (!appState.clients.length) {
    clientsListEl.innerHTML = '<div class="muted-text">Ningún móvil conectado todavía. Escanea el QR para emparejar.</div>';
    return;
  }
  clientsListEl.innerHTML = appState.clients
    .map(
      (c) => `
      <div class="client-row">
        <span>📱 <strong>${escapeHtml(c.name)}</strong></span>
        <span class="muted-text">${escapeHtml(c.ip)}</span>
      </div>
    `
    )
    .join('');
}

function isWindowsHost() {
  return appState.serverInfo?.platform === 'win32';
}

function renderModifierCheckboxes(modsSet, isProTools = false) {
  if (isWindowsHost()) {
    const hasCtrl = modsSet.has('ctrl') || modsSet.has('command') || modsSet.has('cmd') || (!isProTools && modsSet.has('control'));
    const hasShift = modsSet.has('shift');
    const hasAlt = modsSet.has('alt') || modsSet.has('option');
    const hasWin = modsSet.has('win') || modsSet.has('start') || modsSet.has('meta') || (isProTools && modsSet.has('control'));
    return `
      <label class="mod-chip"><input type="checkbox" value="ctrl" ${hasCtrl ? 'checked' : ''} /> Ctrl</label>
      <label class="mod-chip"><input type="checkbox" value="shift" ${hasShift ? 'checked' : ''} /> Shift</label>
      <label class="mod-chip"><input type="checkbox" value="alt" ${hasAlt ? 'checked' : ''} /> Alt</label>
      <label class="mod-chip"><input type="checkbox" value="win" ${hasWin ? 'checked' : ''} /> ⊞ Win (Start)</label>
    `;
  }
  const hasCmd = modsSet.has('command') || modsSet.has('cmd');
  const hasShift = modsSet.has('shift');
  const hasOpt = modsSet.has('option') || modsSet.has('alt');
  const hasCtrl = modsSet.has('control') || modsSet.has('ctrl') || modsSet.has('win') || modsSet.has('start');
  return `
    <label class="mod-chip"><input type="checkbox" value="command" ${hasCmd ? 'checked' : ''} /> ⌘ Cmd</label>
    <label class="mod-chip"><input type="checkbox" value="shift" ${hasShift ? 'checked' : ''} /> ⇧ Shift</label>
    <label class="mod-chip"><input type="checkbox" value="option" ${hasOpt ? 'checked' : ''} /> ⌥ Opt</label>
    <label class="mod-chip"><input type="checkbox" value="control" ${hasCtrl ? 'checked' : ''} /> ⌃ Ctrl</label>
  `;
}

function applyPlatformLabels() {
  if (!isWindowsHost()) return;
  const osTip = document.getElementById('os-tip');
  if (osTip) {
    osTip.innerHTML =
      '<strong>Consejo Windows (Pro Tools):</strong> Mantén <em>Bloq Num (NumLock)</em> activado para los comandos del teclado numérico (Grabar Num 3, Loop Num 4, Marcadores). En Pro Tools para Windows, <em>Win (Start)</em> equivale a <em>Control</em> de Mac.';
  }
  const testBtn = document.getElementById('btn-test-action');
  if (testBtn) testBtn.textContent = '▶ Probar en PC';
  const shellOpt = fActionType.querySelector('option[value="shell"]');
  if (shellOpt) shellOpt.textContent = 'Comando de PowerShell (Windows)';
  const sysOpt = fActionType.querySelector('option[value="system"]');
  if (sysOpt) sysOpt.textContent = 'Acción de sistema Windows';
  const cpuOpt = fWidget.querySelector('option[value="cpu"]');
  if (cpuOpt) cpuOpt.textContent = 'CPU del PC (%)';
  const batOpt = fWidget.querySelector('option[value="battery"]');
  if (batOpt) batOpt.textContent = 'Batería del PC';
}

function renderServerInfo() {
  const info = appState.serverInfo;
  if (!info) return;
  const osBadge = info.platform === 'win32' ? 'Windows' : info.platform === 'darwin' ? 'macOS' : info.platform || '';
  hostSub.textContent = `${info.hostname}${osBadge ? ` (${osBadge})` : ''} · ${info.lanIp}:${info.port}`;
  qrMiniImg.src = info.qrDataUrl;
  qrLargeImg.src = info.qrDataUrl;
  pairingUrlText.textContent = info.pairingUrl;
  qrModalUrl.textContent = info.pairingUrl;
  applyPlatformLabels();
}

function renderPagesList() {
  const active = getActivePage();
  pagesListEl.innerHTML = appState.config.pages
    .map(
      (p) => `
      <div class="page-item ${active && p.id === active.id ? 'active' : ''}" data-page-id="${p.id}">
        <div class="page-item-left">
          ${renderIcon(p.icon || 'grid')}
          <span class="page-item-name">${escapeHtml(p.name)}</span>
        </div>
        ${appState.config.pages.length > 1 ? `<button class="page-del-btn" data-del-page="${p.id}" title="Eliminar página">✕</button>` : ''}
      </div>
    `
    )
    .join('');

  for (const item of pagesListEl.querySelectorAll('.page-item')) {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.page-del-btn')) return;
      appState.activePageId = item.dataset.pageId;
      appState.selectedSlot = null;
      renderAll();
    });
  }

  for (const delBtn of pagesListEl.querySelectorAll('.page-del-btn')) {
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = delBtn.dataset.delPage;
      if (!confirm('¿Eliminar esta página y sus botones?')) return;
      appState.config.pages = appState.config.pages.filter((p) => p.id !== id);
      if (appState.activePageId === id) {
        appState.activePageId = appState.config.pages[0]?.id || null;
      }
      appState.selectedSlot = null;
      renderAll();
      await persistConfig();
    });
  }
}

function renderStudioGrid() {
  const page = getActivePage();
  if (!page) return;

  const cols = Number(page.cols) || 4;
  const rows = Number(page.rows) || 3;
  const total = cols * rows;

  pageNameInput.value = page.name || '';
  const gridVal = `${cols}x${rows}`;
  if ([...pageGridSelect.options].some((o) => o.value === gridVal)) {
    pageGridSelect.value = gridVal;
  }

  studioGridEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  studioGridEl.innerHTML = '';

  for (let slot = 0; slot < total; slot++) {
    const btn = getButtonAtSlot(page, slot);
    const tile = document.createElement('div');
    tile.className = `studio-slot ${btn ? '' : 'empty'} ${appState.selectedSlot === slot ? 'selected' : ''}`;
    tile.dataset.slot = String(slot);
    tile.draggable = Boolean(btn);

    if (btn) {
      tile.style.setProperty('--accent', btn.color || '#334155');
      tile.innerHTML = `
        ${btn.midiTrigger?.kind ? `<span class="slot-badge midi">MIDI</span>` : ''}
        ${btn.widget ? `<span class="slot-badge">LIVE</span>` : ''}
        <div class="slot-icon">${renderIcon(btn.icon || 'zap')}</div>
        <div class="slot-label">${escapeHtml(btn.label || 'Sin nombre')}</div>
      `;
    } else {
      tile.innerHTML = `<span style="font-size:22px;opacity:.55">+</span><span class="slot-label">Vacío</span>`;
    }

    tile.addEventListener('click', () => selectSlot(slot));

    // Drag & Drop reordering / swapping
    tile.addEventListener('dragstart', (e) => {
      appState.dragSourceSlot = slot;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(slot));
    });

    tile.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      tile.classList.add('drag-over');
    });

    tile.addEventListener('dragleave', () => tile.classList.remove('drag-over'));

    tile.addEventListener('drop', async (e) => {
      e.preventDefault();
      tile.classList.remove('drag-over');
      const fromSlot = appState.dragSourceSlot;
      const toSlot = slot;
      appState.dragSourceSlot = null;
      if (fromSlot === null || fromSlot === toSlot) return;

      const sourceBtn = getButtonAtSlot(page, fromSlot);
      const targetBtn = getButtonAtSlot(page, toSlot);
      if (!sourceBtn) return;

      sourceBtn.slot = toSlot;
      if (targetBtn) targetBtn.slot = fromSlot;

      appState.selectedSlot = toSlot;
      renderStudioGrid();
      renderInspector();
      await persistConfig();
    });

    studioGridEl.appendChild(tile);
  }
}

function selectSlot(slot) {
  const page = getActivePage();
  if (!page) return;
  let btn = getButtonAtSlot(page, slot);
  if (!btn) {
    btn = {
      id: `btn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      slot,
      label: 'Nuevo botón',
      icon: 'zap',
      color: '#2563eb',
      widget: '',
      action: { type: 'media', command: 'play_pause' }
    };
    page.buttons.push(btn);
  }
  appState.selectedSlot = slot;
  renderStudioGrid();
  renderInspector();
}

function renderInspector() {
  const page = getActivePage();
  const btn = appState.selectedSlot !== null ? getButtonAtSlot(page, appState.selectedSlot) : null;
  if (!btn) {
    inspectorEmpty.classList.remove('hidden');
    inspectorForm.classList.add('hidden');
    return;
  }

  inspectorEmpty.classList.add('hidden');
  inspectorForm.classList.remove('hidden');
  inspectorTitle.textContent = `Botón #${btn.slot + 1}`;

  fLabel.value = btn.label || '';
  fColor.value = btn.color || '#2563eb';
  highlightSwatch(fColor.value);
  fIcon.value = btn.icon || 'zap';
  highlightIconOption(fIcon.value);
  fWidget.value = btn.widget || '';
  fActionType.value = btn.action?.type || 'media';
  stopMidiLearn();
  appState.editingMidiTrigger = btn.midiTrigger ? { ...btn.midiTrigger } : null;
  renderMidiTriggerDisplay();

  renderActionParams(fActionType.value, btn.action || {});
}

function formatMidiTriggerText(trig) {
  if (!trig || !trig.kind) return 'Sin asignar (usa auto-mapeo o MIDI Learn)';
  const ch = trig.channel ? `Canal ${trig.channel}` : 'Cualquier canal';
  const kindLabel = trig.kind === 'note_on' || trig.kind === 'note'
    ? `Nota ${trig.number}`
    : trig.kind === 'cc'
      ? `CC ${trig.number}`
      : trig.kind === 'pc'
        ? `Program Change ${trig.number}`
        : `${trig.kind} ${trig.number}`;
  return `🎹 ${ch} · ${kindLabel}${trig.port ? ` (${trig.port})` : ''}`;
}

function renderMidiTriggerDisplay() {
  if (!midiTriggerDisplay) return;
  midiTriggerDisplay.textContent = formatMidiTriggerText(appState.editingMidiTrigger);
}

function stopMidiLearn() {
  appState.midiLearning = false;
  if (btnMidiLearn) {
    btnMidiLearn.classList.remove('recording');
    btnMidiLearn.textContent = '🎹 Aprender botón MIDI (MIDI Learn)';
  }
}

function renderMidiModal() {
  const m = appState.midi;
  const statusBox = document.getElementById('midi-status-box');
  const devicesEl = document.getElementById('midi-devices-list');
  const enabledCb = document.getElementById('midi-enabled');
  const activePageSel = document.getElementById('midi-active-page');
  const catalogEl = document.getElementById('midi-profiles-catalog');
  if (!m || !statusBox || !devicesEl) return;

  enabledCb.checked = m.enabled !== false;

  const pages = appState.config?.pages || [];
  activePageSel.innerHTML = pages
    .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === m.activePageId ? 'selected' : ''}>Página hardware: ${escapeHtml(p.name)}</option>`)
    .join('');

  if (m.error) {
    statusBox.textContent = `⚠ ${m.error}`;
  } else if (m.virtualOut) {
    statusBox.textContent = `✓ CoreMIDI activo · Puerto virtual listo: "${m.virtualOut}" (aparece en Pro Tools, LUNA, Ableton, Logic) · ${m.devices.length} controlador(es) USB`;
  } else if (m.ready) {
    statusBox.textContent = `✓ WinMM MIDI activo · ${m.devices.length} controlador(es) USB · ${m.outputs.length} salida(s) MIDI. (Para enviar MIDI virtual a DAWs en Windows, instala loopMIDI).`;
  } else {
    statusBox.textContent = 'Iniciando puente MIDI…';
  }

  if (!m.devices.length) {
    devicesEl.innerHTML =
      '<div class="muted-text" style="padding:8px">No hay botoneras o controladores MIDI USB enchufados ahora mismo. Conecta tu Launchpad, APC Mini, MPD, Midi Fighter o teclado USB y pulsa <strong>Re-escanear USB</strong>.</div>';
  } else {
    const profiles = m.profiles || [];
    devicesEl.innerHTML = m.devices
      .map(
        (d) => `
        <div class="midi-device-card" data-midi-port="${escapeHtml(d.portName)}">
          <div class="midi-device-head">
            <span class="midi-device-name">🎛️ ${escapeHtml(d.portName)}</span>
            <span class="kbd-pill">${escapeHtml(d.ledType || 'MIDI')}</span>
          </div>
          <div class="midi-device-controls">
            <select class="midi-dev-profile">
              ${profiles
                .map(
                  (p) =>
                    `<option value="${escapeHtml(p.id)}" ${p.id === d.profileId ? 'selected' : ''}>${escapeHtml(p.name)} (${p.grid.cols}×${p.grid.rows})</option>`
                )
                .join('')}
            </select>
            ${d.supportsLedFeedback ? `<button type="button" class="btn-small midi-btn-led-test">✨ Probar LEDs</button>` : ''}
          </div>
          <div class="midi-device-toggles">
            <label class="checkbox-row">
              <input type="checkbox" class="midi-dev-enabled" ${d.enabled ? 'checked' : ''} />
              <span>Activo</span>
            </label>
            <label class="checkbox-row">
              <input type="checkbox" class="midi-dev-automap" ${d.autoMap ? 'checked' : ''} />
              <span>Auto-mapear cuadrícula</span>
            </label>
            ${
              d.supportsLedFeedback
                ? `<label class="checkbox-row">
                    <input type="checkbox" class="midi-dev-leds" ${d.ledFeedback ? 'checked' : ''} />
                    <span>Sincronizar LEDs</span>
                  </label>`
                : ''
            }
          </div>
        </div>
      `
      )
      .join('');

    for (const card of devicesEl.querySelectorAll('.midi-device-card')) {
      const portName = card.dataset.midiPort;
      const saveDev = async () => {
        const payload = {
          devices: {
            [portName]: {
              enabled: card.querySelector('.midi-dev-enabled').checked,
              profileId: card.querySelector('.midi-dev-profile').value,
              autoMap: card.querySelector('.midi-dev-automap').checked,
              ledFeedback: card.querySelector('.midi-dev-leds')?.checked ?? false
            }
          }
        };
        try {
          const res = await api('/api/midi/settings', { method: 'POST', body: JSON.stringify(payload) });
          appState.midi = res.midi;
          renderMidiModal();
          renderHeaderMetrics();
          showToast(`Perfil guardado para ${portName}`);
        } catch (err) {
          showToast(err.message, true);
        }
      };
      card.querySelector('.midi-dev-profile').addEventListener('change', saveDev);
      card.querySelector('.midi-dev-enabled').addEventListener('change', saveDev);
      card.querySelector('.midi-dev-automap').addEventListener('change', saveDev);
      card.querySelector('.midi-dev-leds')?.addEventListener('change', saveDev);
      card.querySelector('.midi-btn-led-test')?.addEventListener('click', async () => {
        try {
          const res = await api('/api/midi/led-test', {
            method: 'POST',
            body: JSON.stringify({
              portName,
              profileId: card.querySelector('.midi-dev-profile').value
            })
          });
          showToast(res.message);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  }

  renderMidiMonitorLog();

  if (catalogEl && m.profiles) {
    catalogEl.innerHTML = m.profiles
      .map(
        (p) => `
        <div class="midi-profile-item">
          <strong>${escapeHtml(p.name)}</strong>
          <span>${p.grid.cols}×${p.grid.rows} · LED: ${escapeHtml(p.ledType)}</span>
          <span>${escapeHtml(p.notes)}</span>
        </div>
      `
      )
      .join('');
  }

  renderMidiControlsTab();
}

function getMidiControlsList() {
  if (!appState.config.midi) appState.config.midi = { enabled: true, devices: {}, controls: [] };
  if (!Array.isArray(appState.config.midi.controls)) appState.config.midi.controls = [];
  return appState.config.midi.controls;
}

async function saveMidiControls() {
  const controls = getMidiControlsList();
  try {
    const res = await api('/api/midi/settings', {
      method: 'POST',
      body: JSON.stringify({ controls })
    });
    appState.midi = res.midi;
    const countEl = document.getElementById('midi-controls-count');
    if (countEl) countEl.textContent = String(controls.length);
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderMidiControlsTab() {
  const listEl = document.getElementById('midi-controls-list');
  const countEl = document.getElementById('midi-controls-count');
  const presetSel = document.getElementById('midi-control-preset-select');
  if (!listEl) return;

  const controls = getMidiControlsList();
  if (countEl) countEl.textContent = String(controls.length);

  if (presetSel && appState.midi?.profiles) {
    const withPresets = appState.midi.profiles.filter((p) => p.hasDefaultControls);
    const prevVal = presetSel.value;
    presetSel.innerHTML = withPresets
      .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${p.defaultControls.length})</option>`)
      .join('');
    if (prevVal && withPresets.some((p) => p.id === prevVal)) presetSel.value = prevVal;
  }

  if (!controls.length) {
    listEl.innerHTML =
      '<div class="muted-text" style="padding:10px;text-align:center">Todavía no has configurado ningún knob ni fader. Pulsa <strong>+ Añadir Knob / Fader</strong> o carga un <strong>preset</strong> de tu controlador.</div>';
    return;
  }

  const runtimeMap = new Map((appState.midi?.controls || []).map((c) => [c.id, c.currentPercent]));
  const outputs = appState.midi?.outputs || [];

  listEl.innerHTML = controls
    .map((ctrl) => {
      const pct = runtimeMap.get(ctrl.id);
      const isLearning = appState.midiControlLearnId === ctrl.id;
      const mode = ctrl.mode || (ctrl.kind === 'pitch_bend' ? 'pitch_bend' : 'absolute');
      const target = ctrl.target || 'system_volume';
      const srcBadge =
        ctrl.kind === 'pitch_bend'
          ? `Pitch Bend · Ch ${ctrl.channel || 1}`
          : `CC ${ctrl.number ?? 0} · Ch ${ctrl.channel || 1}`;

      let extraFields = '';
      if (target === 'obs_input_volume') {
        extraFields = `
          <label class="mini-lbl">Fuente de audio OBS
            <input type="text" class="mc-input-name" list="obs-inputs-list" placeholder="Ej. Mic/Aux, Desktop Audio" value="${escapeHtml(ctrl.inputName || 'Mic/Aux')}" />
          </label>
        `;
      } else if (target === 'daw_zoom_h' || target === 'daw_track_height' || target === 'daw_nudge') {
        extraFields = `
          <div class="midi-ctrl-grid-2">
            <label class="mini-lbl">DAW objetivo
              <select class="mc-daw">
                <option value="protools" ${ctrl.daw !== 'luna' ? 'selected' : ''}>Pro Tools</option>
                <option value="luna" ${ctrl.daw === 'luna' ? 'selected' : ''}>Universal Audio LUNA</option>
              </select>
            </label>
            <label class="mini-lbl">Sensibilidad (pasos)
              <input type="number" class="mc-sens" min="1" max="20" value="${Number(ctrl.sensitivity || (mode.startsWith('relative_') ? 1 : 4))}" />
            </label>
          </div>
        `;
      } else if (target === 'daw_clip_gain') {
        extraFields = `
          <label class="mini-lbl">Sensibilidad (pasos)
            <input type="number" class="mc-sens" min="1" max="20" value="${Number(ctrl.sensitivity || (mode.startsWith('relative_') ? 1 : 4))}" />
          </label>
        `;
      } else if (target === 'midi_cc_out') {
        const outOpts = [
          `<option value="__virtual__" ${(ctrl.outPort || '__virtual__') === '__virtual__' ? 'selected' : ''}>${
            appState.midi?.virtualOut ? `${escapeHtml(appState.midi.virtualOut)} (Virtual)` : 'Automático / loopMIDI'
          }</option>`,
          ...outputs
            .filter((o) => !o.virtual)
            .map((o) => `<option value="${escapeHtml(o.name)}" ${ctrl.outPort === o.name ? 'selected' : ''}>${escapeHtml(o.name)}</option>`)
        ].join('');
        extraFields = `
          <div class="midi-ctrl-grid">
            <label class="mini-lbl">Puerto destino<select class="mc-out-port">${outOpts}</select></label>
            <label class="mini-lbl">Canal salida<input type="number" class="mc-out-ch" min="1" max="16" value="${Number(ctrl.outChannel || 1)}" /></label>
            <label class="mini-lbl">CC salida<input type="number" class="mc-out-cc" min="0" max="127" value="${Number(ctrl.outCc ?? 1)}" /></label>
          </div>
          <div class="midi-ctrl-grid-2">
            <label class="mini-lbl">Valor mínimo (0–127)<input type="number" class="mc-out-min" min="0" max="127" value="${Number(ctrl.outMin ?? 0)}" /></label>
            <label class="mini-lbl">Valor máximo (0–127)<input type="number" class="mc-out-max" min="0" max="127" value="${Number(ctrl.outMax ?? 127)}" /></label>
          </div>
        `;
      } else if (target === 'key_pair') {
        extraFields = `
          <div class="midi-ctrl-grid">
            <label class="mini-lbl">Tecla al bajar / izq.
              <input type="text" class="mc-key-down" placeholder="Ej. left, down, [" value="${escapeHtml(ctrl.keyDown || 'left')}" />
            </label>
            <label class="mini-lbl">Tecla al subir / der.
              <input type="text" class="mc-key-up" placeholder="Ej. right, up, ]" value="${escapeHtml(ctrl.keyUp || 'right')}" />
            </label>
            <label class="mini-lbl">App al frente (opcional)
              <input type="text" class="mc-focus-app" list="mac-apps-list" placeholder="Ej. Pro Tools" value="${escapeHtml(ctrl.focusApp || '')}" />
            </label>
          </div>
        `;
      }

      return `
        <div class="midi-ctrl-card" data-ctrl-id="${escapeHtml(ctrl.id)}">
          <div class="midi-ctrl-head">
            <input type="text" class="midi-ctrl-name" value="${escapeHtml(ctrl.name || 'Knob / Fader')}" />
            <span class="kbd-pill">${escapeHtml(srcBadge)}</span>
            <button type="button" class="btn-small mc-btn-learn ${isLearning ? 'recording' : ''}">${isLearning ? '⏺ Mueve el knob/fader…' : '🎚️ MIDI Learn'}</button>
            <button type="button" class="btn-small danger mc-btn-del" title="Eliminar">✕</button>
          </div>

          <div class="midi-ctrl-meter-wrap">
            <div class="midi-ctrl-meter"><div class="midi-ctrl-meter-fill" style="width:${pct ?? 0}%"></div></div>
            <span class="midi-ctrl-pct">${pct !== null && pct !== undefined ? `${pct}%` : '--'}</span>
          </div>

          <div class="midi-ctrl-grid-2">
            <label class="mini-lbl">Qué controla
              <select class="mc-target">
                <option value="system_volume" ${target === 'system_volume' ? 'selected' : ''}>Volumen maestro (Mac / PC)</option>
                <option value="obs_input_volume" ${target === 'obs_input_volume' ? 'selected' : ''}>Volumen fuente OBS Studio</option>
                <option value="daw_zoom_h" ${target === 'daw_zoom_h' ? 'selected' : ''}>Zoom horizontal (Pro Tools / LUNA)</option>
                <option value="daw_clip_gain" ${target === 'daw_clip_gain' ? 'selected' : ''}>Clip Gain (Pro Tools)</option>
                <option value="daw_track_height" ${target === 'daw_track_height' ? 'selected' : ''}>Altura de pista (Pro Tools / LUNA)</option>
                <option value="daw_nudge" ${target === 'daw_nudge' ? 'selected' : ''}>Nudge / Desplazar clip</option>
                <option value="midi_cc_out" ${target === 'midi_cc_out' ? 'selected' : ''}>Re-mapear a MIDI CC (DAW / Plugin)</option>
                <option value="key_pair" ${target === 'key_pair' ? 'selected' : ''}>Par de teclas (Izq. ↔ Der.)</option>
              </select>
            </label>
            <label class="mini-lbl">Modo del knob / fader
              <select class="mc-mode">
                <option value="absolute" ${mode === 'absolute' ? 'selected' : ''}>Absoluto (Fader / Pot 0–127)</option>
                <option value="pitch_bend" ${mode === 'pitch_bend' ? 'selected' : ''}>Pitch Bend 14-bit (Fader MCU)</option>
                <option value="relative_2comp" ${mode === 'relative_2comp' ? 'selected' : ''}>Encoder Relativo (2's Comp / Arturia)</option>
                <option value="relative_offset" ${mode === 'relative_offset' ? 'selected' : ''}>Encoder Relativo (Offset 64)</option>
                <option value="relative_signbit" ${mode === 'relative_signbit' ? 'selected' : ''}>Encoder Relativo (Sign-Bit MCU / X-Touch)</option>
              </select>
            </label>
          </div>

          <div class="midi-ctrl-grid">
            <label class="mini-lbl">Canal MIDI (0 = todos)<input type="number" class="mc-ch" min="0" max="16" value="${Number(ctrl.channel ?? 1)}" /></label>
            <label class="mini-lbl">CC # (0–127)<input type="number" class="mc-num" min="0" max="127" value="${Number(ctrl.number ?? 0)}" ${mode === 'pitch_bend' ? 'disabled' : ''} /></label>
            <label class="mini-lbl">Anillo LED CC (opc.)<input type="number" class="mc-led-cc" min="0" max="127" placeholder="—" value="${ctrl.ledRingCc !== undefined && ctrl.ledRingCc !== null && ctrl.ledRingCc !== '' ? Number(ctrl.ledRingCc) : ''}" /></label>
          </div>

          ${extraFields}

          <div class="midi-ctrl-foot">
            <label class="checkbox-row" style="font-size:12px">
              <input type="checkbox" class="mc-invert" ${ctrl.invert ? 'checked' : ''} />
              <span>Invertir dirección</span>
            </label>
            <span class="muted-text" style="font-size:11px">${ctrl.port ? `Puerto: ${escapeHtml(ctrl.port)}` : 'Cualquier puerto MIDI'}</span>
          </div>
        </div>
      `;
    })
    .join('');

  for (const card of listEl.querySelectorAll('.midi-ctrl-card')) {
    const id = card.dataset.ctrlId;
    const ctrl = controls.find((c) => c.id === id);
    if (!ctrl) continue;

    const syncFromDom = async (rerender = false) => {
      ctrl.name = card.querySelector('.midi-ctrl-name').value.trim() || 'Knob / Fader';
      ctrl.target = card.querySelector('.mc-target').value;
      ctrl.mode = card.querySelector('.mc-mode').value;
      ctrl.kind = ctrl.mode === 'pitch_bend' ? 'pitch_bend' : 'cc';
      ctrl.channel = Number(card.querySelector('.mc-ch').value) || 0;
      ctrl.number = Number(card.querySelector('.mc-num').value) || 0;
      const ledVal = card.querySelector('.mc-led-cc').value.trim();
      ctrl.ledRingCc = ledVal === '' ? undefined : Number(ledVal);
      ctrl.invert = card.querySelector('.mc-invert').checked;

      if (card.querySelector('.mc-input-name')) ctrl.inputName = card.querySelector('.mc-input-name').value.trim();
      if (card.querySelector('.mc-daw')) ctrl.daw = card.querySelector('.mc-daw').value;
      if (card.querySelector('.mc-sens')) ctrl.sensitivity = Number(card.querySelector('.mc-sens').value) || 3;
      if (card.querySelector('.mc-out-port')) ctrl.outPort = card.querySelector('.mc-out-port').value;
      if (card.querySelector('.mc-out-ch')) ctrl.outChannel = Number(card.querySelector('.mc-out-ch').value) || 1;
      if (card.querySelector('.mc-out-cc')) ctrl.outCc = Number(card.querySelector('.mc-out-cc').value) || 1;
      if (card.querySelector('.mc-out-min')) ctrl.outMin = Number(card.querySelector('.mc-out-min').value) || 0;
      if (card.querySelector('.mc-out-max')) ctrl.outMax = Number(card.querySelector('.mc-out-max').value) ?? 127;
      if (card.querySelector('.mc-key-down')) ctrl.keyDown = card.querySelector('.mc-key-down').value.trim();
      if (card.querySelector('.mc-key-up')) ctrl.keyUp = card.querySelector('.mc-key-up').value.trim();
      if (card.querySelector('.mc-focus-app')) ctrl.focusApp = card.querySelector('.mc-focus-app').value.trim();

      await saveMidiControls();
      if (rerender) renderMidiControlsTab();
    };

    card.querySelector('.mc-target').addEventListener('change', () => syncFromDom(true));
    card.querySelector('.mc-mode').addEventListener('change', () => syncFromDom(true));
    for (const el of card.querySelectorAll('input, select:not(.mc-target):not(.mc-mode)')) {
      el.addEventListener('change', () => syncFromDom(false));
    }

    card.querySelector('.mc-btn-learn').addEventListener('click', () => {
      appState.midiControlLearnId = appState.midiControlLearnId === id ? null : id;
      renderMidiControlsTab();
    });

    card.querySelector('.mc-btn-del').addEventListener('click', async () => {
      const idx = controls.findIndex((c) => c.id === id);
      if (idx !== -1) controls.splice(idx, 1);
      if (appState.midiControlLearnId === id) appState.midiControlLearnId = null;
      await saveMidiControls();
      renderMidiControlsTab();
      showToast('Knob / Fader eliminado');
    });
  }
}

function renderMidiMonitorLog() {
  const logEl = document.getElementById('midi-monitor-log');
  if (!logEl) return;
  const events = appState.midi?.recentEvents || [];
  if (!events.length) {
    logEl.innerHTML = '<div class="muted-text">Esperando mensajes MIDI…</div>';
    return;
  }
  logEl.innerHTML = events
    .slice(0, 10)
    .map(
      (ev) => `
      <div class="midi-log-row">
        <span><span class="midi-log-tag">[${escapeHtml(ev.kind)}]</span> Ch ${ev.channel} · #${ev.number} · val ${ev.value}</span>
        <span class="muted-text">${escapeHtml(ev.port)}</span>
      </div>
    `
    )
    .join('');
}

// Keyboard shortcut capture helper (captures modifiers + key including Numpad, F1-F12, arrows, Space, Return)
function mapKeyboardEventToKeyName(e) {
  const code = e.code || '';
  if (code.startsWith('Numpad')) {
    const rest = code.slice(6);
    if (/^[0-9]$/.test(rest)) return `num_pad_${rest}`;
    if (rest === 'Enter') return 'num_pad_enter';
    if (rest === 'Equal') return 'num_pad_equal';
    if (rest === 'Add') return 'num_pad_plus';
    if (rest === 'Subtract') return 'num_pad_minus';
    if (rest === 'Multiply') return 'num_pad_multiply';
    if (rest === 'Divide') return 'num_pad_divide';
    if (rest === 'Decimal') return 'num_pad_decimal';
  }
  const special = {
    Space: 'space',
    Enter: 'return',
    Tab: 'tab',
    Backspace: 'backspace',
    Delete: 'delete',
    Escape: 'escape',
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    Home: 'home',
    End: 'end',
    PageUp: 'pageup',
    PageDown: 'pagedown'
  };
  if (special[code]) return special[code];
  if (/^F([1-9]|1[0-2])$/.test(code)) return code.toLowerCase();
  if (/^Key([A-Z])$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit([0-9])$/.test(code)) return code.slice(5);
  if (e.key && e.key.length === 1) return e.key.toLowerCase();
  return '';
}

function attachShortcutRecorder(buttonEl, containerEl, keyInputEl) {
  let active = false;
  let listener = null;

  const stop = () => {
    active = false;
    buttonEl.classList.remove('recording');
    buttonEl.textContent = '🎙️ Capturar teclas desde el teclado';
    if (listener) {
      window.removeEventListener('keydown', listener, true);
      listener = null;
    }
  };

  buttonEl.addEventListener('click', () => {
    if (active) {
      stop();
      return;
    }
    active = true;
    buttonEl.classList.add('recording');
    buttonEl.textContent = '⏺ Pulsa ahora tu combinación de teclas… (Esc para cancelar)';

    listener = (e) => {
      // Ignore pure modifier presses until the actual key is pressed
      if (['Meta', 'Shift', 'Alt', 'Control'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        stop();
        return;
      }

      const keyName = mapKeyboardEventToKeyName(e);
      if (!keyName) {
        stop();
        return;
      }

      const mods = new Set();
      if (isWindowsHost()) {
        if (e.ctrlKey) mods.add('ctrl');
        if (e.shiftKey) mods.add('shift');
        if (e.altKey) mods.add('alt');
        if (e.metaKey) mods.add('win');
      } else {
        if (e.metaKey) mods.add('command');
        if (e.shiftKey) mods.add('shift');
        if (e.altKey) mods.add('option');
        if (e.ctrlKey) mods.add('control');
      }

      for (const cb of containerEl.querySelectorAll('.mod-chip input[type="checkbox"]')) {
        cb.checked = mods.has(cb.value);
      }
      keyInputEl.value = keyName;
      showToast(`Atajo capturado: ${[...mods, keyName].join(' + ')}`);
      stop();
    };

    window.addEventListener('keydown', listener, true);
  });
}

function renderActionParams(type, action = {}) {
  if (type === 'media') {
    const cmd = action.command || 'play_pause';
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Control multimedia</label>
        <select id="p-media-cmd">
          <option value="play_pause" ${cmd === 'play_pause' ? 'selected' : ''}>Play / Pausa</option>
          <option value="next" ${cmd === 'next' ? 'selected' : ''}>Siguiente canción</option>
          <option value="prev" ${cmd === 'prev' ? 'selected' : ''}>Canción anterior</option>
          <option value="volume_up" ${cmd === 'volume_up' ? 'selected' : ''}>Subir volumen</option>
          <option value="volume_down" ${cmd === 'volume_down' ? 'selected' : ''}>Bajar volumen</option>
          <option value="volume_mute" ${cmd === 'volume_mute' ? 'selected' : ''}>Silenciar / Activar sonido</option>
          <option value="volume_set" ${cmd === 'volume_set' ? 'selected' : ''}>Fijar volumen exacto (%)</option>
        </select>
      </div>
      <div class="field" id="p-media-extra">
        <label>Paso o porcentaje (0-100)</label>
        <input type="number" id="p-media-val" min="1" max="100" value="${Number(action.value ?? action.step ?? 10)}" />
      </div>
    `;
    return;
  }

  if (type === 'open') {
    const sub = action.subtype || 'app';
    const appOptLabel = isWindowsHost() ? 'Aplicación de Windows' : 'Aplicación de macOS';
    const placeholder = isWindowsHost()
      ? 'Ej. Pro Tools, Chrome, C:\\Users\\..., https://...'
      : 'Ej. Safari, ~/Downloads, https://...';
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Qué abrir</label>
        <select id="p-open-sub">
          <option value="app" ${sub === 'app' ? 'selected' : ''}>${appOptLabel}</option>
          <option value="folder" ${sub === 'folder' ? 'selected' : ''}>Carpeta / Archivo</option>
          <option value="url" ${sub === 'url' ? 'selected' : ''}>Página Web (URL)</option>
        </select>
      </div>
      <div class="field">
        <label>Nombre de app, ruta o URL</label>
        <input type="text" id="p-open-target" list="${sub === 'app' ? 'mac-apps-list' : ''}" placeholder="${placeholder}" value="${escapeHtml(action.target || '')}" />
      </div>
    `;
    document.getElementById('p-open-sub').addEventListener('change', (e) => {
      document.getElementById('p-open-target').setAttribute('list', e.target.value === 'app' ? 'mac-apps-list' : '');
    });
    return;
  }

  if (type === 'hotkey') {
    const mods = new Set((action.modifiers || []).map((m) => m.toLowerCase()));
    actionParamsEl.innerHTML = `
      <button type="button" id="btn-rec-hotkey" class="btn-record">🎙️ Capturar teclas desde el teclado</button>
      <div class="field">
        <label>Modificadores</label>
        <div class="modifiers-grid" id="hotkey-mods-wrap">
          ${renderModifierCheckboxes(mods, false)}
        </div>
      </div>
      <div class="field">
        <label>Tecla (letra, símbolo, space, return, f1-f12, num_pad_0..9)</label>
        <input type="text" id="p-hotkey-key" placeholder="Ej. c, 4, space, num_pad_3" value="${escapeHtml(action.key || '')}" />
      </div>
      <div class="field">
        <label>Traer app al frente antes (opcional)</label>
        <input type="text" id="p-hotkey-app" list="mac-apps-list" placeholder="Ej. LUNA, Pro Tools (o vacío para app activa)" value="${escapeHtml(action.focusApp || '')}" />
      </div>
    `;
    attachShortcutRecorder(
      document.getElementById('btn-rec-hotkey'),
      document.getElementById('hotkey-mods-wrap'),
      document.getElementById('p-hotkey-key')
    );
    return;
  }

  if (type === 'text') {
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Texto a pegar en la ventana activa</label>
        <textarea id="p-text-val" placeholder="Escribe el texto rápido…">${escapeHtml(action.text || '')}</textarea>
      </div>
      <label class="checkbox-row">
        <input type="checkbox" id="p-text-enter" ${action.pressEnter ? 'checked' : ''} />
        <span>Pulsar Enter automáticamente al final</span>
      </label>
    `;
    return;
  }

  if (type === 'shell') {
    const shellLabel = isWindowsHost()
      ? 'Comando PowerShell (se ejecuta en tu PC)'
      : 'Comando zsh (se ejecuta en tu Mac)';
    const shellPlaceholder = isWindowsHost()
      ? 'Ej. Start-Process explorer "$env:USERPROFILE\\Documents"'
      : 'Ej. open -a Finder ~/Projects';
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>${shellLabel}</label>
        <textarea id="p-shell-cmd" placeholder="${shellPlaceholder}">${escapeHtml(action.command || '')}</textarea>
      </div>
    `;
    return;
  }

  if (type === 'applescript') {
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Código AppleScript</label>
        <textarea id="p-as-script" placeholder='display notification "Hola" with title "MacDeck"'>${escapeHtml(action.script || '')}</textarea>
      </div>
    `;
    return;
  }

  if (type === 'luna') {
    let selectedCmd = action.command || 'toggle_playback';
    const focusApp = action.focusApp !== false;
    const customMods = new Set((action.customModifiers || []).map((m) => m.toLowerCase()));
    const customKey = action.customKey || '';

    const renderLunaList = (filterText = '') => {
      const allCmds = appState.lunaCommands || [];
      const q = filterText.trim().toLowerCase();
      const filtered = q
        ? allCmds.filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              c.id.toLowerCase().includes(q) ||
              c.category.toLowerCase().includes(q) ||
              c.shortcut.toLowerCase().includes(q)
          )
        : allCmds;

      const byCat = new Map();
      for (const c of filtered) {
        if (!byCat.has(c.category)) byCat.set(c.category, []);
        byCat.get(c.category).push(c);
      }

      if (byCat.size === 0) {
        return '<div class="muted-text" style="padding:10px;text-align:center">Sin coincidencias</div>';
      }

      return Array.from(byCat.entries())
        .map(
          ([cat, items]) => `
          <div class="luna-cat-header">${escapeHtml(cat)} (${items.length})</div>
          ${items
            .map(
              (c) => `
              <button type="button" class="luna-cmd-item ${c.id === selectedCmd ? 'selected' : ''}" data-luna-id="${escapeHtml(c.id)}">
                <span>${escapeHtml(c.name)}</span>
                <span class="kbd-pill">${escapeHtml(c.shortcut)}</span>
              </button>
            `
            )
            .join('')}
        `
        )
        .join('');
    };

    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Perfil de atajos que usas en LUNA</label>
        <select id="p-luna-profile">
          ${(appState.lunaProfiles || []).map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === appState.lunaProfile ? 'selected' : ''}>${escapeHtml(p.label)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Buscar comando oficial de LUNA (${(appState.lunaCommands || []).length})</label>
        <input type="text" id="p-luna-search" placeholder="Ej. bounce, fade, solo, zoom, marker, loop…" />
        <input type="hidden" id="p-luna-cmd" value="${escapeHtml(selectedCmd)}" />
        <div id="p-luna-list" class="luna-cmd-list">${renderLunaList('')}</div>
      </div>

      <div class="custom-shortcut-box">
        <div class="custom-shortcut-head">
          <label style="font-size:11px;font-weight:700;color:#cbd5e1">Atajo personalizado (anula el de arriba)</label>
          <button type="button" id="btn-luna-clear-custom" class="btn-small">Usar por defecto</button>
        </div>
        <button type="button" id="btn-rec-luna" class="btn-record">🎙️ Capturar teclas desde el teclado</button>
        <div class="modifiers-grid" id="luna-mods-wrap">
          ${renderModifierCheckboxes(customMods, true)}
        </div>
        <div class="field">
          <label>Tecla personalizada (déjalo vacío para usar el comando de LUNA)</label>
          <input type="text" id="p-luna-custom-key" placeholder="Ej. space, r, f12, num_pad_3" value="${escapeHtml(customKey)}" />
        </div>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="p-luna-focus" ${focusApp ? 'checked' : ''} />
        <span>Traer LUNA al frente automáticamente</span>
      </label>
    `;

    const listEl = document.getElementById('p-luna-list');
    const hiddenCmdEl = document.getElementById('p-luna-cmd');
    const searchInput = document.getElementById('p-luna-search');
    const profileSelect = document.getElementById('p-luna-profile');
    const customKeyInput = document.getElementById('p-luna-custom-key');
    const modsWrap = document.getElementById('luna-mods-wrap');

    // Scroll selected item into view
    const initialSel = listEl.querySelector('.luna-cmd-item.selected');
    if (initialSel) initialSel.scrollIntoView({ block: 'nearest' });

    listEl.addEventListener('click', (e) => {
      const item = e.target.closest('.luna-cmd-item');
      if (!item) return;
      selectedCmd = item.dataset.lunaId;
      hiddenCmdEl.value = selectedCmd;
      for (const el of listEl.querySelectorAll('.luna-cmd-item')) {
        el.classList.toggle('selected', el.dataset.lunaId === selectedCmd);
      }
      // Clear custom key override when user explicitly chooses a built-in command
      customKeyInput.value = '';
      for (const cb of modsWrap.querySelectorAll('input[type="checkbox"]')) cb.checked = false;

      const cmdObj = (appState.lunaCommands || []).find((c) => c.id === selectedCmd);
      if (cmdObj && (!fLabel.value || fLabel.value === 'Nuevo botón')) {
        fLabel.value = cmdObj.name;
      }
    });

    searchInput.addEventListener('input', () => {
      listEl.innerHTML = renderLunaList(searchInput.value);
    });

    profileSelect.addEventListener('change', async () => {
      try {
        const res = await api('/api/luna/profile', {
          method: 'POST',
          body: JSON.stringify({ profile: profileSelect.value })
        });
        appState.lunaProfile = res.profile;
        appState.lunaCommands = res.commands || [];
        listEl.innerHTML = renderLunaList(searchInput.value);
        showToast(`Perfil de LUNA cambiado a ${profileSelect.options[profileSelect.selectedIndex].text}`);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    document.getElementById('btn-luna-clear-custom').addEventListener('click', () => {
      customKeyInput.value = '';
      for (const cb of modsWrap.querySelectorAll('input[type="checkbox"]')) cb.checked = false;
      showToast('Usando el atajo oficial de LUNA');
    });

    attachShortcutRecorder(document.getElementById('btn-rec-luna'), modsWrap, customKeyInput);
    return;
  }

  if (type === 'protools') {
    let selectedCmd = action.command || 'play_pause';
    const focusApp = action.focusApp !== false;
    const customMods = new Set((action.customModifiers || []).map((m) => m.toLowerCase()));
    const customKey = action.customKey || '';

    const renderPtList = (filterText = '') => {
      const allCmds = appState.proToolsCommands || [];
      const q = filterText.trim().toLowerCase();
      const filtered = q
        ? allCmds.filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              c.id.toLowerCase().includes(q) ||
              c.category.toLowerCase().includes(q) ||
              c.shortcut.toLowerCase().includes(q)
          )
        : allCmds;

      const byCat = new Map();
      for (const c of filtered) {
        if (!byCat.has(c.category)) byCat.set(c.category, []);
        byCat.get(c.category).push(c);
      }

      if (byCat.size === 0) {
        return '<div class="muted-text" style="padding:10px;text-align:center">Sin coincidencias</div>';
      }

      return Array.from(byCat.entries())
        .map(
          ([cat, items]) => `
          <div class="luna-cat-header">${escapeHtml(cat)} (${items.length})</div>
          ${items
            .map(
              (c) => `
              <button type="button" class="luna-cmd-item ${c.id === selectedCmd ? 'selected' : ''}" data-pt-id="${escapeHtml(c.id)}">
                <span>${escapeHtml(c.name)}</span>
                <span class="kbd-pill">${escapeHtml(c.shortcut)}</span>
              </button>
            `
            )
            .join('')}
        `
        )
        .join('');
    };

    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Buscar comando de Pro Tools (${(appState.proToolsCommands || []).length})</label>
        <input type="text" id="p-pt-search" placeholder="Ej. bounce, fade, slip, grid, marker, solo, playlist…" />
        <input type="hidden" id="p-pt-cmd" value="${escapeHtml(selectedCmd)}" />
        <div id="p-pt-list" class="luna-cmd-list">${renderPtList('')}</div>
      </div>

      <div class="custom-shortcut-box">
        <div class="custom-shortcut-head">
          <label style="font-size:11px;font-weight:700;color:#cbd5e1">Atajo personalizado (anula el de arriba)</label>
          <button type="button" id="btn-pt-clear-custom" class="btn-small">Usar por defecto</button>
        </div>
        <button type="button" id="btn-rec-pt" class="btn-record">🎙️ Capturar teclas desde el teclado</button>
        <div class="modifiers-grid" id="pt-mods-wrap">
          ${renderModifierCheckboxes(customMods, true)}
        </div>
        <div class="field">
          <label>Tecla personalizada (déjalo vacío para usar el comando de Pro Tools)</label>
          <input type="text" id="p-pt-custom-key" placeholder="Ej. space, f12, num_pad_3" value="${escapeHtml(customKey)}" />
        </div>
      </div>

      <label class="checkbox-row">
        <input type="checkbox" id="p-pt-focus" ${focusApp ? 'checked' : ''} />
        <span>Traer Pro Tools al frente automáticamente</span>
      </label>
    `;

    const listEl = document.getElementById('p-pt-list');
    const hiddenCmdEl = document.getElementById('p-pt-cmd');
    const searchInput = document.getElementById('p-pt-search');
    const customKeyInput = document.getElementById('p-pt-custom-key');
    const modsWrap = document.getElementById('pt-mods-wrap');

    const initialSel = listEl.querySelector('.luna-cmd-item.selected');
    if (initialSel) initialSel.scrollIntoView({ block: 'nearest' });

    listEl.addEventListener('click', (e) => {
      const item = e.target.closest('.luna-cmd-item');
      if (!item) return;
      selectedCmd = item.dataset.ptId;
      hiddenCmdEl.value = selectedCmd;
      for (const el of listEl.querySelectorAll('.luna-cmd-item')) {
        el.classList.toggle('selected', el.dataset.ptId === selectedCmd);
      }
      customKeyInput.value = '';
      for (const cb of modsWrap.querySelectorAll('input[type="checkbox"]')) cb.checked = false;

      const cmdObj = (appState.proToolsCommands || []).find((c) => c.id === selectedCmd);
      if (cmdObj && (!fLabel.value || fLabel.value === 'Nuevo botón')) {
        fLabel.value = cmdObj.name.replace(/\s*\([^)]*\)$/, '');
      }
    });

    searchInput.addEventListener('input', () => {
      listEl.innerHTML = renderPtList(searchInput.value);
    });

    document.getElementById('btn-pt-clear-custom').addEventListener('click', () => {
      customKeyInput.value = '';
      for (const cb of modsWrap.querySelectorAll('input[type="checkbox"]')) cb.checked = false;
      showToast('Usando el atajo oficial de Pro Tools');
    });

    attachShortcutRecorder(document.getElementById('btn-rec-pt'), modsWrap, customKeyInput);
    return;
  }

  if (type === 'system') {
    const cmd = action.command || 'lock_screen';
    const sysLabel = isWindowsHost() ? 'Acción de Windows' : 'Acción de macOS';
    const mcLabel = isWindowsHost() ? 'Vista de tareas (Win+Tab)' : 'Mission Control (ver ventanas)';
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>${sysLabel}</label>
        <select id="p-sys-cmd">
          <option value="lock_screen" ${cmd === 'lock_screen' ? 'selected' : ''}>Bloquear / Apagar pantalla</option>
          <option value="mission_control" ${cmd === 'mission_control' ? 'selected' : ''}>${mcLabel}</option>
          <option value="toggle_dark_mode" ${cmd === 'toggle_dark_mode' ? 'selected' : ''}>Alternar Modo Oscuro / Claro</option>
          <option value="empty_trash" ${cmd === 'empty_trash' ? 'selected' : ''}>Vaciar Papelera</option>
        </select>
      </div>
    `;
    return;
  }

  if (type === 'midi') {
    const cmd = action.command || 'note';
    const port = action.port || '__virtual__';
    const outputs = appState.midi?.outputs || [];
    const portOptions = [
      `<option value="__virtual__" ${port === '__virtual__' ? 'selected' : ''}>${
        appState.midi?.virtualOut
          ? `${escapeHtml(appState.midi.virtualOut)} (Puerto Virtual MacDeck)`
          : 'Automático (loopMIDI / primer puerto disponible)'
      }</option>`,
      ...outputs
        .filter((o) => !o.virtual)
        .map(
          (o) =>
            `<option value="${escapeHtml(o.name)}" ${port === o.name ? 'selected' : ''}>${escapeHtml(o.name)}</option>`
        )
    ].join('');

    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Puerto MIDI de destino</label>
        <select id="p-midi-port">${portOptions}</select>
      </div>
      <div class="field">
        <label>Tipo de mensaje MIDI</label>
        <select id="p-midi-cmd">
          <option value="note" ${cmd === 'note' ? 'selected' : ''}>Nota MIDI (Note On / Off)</option>
          <option value="cc" ${cmd === 'cc' ? 'selected' : ''}>Control Change (CC)</option>
          <option value="pc" ${cmd === 'pc' ? 'selected' : ''}>Program Change (Cambiar preset)</option>
          <option value="mmc" ${cmd === 'mmc' ? 'selected' : ''}>MMC Transporte (Play / Stop / Rec)</option>
          <option value="sysex" ${cmd === 'sysex' ? 'selected' : ''}>SysEx personalizado (Hex)</option>
        </select>
      </div>
      <div id="p-midi-subfields"></div>
    `;

    const subEl = document.getElementById('p-midi-subfields');
    const cmdSel = document.getElementById('p-midi-cmd');
    const renderSub = () => {
      const c = cmdSel.value;
      const ch = Number(action.channel) || 1;
      if (c === 'note') {
        subEl.innerHTML = `
          <div class="row-2">
            <div class="field"><label>Canal (1-16)</label><input type="number" id="p-midi-ch" min="1" max="16" value="${ch}" /></div>
            <div class="field"><label>Nota (0-127)</label><input type="number" id="p-midi-note" min="0" max="127" value="${Number(action.note ?? 60)}" /></div>
          </div>
          <div class="row-2">
            <div class="field"><label>Velocidad (1-127)</label><input type="number" id="p-midi-vel" min="1" max="127" value="${Number(action.velocity ?? 127)}" /></div>
            <div class="field"><label>Duración (ms)</label><input type="number" id="p-midi-dur" min="0" max="3000" value="${Number(action.durationMs ?? 120)}" /></div>
          </div>
        `;
      } else if (c === 'cc') {
        subEl.innerHTML = `
          <div class="row-2">
            <div class="field"><label>Canal (1-16)</label><input type="number" id="p-midi-ch" min="1" max="16" value="${ch}" /></div>
            <div class="field"><label>Número CC (0-127)</label><input type="number" id="p-midi-cc" min="0" max="127" value="${Number(action.cc ?? 1)}" /></div>
          </div>
          <div class="field"><label>Valor (0-127)</label><input type="number" id="p-midi-val" min="0" max="127" value="${Number(action.value ?? 127)}" /></div>
          <label class="checkbox-row">
            <input type="checkbox" id="p-midi-toggle" ${action.toggle ? 'checked' : ''} />
            <span>Alternar (Toggle 0 ↔ Valor en cada pulsación)</span>
          </label>
        `;
      } else if (c === 'pc') {
        subEl.innerHTML = `
          <div class="row-2">
            <div class="field"><label>Canal (1-16)</label><input type="number" id="p-midi-ch" min="1" max="16" value="${ch}" /></div>
            <div class="field"><label>Programa / Preset (0-127)</label><input type="number" id="p-midi-prog" min="0" max="127" value="${Number(action.program ?? 0)}" /></div>
          </div>
        `;
      } else if (c === 'mmc') {
        const mmc = action.mmc || 'play';
        subEl.innerHTML = `
          <div class="field">
            <label>Orden de transporte MMC</label>
            <select id="p-midi-mmc">
              <option value="play" ${mmc === 'play' ? 'selected' : ''}>Play</option>
              <option value="stop" ${mmc === 'stop' ? 'selected' : ''}>Stop</option>
              <option value="record" ${mmc === 'record' ? 'selected' : ''}>Grabar (Record Strobe)</option>
              <option value="pause" ${mmc === 'pause' ? 'selected' : ''}>Pausa</option>
              <option value="rewind" ${mmc === 'rewind' ? 'selected' : ''}>Rebobinar</option>
              <option value="fast_forward" ${mmc === 'fast_forward' ? 'selected' : ''}>Avance rápido</option>
            </select>
          </div>
        `;
      } else if (c === 'sysex') {
        subEl.innerHTML = `
          <div class="field">
            <label>Bytes SysEx (hexadecimal separado por espacios)</label>
            <input type="text" id="p-midi-sysex" placeholder="Ej. F0 7F 7F 06 02 F7" value="${escapeHtml(action.sysex || '')}" />
          </div>
        `;
      }
    };
    renderSub();
    cmdSel.addEventListener('change', renderSub);
    return;
  }

  if (type === 'obs') {
    const cmd = action.command || 'switch_scene';
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Acción de OBS Studio</label>
        <select id="p-obs-cmd">
          <option value="switch_scene" ${cmd === 'switch_scene' ? 'selected' : ''}>Cambiar escena</option>
          <option value="toggle_stream" ${cmd === 'toggle_stream' ? 'selected' : ''}>Iniciar / Detener Directo</option>
          <option value="toggle_record" ${cmd === 'toggle_record' ? 'selected' : ''}>Iniciar / Detener Grabación</option>
          <option value="save_replay" ${cmd === 'save_replay' ? 'selected' : ''}>Guardar Clip (Replay Buffer)</option>
          <option value="toggle_mute" ${cmd === 'toggle_mute' ? 'selected' : ''}>Mutear / Activar fuente de audio</option>
          <option value="toggle_studio_mode" ${cmd === 'toggle_studio_mode' ? 'selected' : ''}>Alternar Modo Estudio</option>
        </select>
      </div>
      <div class="field">
        <label>Nombre de escena (para Cambiar escena)</label>
        <input type="text" id="p-obs-scene" list="obs-scenes-list" placeholder="Ej. Principal" value="${escapeHtml(action.sceneName || '')}" />
      </div>
      <div class="field">
        <label>Nombre de fuente de audio (para Mutear)</label>
        <input type="text" id="p-obs-input" placeholder="Ej. Mic/Aux" value="${escapeHtml(action.inputName || '')}" />
      </div>
    `;
    return;
  }

  if (type === 'navigate') {
    const targetPage = action.pageId || appState.config.pages[0]?.id || '';
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Ir a la página</label>
        <select id="p-nav-page">
          ${appState.config.pages.map((p) => `<option value="${p.id}" ${p.id === targetPage ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>
    `;
    return;
  }

  if (type === 'macro') {
    const steps = Array.isArray(action.steps) ? action.steps : [];
    actionParamsEl.innerHTML = `
      <div class="field">
        <label>Pasos de la macro (JSON de acciones con delayMs opcional)</label>
        <textarea id="p-macro-json" style="min-height:130px">${escapeHtml(JSON.stringify(steps, null, 2))}</textarea>
      </div>
      <button type="button" id="btn-add-macro-sample" class="btn-small">+ Añadir paso de ejemplo</button>
    `;
    document.getElementById('btn-add-macro-sample').addEventListener('click', () => {
      const ta = document.getElementById('p-macro-json');
      try {
        const arr = JSON.parse(ta.value || '[]');
        arr.push({ type: 'open', subtype: 'app', target: 'Safari', delayMs: 300 });
        ta.value = JSON.stringify(arr, null, 2);
      } catch {
        showToast('JSON de macro inválido', true);
      }
    });
  }
}

function readActionFromForm() {
  const type = fActionType.value;
  if (type === 'media') {
    const command = document.getElementById('p-media-cmd').value;
    const num = Number(document.getElementById('p-media-val').value) || 10;
    if (command === 'volume_set') return { type, command, value: num };
    if (command === 'volume_up' || command === 'volume_down') return { type, command, step: num };
    return { type, command };
  }
  if (type === 'luna') {
    const customKey = document.getElementById('p-luna-custom-key').value.trim();
    const customModifiers = [...document.querySelectorAll('#luna-mods-wrap .mod-chip input:checked')].map((el) => el.value);
    const out = {
      type,
      command: document.getElementById('p-luna-cmd').value,
      focusApp: document.getElementById('p-luna-focus').checked
    };
    if (customKey) {
      out.customKey = customKey;
      out.customModifiers = customModifiers;
      out.customLabel = fLabel.value.trim() || customKey;
    }
    return out;
  }
  if (type === 'protools') {
    const customKey = document.getElementById('p-pt-custom-key').value.trim();
    const customModifiers = [...document.querySelectorAll('#pt-mods-wrap .mod-chip input:checked')].map((el) => el.value);
    const out = {
      type,
      command: document.getElementById('p-pt-cmd').value,
      focusApp: document.getElementById('p-pt-focus').checked
    };
    if (customKey) {
      out.customKey = customKey;
      out.customModifiers = customModifiers;
      out.customLabel = fLabel.value.trim() || customKey;
    }
    return out;
  }
  if (type === 'open') {
    return {
      type,
      subtype: document.getElementById('p-open-sub').value,
      target: document.getElementById('p-open-target').value.trim()
    };
  }
  if (type === 'hotkey') {
    const modifiers = [...actionParamsEl.querySelectorAll('.mod-chip input:checked')].map((el) => el.value);
    const focusApp = document.getElementById('p-hotkey-app')?.value.trim() || '';
    const out = {
      type,
      modifiers,
      key: document.getElementById('p-hotkey-key').value.trim()
    };
    if (focusApp) out.focusApp = focusApp;
    return out;
  }
  if (type === 'text') {
    return {
      type,
      text: document.getElementById('p-text-val').value,
      pressEnter: document.getElementById('p-text-enter').checked
    };
  }
  if (type === 'shell') {
    return { type, command: document.getElementById('p-shell-cmd').value };
  }
  if (type === 'applescript') {
    return { type, script: document.getElementById('p-as-script').value };
  }
  if (type === 'system') {
    return { type, command: document.getElementById('p-sys-cmd').value };
  }
  if (type === 'midi') {
    const command = document.getElementById('p-midi-cmd').value;
    const port = document.getElementById('p-midi-port').value;
    if (command === 'note') {
      return {
        type,
        port,
        command,
        channel: Number(document.getElementById('p-midi-ch').value) || 1,
        note: Number(document.getElementById('p-midi-note').value) || 60,
        velocity: Number(document.getElementById('p-midi-vel').value) || 127,
        durationMs: Number(document.getElementById('p-midi-dur').value) || 120
      };
    }
    if (command === 'cc') {
      return {
        type,
        port,
        command,
        channel: Number(document.getElementById('p-midi-ch').value) || 1,
        cc: Number(document.getElementById('p-midi-cc').value) || 1,
        value: Number(document.getElementById('p-midi-val').value) ?? 127,
        toggle: document.getElementById('p-midi-toggle').checked
      };
    }
    if (command === 'pc') {
      return {
        type,
        port,
        command,
        channel: Number(document.getElementById('p-midi-ch').value) || 1,
        program: Number(document.getElementById('p-midi-prog').value) || 0
      };
    }
    if (command === 'mmc') {
      return {
        type,
        port,
        command,
        mmc: document.getElementById('p-midi-mmc').value
      };
    }
    return {
      type,
      port,
      command: 'sysex',
      sysex: document.getElementById('p-midi-sysex').value.trim()
    };
  }
  if (type === 'obs') {
    return {
      type,
      command: document.getElementById('p-obs-cmd').value,
      sceneName: document.getElementById('p-obs-scene').value.trim(),
      inputName: document.getElementById('p-obs-input').value.trim()
    };
  }
  if (type === 'navigate') {
    return { type, pageId: document.getElementById('p-nav-page').value };
  }
  if (type === 'macro') {
    const raw = document.getElementById('p-macro-json').value;
    const steps = JSON.parse(raw || '[]');
    if (!Array.isArray(steps)) throw new Error('Los pasos de la macro deben ser una lista JSON');
    return { type, steps };
  }
  return { type };
}

function renderAll() {
  renderPagesList();
  renderStudioGrid();
  renderInspector();
  renderHeaderMetrics();
  renderClientsList();
  renderServerInfo();
}

// Form & UI Event Listeners
fActionType.addEventListener('change', () => {
  renderActionParams(fActionType.value, {});
});

inspectorForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const page = getActivePage();
  const btn = getButtonAtSlot(page, appState.selectedSlot);
  if (!btn) return;
  try {
    btn.label = fLabel.value.trim();
    btn.color = fColor.value;
    btn.icon = fIcon.value.trim() || 'zap';
    btn.widget = fWidget.value || undefined;
    btn.action = readActionFromForm();
    if (appState.editingMidiTrigger?.kind) {
      btn.midiTrigger = { ...appState.editingMidiTrigger };
    } else {
      delete btn.midiTrigger;
    }
    stopMidiLearn();
    renderStudioGrid();
    await persistConfig();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btn-test-action').addEventListener('click', async () => {
  try {
    const action = readActionFromForm();
    if (action.type === 'navigate') {
      showToast('Acción de navegación (solo en el móvil)');
      return;
    }
    const res = await api('/api/action', {
      method: 'POST',
      body: JSON.stringify({ action })
    });
    showToast(`✓ ${res.message}`);
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btn-delete-tile').addEventListener('click', async () => {
  const page = getActivePage();
  if (!page || appState.selectedSlot === null) return;
  page.buttons = page.buttons.filter((b) => Number(b.slot) !== Number(appState.selectedSlot));
  appState.selectedSlot = null;
  renderStudioGrid();
  renderInspector();
  await persistConfig();
});

pageNameInput.addEventListener('change', async () => {
  const page = getActivePage();
  if (!page) return;
  page.name = pageNameInput.value.trim() || 'Página';
  renderPagesList();
  await persistConfig();
});

pageGridSelect.addEventListener('change', async () => {
  const page = getActivePage();
  if (!page) return;
  const [cols, rows] = pageGridSelect.value.split('x').map(Number);
  page.cols = cols;
  page.rows = rows;
  renderStudioGrid();
  await persistConfig();
});

document.getElementById('btn-add-page').addEventListener('click', async () => {
  const id = `page-${Date.now().toString(36)}`;
  appState.config.pages.push({
    id,
    name: `Página ${appState.config.pages.length + 1}`,
    icon: 'grid',
    cols: 4,
    rows: 3,
    buttons: []
  });
  appState.activePageId = id;
  appState.selectedSlot = null;
  renderAll();
  await persistConfig();
});

// Modals
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}
function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

for (const el of document.querySelectorAll('[data-close]')) {
  el.addEventListener('click', () => closeModal(el.dataset.close));
}

document.getElementById('btn-qr-modal').addEventListener('click', () => openModal('qr-modal'));
document.getElementById('qr-mini-trigger').addEventListener('click', () => openModal('qr-modal'));

document.getElementById('btn-midi-modal').addEventListener('click', () => {
  renderMidiModal();
  openModal('midi-modal');
});

for (const tabBtn of document.querySelectorAll('.midi-tab')) {
  tabBtn.addEventListener('click', () => {
    const tab = tabBtn.dataset.midiTab;
    appState.midiActiveTab = tab;
    for (const b of document.querySelectorAll('.midi-tab')) {
      b.classList.toggle('active', b.dataset.midiTab === tab);
    }
    document.getElementById('midi-tab-devices').classList.toggle('hidden', tab !== 'devices');
    document.getElementById('midi-tab-controls').classList.toggle('hidden', tab !== 'controls');
  });
}

document.getElementById('btn-add-midi-control').addEventListener('click', async () => {
  const controls = getMidiControlsList();
  const id = `mc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  controls.push({
    id,
    name: `Knob / Fader ${controls.length + 1}`,
    kind: 'cc',
    channel: 1,
    number: 1,
    mode: 'absolute',
    target: 'system_volume',
    invert: false
  });
  appState.midiControlLearnId = id;
  await saveMidiControls();
  renderMidiControlsTab();
  showToast('Mueve ahora cualquier knob o fader de tu aparato MIDI');
});

document.getElementById('btn-load-midi-preset').addEventListener('click', async () => {
  const profileId = document.getElementById('midi-control-preset-select')?.value;
  const profile = (appState.midi?.profiles || []).find((p) => p.id === profileId);
  if (!profile?.defaultControls?.length) return;
  const controls = getMidiControlsList();
  const added = profile.defaultControls.map((def, idx) => ({
    ...def,
    id: `mc-${profileId}-${idx}-${Date.now().toString(36)}`
  }));
  controls.push(...added);
  await saveMidiControls();
  renderMidiControlsTab();
  showToast(`Cargados ${added.length} knobs/faders de ${profile.name}`);
});

document.getElementById('midi-enabled').addEventListener('change', async (e) => {
  try {
    const res = await api('/api/midi/settings', {
      method: 'POST',
      body: JSON.stringify({ enabled: e.target.checked })
    });
    appState.midi = res.midi;
    renderMidiModal();
    renderHeaderMetrics();
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('midi-active-page').addEventListener('change', async (e) => {
  try {
    const res = await api('/api/midi/settings', {
      method: 'POST',
      body: JSON.stringify({ activePageId: e.target.value })
    });
    appState.midi = res.midi;
    showToast('Página sincronizada en las botoneras MIDI');
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btn-midi-rescan').addEventListener('click', async () => {
  try {
    const res = await api('/api/midi/rescan', { method: 'POST' });
    appState.midi = res.midi;
    renderMidiModal();
    renderHeaderMetrics();
    showToast('Puertos MIDI actualizados');
  } catch (err) {
    showToast(err.message, true);
  }
});

btnMidiLearn.addEventListener('click', () => {
  if (appState.midiLearning) {
    stopMidiLearn();
    return;
  }
  appState.midiLearning = true;
  btnMidiLearn.classList.add('recording');
  btnMidiLearn.textContent = '⏺ Pulsa ahora un botón o pad en tu controlador MIDI…';
});

btnMidiClear.addEventListener('click', () => {
  stopMidiLearn();
  appState.editingMidiTrigger = null;
  renderMidiTriggerDisplay();
  showToast('Disparador MIDI quitado (pulsa Guardar botón)');
});

document.getElementById('btn-obs-modal').addEventListener('click', () => {
  const obsCfg = appState.config.obs || {};
  document.getElementById('obs-enabled').checked = Boolean(obsCfg.enabled);
  document.getElementById('obs-host').value = obsCfg.host || '127.0.0.1';
  document.getElementById('obs-port').value = obsCfg.port || 4455;
  document.getElementById('obs-password').value = obsCfg.password || '';
  renderHeaderMetrics();
  openModal('obs-modal');
});

document.getElementById('obs-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const payload = {
      enabled: document.getElementById('obs-enabled').checked,
      host: document.getElementById('obs-host').value.trim() || '127.0.0.1',
      port: Number(document.getElementById('obs-port').value) || 4455,
      password: document.getElementById('obs-password').value
    };
    const res = await api('/api/obs/settings', { method: 'POST', body: JSON.stringify(payload) });
    appState.config.obs = payload;
    appState.obs = res.obs;
    renderHeaderMetrics();
    closeModal('obs-modal');
    showToast('Ajustes de OBS guardados');
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btn-copy-url').addEventListener('click', async () => {
  if (!appState.serverInfo?.pairingUrl) return;
  try {
    await navigator.clipboard.writeText(appState.serverInfo.pairingUrl);
    showToast('URL copiada al portapapeles');
  } catch {
    showToast('No se pudo copiar la URL', true);
  }
});

document.getElementById('btn-regen-token').addEventListener('click', async () => {
  if (!confirm('Al regenerar el código, tendrás que escanear el nuevo QR en tus móviles. ¿Continuar?')) return;
  try {
    const res = await api('/api/token/regenerate', { method: 'POST' });
    appState.config.server.token = res.token;
    appState.serverInfo.pairingUrl = res.pairingUrl;
    appState.serverInfo.qrDataUrl = res.qrDataUrl;
    renderServerInfo();
    showToast('Nuevo código QR generado');
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('btn-open-deck').addEventListener('click', () => {
  const url = appState.serverInfo?.pairingUrl
    ? `/deck/?token=${encodeURIComponent(appState.config.server.token)}`
    : '/deck/';
  window.open(url, '_blank', 'width=820,height=520');
});

document.getElementById('btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(appState.config, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'macdeck-config.json';
  a.click();
});

document.getElementById('btn-import').addEventListener('click', () => {
  document.getElementById('import-file').click();
});

document.getElementById('import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed.pages)) throw new Error('Archivo de configuración inválido');
    appState.config = { ...appState.config, ...parsed };
    appState.activePageId = appState.config.pages[0]?.id || null;
    appState.selectedSlot = null;
    renderAll();
    await persistConfig();
  } catch (err) {
    showToast(err.message, true);
  }
  e.target.value = '';
});

document.getElementById('btn-reset').addEventListener('click', async () => {
  if (!confirm('¿Restaurar todos los botones y páginas predeterminadas?')) return;
  try {
    const res = await api('/api/config/reset', { method: 'POST' });
    appState.config = res.config;
    appState.activePageId = appState.config.pages[0]?.id || null;
    appState.selectedSlot = null;
    renderAll();
    showToast('Botones predeterminados restaurados');
  } catch (err) {
    showToast(err.message, true);
  }
});

function connectStudioWs() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${window.location.host}/ws?role=studio`);
  ws.addEventListener('message', (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.type === 'telemetry') {
      appState.telemetry = msg.payload;
      renderHeaderMetrics();
    } else if (msg.type === 'obs_state') {
      appState.obs = msg.payload;
      renderHeaderMetrics();
    } else if (msg.type === 'midi_state') {
      appState.midi = msg.payload;
      renderHeaderMetrics();
      if (!document.getElementById('midi-modal').classList.contains('hidden')) {
        renderMidiModal();
      }
    } else if (msg.type === 'midi_event') {
      const ev = msg.payload;
      if (appState.midi) {
        appState.midi.recentEvents = [ev, ...(appState.midi.recentEvents || [])].slice(0, 12);
        renderMidiMonitorLog();
      }
      const isPress =
        (ev.kind === 'note_on' && (ev.value ?? 0) > 0) ||
        (ev.kind === 'cc' && (ev.value ?? 0) >= 64) ||
        ev.kind === 'pc';
      if (appState.midiLearning && isPress) {
        appState.editingMidiTrigger = {
          kind: ev.kind,
          channel: ev.channel || 1,
          number: ev.number ?? 0,
          port: ev.port || ''
        };
        stopMidiLearn();
        renderMidiTriggerDisplay();
        showToast(`MIDI capturado: ${formatMidiTriggerText(appState.editingMidiTrigger)} (pulsa Guardar botón)`);
      }
      if (appState.midiControlLearnId && (ev.kind === 'cc' || ev.kind === 'pitch_bend')) {
        const controls = getMidiControlsList();
        const targetCtrl = controls.find((c) => c.id === appState.midiControlLearnId);
        if (targetCtrl) {
          targetCtrl.kind = ev.kind;
          targetCtrl.channel = ev.channel || 1;
          targetCtrl.number = ev.kind === 'cc' ? (ev.number ?? 0) : 0;
          targetCtrl.port = ev.port || '';
          targetCtrl.mode = ev.kind === 'pitch_bend' ? 'pitch_bend' : (targetCtrl.mode === 'pitch_bend' ? 'absolute' : targetCtrl.mode || 'absolute');
          appState.midiControlLearnId = null;
          saveMidiControls().then(() => renderMidiControlsTab());
          showToast(
            ev.kind === 'pitch_bend'
              ? `Fader capturado: Pitch Bend Ch ${targetCtrl.channel}`
              : `Knob/Fader capturado: CC ${targetCtrl.number} (Ch ${targetCtrl.channel})`
          );
        }
      }
    } else if (msg.type === 'midi_control_value') {
      const v = msg.payload;
      const card = document.querySelector(`.midi-ctrl-card[data-ctrl-id="${CSS.escape(v.id)}"]`);
      if (card) {
        const fill = card.querySelector('.midi-ctrl-meter-fill');
        const pctEl = card.querySelector('.midi-ctrl-pct');
        if (fill) fill.style.width = `${v.percent}%`;
        if (pctEl) pctEl.textContent = `${v.percent}%`;
      }
    } else if (msg.type === 'midi_action_result') {
      const r = msg.payload;
      showToast(`🎹 ${r.buttonLabel}: ${r.message}`, !r.ok);
    } else if (msg.type === 'clients') {
      appState.clients = msg.payload || [];
      renderHeaderMetrics();
      renderClientsList();
    }
  });
  ws.addEventListener('close', () => setTimeout(connectStudioWs, 2500));
}

async function boot() {
  initStaticPickers();
  try {
    const [stateRes, appsRes, lunaRes, ptRes] = await Promise.all([
      api('/api/state'),
      api('/api/apps'),
      api('/api/luna/commands'),
      api('/api/protools/commands')
    ]);
    appState.config = stateRes.config;
    appState.serverInfo = stateRes.serverInfo;
    appState.telemetry = stateRes.telemetry;
    appState.obs = stateRes.obs;
    appState.midi = stateRes.midi;
    appState.clients = stateRes.clients || [];
    appState.apps = appsRes.apps || [];
    appState.lunaCommands = lunaRes.commands || [];
    appState.lunaProfiles = lunaRes.profiles || [];
    appState.lunaProfile = lunaRes.profile || 'luna';
    appState.proToolsCommands = ptRes.commands || [];
    appState.activePageId = appState.config.pages[0]?.id || null;

    document.getElementById('mac-apps-list').innerHTML = appState.apps
      .map((a) => `<option value="${escapeHtml(a)}"></option>`)
      .join('');

    renderAll();
    connectStudioWs();
  } catch (err) {
    showToast(`Error iniciando Studio: ${err.message}`, true);
  }
}

boot();
