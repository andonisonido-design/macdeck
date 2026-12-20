import { execFile, exec } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const execAsync = promisify(exec);

// Win32 Virtual-Key codes (VK_*)
const WIN_VK = {
  backspace: 0x08,
  tab: 0x09,
  return: 0x0d,
  enter: 0x0d,
  shift: 0x10,
  control: 0x11,
  ctrl: 0x11,
  alt: 0x12,
  option: 0x12,
  escape: 0x1b,
  esc: 0x1b,
  space: 0x20,
  pageup: 0x21,
  pagedown: 0x22,
  end: 0x23,
  home: 0x24,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  delete: 0x2e,
  forwarddelete: 0x2e,
  lwin: 0x5b,
  num_pad_0: 0x60,
  num_pad_1: 0x61,
  num_pad_2: 0x62,
  num_pad_3: 0x63,
  num_pad_4: 0x64,
  num_pad_5: 0x65,
  num_pad_6: 0x66,
  num_pad_7: 0x67,
  num_pad_8: 0x68,
  num_pad_9: 0x69,
  num_pad_multiply: 0x6a,
  num_pad_plus: 0x6b,
  num_pad_minus: 0x6d,
  num_pad_decimal: 0x6e,
  num_pad_divide: 0x6f,
  num_pad_enter: 0x0d,
  num_pad_equal: 0xbb,
  f1: 0x70,
  f2: 0x71,
  f3: 0x72,
  f4: 0x73,
  f5: 0x74,
  f6: 0x75,
  f7: 0x76,
  f8: 0x77,
  f9: 0x78,
  f10: 0x79,
  f11: 0x7a,
  f12: 0x7b,
  volume_mute: 0xad,
  volume_down: 0xae,
  volume_up: 0xaf,
  media_next: 0xb0,
  media_prev: 0xb1,
  media_play_pause: 0xb3,
  ';': 0xba,
  '=': 0xbb,
  ',': 0xbc,
  '-': 0xbd,
  '.': 0xbe,
  '/': 0xbf,
  '`': 0xc0,
  '[': 0xdb,
  '\\': 0xdc,
  ']': 0xdd,
  "'": 0xde
};

// Keys that require KEYEVENTF_EXTENDEDKEY (0x0001) in Win32 keybd_event
// (Critical in Pro Tools: distinguishes Numpad Enter from Main Enter, and arrows/nav keys from Numpad)
const WIN_EXTENDED_KEYS = new Set([
  'num_pad_enter',
  'num_pad_divide',
  'left',
  'up',
  'right',
  'down',
  'home',
  'end',
  'pageup',
  'pagedown',
  'delete',
  'forwarddelete',
  'lwin',
  'win',
  'start',
  'meta'
]);

function resolveKeySpec(key) {
  const lower = String(key || '').trim().toLowerCase();
  if (!lower) return null;
  if (Object.prototype.hasOwnProperty.call(WIN_VK, lower)) {
    return { vk: WIN_VK[lower], extended: WIN_EXTENDED_KEYS.has(lower) };
  }
  if (/^[a-z0-9]$/.test(lower)) {
    return { vk: lower.toUpperCase().charCodeAt(0), extended: false };
  }
  return null;
}

function mapModifiersToWinSpecs(modifiers = [], isDaw = false) {
  const seen = new Set();
  const out = [];
  const pushMod = (vk, extended = false) => {
    if (seen.has(vk)) return;
    seen.add(vk);
    out.push({ vk, extended });
  };

  for (const raw of modifiers) {
    const m = String(raw).toLowerCase();
    if (m === 'ctrl' || m === 'command' || m === 'cmd') {
      pushMod(0x11, false); // VK_CONTROL
    } else if (m === 'shift') {
      pushMod(0x10, false); // VK_SHIFT
    } else if (m === 'alt' || m === 'option') {
      pushMod(0x12, false); // VK_MENU (Alt)
    } else if (m === 'win' || m === 'start' || m === 'meta') {
      pushMod(0x5b, true); // VK_LWIN (Start key in Pro Tools on Windows)
    } else if (m === 'control') {
      // Legacy Mac-format `control` (⌃): in Pro Tools on Windows, Mac Control maps to Start (Win) key
      if (isDaw) {
        pushMod(0x5b, true);
      } else {
        pushMod(0x11, false);
      }
    }
  }
  return out;
}

async function runPowerShell(script, timeout = 8000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { timeout, windowsHide: true }
  );
  return stdout.trim();
}

