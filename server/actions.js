import { execFile, exec } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { ROOT_DIR } from './config.js';
import { getLunaCommand, LUNA_KEY_CODES } from './luna.js';
import { getProToolsCommand } from './protools.js';
import {
  winSendKeyCombo,
  winSendKeySequence,
  winMediaKey,
  winGetFrontmostApp,
  winFocusApp,
  winOpenTarget,
  winTypeText,
  winRunShell,
  winSystemAction
} from './win32.js';

const IS_WIN = process.platform === 'win32';

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

const MEDIA_HELPER_PATH = path.join(ROOT_DIR, 'macos', 'MediaKeyHelper');

function escapeAppleScriptString(str) {
  return String(str ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

async function runAppleScript(script) {
  const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 10000 });
  return stdout.trim();
}

function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

const KEY_CODES = {
  return: 36,
  enter: 36,
  tab: 48,
  space: 49,
  delete: 51,
  backspace: 51,
  escape: 53,
  esc: 53,
  forwarddelete: 117,
  left: 123,
  right: 124,
  down: 125,
  up: 126,
  home: 115,
  end: 119,
  pageup: 116,
  pagedown: 121,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111
};

const MODIFIER_MAP = {
  command: 'command down',
  cmd: 'command down',
  shift: 'shift down',
  option: 'option down',
  alt: 'option down',
  control: 'control down',
  ctrl: 'control down',
  win: 'control down',
  start: 'control down'
};

const DAW_APPS = [
  'pro tools',
  'protools',
  'luna',
  'logic pro',
  'garageband',
  'ableton live',
  'live',
  'reaper',
  'cubase',
  'nuendo',
  'studio one',
  'fl studio',
  'fl64',
  'melodyne',
  'adobe audition'
];

async function getFrontmostAppName() {
  if (IS_WIN) {
    return await winGetFrontmostApp();
  }
  try {
    return await runAppleScript(
      'tell application "System Events" to get name of first application process whose frontmost is true'
    );
  } catch {
    return '';
  }
}

async function sendDawKeyCode(keyCode, modifiers = [], appLabel = 'DAW', fallbackKeyName = null) {
  if (IS_WIN) {
    const keyName = fallbackKeyName || (keyCode === 49 ? 'space' : keyCode === 36 ? 'return' : keyCode === 84 ? 'num_pad_2' : 'space');
    await winSendKeyCombo(keyName, modifiers, true);
    return;
  }
  const mods = modifiers.map((m) => MODIFIER_MAP[String(m).toLowerCase()]).filter(Boolean);
  const usingClause = mods.length > 0 ? ` using {${mods.join(', ')}}` : '';
  try {
    await runAppleScript(`tell application "System Events" to key code ${keyCode}${usingClause}`);
  } catch (err) {
    if (/not allowed|assistive|1002/i.test(err.message)) {
      throw new Error(`Activa Accesibilidad en Ajustes del Sistema > Privacidad para controlar ${appLabel}`);
    }
    throw err;
  }
}

async function triggerMediaKey(command) {
  // If Pro Tools, LUNA, or another DAW is in front, send DAW transport keys directly
  const frontApp = await getFrontmostAppName();
  const frontLower = frontApp.toLowerCase();
  const isDaw = DAW_APPS.some((daw) => frontLower.includes(daw));

  if (isDaw) {
    if (command === 'play_pause') {
      await sendDawKeyCode(49, [], frontApp, 'space');
      return `${frontApp}: Play / Pausa`;
    }
    if (command === 'prev') {
      await sendDawKeyCode(36, [], frontApp, 'return');
      return `${frontApp}: Inicio`;
    }
    if (command === 'next') {
      await sendDawKeyCode(84, [], frontApp, 'num_pad_2');
      return `${frontApp}: Avanzar`;
    }
  }

  if (IS_WIN) {
    return await winMediaKey(command);
  }

  // Prefer native macOS MediaRemote helper so it controls Safari/Chrome/Spotify/Music seamlessly
  if (fs.existsSync(MEDIA_HELPER_PATH)) {
    try {
      await execFileAsync(MEDIA_HELPER_PATH, [command], { timeout: 4000 });
      return `Tecla multimedia: ${command}`;
    } catch {
      // Fall back to AppleScript below
    }
  }

  // Fallback AppleScript controlling running Spotify or Music app
  const asAction =
    command === 'play_pause' ? 'playpause' :
    command === 'next' ? 'next track' :
    command === 'prev' ? 'previous track' : 'playpause';

  const script = `
    tell application "System Events"
      set runningApps to name of every process
    end tell
    if runningApps contains "Spotify" then
      tell application "Spotify" to ${asAction}
      return "Spotify"
    else if runningApps contains "Music" then
      tell application "Music" to ${asAction}
      return "Music"
    else
      return "none"
    end if
  `;
  const target = await runAppleScript(script);
  return target === 'none' ? 'Sin reproductor activo' : `${target}: ${command}`;
}

