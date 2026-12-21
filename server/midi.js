import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { ROOT_DIR } from './config.js';
import { detectMidiProfile, getMidiProfile, listPublicMidiProfiles } from './midi-profiles.js';

const IS_WIN = process.platform === 'win32';
const MAC_BRIDGE_PATH = path.join(ROOT_DIR, 'macos', 'MidiBridge');
const WIN_BRIDGE_PATH = path.join(ROOT_DIR, 'windows', 'MidiBridge.ps1');

// Standard Universal Real-Time SysEx for MIDI Machine Control (MMC)
const MMC_COMMANDS = {
  stop: 0x01,
  play: 0x02,
  deferred_play: 0x03,
  fast_forward: 0x04,
  rewind: 0x05,
  record: 0x06,
  record_exit: 0x07,
  pause: 0x09
};

export function formatMidiTriggerLabel(trigger) {
  if (!trigger || !trigger.kind) return '';
  const ch = trigger.channel ? `Ch ${trigger.channel}` : 'Todos Ch';
  if (trigger.kind === 'note_on' || trigger.kind === 'note') {
    return `${ch} · Nota ${trigger.number}`;
  }
  if (trigger.kind === 'cc') {
    return `${ch} · CC ${trigger.number}`;
  }
  if (trigger.kind === 'pc') {
    return `${ch} · PC ${trigger.number}`;
  }
  return `${ch} · ${trigger.kind} ${trigger.number ?? ''}`.trim();
}

export class MidiManager {
  constructor({
    getConfig,
    getObsState,
    onTriggerButton,
    onControlAction,
    onObsVolume,
    onControlValue,
    onSwitchActivePage,
    onStateChange,
    onMidiEvent
  } = {}) {
    this.getConfig = getConfig;
    this.getObsState = getObsState;
    this.onTriggerButton = onTriggerButton;
    this.onControlAction = onControlAction;
    this.onObsVolume = onObsVolume;
    this.onControlValue = onControlValue;
    this.onSwitchActivePage = onSwitchActivePage;
    this.onStateChange = onStateChange;
    this.onMidiEvent = onMidiEvent;

    this.proc = null;
    this.ready = false;
    this.error = null;
    this.inputs = [];
    this.outputs = [];
    this.virtualOut = null;
    this.virtualIn = null;
    this.recentEvents = [];
    this.initializedPorts = new Set();
    this.toggleCcState = new Map();
    this.controlRuntime = new Map(); // id -> { lastRaw, norm, accum, throttleTimer, pendingNorm, busy }
    this.restartTimer = null;
    this.stopped = false;
  }