function buildWinFocusSnippet(appName) {
  const clean = String(appName || '').trim().replace(/"/g, '').replace(/'/g, '');
  if (!clean) return '';
  const compact = clean.replace(/\s+/g, '');
  return `
$p = Get-Process | Where-Object {
  $_.MainWindowHandle -ne 0 -and (
    $_.ProcessName -like "*${clean}*" -or
    $_.ProcessName -like "*${compact}*" -or
    $_.MainWindowTitle -like "*${clean}*"
  )
} | Select-Object -First 1
if ($p) {
  $targetHwnd = $p.MainWindowHandle
  $fgHwnd = [MacDeckWin]::GetForegroundWindow()
  if ($fgHwnd -ne $targetHwnd) {
    if ([MacDeckWin]::IsIconic($targetHwnd)) {
      [void][MacDeckWin]::ShowWindow($targetHwnd, 9)
    }
    $curTid = [MacDeckWin]::GetCurrentThreadId()
    $fgPid = 0
    $fgTid = [MacDeckWin]::GetWindowThreadProcessId($fgHwnd, [ref]$fgPid)
    if ($fgTid -ne 0 -and $fgTid -ne $curTid) {
      [void][MacDeckWin]::AttachThreadInput($curTid, $fgTid, $true)
      [void][MacDeckWin]::SetForegroundWindow($targetHwnd)
      [void][MacDeckWin]::AttachThreadInput($curTid, $fgTid, $false)
    } else {
      [void][MacDeckWin]::SetForegroundWindow($targetHwnd)
    }
    Start-Sleep -Milliseconds 90
  }
}
`;
}

const WIN_INPUT_CSHARP = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MacDeckWin {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint uCode, uint uMapType);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  public static void Down(byte vk, bool ext) {
    byte scan = (byte)MapVirtualKey(vk, 0);
    uint flags = ext ? 1u : 0u;
    keybd_event(vk, scan, flags, UIntPtr.Zero);
  }
  public static void Up(byte vk, bool ext) {
    byte scan = (byte)MapVirtualKey(vk, 0);
    uint flags = (ext ? 1u : 0u) | 2u;
    keybd_event(vk, scan, flags, UIntPtr.Zero);
  }
}
"@
`;

function buildKeyPressLines(keySpec, modSpecs) {
  const downLines = [...modSpecs, keySpec]
    .map((s) => `[MacDeckWin]::Down(${s.vk}, $${s.extended ? 'true' : 'false'})`)
    .join('\n');
  const upLines = [keySpec, ...modSpecs.slice().reverse()]
    .map((s) => `[MacDeckWin]::Up(${s.vk}, $${s.extended ? 'true' : 'false'})`)
    .join('\n');
  return `${downLines}\nStart-Sleep -Milliseconds 30\n${upLines}`;
}

export async function winSendKeyCombo(key, modifiers = [], isDaw = false, focusApp = null) {
  const keySpec = resolveKeySpec(key);
  if (!keySpec) throw new Error(`Tecla no reconocida en Windows: ${key}`);
  const modSpecs = mapModifiersToWinSpecs(modifiers, isDaw);

  const ps = `
${WIN_INPUT_CSHARP}
${focusApp ? buildWinFocusSnippet(focusApp) : ''}
${buildKeyPressLines(keySpec, modSpecs)}
`;
  await runPowerShell(ps);
}

export async function winSendKeySequence(keys = [], isDaw = false, focusApp = null, delayMs = 55) {
  if (!Array.isArray(keys) || keys.length === 0) {
    throw new Error('Secuencia de teclas vacía');
  }
  const chunks = [];
  for (let i = 0; i < keys.length; i++) {
    const item = typeof keys[i] === 'string' ? { key: keys[i], modifiers: [] } : keys[i];
    const keySpec = resolveKeySpec(item.key);
    if (!keySpec) throw new Error(`Tecla no reconocida en Windows: ${item.key}`);
    const modSpecs = mapModifiersToWinSpecs(item.modifiers || [], isDaw);
    chunks.push(buildKeyPressLines(keySpec, modSpecs));
    if (i < keys.length - 1) {
      chunks.push(`Start-Sleep -Milliseconds ${delayMs}`);
    }
  }

  const ps = `