async function handleMediaAction(action) {
  const cmd = action.command;
  const step = Number(action.step) || 10;

  switch (cmd) {
    case 'play_pause':
    case 'next':
    case 'prev':
      return await triggerMediaKey(cmd);

    case 'volume_up':
    case 'volume_down':
    case 'volume_mute':
    case 'volume_set':
      if (IS_WIN) {
        return await winMediaKey(cmd, step, action.value);
      }
      if (cmd === 'volume_up') {
        const out = await runAppleScript(
          `set v to output volume of (get volume settings)\nset nv to v + ${step}\nif nv > 100 then set nv to 100\nset volume output volume nv without output muted\nreturn nv`
        );
        return `Volumen ${out}%`;
      }
      if (cmd === 'volume_down') {
        const out = await runAppleScript(
          `set v to output volume of (get volume settings)\nset nv to v - ${step}\nif nv < 0 then set nv to 0\nset volume output volume nv\nreturn nv`
        );
        return `Volumen ${out}%`;
      }
      if (cmd === 'volume_mute') {
        return await runAppleScript(
          `set m to output muted of (get volume settings)\nset volume output muted (not m)\nif (not m) then return "Silenciado"\nreturn "Sonido activo"`
        );
      }
      {
        const val = Math.max(0, Math.min(100, Number(action.value) || 50));
        await runAppleScript(`set volume output volume ${val} without output muted`);
        return `Volumen ${val}%`;
      }
    default:
      throw new Error(`Comando multimedia desconocido: ${cmd}`);
  }
}

async function handleOpenAction(action) {
  const subtype = action.subtype || 'app';
  const target = String(action.target || '').trim();
  if (!target) throw new Error('Falta el destino a abrir');

  if (IS_WIN) {
    return await winOpenTarget(subtype, target);
  }

  if (subtype === 'app') {
    await execFileAsync('open', ['-a', target], { timeout: 10000 });
    return `Abierto ${target}`;
  }
  if (subtype === 'folder') {
    const resolved = expandHome(target);
    await execFileAsync('open', [resolved], { timeout: 10000 });
    return `Carpeta abierta`;
  }
  if (subtype === 'url') {
    const url = /^https?:\/\//i.test(target) ? target : `https://${target}`;
    await execFileAsync('open', [url], { timeout: 10000 });
    return `URL abierta`;
  }
  throw new Error(`Subtipo open desconocido: ${subtype}`);
}

async function focusAppByName(appName) {
  const clean = String(appName || '').trim();
  if (!clean) return;
  if (IS_WIN) {
    await winFocusApp(clean);
    return;
  }
  const frontApp = await getFrontmostAppName();
  if (frontApp.toLowerCase() === clean.toLowerCase() || frontApp.toLowerCase().includes(clean.toLowerCase())) {
    return;
  }
  try {
    await runAppleScript(`
      tell application "System Events"
        set matchedProcs to (every process whose name is "${escapeAppleScriptString(clean)}")
        if (count of matchedProcs) is 0 then
          set matchedProcs to (every process whose name contains "${escapeAppleScriptString(clean)}")
        end if
      end tell
      if (count of matchedProcs) > 0 then
        tell application "System Events" to set frontmost of item 1 of matchedProcs to true
        delay 0.12
      end if
    `);
  } catch {
    // Ignore if target app is not running
  }
}

async function sendKeystrokeOrCode(key, modifiers = [], errorHint = 'enviar atajos', isDaw = false, winFocusTarget = null) {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) throw new Error('Falta la tecla del atajo');

  if (IS_WIN) {
    await winSendKeyCombo(cleanKey, modifiers, isDaw, winFocusTarget);
    return;
  }

  const mods = (Array.isArray(modifiers) ? modifiers : [])
    .map((m) => MODIFIER_MAP[String(m).toLowerCase()])
    .filter(Boolean);

  const usingClause = mods.length > 0 ? ` using {${mods.join(', ')}}` : '';
  const lower = cleanKey.toLowerCase();

  let cmd;
  if (Object.prototype.hasOwnProperty.call(LUNA_KEY_CODES, lower)) {
    cmd = `key code ${LUNA_KEY_CODES[lower]}${usingClause}`;
  } else if (Object.prototype.hasOwnProperty.call(KEY_CODES, lower)) {
    cmd = `key code ${KEY_CODES[lower]}${usingClause}`;
  } else {
    cmd = `keystroke "${escapeAppleScriptString(lower)}"${usingClause}`;
  }

  try {
    await runAppleScript(`tell application "System Events" to ${cmd}`);
  } catch (err) {
    if (/not allowed|assistive|1002/i.test(err.message)) {
      throw new Error(`Activa Accesibilidad en Ajustes del Sistema > Privacidad para ${errorHint}`);
    }
    throw err;
  }
}

