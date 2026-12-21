import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { loadConfig, saveConfig, createDefaultConfig, generateToken, ROOT_DIR } from './config.js';
import { executeAction } from './actions.js';
import { TelemetryMonitor } from './telemetry.js';
import { ObsClient } from './obs.js';
import { MidiManager } from './midi.js';
import { listLunaCommands, LUNA_PROFILES } from './luna.js';
import { listProToolsCommands } from './protools.js';
import { listWindowsApps } from './win32.js';

const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

let config = loadConfig();
const PORT = Number(process.env.MACDECK_PORT) || config.server.port || 8877;

function getLanIPs() {
  const ifaces = os.networkInterfaces();
  const preferred = [];
  const others = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        const isVirtual = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|utun|bridge/i.test(name);
        if (!isVirtual && /^(en[0-9]|Wi-Fi|Ethernet|WLAN)/i.test(name)) {
          preferred.push({ iface: name, ip: addr.address });
        } else if (!isVirtual) {
          others.push({ iface: name, ip: addr.address });
        }
      }
    }
  }
  return [...preferred, ...others];
}

function getPrimaryIp() {
  const ips = getLanIPs();
  return ips.length > 0 ? ips[0].ip : '127.0.0.1';
}

function getPairingUrl() {
  const ip = getPrimaryIp();
  const tokenParam = config.server.requireToken ? `?token=${encodeURIComponent(config.server.token)}` : '';
  return `http://${ip}:${PORT}/deck${tokenParam}`;
}

function isLocalAddress(remoteAddress) {
  if (!remoteAddress) return false;
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  );
}