${WIN_INPUT_CSHARP}
${focusApp ? buildWinFocusSnippet(focusApp) : ''}
${chunks.join('\n')}
`;
  await runPowerShell(ps);
}

export async function winMediaKey(command, step = 10, value = 50) {
  if (command === 'play_pause') {
    await winSendKeyCombo('media_play_pause');
    return 'Play / Pausa';
  }
  if (command === 'next') {
    await winSendKeyCombo('media_next');
    return 'Siguiente';
  }
  if (command === 'prev') {
    await winSendKeyCombo('media_prev');
    return 'Anterior';
  }
  if (command === 'volume_mute') {
    await winSendKeyCombo('volume_mute');
    return 'Silencio alternado';
  }
  if (command === 'volume_up' || command === 'volume_down') {
    const key = command === 'volume_up' ? 'volume_up' : 'volume_down';
    const taps = Math.max(1, Math.round((Number(step) || 10) / 2));
    const vk = WIN_VK[key];
    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MacDeckVol {
  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
for ($i = 0; $i -lt ${taps}; $i++) {
  [MacDeckVol]::keybd_event(${vk}, 0, 0, [UIntPtr]::Zero)
  [MacDeckVol]::keybd_event(${vk}, 0, 2, [UIntPtr]::Zero)
}
`;
    await runPowerShell(ps);
    return command === 'volume_up' ? 'Volumen +' : 'Volumen -';
  }
  if (command === 'volume_set') {
    const pct = Math.max(0, Math.min(100, Number(value) || 50));
    const scalar = (pct / 100).toFixed(2);
    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int f();
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject {}
public class WinAudio {
  public static void SetVol(float level) {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
    var iid = typeof(IAudioEndpointVolume).GUID;
    object obj;
    dev.Activate(ref iid, 23, IntPtr.Zero, out obj);
    var vol = (IAudioEndpointVolume)obj;
    Guid g = Guid.Empty;
    vol.SetMute(false, ref g);
    vol.SetMasterVolumeLevelScalar(level, ref g);
  }
}
"@
[WinAudio]::SetVol(${scalar}f)
`;
    await runPowerShell(ps);
    return `Volumen ${pct}%`;
  }
  throw new Error(`Comando multimedia no soportado en Windows: ${command}`);
}

export async function winGetVolume() {
  try {
    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int f();
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorComObject {}
public class WinAudioRead {
  public static string Read() {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
    var iid = typeof(IAudioEndpointVolume).GUID;
    object obj;
    dev.Activate(ref iid, 23, IntPtr.Zero, out obj);
    var vol = (IAudioEndpointVolume)obj;
    float lvl; bool muted;
    vol.GetMasterVolumeLevelScalar(out lvl);
    vol.GetMute(out muted);
    return ((int)Math.Round(lvl * 100)) + "|" + (muted ? "1" : "0");
  }
}
"@
[WinAudioRead]::Read()
`;
    const out = await runPowerShell(ps, 3500);
    const [pct, muted] = out.split('|');
    return { percent: Number(pct) || 50, muted: muted === '1' };
  } catch {
    return { percent: 50, muted: false };
  }
}

export async function winGetBattery() {
  try {
    const out = await runPowerShell(
      `$b = Get-CimInstance -ClassName Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1; if ($b) { "$($b.EstimatedChargeRemaining)|$($b.BatteryStatus)" } else { "none" }`,
      3000
    );
    if (!out || out === 'none') return { percent: null, charging: false, present: false };
    const [pct, status] = out.split('|');
    const st = Number(status);
    const charging = st === 2 || st === 6 || st === 7 || st === 8 || st === 9;
    return { percent: Number(pct), charging, present: true };
  } catch {
    return { percent: null, charging: false, present: false };
  }
}