  start() {
    this.stopped = false;
    this._spawnBridge();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.restartTimer);
    if (this.proc) {
      try {
        this._sendBridgeCmd({ cmd: 'quit' });
      } catch {}
      try {
        this.proc.kill();
      } catch {}
      this.proc = null;
    }
  }

  _spawnBridge() {
    if (this.stopped) return;
    if (IS_WIN) {
      if (!fs.existsSync(WIN_BRIDGE_PATH)) {
        this.error = 'No se encontró windows/MidiBridge.ps1';
        this._emitState();
        return;
      }
      this.proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', WIN_BRIDGE_PATH],
        { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
      );
    } else if (process.platform === 'darwin') {
      if (!fs.existsSync(MAC_BRIDGE_PATH)) {
        this.error = 'Puente CoreMIDI sin compilar (ejecuta npm run build:macos)';
        this._emitState();
        return;
      }
      this.proc = spawn(MAC_BRIDGE_PATH, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    } else {
      this.error = 'MIDI nativo disponible en macOS y Windows';
      this._emitState();
      return;
    }

    this.error = null;
    const rl = readline.createInterface({ input: this.proc.stdout });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        return;
      }
      this._handleBridgeMessage(msg);
    });

    this.proc.stderr.on('data', (chunk) => {
      const txt = chunk.toString().trim();
      if (txt) {
        console.error('[midi-bridge]', txt);
      }
    });

    this.proc.on('exit', (code) => {
      this.ready = false;
      this.proc = null;
      if (!this.stopped) {
        this.error = `Puente MIDI detenido (código ${code ?? '?'})`;
        this._emitState();
        clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(() => this._spawnBridge(), 4000);
      }
    });
  }

  _sendBridgeCmd(obj) {
    if (!this.proc || !this.proc.stdin.writable) return false;
    try {
      this.proc.stdin.write(`${JSON.stringify(obj)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  _getMidiConfig() {
    const cfg = this.getConfig?.() || {};
    return {
      enabled: cfg.midi?.enabled !== false,
      activePageId: cfg.midi?.activePageId || cfg.pages?.[0]?.id || null,
      devices: cfg.midi?.devices || {},
      controls: Array.isArray(cfg.midi?.controls) ? cfg.midi.controls : []
    };
  }

  _getDeviceSettings(portName) {
    const midiCfg = this._getMidiConfig();
    const detected = detectMidiProfile(portName);
    const saved = midiCfg.devices?.[portName] || {};
    const profileId = saved.profileId || detected.id;
    const profile = getMidiProfile(profileId);
    const defaultAutoMap = detected.id !== 'generic';
    return {
      portName,
      enabled: saved.enabled !== false,
      profileId,
      detectedProfileId: detected.id,
      autoMap: saved.autoMap !== undefined ? Boolean(saved.autoMap) : defaultAutoMap,
      ledFeedback: saved.ledFeedback !== undefined ? Boolean(saved.ledFeedback) : profile.supportsLedFeedback,
      outputPort: saved.outputPort || this._findMatchingOutputPort(portName)
    };
  }

  _findMatchingOutputPort(inputPortName) {
    if (!inputPortName) return '';
    const exact = this.outputs.find((o) => !o.virtual && o.name.toLowerCase() === inputPortName.toLowerCase());
    if (exact) return exact.name;
    // Strip common "MIDI Out" / "MIDI In" / "Out" / "In" suffixes to pair Launchpad/APC ports cleanly
    const stem = inputPortName
      .replace(/\b(midi\s*out|midi\s*in|daw\s*out|daw\s*in|out|in)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (!stem) return '';
    const match = this.outputs.find((o) => !o.virtual && o.name.toLowerCase().includes(stem));
    return match ? match.name : '';
  }

  _handleBridgeMessage(msg) {
    if (msg.type === 'ready') {
      this.ready = true;
      this.error = null;
      this.virtualOut = msg.virtualOut || null;
      this.virtualIn = msg.virtualIn || null;
      this._emitState();
      return;
    }

    if (msg.type === 'error') {
      this.error = msg.message || 'Error MIDI';
      this._emitState();
      return;
    }

    if (msg.type === 'ports') {
      this.inputs = Array.isArray(msg.inputs) ? msg.inputs : [];
      this.outputs = Array.isArray(msg.outputs) ? msg.outputs : [];
      this.virtualOut = msg.virtualOut ?? this.virtualOut;
      this.virtualIn = msg.virtualIn ?? this.virtualIn;
      this._initDevicesAndSyncLeds();
      this._emitState();
      return;
    }

    if (msg.type === 'midi_in') {
      this._handleIncomingMidi(msg);
    }
  }

  _handleIncomingMidi(ev) {
    const eventRecord = {
      ts: Date.now(),
      port: ev.port || 'MIDI In',
      kind: ev.kind,
      channel: ev.channel || 1,
      number: ev.number ?? 0,
      value: ev.value ?? 0
    };

    // Keep last 20 events for live monitor in Studio
    this.recentEvents.unshift(eventRecord);
    if (this.recentEvents.length > 20) this.recentEvents.length = 20;

    // Broadcast raw incoming event so Studio's MIDI Learn and live monitor react immediately
    if (this.onMidiEvent) {
      this.onMidiEvent(eventRecord);
    }

    const midiCfg = this._getMidiConfig();
    if (!midiCfg.enabled) return;

    const devSettings = this._getDeviceSettings(eventRecord.port);
    if (!devSettings.enabled) return;

    // 0. Check continuous Knob / Fader mappings (CC and 14-bit Pitch Bend) BEFORE discrete button matching
    if (ev.kind === 'cc' || ev.kind === 'pitch_bend') {
      const matchedControls = (midiCfg.controls || []).filter((ctrl) => {
        if (!ctrl || ctrl.enabled === false) return false;
        const kind = ctrl.kind || (ctrl.mode === 'pitch_bend' ? 'pitch_bend' : 'cc');
        if (kind !== ev.kind) return false;
        if (ctrl.channel && Number(ctrl.channel) !== Number(ev.channel)) return false;
        if (kind === 'cc' && Number(ctrl.number) !== Number(ev.number)) return false;
        if (ctrl.port && ctrl.port !== eventRecord.port) return false;
        return true;
      });
      if (matchedControls.length > 0) {
        for (const ctrl of matchedControls) {
          this._processContinuousControl(ctrl, eventRecord, devSettings);
        }
        return;
      }
    }

    // Only trigger discrete button actions on button press (note_on with vel>0, cc with val>=64, or pc)
    const isPress =
      (ev.kind === 'note_on' && (ev.value ?? 0) > 0) ||
      (ev.kind === 'cc' && (ev.value ?? 0) >= 64) ||
      ev.kind === 'pc';
    if (!isPress) return;

    const config = this.getConfig?.();
    if (!config || !Array.isArray(config.pages)) return;

    // 1. Check custom per-button MIDI Learn triggers across ALL pages first (highest priority)
    for (const page of config.pages) {
      for (const btn of page.buttons || []) {
        const trig = btn.midiTrigger;
        if (!trig || !trig.kind) continue;
        const kindMatch =
          trig.kind === ev.kind ||
          (trig.kind === 'note' && ev.kind === 'note_on');
        if (!kindMatch) continue;
        if (trig.channel && Number(trig.channel) !== Number(ev.channel)) continue;
        if (Number(trig.number) !== Number(ev.number)) continue;
        if (trig.port && trig.port !== eventRecord.port) continue;

        this._triggerAndFlash(page, btn, devSettings);
        return;
      }
    }

    // 2. If Auto-Map is enabled for this hardware controller, check page-switch buttons & active page grid
    if (!devSettings.autoMap) return;
    const profile = getMidiProfile(devSettings.profileId);

    // 2a. Dedicated hardware page-switch buttons (e.g. Launchpad top row, APC Mini scene buttons)
    if (Array.isArray(profile.pageSwitchControls)) {
      const pageSwitch = profile.pageSwitchControls.find(
        (ctrl) =>
          ctrl.kind === ev.kind &&
          Number(ctrl.number) === Number(ev.number) &&
          (!ctrl.channel || Number(ctrl.channel) === Number(ev.channel))
      );
      if (pageSwitch && config.pages[pageSwitch.pageIndex]) {
        const targetPage = config.pages[pageSwitch.pageIndex];
        if (this.onSwitchActivePage) {
          this.onSwitchActivePage(targetPage.id);
        }
        return;
      }
    }

    // 2b. Match physical pad against active MacDeck page's slots
    const activePage =
      config.pages.find((p) => p.id === midiCfg.activePageId) || config.pages[0];
    if (!activePage) return;

    const cols = Number(activePage.cols) || 4;
    const rows = Number(activePage.rows) || 3;
    const total = cols * rows;

    for (let slot = 0; slot < total; slot++) {
      const expected = profile.slotToControl(slot, cols, rows);
      if (!expected) continue;
      if (expected.kind !== ev.kind) continue;
      if (Number(expected.number) !== Number(ev.number)) continue;
      if (expected.channel && Number(expected.channel) !== Number(ev.channel)) continue;

      const btn = (activePage.buttons || []).find((b) => Number(b.slot) === slot);
      if (btn) {
        this._triggerAndFlash(activePage, btn, devSettings, expected);
      }
      return;
    }
  }

  _processContinuousControl(ctrl, ev, devSettings) {
    const id = ctrl.id || `${ctrl.kind}:${ctrl.channel}:${ctrl.number}`;
    let rt = this.controlRuntime.get(id);
    if (!rt) {
      rt = { lastRaw: null, norm: 0.5, accum: 0, throttleTimer: null, pendingNorm: null, lastSentAt: 0 };
      this.controlRuntime.set(id, rt);
    }

    const mode = ctrl.mode || (ev.kind === 'pitch_bend' ? 'pitch_bend' : 'absolute');
    const raw = Number(ev.value) || 0;
    let delta = 0;
    let norm = rt.norm;

    if (mode === 'pitch_bend') {
      const clamped = Math.max(0, Math.min(16383, raw));
      norm = clamped / 16383;
      if (rt.lastRaw !== null) {
        delta = (clamped - rt.lastRaw) / 128;
      }
      rt.lastRaw = clamped;
    } else if (mode === 'relative_2comp') {
      // 1..63 = clockwise (+), 127..65 = counter-clockwise (-)
      delta = raw === 0 ? 0 : raw <= 63 ? raw : raw - 128;
      const stepPct = Math.max(0.005, Math.min(0.15, (Number(ctrl.stepPercent) || 2) / 100));
      norm = Math.max(0, Math.min(1, rt.norm + delta * stepPct));
    } else if (mode === 'relative_offset') {
      // 65..127 = +, 63..0 = - (binary offset around 64)
      delta = raw - 64;
      const stepPct = Math.max(0.005, Math.min(0.15, (Number(ctrl.stepPercent) || 2) / 100));
      norm = Math.max(0, Math.min(1, rt.norm + delta * stepPct));
    } else if (mode === 'relative_signbit') {
      // 1..63 = +, 65..127 = - (Mackie Control / X-Touch Mini MC)
      delta = raw === 0 ? 0 : raw <= 63 ? raw : -(raw - 64);
      const stepPct = Math.max(0.005, Math.min(0.15, (Number(ctrl.stepPercent) || 2) / 100));
      norm = Math.max(0, Math.min(1, rt.norm + delta * stepPct));
    } else {
      // Standard absolute CC (0..127)
      const clamped = Math.max(0, Math.min(127, raw));
      norm = clamped / 127;
      if (rt.lastRaw !== null) {
        delta = clamped - rt.lastRaw;
      }
      rt.lastRaw = clamped;
    }

    if (ctrl.invert) {
      norm = 1 - norm;
      delta = -delta;
    }
    rt.norm = norm;

    const percent = Math.round(norm * 100);
    if (this.onControlValue) {
      this.onControlValue({ id, name: ctrl.name, norm, percent, raw, port: ev.port });
    }

    // Update encoder LED ring if supported by controller profile
    if (devSettings?.ledFeedback && devSettings.outputPort && ctrl.ledRingCc !== undefined && ctrl.ledRingCc !== null && ctrl.ledRingCc !== '') {
      const profile = getMidiProfile(devSettings.profileId);
      if (profile.buildLedRingMessage) {
        const ringBytes = profile.buildLedRingMessage(Number(ctrl.ledRingCc), norm);
        if (ringBytes) {
          this._sendBridgeCmd({ cmd: 'send', port: devSettings.outputPort, bytes: ringBytes });
        }
      }
    }

    const target = ctrl.target || 'system_volume';

    // 1. Instantaneous MIDI CC Remap / Bridge (zero throttle!)
    if (target === 'midi_cc_out') {
      const minV = Math.max(0, Math.min(127, Number(ctrl.outMin ?? 0)));
      const maxV = Math.max(0, Math.min(127, Number(ctrl.outMax ?? 127)));
      const outVal = Math.round(minV + norm * (maxV - minV));
      const outCh = Math.max(1, Math.min(16, Number(ctrl.outChannel) || 1)) - 1;
      const outCc = Math.max(0, Math.min(127, Number(ctrl.outCc) || 1));
      try {
        this.sendRaw(ctrl.outPort || '__virtual__', [0xb0 | outCh, outCc, outVal]);
      } catch {}
      return;
    }

    // 2. Smooth throttled continuous targets (System Volume, OBS Input Volume)
    if (target === 'system_volume' || target === 'obs_input_volume') {
      const intervalMs = target === 'obs_input_volume' ? 40 : 85;
      rt.pendingNorm = norm;
      const flush = () => {
        rt.throttleTimer = null;
        if (rt.pendingNorm === null) return;
        const valNorm = rt.pendingNorm;
        rt.pendingNorm = null;
        rt.lastSentAt = Date.now();
        if (target === 'system_volume' && this.onControlAction) {
          this.onControlAction({ type: 'media', command: 'volume_set', value: Math.round(valNorm * 100) }, ctrl);
        } else if (target === 'obs_input_volume' && this.onObsVolume) {
          this.onObsVolume(ctrl.inputName || 'Mic/Aux', valNorm, ctrl);
        }
      };

      const elapsed = Date.now() - rt.lastSentAt;
      if (elapsed >= intervalMs && !rt.throttleTimer) {
        flush();
      } else if (!rt.throttleTimer) {
        rt.throttleTimer = setTimeout(flush, Math.max(15, intervalMs - elapsed));
      }
      return;
    }

    // 3. Step-based DAW & custom pair targets (Zoom, Clip Gain, Track Height, Nudge, Custom Hotkey Pair)
    if (delta === 0) return;
    const isRel = mode.startsWith('relative_');
    const threshold = Math.max(1, Number(ctrl.sensitivity) || (isRel ? 1 : 4));
    rt.accum += delta;

    let steps = 0;
    if (rt.accum >= threshold) {
      steps = Math.min(3, Math.floor(rt.accum / threshold));
      rt.accum -= steps * threshold;
    } else if (rt.accum <= -threshold) {
      steps = -Math.min(3, Math.floor(Math.abs(rt.accum) / threshold));
      rt.accum += Math.abs(steps) * threshold;
    }
    if (steps === 0) return;

    const dirUp = steps > 0;
    const daw = ctrl.daw === 'luna' ? 'luna' : 'protools';
    let stepAction = null;

    if (target === 'daw_zoom_h') {
      stepAction = daw === 'luna'
        ? { type: 'luna', command: dirUp ? 'zoom_in' : 'zoom_out', focusApp: true }
        : { type: 'protools', command: dirUp ? 'zoom_in' : 'zoom_out', focusApp: true };
    } else if (target === 'daw_clip_gain') {
      stepAction = { type: 'protools', command: dirUp ? 'clip_gain_up' : 'clip_gain_down', focusApp: true };
    } else if (target === 'daw_track_height') {
      stepAction = daw === 'luna'
        ? { type: 'luna', command: dirUp ? 'increase_track_height' : 'decrease_track_height', focusApp: true }
        : { type: 'protools', command: dirUp ? 'track_height_up' : 'track_height_down', focusApp: true };
    } else if (target === 'daw_nudge') {
      stepAction = daw === 'luna'
        ? { type: 'luna', command: dirUp ? 'nudge_forward' : 'nudge_back', focusApp: true }
        : { type: 'protools', command: dirUp ? 'nudge_right' : 'nudge_left', focusApp: true };
    } else if (target === 'key_pair') {
      const key = dirUp ? ctrl.keyUp : ctrl.keyDown;
      const modifiers = dirUp ? (ctrl.modsUp || []) : (ctrl.modsDown || []);
      if (key) {
        stepAction = { type: 'hotkey', key, modifiers, focusApp: ctrl.focusApp || '' };
      }
    }

    if (stepAction && this.onControlAction) {
      // Fire cleanly without piling up slow OS calls
      if (rt.busy) return;
      rt.busy = true;
      Promise.resolve(this.onControlAction(stepAction, ctrl)).finally(() => {
        setTimeout(() => { rt.busy = false; }, 45);
      });
    }
  }

  _triggerAndFlash(page, button, devSettings, matchedControl = null) {
    if (this.onTriggerButton) {
      this.onTriggerButton(page, button, devSettings.portName);
    }
    // Flash LED briefly on feedback-capable hardware
    if (devSettings?.ledFeedback && devSettings.outputPort && matchedControl) {
      const profile = getMidiProfile(devSettings.profileId);
      if (profile.supportsLedFeedback && profile.buildLedMessage) {
        const flashBytes = profile.buildLedMessage(matchedControl, button.color || '#ffffff', 'flash');
        if (flashBytes) {
          this._sendBridgeCmd({ cmd: 'send', port: devSettings.outputPort, bytes: flashBytes });
          setTimeout(() => this.syncAllLeds(), 180);
        }
      }
    }
  }

  _initDevicesAndSyncLeds() {
    for (const inp of this.inputs) {
      if (inp.virtual) continue;
      const dev = this._getDeviceSettings(inp.name);
      if (!dev.enabled || !dev.outputPort) continue;
      const profile = getMidiProfile(dev.profileId);
      if (profile.initMessages?.length && !this.initializedPorts.has(dev.outputPort)) {
        this._sendBridgeCmd({
          cmd: 'send_batch',
          port: dev.outputPort,
          messages: profile.initMessages
        });
        this.initializedPorts.add(dev.outputPort);
      }
    }
    setTimeout(() => this.syncAllLeds(), 120);
  }

  syncAllLeds() {
    if (!this.ready) return;
    const midiCfg = this._getMidiConfig();
    if (!midiCfg.enabled) return;
    const config = this.getConfig?.();
    if (!config || !Array.isArray(config.pages) || config.pages.length === 0) return;

    const activePage =
      config.pages.find((p) => p.id === midiCfg.activePageId) || config.pages[0];
    const activePageIdx = config.pages.findIndex((p) => p.id === activePage.id);
    const obsState = this.getObsState?.() || {};

    const cols = Number(activePage.cols) || 4;
    const rows = Number(activePage.rows) || 3;
    const total = cols * rows;

    const processedOutPorts = new Set();

    for (const inp of this.inputs) {
      if (inp.virtual) continue;
      const dev = this._getDeviceSettings(inp.name);
      if (!dev.enabled || !dev.autoMap || !dev.ledFeedback || !dev.outputPort) continue;
      if (processedOutPorts.has(dev.outputPort)) continue;
      processedOutPorts.add(dev.outputPort);

      const profile = getMidiProfile(dev.profileId);
      if (!profile.supportsLedFeedback || !profile.buildLedMessage) continue;

      const messages = [];

      // Map active pads
      const usedPadNumbers = new Set();
      for (let slot = 0; slot < total; slot++) {
        const ctrl = profile.slotToControl(slot, cols, rows);
        if (!ctrl) continue;
        usedPadNumbers.add(ctrl.number);
        const btn = (activePage.buttons || []).find((b) => Number(b.slot) === slot);
        if (!btn) {
          messages.push(profile.buildLedMessage(ctrl, '#000000', 'off'));
          continue;
        }
        let state = 'normal';
        if (btn.widget === 'obs_stream' && obsState.streaming) state = 'pulse_red';
        else if (btn.widget === 'obs_record' && obsState.recording) state = 'pulse_red';
        else if (
          btn.widget === 'obs_scene' &&
          btn.action?.sceneName &&
          obsState.currentScene === btn.action.sceneName
        ) {
          state = 'flash';
        }
        messages.push(profile.buildLedMessage(ctrl, btn.color || '#2563eb', state));
      }

      // Turn off unused pads on larger grids (e.g. 8x8 Launchpad showing 4x3 page)
      for (const padCtrl of profile.allPadControls()) {
        if (!usedPadNumbers.has(padCtrl.number)) {
          messages.push(profile.buildLedMessage(padCtrl, '#000000', 'off'));
        }
      }

      // Illuminate hardware page-switch buttons if present (active page bright blue/white, others dim)
      if (Array.isArray(profile.pageSwitchControls)) {
        for (const pCtrl of profile.pageSwitchControls) {
          if (pCtrl.pageIndex < config.pages.length) {
            const isCurrent = pCtrl.pageIndex === activePageIdx;
            messages.push(
              profile.buildLedMessage(
                pCtrl,
                isCurrent ? '#38bdf8' : '#334155',
                isCurrent ? 'normal' : 'dim'
              )
            );
          } else {
            messages.push(profile.buildLedMessage(pCtrl, '#000000', 'off'));
          }
        }
      }

      const validMessages = messages.filter(Boolean);
      if (validMessages.length > 0) {
        this._sendBridgeCmd({ cmd: 'send_batch', port: dev.outputPort, messages: validMessages });
      }
    }
  }

  testDeviceLeds(portName, profileId) {
    if (!this.ready) throw new Error('Puente MIDI no disponible');
    const profile = getMidiProfile(profileId || detectMidiProfile(portName).id);
    if (!profile.supportsLedFeedback || !profile.buildLedMessage) {
      throw new Error(`${profile.name} no soporta control de LEDs externo`);
    }
    const targetOut =
      this.outputs.find((o) => o.name === portName)?.name ||
      this._findMatchingOutputPort(portName);
    if (!targetOut) {
      throw new Error('No se encontró el puerto de salida MIDI para este dispositivo');
    }

    if (profile.initMessages?.length) {
      this._sendBridgeCmd({ cmd: 'send_batch', port: targetOut, messages: profile.initMessages });
      this.initializedPorts.add(targetOut);
    }

    const rainbow = ['#ef4444', '#f59e0b', '#22c55e', '#0ea5e9', '#6366f1', '#ec4899'];
    const pads = profile.allPadControls();
    const msgs = pads
      .map((ctrl, idx) => profile.buildLedMessage(ctrl, rainbow[idx % rainbow.length], 'normal'))
      .filter(Boolean);
    this._sendBridgeCmd({ cmd: 'send_batch', port: targetOut, messages: msgs });
    setTimeout(() => this.syncAllLeds(), 1400);
    return `Test LED enviado a ${targetOut}`;
  }

  rescan() {
    this.initializedPorts.clear();
    this._sendBridgeCmd({ cmd: 'rescan' });
  }

  sendRaw(port, bytes) {
    if (!this.ready) throw new Error('Puente MIDI no activo');
    this._sendBridgeCmd({ cmd: 'send', port: port || '__virtual__', bytes });
  }

  async executeMidiAction(action) {
    if (!this.ready) {
      throw new Error(this.error || 'Motor MIDI no iniciado');
    }
    const port = action.port || '__virtual__';
    const ch = Math.max(1, Math.min(16, Number(action.channel) || 1)) - 1;
    const cmd = action.command || 'note';

    if (cmd === 'note') {
      const note = Math.max(0, Math.min(127, Number(action.note) || 60));
      const velocity = Math.max(1, Math.min(127, Number(action.velocity) || 127));
      const durationMs = Math.max(0, Math.min(3000, Number(action.durationMs ?? 120)));
      this.sendRaw(port, [0x90 | ch, note, velocity]);
      if (durationMs > 0) {
        setTimeout(() => {
          try {
            this.sendRaw(port, [0x80 | ch, note, 0]);
          } catch {}
        }, durationMs);
      }
      return `MIDI Nota ${note} (Ch ${ch + 1})`;
    }

    if (cmd === 'cc') {
      const cc = Math.max(0, Math.min(127, Number(action.cc) || 1));
      let val = Math.max(0, Math.min(127, Number(action.value ?? 127)));
      if (action.toggle) {
        const key = `${port}:${ch}:${cc}`;
        const prev = this.toggleCcState.get(key) || 0;
        val = prev > 0 ? 0 : (Number(action.value) || 127);
        this.toggleCcState.set(key, val);
      }
      this.sendRaw(port, [0xb0 | ch, cc, val]);
      return `MIDI CC ${cc} = ${val} (Ch ${ch + 1})`;
    }

    if (cmd === 'pc') {
      const program = Math.max(0, Math.min(127, Number(action.program) || 0));
      this.sendRaw(port, [0xc0 | ch, program]);
      return `MIDI Program Change ${program} (Ch ${ch + 1})`;
    }

    if (cmd === 'mmc') {
      const mmcName = String(action.mmc || 'play').toLowerCase();
      const mmcCode = MMC_COMMANDS[mmcName];
      if (!mmcCode) throw new Error(`Comando MMC desconocido: ${mmcName}`);
      // Universal Real-Time SysEx MMC: F0 7F 7F 06 <cmd> F7
      this.sendRaw(port, [0xf0, 0x7f, 0x7f, 0x06, mmcCode, 0xf7]);
      return `MIDI MMC: ${mmcName}`;
    }

    if (cmd === 'sysex') {
      const rawStr = String(action.sysex || '').trim();
      const tokens = rawStr.split(/[\s,]+/).filter(Boolean);
      const bytes = tokens.map((t) => parseInt(t.replace(/^0x/i, ''), 16));
      if (bytes.length < 2 || bytes.some((b) => Number.isNaN(b) || b < 0 || b > 255)) {
        throw new Error('SysEx inválido (usa bytes hexadecimales, ej: F0 7F 7F 06 02 F7)');
      }
      this.sendRaw(port, bytes);
      return `MIDI SysEx (${bytes.length} bytes)`;
    }

    throw new Error(`Comando MIDI no soportado: ${cmd}`);
  }

  _emitState() {
    if (this.onStateChange) {
      this.onStateChange(this.getState());
    }
  }

  getState() {
    const midiCfg = this._getMidiConfig();
    const devices = this.inputs
      .filter((i) => !i.virtual)
      .map((inp) => {
        const dev = this._getDeviceSettings(inp.name);
        const profile = getMidiProfile(dev.profileId);
        return {
          ...dev,
          profileName: profile.name,
          supportsLedFeedback: profile.supportsLedFeedback,
          ledType: profile.ledType,
          grid: profile.grid
        };
      });

    return {
      ready: this.ready,
      error: this.error,
      enabled: midiCfg.enabled,
      activePageId: midiCfg.activePageId,
      platform: process.platform,
      virtualOut: this.virtualOut,
      virtualIn: this.virtualIn,
      inputs: this.inputs,
      outputs: this.outputs,
      devices,
      controls: midiCfg.controls.map((c) => {
        const rt = this.controlRuntime.get(c.id);
        return { ...c, currentPercent: rt ? Math.round(rt.norm * 100) : null };
      }),
      profiles: listPublicMidiProfiles(),
      recentEvents: this.recentEvents.slice(0, 12)
    };
  }
}

export { listPublicMidiProfiles };