function listInstalledApps() {
  if (process.platform === 'win32') {
    return listWindowsApps();
  }
  const dirs = ['/Applications', '/System/Applications', path.join(os.homedir(), 'Applications')];
  const apps = new Set();
  for (const dir of dirs) {
    try {
      for (const entry of fs.readdirSync(dir)) {
        if (entry.endsWith('.app')) {
          apps.add(entry.slice(0, -4));
        }
      }
    } catch {}
  }
  return Array.from(apps).sort((a, b) => a.localeCompare(b));
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Payload demasiado grande'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, urlPath) {
  let cleanPath = urlPath.split('?')[0];
  if (cleanPath === '/' || cleanPath === '') {
    res.writeHead(302, { Location: '/studio/' });
    res.end();
    return;
  }
  if (cleanPath === '/deck') {
    const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    res.writeHead(302, { Location: `/deck/${query}` });
    res.end();
    return;
  }
  if (cleanPath === '/studio') {
    res.writeHead(302, { Location: '/studio/' });
    res.end();
    return;
  }

  if (cleanPath.endsWith('/')) {
    cleanPath += 'index.html';
  }

  const safePath = path.normalize(cleanPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(fullPath).pipe(res);
}

// Connected WebSocket clients tracking
const clients = new Map();
let clientCounter = 1;

function getConnectedDecksSummary() {
  const list = [];
  for (const c of clients.values()) {
    if (c.role === 'deck') {
      list.push({
        id: c.id,
        name: c.deviceName,
        ip: c.ip,
        connectedAt: c.connectedAt
      });
    }
  }
  return list;
}

function broadcast(type, payload, filterRole = null) {
  const msg = JSON.stringify({ type, payload });
  for (const client of clients.values()) {
    if (filterRole && client.role !== filterRole) continue;
    if (client.ws.readyState === 1) {
      client.ws.send(msg);
    }
  }
}

const obsClient = new ObsClient(config.obs, (obsState) => {
  broadcast('obs_state', obsState);
  if (typeof midiManager !== 'undefined') midiManager.syncAllLeds();
});

const telemetry = new TelemetryMonitor((telState) => {
  broadcast('telemetry', telState);
});

const midiManager = new MidiManager({
  getConfig: () => config,
  getObsState: () => obsClient.getState(),
  onTriggerButton: async (page, button, portName) => {
    if (!button?.action) return;
    if (button.action.type === 'navigate' && button.action.pageId) {
      config.midi = { ...(config.midi || {}), activePageId: button.action.pageId };
      saveConfig(config);
      midiManager.syncAllLeds();
      broadcast('midi_state', midiManager.getState(), 'studio');
      return;
    }
    try {
      const message = await executeAction(button.action, {
        obsClient,
        midiManager,
        config,
        triggerTelemetryRefresh: () => setTimeout(() => telemetry.poll(true), 250)
      });
      broadcast('midi_action_result', {
        ok: true,
        port: portName,
        buttonLabel: button.label,
        pageName: page.name,
        message
      }, 'studio');
    } catch (err) {
      broadcast('midi_action_result', {
        ok: false,
        port: portName,
        buttonLabel: button.label,
        pageName: page.name,
        message: err.message || 'Error ejecutando acción MIDI'
      }, 'studio');
    }
  },
  onControlAction: async (action) => {
    try {
      await executeAction(action, {
        obsClient,
        midiManager,
        config,
        triggerTelemetryRefresh: () => setTimeout(() => telemetry.poll(true), 200)
      });
    } catch {}
  },
  onObsVolume: async (inputName, norm) => {
    try {
      await obsClient.setInputVolume(inputName, norm);
    } catch {}
  },
  onControlValue: (val) => {
    broadcast('midi_control_value', val, 'studio');
  },
  onSwitchActivePage: (pageId) => {
    config.midi = { ...(config.midi || {}), activePageId: pageId };
    saveConfig(config);
    midiManager.syncAllLeds();
    broadcast('midi_state', midiManager.getState(), 'studio');
  },
  onStateChange: (midiState) => {
    broadcast('midi_state', midiState, 'studio');
  },
  onMidiEvent: (ev) => {
    broadcast('midi_event', ev, 'studio');
  }
});

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  try {
    // Health endpoint for menu bar app
    if (req.method === 'GET' && pathname === '/api/health') {
      const decks = getConnectedDecksSummary();
      return sendJson(res, 200, {
        ok: true,
        port: PORT,
        lanIp: getPrimaryIp(),
        pairingUrl: getPairingUrl(),
        studioUrl: `http://127.0.0.1:${PORT}/studio/`,
        connectedDecks: decks.length,
        decks,
        obsConnected: obsClient.getState().connected
      });
    }

    // Studio & Deck API
    if (req.method === 'GET' && pathname === '/api/state') {
      const pairingUrl = getPairingUrl();
      const qrDataUrl = await QRCode.toDataURL(pairingUrl, {
        width: 280,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      return sendJson(res, 200, {
        config,
        serverInfo: {
          port: PORT,
          platform: process.platform,
          hostname: os.hostname().replace(/\.local$/, ''),
          lanIp: getPrimaryIp(),
          allIps: getLanIPs(),
          pairingUrl,
          qrDataUrl
        },
        telemetry: telemetry.getState(),
        obs: obsClient.getState(),
        midi: midiManager.getState(),
        clients: getConnectedDecksSummary()
      });
    }

    if (req.method === 'GET' && pathname === '/api/midi/state') {
      return sendJson(res, 200, midiManager.getState());
    }

    if (req.method === 'POST' && pathname === '/api/midi/settings') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo permitido desde este equipo' });
      }
      const body = await readJsonBody(req);
      config.midi = {
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : (config.midi?.enabled !== false),
        activePageId: body.activePageId !== undefined ? body.activePageId : config.midi?.activePageId,
        devices: {
          ...(config.midi?.devices || {}),
          ...(body.devices || {})
        },
        controls: Array.isArray(body.controls) ? body.controls : (config.midi?.controls || [])
      };
      saveConfig(config);
      midiManager.syncAllLeds();
      const state = midiManager.getState();
      broadcast('midi_state', state, 'studio');
      return sendJson(res, 200, { ok: true, midi: state });
    }

    if (req.method === 'POST' && pathname === '/api/midi/rescan') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo permitido desde este equipo' });
      }
      midiManager.rescan();
      return sendJson(res, 200, { ok: true, midi: midiManager.getState() });
    }

    if (req.method === 'POST' && pathname === '/api/midi/led-test') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo permitido desde este equipo' });
      }
      const body = await readJsonBody(req);
      const message = midiManager.testDeviceLeds(body.portName, body.profileId);
      return sendJson(res, 200, { ok: true, message });
    }

    if (req.method === 'GET' && pathname === '/api/apps') {
      return sendJson(res, 200, { apps: listInstalledApps() });
    }

    if (req.method === 'GET' && pathname === '/api/protools/commands') {
      return sendJson(res, 200, { platform: process.platform, commands: listProToolsCommands() });
    }

    if (req.method === 'GET' && pathname === '/api/luna/commands') {
      const profile = urlObj.searchParams.get('profile') || config.luna?.profile || 'luna';
      return sendJson(res, 200, {
        profile,
        profiles: LUNA_PROFILES.map(({ id, label }) => ({ id, label })),
        commands: listLunaCommands(profile)
      });
    }

    if (req.method === 'POST' && pathname === '/api/luna/profile') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo permitido desde el Mac' });
      }
      const body = await readJsonBody(req);
      const profile = LUNA_PROFILES.some((p) => p.id === body.profile) ? body.profile : 'luna';
      config.luna = { ...(config.luna || {}), profile };
      saveConfig(config);
      return sendJson(res, 200, {
        ok: true,
        profile,
        commands: listLunaCommands(profile)
      });
    }

    if (req.method === 'PUT' && pathname === '/api/config') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo se puede editar desde el Mac' });
      }
      const body = await readJsonBody(req);
      if (!body || !Array.isArray(body.pages)) {
        return sendJson(res, 400, { error: 'Configuración inválida' });
      }
      config = {
        ...config,
        ...body,
        server: { ...config.server, ...(body.server || {}) },
        obs: { ...config.obs, ...(body.obs || {}) },
        midi: {
          ...(config.midi || { enabled: true, devices: {}, controls: [] }),
          ...(body.midi || {}),
          devices: { ...(config.midi?.devices || {}), ...(body.midi?.devices || {}) },
          controls: Array.isArray(body.midi?.controls) ? body.midi.controls : (config.midi?.controls || [])
        },
        appearance: { ...config.appearance, ...(body.appearance || {}) }
      };
      saveConfig(config);
      broadcast('config', { pages: config.pages, appearance: config.appearance });
      midiManager.syncAllLeds();
      return sendJson(res, 200, { ok: true, config });
    }

    if (req.method === 'POST' && pathname === '/api/obs/settings') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo se puede editar desde el Mac' });
      }
      const body = await readJsonBody(req);
      config.obs = {
        enabled: Boolean(body.enabled),
        host: String(body.host || '127.0.0.1').trim(),
        port: Number(body.port) || 4455,
        password: String(body.password || '')
      };
      saveConfig(config);
      obsClient.configure(config.obs);
      return sendJson(res, 200, { ok: true, obs: obsClient.getState() });
    }

    if (req.method === 'POST' && pathname === '/api/token/regenerate') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo permitido desde el Mac' });
      }
      config.server.token = generateToken();
      saveConfig(config);
      const pairingUrl = getPairingUrl();
      const qrDataUrl = await QRCode.toDataURL(pairingUrl, { width: 280, margin: 2 });
      return sendJson(res, 200, { ok: true, token: config.server.token, pairingUrl, qrDataUrl });
    }

    if (req.method === 'POST' && pathname === '/api/config/reset') {
      if (!isLocalAddress(req.socket.remoteAddress)) {
        return sendJson(res, 403, { error: 'Solo permitido desde el Mac' });
      }
      config = createDefaultConfig(config.server.token);
      saveConfig(config);
      broadcast('config', { pages: config.pages, appearance: config.appearance });
      return sendJson(res, 200, { ok: true, config });
    }

    if (req.method === 'POST' && pathname === '/api/action') {
      const token = urlObj.searchParams.get('token') || req.headers['x-macdeck-token'];
      const authorized = isLocalAddress(req.socket.remoteAddress) || !config.server.requireToken || token === config.server.token;
      if (!authorized) {
        return sendJson(res, 401, { error: 'Token inválido' });
      }
      const body = await readJsonBody(req);
      const started = Date.now();
      const message = await executeAction(body.action, {
        obsClient,
        midiManager,
        config,
        triggerTelemetryRefresh: () => telemetry.poll(true)
      });
      return sendJson(res, 200, { ok: true, message, durationMs: Date.now() - started });
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message || 'Error interno' });
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const role = urlObj.searchParams.get('role') === 'studio' ? 'studio' : 'deck';
  const token = urlObj.searchParams.get('token') || '';
  const deviceName = urlObj.searchParams.get('device') || (role === 'studio' ? 'MacDeck Studio' : 'Android');
  const remoteIp = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');

  const isLocal = isLocalAddress(req.socket.remoteAddress);
  if (role === 'deck' && config.server.requireToken && !isLocal && token !== config.server.token) {
    ws.send(JSON.stringify({ type: 'auth_error', payload: { message: 'Token de emparejamiento inválido. Escanea el QR de nuevo.' } }));
    ws.close(4001, 'Unauthorized');
    return;
  }

  const id = `c-${clientCounter++}`;
  const client = {
    id,
    ws,
    role,
    deviceName: deviceName.slice(0, 40),
    ip: remoteIp,
    connectedAt: Date.now()
  };
  clients.set(id, client);

  // Send initial snapshot
  ws.send(JSON.stringify({
    type: 'init',
    payload: {
      pages: config.pages,
      appearance: config.appearance,
      telemetry: telemetry.getState(),
      obs: obsClient.getState(),
      clients: getConnectedDecksSummary(),
      hostname: os.hostname().replace(/\.local$/, '')
    }
  }));

  if (role === 'deck') {
    broadcast('clients', getConnectedDecksSummary(), 'studio');
  }

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', payload: { ts: Date.now() } }));
      return;
    }

    if (msg.type === 'trigger') {
      const { buttonId, pageId } = msg.payload || {};
      const page = config.pages.find((p) => p.id === pageId);
      const button = page?.buttons?.find((b) => b.id === buttonId);
      if (!button || !button.action) {
        ws.send(JSON.stringify({
          type: 'action_result',
          payload: { buttonId, ok: false, message: 'Botón sin acción' }
        }));
        return;
      }

      const started = Date.now();
      try {
        const message = await executeAction(button.action, {
          obsClient,
          midiManager,
          config,
          triggerTelemetryRefresh: () => setTimeout(() => telemetry.poll(true), 250)
        });
        ws.send(JSON.stringify({
          type: 'action_result',
          payload: { buttonId, ok: true, message, durationMs: Date.now() - started }
        }));
      } catch (err) {
        ws.send(JSON.stringify({
          type: 'action_result',
          payload: { buttonId, ok: false, message: err.message || 'Error al ejecutar' }
        }));
      }
    }
  });

  ws.on('close', () => {
    clients.delete(id);
    if (role === 'deck') {
      broadcast('clients', getConnectedDecksSummary(), 'studio');
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  telemetry.start(2000);
  midiManager.start();
  if (config.obs.enabled) {
    obsClient.connect();
  }
  const lanIp = getPrimaryIp();
  console.log(`\n🎛️  MacDeck activo`);
  console.log(`   Studio (Mac):    http://127.0.0.1:${PORT}/studio/`);
  console.log(`   Android Deck:    ${getPairingUrl()}`);
  console.log(`   Red local (IP):  ${lanIp}:${PORT}\n`);
});

function shutdown() {
  telemetry.stop();
  midiManager.stop();
  obsClient.disconnect();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