export async function winGetFrontmostApp() {
  try {
    const ps = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
$h = [WinFg]::GetForegroundWindow()
$pidOut = 0
[void][WinFg]::GetWindowThreadProcessId($h, [ref]$pidOut)
if ($pidOut -gt 0) { (Get-Process -Id $pidOut -ErrorAction SilentlyContinue).ProcessName }
`;
    return await runPowerShell(ps, 3000);
  } catch {
    return '';
  }
}

export async function winFocusApp(appName) {
  const snippet = buildWinFocusSnippet(appName);
  if (!snippet) return;
  const ps = `${WIN_INPUT_CSHARP}\n${snippet}`;
  await runPowerShell(ps, 4000).catch(() => {});
}

export async function winOpenTarget(subtype, target) {
  const resolved = target === '~'
    ? os.homedir()
    : target.startsWith('~/')
      ? path.join(os.homedir(), target.slice(2))
      : target;

  if (subtype === 'url') {
    const url = /^https?:\/\//i.test(resolved) ? resolved : `https://${resolved}`;
    await runPowerShell(`Start-Process "${url.replace(/"/g, '')}"`);
    return 'URL abierta';
  }
  if (subtype === 'folder') {
    await execFileAsync('explorer.exe', [path.resolve(resolved)], { windowsHide: true }).catch(() => {});
    return 'Carpeta abierta';
  }
  // App: check Start Menu shortcuts first if no .exe path provided
  const escaped = resolved.replace(/"/g, '');
  const ps = `
$target = "${escaped}"
if (Test-Path $target) {
  Start-Process $target
} else {
  $dirs = @(
    "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
    "$env:AppData\\Microsoft\\Windows\\Start Menu\\Programs"
  )
  $lnk = Get-ChildItem -Path $dirs -Filter "*.lnk" -Recurse -ErrorAction SilentlyContinue |
    Where-Object { $_.BaseName -like "*$target*" } | Select-Object -First 1
  if ($lnk) { Start-Process $lnk.FullName } else { Start-Process $target }
}
`;
  await runPowerShell(ps, 6000);
  return `Abierto ${target}`;
}

export async function winTypeText(text, pressEnter = false) {
  const b64 = Buffer.from(String(text ?? ''), 'utf8').toString('base64');
  const ps = `
$prev = Get-Clipboard -Raw -ErrorAction SilentlyContinue
$bytes = [System.Convert]::FromBase64String("${b64}")
$txt = [System.Text.Encoding]::UTF8.GetString($bytes)
Set-Clipboard -Value $txt
Add-Type -AssemblyName System.Windows.Forms
Start-Sleep -Milliseconds 50
[System.Windows.Forms.SendKeys]::SendWait("^v")
${pressEnter ? 'Start-Sleep -Milliseconds 50; [System.Windows.Forms.SendKeys]::SendWait("{ENTER}")' : ''}
Start-Sleep -Milliseconds 250
if ($null -ne $prev) { Set-Clipboard -Value $prev }
`;
  await runPowerShell(ps, 6000);
  return 'Texto pegado';
}

export async function winRunShell(command) {
  const { stdout } = await execAsync(command, {
    shell: 'powershell.exe',
    timeout: 15000,
    cwd: os.homedir(),
    windowsHide: true
  });
  const trimmed = stdout.trim();
  return trimmed ? trimmed.slice(0, 80) : 'Comando ejecutado';
}

export async function winSystemAction(command) {
  switch (command) {
    case 'lock_screen':
      await execFileAsync('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true });
      return 'Pantalla bloqueada';
    case 'sleep_display':
      await runPowerShell(`
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinMon {
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
"@
[void][WinMon]::SendMessage([IntPtr]0xFFFF, 0x0112, [IntPtr]0xF170, [IntPtr]2)
`);
      return 'Pantalla en reposo';
    case 'mission_control':
      await winSendKeyCombo('tab', ['win']);
      return 'Vista de tareas';
    case 'toggle_dark_mode': {
      const out = await runPowerShell(`
$p = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"
$cur = (Get-ItemProperty -Path $p -Name AppsUseLightTheme -ErrorAction SilentlyContinue).AppsUseLightTheme
$next = if ($cur -eq 0) { 1 } else { 0 }
Set-ItemProperty -Path $p -Name AppsUseLightTheme -Value $next
Set-ItemProperty -Path $p -Name SystemUsesLightTheme -Value $next
if ($next -eq 0) { "Modo oscuro" } else { "Modo claro" }
`);
      return out || 'Tema alternado';
    }
    case 'empty_trash':
      await runPowerShell('Clear-RecycleBin -Force -ErrorAction SilentlyContinue');
      return 'Papelera vaciada';
    default:
      throw new Error(`Acción de sistema desconocida: ${command}`);
  }
}

export function listWindowsApps() {
  const dirs = [
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  ];
  const apps = new Set();
  const walk = (dir, depth = 0) => {
    if (depth > 3) return;
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full, depth + 1);
        } else if (entry.name.toLowerCase().endsWith('.lnk')) {
          const base = entry.name.slice(0, -4);
          if (!/uninstall|desinstalar|readme|help/i.test(base)) {
            apps.add(base);
          }
        }
      }
    } catch {}
  };
  for (const d of dirs) walk(d, 0);
  return Array.from(apps).sort((a, b) => a.localeCompare(b));
}
