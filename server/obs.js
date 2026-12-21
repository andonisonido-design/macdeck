import crypto from 'node:crypto';
import WebSocket from 'ws';

export class ObsClient {
  constructor(settings, onStateChange) {
    this.settings = { enabled: false, host: '127.0.0.1', port: 4455, password: '', ...settings };
    this.onStateChange = onStateChange;
    this.ws = null;
    this.reconnectTimer = null;
    this.pending = new Map();
    this.reqCounter = 1;
    this.state = {
      enabled: Boolean(this.settings.enabled),
      connected: false,
      streaming: false,
      recording: false,
      recordingPaused: false,
      studioMode: false,
      currentScene: '',
      scenes: [],
      inputs: [],
      error: null
    };
  }

  _emitState(patch) {
    this.state = { ...this.state, ...patch };
    if (this.onStateChange) this.onStateChange(this.state);
  }

  configure(settings) {
    this.settings = { ...this.settings, ...settings };
    this.disconnect();
    this._emitState({ enabled: Boolean(this.settings.enabled), error: null });
    if (this.settings.enabled) {
      this.connect();
    }
  }

  getState() {
    return this.state;
  }

  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    for (const [, p] of this.pending) {
      p.reject(new Error('OBS desconectado'));
    }
    this.pending.clear();
    this._emitState({ connected: false });
  }

  _scheduleReconnect() {
    if (!this.settings.enabled || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 5000);
  }

  connect() {
    if (!this.settings.enabled) return;
    if (this.ws) this.disconnect();

    const url = `ws://${this.settings.host || '127.0.0.1'}:${this.settings.port || 4455}`;
    let ws;
    try {
      ws = new WebSocket(url);
    } catch (err) {
      this._emitState({ connected: false, error: err.message });
      this._scheduleReconnect();
      return;
    }

    this.ws = ws;

    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      this._handleMessage(msg);
    });

    ws.on('error', (err) => {
      this._emitState({ connected: false, error: err.code === 'ECONNREFUSED' ? 'OBS no está abierto o WebSocket desactivado' : err.message });
    });

    ws.on('close', () => {
      if (this.ws === ws) {
        this.ws = null;
        this._emitState({ connected: false });
        this._scheduleReconnect();
      }
    });
  }

  _handleMessage(msg) {
    const { op, d } = msg;
    // Op 0: Hello
    if (op === 0) {
      const identify = { rpcVersion: 1 };
      if (d?.authentication) {
        const { challenge, salt } = d.authentication;
        const secret = crypto
          .createHash('sha256')
          .update((this.settings.password || '') + salt)
          .digest('base64');
        identify.authentication = crypto
          .createHash('sha256')
          .update(secret + challenge)
          .digest('base64');
      }
      this._send({ op: 1, d: identify });
      return;
    }

    // Op 2: Identified
    if (op === 2) {
      this._emitState({ connected: true, error: null });
      this._refreshInitialState().catch(() => {});
      return;
    }

    // Op 5: Event
    if (op === 5 && d) {
      const { eventType, eventData } = d;
      if (eventType === 'CurrentProgramSceneChanged') {
        this._emitState({ currentScene: eventData?.sceneName || '' });
      } else if (eventType === 'StreamStateChanged') {
        this._emitState({ streaming: Boolean(eventData?.outputActive) });
      } else if (eventType === 'RecordStateChanged') {
        this._emitState({ recording: Boolean(eventData?.outputActive) });
      } else if (eventType === 'StudioModeStateChanged') {
        this._emitState({ studioMode: Boolean(eventData?.studioModeEnabled) });
      } else if (eventType === 'SceneListChanged') {
        const scenes = (eventData?.scenes || []).map((s) => s.sceneName).reverse();
        this._emitState({ scenes });
      }
      return;
    }

    // Op 7: RequestResponse
    if (op === 7 && d?.requestId) {
      const entry = this.pending.get(d.requestId);
      if (!entry) return;
      this.pending.delete(d.requestId);
      if (d.requestStatus?.result) {
        entry.resolve(d.responseData || {});
      } else {
        entry.reject(new Error(d.requestStatus?.comment || `Error OBS (${d.requestStatus?.code})`));
      }
    }
  }

  _send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  request(requestType, requestData = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.state.connected) {
      return Promise.reject(new Error('OBS no está conectado. Actívalo en Ajustes OBS.'));
    }
    const requestId = `macdeck-${this.reqCounter++}`;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('Tiempo de espera agotado con OBS'));
      }, 5000);

      this.pending.set(requestId, {
        resolve: (data) => {
          clearTimeout(timeout);
          resolve(data);
        },
        reject: (err) => {
          clearTimeout(timeout);
          reject(err);
        }
      });

      this._send({ op: 6, d: { requestType, requestId, requestData } });
    });
  }

  async _refreshInitialState() {
    const [scenesRes, streamRes, recordRes, studioRes, inputsRes] = await Promise.allSettled([
      this.request('GetSceneList'),
      this.request('GetStreamStatus'),
      this.request('GetRecordStatus'),
      this.request('GetStudioModeEnabled'),
      this.request('GetInputList')
    ]);

    const patch = {};
    if (scenesRes.status === 'fulfilled') {
      patch.currentScene = scenesRes.value.currentProgramSceneName || '';
      patch.scenes = (scenesRes.value.scenes || []).map((s) => s.sceneName).reverse();
    }
    if (streamRes.status === 'fulfilled') {
      patch.streaming = Boolean(streamRes.value.outputActive);
    }
    if (recordRes.status === 'fulfilled') {
      patch.recording = Boolean(recordRes.value.outputActive);
      patch.recordingPaused = Boolean(recordRes.value.outputPaused);
    }
    if (studioRes.status === 'fulfilled') {
      patch.studioMode = Boolean(studioRes.value.studioModeEnabled);
    }
    if (inputsRes.status === 'fulfilled') {
      patch.inputs = (inputsRes.value.inputs || []).map((i) => i.inputName).filter(Boolean);
    }
    this._emitState(patch);
  }

  async setInputVolume(inputName, normalized01) {
    const name = String(inputName || '').trim();
    if (!name) throw new Error('Falta el nombre de la fuente OBS');
    const clamped = Math.max(0, Math.min(1, Number(normalized01) || 0));
    // Cubic audio fader taper feels natural like a real mixing console (0 -> mute, 1 -> 0 dB)
    const mul = Number(Math.pow(clamped, 3).toFixed(4));
    await this.request('SetInputVolume', { inputName: name, inputVolumeMul: mul });
    return `${name}: ${Math.round(clamped * 100)}%`;
  }

  async executeAction(action) {
    switch (action.command) {
      case 'switch_scene': {
        const sceneName = String(action.sceneName || '').trim();
        if (!sceneName) throw new Error('Falta el nombre de la escena OBS');
        await this.request('SetCurrentProgramScene', { sceneName });
        return `Escena: ${sceneName}`;
      }
      case 'toggle_stream': {
        const res = await this.request('ToggleStream');
        return res.outputActive ? 'Directo iniciado' : 'Directo detenido';
      }
      case 'toggle_record': {
        const res = await this.request('ToggleRecord');
        return res.outputActive ? 'Grabando' : 'Grabación detenida';
      }
      case 'save_replay': {
        await this.request('SaveReplayBuffer');
        return 'Clip guardado';
      }
      case 'toggle_mute': {
        const inputName = String(action.inputName || '').trim();
        if (!inputName) throw new Error('Falta el nombre de la fuente de audio');
        const res = await this.request('ToggleInputMute', { inputName });
        return res.inputMuted ? `${inputName} silenciado` : `${inputName} activo`;
      }
      case 'toggle_studio_mode': {
        const next = !this.state.studioMode;
        await this.request('SetStudioModeEnabled', { studioModeEnabled: next });
        return next ? 'Modo Estudio ON' : 'Modo Estudio OFF';
      }
      default:
        throw new Error(`Acción OBS desconocida: ${action.command}`);
    }
  }
}