async function handleHotkeyAction(action) {
  if (IS_WIN) {
    await sendKeystrokeOrCode(action.key, action.modifiers, 'enviar atajos', false, action.focusApp || null);
    return action.focusApp ? `${action.focusApp}: Atajo enviado` : 'Atajo enviado';
  }
  if (action.focusApp) {
    await focusAppByName(action.focusApp);
  }
  await sendKeystrokeOrCode(action.key, action.modifiers, 'enviar atajos');
  return action.focusApp ? `${action.focusApp}: Atajo enviado` : 'Atajo enviado';
}

async function handleTextAction(action) {
  const text = String(action.text ?? '');
  if (!text) throw new Error('Texto vacío');

  if (IS_WIN) {
    return await winTypeText(text, Boolean(action.pressEnter));
  }

  // Save current clipboard, paste via Cmd+V (works cleanly with Spanish accents & emojis), then restore
  let previousClip = '';
  try {
    const { stdout } = await execFileAsync('pbpaste', [], { timeout: 2000 });
    previousClip = stdout;
  } catch {
    previousClip = '';
  }

  await new Promise((resolve, reject) => {
    const child = execFile('pbcopy', [], (err) => (err ? reject(err) : resolve()));
    child.stdin.end(text, 'utf8');
  });

  const enterPart = action.pressEnter ? '\ndelay 0.05\nkey code 36' : '';
  try {
    await runAppleScript(`tell application "System Events"
      keystroke "v" using {command down}${enterPart}
    end tell`);
  } catch (err) {
    if (/not allowed|assistive|1002/i.test(err.message)) {
      throw new Error('Activa Accesibilidad en Ajustes del Sistema > Privacidad para escribir texto');
    }
    throw err;
  } finally {
    setTimeout(() => {
      const restore = execFile('pbcopy', [], () => {});
      restore.stdin.end(previousClip, 'utf8');
    }, 350);
  }

  return 'Texto pegado';
}

async function handleShellAction(action) {
  const command = String(action.command || '').trim();
  if (!command) throw new Error('Comando vacío');
  if (IS_WIN) {
    return await winRunShell(command);
  }
  const { stdout } = await execAsync(command, {
    shell: '/bin/zsh',
    timeout: 15000,
    cwd: os.homedir()
  });
  const trimmed = stdout.trim();
  return trimmed ? trimmed.slice(0, 80) : 'Comando ejecutado';
}

async function handleAppleScriptAction(action) {
  if (IS_WIN) {
    throw new Error('AppleScript solo está disponible en macOS. Usa "Comando de Terminal" (PowerShell) en Windows.');
  }
  const script = String(action.script || '').trim();
  if (!script) throw new Error('AppleScript vacío');
  const out = await runAppleScript(script);
  return out ? out.slice(0, 80) : 'AppleScript ejecutado';
}

async function handleSystemAction(action) {
  if (IS_WIN) {
    return await winSystemAction(action.command);
  }
  switch (action.command) {
    case 'lock_screen':
      await execFileAsync('pmset', ['displaysleepnow']).catch(async () => {
        await runAppleScript('tell application "System Events" to keystroke "q" using {control down, command down}');
      });
      return 'Pantalla bloqueada';
    case 'sleep_display':
      await execFileAsync('pmset', ['displaysleepnow']);
      return 'Pantalla en reposo';
    case 'mission_control':
      await execFileAsync('open', ['-a', 'Mission Control']);
      return 'Mission Control';
    case 'toggle_dark_mode': {
      const out = await runAppleScript(
        'tell application "System Events" to tell appearance preferences to set dark mode to not dark mode\ntell application "System Events" to tell appearance preferences to if dark mode then return "Modo oscuro" else return "Modo claro"'
      );
      return out;
    }
    case 'empty_trash':
      await runAppleScript('tell application "Finder" to empty trash');
      return 'Papelera vaciada';
    case 'caffeinate_toggle':
      await runAppleScript('display notification "Pantalla activa" with title "MacDeck"');
      return 'Notificado';
    default:
      throw new Error(`Acción de sistema desconocida: ${action.command}`);
  }
}

