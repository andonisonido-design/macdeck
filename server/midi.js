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
  constructor({ getConfig, getObsState, onTriggerButton, onSwitchActivePage, onStateChange, onMidiEvent } = {}) {
    this.getConfig = getConfig;
    this.getObsState = getObsState;
    this.onTriggerButton = onTriggerButton;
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
      devices: cfg.midi?.devices || {}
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

    // Only trigger actions on button press (note_on with vel>0, cc with val>=64, or pc)
    const isPress =
      (ev.kind === 'note_on' && (ev.value ?? 0) > 0) ||
      (ev.kind === 'cc' && (ev.value ?? 0) >= 64) ||
      ev.kind === 'pc';
    if (!isPress) return;

    const devSettings = this._getDeviceSettings(eventRecord.port);
    if (!devSettings.enabled) return;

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
      profiles: listPublicMidiProfiles(),
      recentEvents: this.recentEvents.slice(0, 12)
    };
  }
}

export { listPublicMidiProfiles };