async function handleProToolsAction(action) {
  const focusApp = action.focusApp !== false;
  const winFocusTarget = IS_WIN && focusApp ? 'Pro Tools' : null;
  if (!IS_WIN && focusApp) {
    await focusAppByName('Pro Tools');
  }

  // Per-button custom shortcut override
  if (action.customKey && String(action.customKey).trim()) {
    await sendKeystrokeOrCode(action.customKey, action.customModifiers || [], 'controlar Pro Tools', true, winFocusTarget);
    return `Pro Tools: ${action.customLabel || action.customKey}`;
  }

  const spec = getProToolsCommand(action.command);
  if (!spec) throw new Error(`Comando de Pro Tools desconocido: ${action.command}`);

  // Support multi-key sequences such as Memory Locations (Num . -> Num N -> Num .)
  if (Array.isArray(spec.sequence) && spec.sequence.length > 0) {
    if (IS_WIN) {
      await winSendKeySequence(spec.sequence, true, winFocusTarget, 55);
      return `Pro Tools: ${spec.name}`;
    }
    for (let i = 0; i < spec.sequence.length; i++) {
      await sendKeystrokeOrCode(spec.sequence[i], [], 'controlar Pro Tools', true);
      if (i < spec.sequence.length - 1) {
        await new Promise((r) => setTimeout(r, 55));
      }
    }
    return `Pro Tools: ${spec.name}`;
  }

  await sendKeystrokeOrCode(spec.key, spec.modifiers || [], 'controlar Pro Tools', true, winFocusTarget);
  return `Pro Tools: ${spec.name}`;
}

async function handleLunaAction(action, config) {
  const focusApp = action.focusApp !== false;
  const winFocusTarget = IS_WIN && focusApp ? 'LUNA' : null;
  if (!IS_WIN && focusApp) {
    await focusAppByName('LUNA');
  }

  // Allow per-button custom key override so the user can map ANY LUNA shortcut freely
  if (action.customKey && String(action.customKey).trim()) {
    await sendKeystrokeOrCode(action.customKey, action.customModifiers || [], 'controlar LUNA', true, winFocusTarget);
    return `LUNA: ${action.customLabel || action.customKey}`;
  }

  const profileId = action.profile || config?.luna?.profile || 'luna';
  const spec = getLunaCommand(action.command, profileId);
  if (!spec) throw new Error(`Comando de LUNA desconocido: ${action.command}`);

  await sendKeystrokeOrCode(spec.key, spec.modifiers, 'controlar LUNA', true, winFocusTarget);
  return `LUNA: ${spec.name}`;
}

export async function executeAction(action, { obsClient, midiManager, triggerTelemetryRefresh, config } = {}) {
  if (!action || typeof action !== 'object') {
    throw new Error('Acción inválida');
  }

  let message = 'OK';
  switch (action.type) {
    case 'media':
      message = await handleMediaAction(action);
      if (triggerTelemetryRefresh) triggerTelemetryRefresh();
      break;
    case 'luna':
      message = await handleLunaAction(action, config);
      break;
    case 'protools':
      message = await handleProToolsAction(action);
      break;
    case 'open':
      message = await handleOpenAction(action);
      break;
    case 'hotkey':
      message = await handleHotkeyAction(action);
      break;
    case 'text':
      message = await handleTextAction(action);
      break;
    case 'shell':
      message = await handleShellAction(action);
      break;
    case 'applescript':
      message = await handleAppleScriptAction(action);
      break;
    case 'system':
      message = await handleSystemAction(action);
      if (triggerTelemetryRefresh) triggerTelemetryRefresh();
      break;
    case 'obs':
      if (!obsClient) throw new Error('Cliente OBS no disponible');
      message = await obsClient.executeAction(action);
      break;
    case 'midi':
      if (!midiManager) throw new Error('Motor MIDI no disponible');
      message = await midiManager.executeMidiAction(action);
      break;
    case 'macro': {
      const steps = Array.isArray(action.steps) ? action.steps : [];
      if (steps.length === 0) throw new Error('Macro sin pasos');
      for (const step of steps) {
        await executeAction(step, { obsClient, midiManager, triggerTelemetryRefresh, config });
        const delayMs = Number(step.delayMs) || 0;
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, Math.min(delayMs, 10000)));
        }
      }
      message = `Macro (${steps.length} pasos) OK`;
      break;
    }
    case 'navigate':
      message = 'Cambio de página';
      break;
    default:
      throw new Error(`Tipo de acción no soportado: ${action.type}`);
  }

  return message;
}
