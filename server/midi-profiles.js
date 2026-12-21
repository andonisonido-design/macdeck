// Hardware MIDI controller profiles, pad grid mappings & LED feedback color engines.
// Supports Novation Launchpad (Mini MK3 / X / Pro MK3 / MK2 / S / Mini),
// Akai APC Mini (MK2 & MK1), Akai MPD / MPK Mini, DJ TechTools Midi Fighter 3D/Spectra,
// Korg nanoPAD2, Behringer X-Touch Mini, and Generic MIDI Learn devices.

export function hexToRgb(hex) {
  const clean = String(hex || '#334155').trim().replace(/^#/, '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 60, g: 120, b: 255 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function classifyColorHue(hex) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  if (l < 0.08) return 'off';
  if (s < 0.18) return l > 0.65 ? 'white' : 'dim_white';
  if (h < 18 || h >= 342) return 'red';
  if (h < 42) return 'orange';
  if (h < 68) return 'yellow';
  if (h < 155) return 'green';
  if (h < 200) return 'cyan';
  if (h < 252) return 'blue';
  if (h < 295) return 'purple';
  return 'pink';
}

// Launchpad XY decimal grid: top-left = 81 (row 8, col 1), bottom-right = 18 (row 1, col 8)
function launchpadXySlotToNote(slot, pageCols, pageRows) {
  const r = Math.floor(slot / pageCols);
  const c = slot % pageCols;
  if (r >= 8 || c >= 8) return null;
  const lpRow = 8 - r;
  const lpCol = c + 1;
  return lpRow * 10 + lpCol;
}

// Launchpad Classic (S / Mini MK1-MK2): top-left = 0, row stride = 16
function launchpadClassicSlotToNote(slot, pageCols) {
  const r = Math.floor(slot / pageCols);
  const c = slot % pageCols;
  if (r >= 8 || c >= 8) return null;
  return r * 16 + c;
}

// Akai APC Mini (MK1 & MK2): top row = 56..63, bottom row = 0..7
function apcMiniSlotToNote(slot, pageCols) {
  const r = Math.floor(slot / pageCols);
  const c = slot % pageCols;
  if (r >= 8 || c >= 8) return null;
  return (7 - r) * 8 + c;
}

// Standard 4x4 drum pad grid (MPD218, Midi Fighter 3D/Spectra): top row = 48..51, bottom row = 36..39
function pad4x4SlotToNote(slot, pageCols) {
  const r = Math.floor(slot / pageCols);
  const c = slot % pageCols;
  if (r >= 4 || c >= 4) return null;
  return (3 - r) * 4 + c + 36;
}

// 8x2 compact pad/button grid (Korg nanoPAD2, Behringer X-Touch Mini)
function grid8x2SlotToNote(slot, pageCols, baseNote = 36) {
  const r = Math.floor(slot / pageCols);
  const c = slot % pageCols;
  const idx = r * pageCols + c;
  if (idx < 0 || idx >= 16) return null;
  return baseNote + idx;
}

// Color velocity maps for palette-based RGB controllers
const APC_MK2_VEL = {
  off: 0,
  dim_white: 1,
  white: 3,
  red: 5,
  orange: 9,
  yellow: 13,
  green: 21,
  cyan: 37,
  blue: 45,
  purple: 49,
  pink: 53
};

const MF3D_VEL = {
  off: 0,
  dim_white: 121,
  white: 127,
  red: 13,
  orange: 25,
  yellow: 37,
  green: 61,
  cyan: 73,
  blue: 85,
  purple: 97,
  pink: 109
};

const APC_MK1_VEL = {
  off: 0,
  red: 3,
  orange: 5,
  yellow: 5,
  pink: 3,
  purple: 3,
  green: 1,
  cyan: 1,
  blue: 1,
  white: 5,
  dim_white: 1
};

const LP_CLASSIC_VEL = {
  off: 0x0c,
  red: 0x0f,
  pink: 0x0f,
  purple: 0x0f,
  orange: 0x2f,
  yellow: 0x3f,
  white: 0x3f,
  green: 0x3c,
  cyan: 0x3c,
  blue: 0x2c,
  dim_white: 0x1d
};

function buildLaunchpadMk3RgbSysEx(modelByte, note, hexColor, state) {
  if (state === 'off') {
    // Lighting type 0 = static palette 0 (off)
    return [0xf0, 0x00, 0x20, 0x29, 0x02, modelByte, 0x03, 0x00, note, 0x00, 0xf7];
  }
  if (state === 'flash') {
    return [0xf0, 0x00, 0x20, 0x29, 0x02, modelByte, 0x03, 0x03, note, 127, 127, 127, 0xf7];
  }
  if (state === 'pulse_red') {
    // Lighting type 2 = pulsing palette index 5 (red)
    return [0xf0, 0x00, 0x20, 0x29, 0x02, modelByte, 0x03, 0x02, note, 5, 0xf7];
  }
  const { r, g, b } = hexToRgb(hexColor);
  const scale = state === 'dim' ? 0.25 : 1;
  return [
    0xf0, 0x00, 0x20, 0x29, 0x02, modelByte,
    0x03, 0x03, note,
    Math.min(127, Math.round((r / 2) * scale)),
    Math.min(127, Math.round((g / 2) * scale)),
    Math.min(127, Math.round((b / 2) * scale)),
    0xf7
  ];
}

function buildLaunchpadMk2RgbSysEx(note, hexColor, state) {
  if (state === 'off') {
    return [0xf0, 0x00, 0x20, 0x29, 0x02, 0x18, 0x0b, note, 0, 0, 0, 0xf7];
  }
  if (state === 'flash') {
    return [0xf0, 0x00, 0x20, 0x29, 0x02, 0x18, 0x0b, note, 63, 63, 63, 0xf7];
  }
  const { r, g, b } = hexToRgb(hexColor);
  const scale = state === 'dim' ? 0.25 : 1;
  return [
    0xf0, 0x00, 0x20, 0x29, 0x02, 0x18,
    0x0b, note,
    Math.min(63, Math.round((r / 4) * scale)),
    Math.min(63, Math.round((g / 4) * scale)),
    Math.min(63, Math.round((b / 4) * scale)),
    0xf7
  ];
}

export const MIDI_PROFILES = [
  {
    id: 'launchpad_mini_mk3',
    name: 'Novation Launchpad Mini MK3',
    brand: 'Novation',
    grid: { cols: 8, rows: 8 },
    supportsLedFeedback: true,
    ledType: 'RGB completo (SysEx)',
    notes: 'Activa Programmer Mode automáticamente. Botones superiores (CC 91-98) cambian de página.',
    matchPatterns: [/launchpad.*mini.*mk3/i, /lpminimk3/i],
    preferredPortPattern: /midi/i,
    initMessages: [
      [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0d, 0x0e, 0x01, 0xf7] // Enter Programmer Mode
    ],
    pageSwitchControls: [91, 92, 93, 94, 95, 96, 97, 98].map((cc, idx) => ({ kind: 'cc', channel: 1, number: cc, pageIndex: idx })),
    slotToControl: (slot, cols, rows) => {
      const note = launchpadXySlotToNote(slot, cols, rows);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => {
      const out = [];
      for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) out.push({ kind: 'note_on', channel: 1, number: r * 10 + c });
      return out;
    },
    buildLedMessage: (control, hexColor, state = 'normal') =>
      buildLaunchpadMk3RgbSysEx(0x0d, control.number, hexColor, state)
  },
  {
    id: 'launchpad_x',
    name: 'Novation Launchpad X',
    brand: 'Novation',
    grid: { cols: 8, rows: 8 },
    supportsLedFeedback: true,
    ledType: 'RGB completo (SysEx)',
    notes: 'Activa Programmer Mode automáticamente. Botones superiores (CC 91-98) cambian de página.',
    matchPatterns: [/launchpad\s*x/i, /\blpx\b/i],
    preferredPortPattern: /midi/i,
    initMessages: [
      [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0c, 0x0e, 0x01, 0xf7]
    ],
    pageSwitchControls: [91, 92, 93, 94, 95, 96, 97, 98].map((cc, idx) => ({ kind: 'cc', channel: 1, number: cc, pageIndex: idx })),
    slotToControl: (slot, cols, rows) => {
      const note = launchpadXySlotToNote(slot, cols, rows);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => {
      const out = [];
      for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) out.push({ kind: 'note_on', channel: 1, number: r * 10 + c });
      return out;
    },
    buildLedMessage: (control, hexColor, state = 'normal') =>
      buildLaunchpadMk3RgbSysEx(0x0c, control.number, hexColor, state)
  },
  {
    id: 'launchpad_pro_mk3',
    name: 'Novation Launchpad Pro MK3',
    brand: 'Novation',
    grid: { cols: 8, rows: 8 },
    supportsLedFeedback: true,
    ledType: 'RGB completo (SysEx)',
    notes: 'Activa Programmer Mode automáticamente en el puerto MIDI/DAW. Botones superiores cambian de página.',
    matchPatterns: [/launchpad.*pro.*mk3/i, /lppromk3/i],
    preferredPortPattern: /midi|daw/i,
    initMessages: [
      [0xf0, 0x00, 0x20, 0x29, 0x02, 0x0e, 0x0e, 0x01, 0xf7]
    ],
    pageSwitchControls: [91, 92, 93, 94, 95, 96, 97, 98].map((cc, idx) => ({ kind: 'cc', channel: 1, number: cc, pageIndex: idx })),
    slotToControl: (slot, cols, rows) => {
      const note = launchpadXySlotToNote(slot, cols, rows);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => {
      const out = [];
      for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) out.push({ kind: 'note_on', channel: 1, number: r * 10 + c });
      return out;
    },
    buildLedMessage: (control, hexColor, state = 'normal') =>
      buildLaunchpadMk3RgbSysEx(0x0e, control.number, hexColor, state)
  },
  {
    id: 'launchpad_mk2',
    name: 'Novation Launchpad MK2',
    brand: 'Novation',
    grid: { cols: 8, rows: 8 },
    supportsLedFeedback: true,
    ledType: 'RGB completo (SysEx 6-bit)',
    notes: 'Cuadrícula 8×8 notas 11–88. Botones superiores (CC 104–111) cambian de página.',
    matchPatterns: [/launchpad\s*mk2/i],
    initMessages: [
      [0xf0, 0x00, 0x20, 0x29, 0x02, 0x18, 0x22, 0x00, 0xf7] // Session layout
    ],
    pageSwitchControls: [104, 105, 106, 107, 108, 109, 110, 111].map((cc, idx) => ({ kind: 'cc', channel: 1, number: cc, pageIndex: idx })),
    slotToControl: (slot, cols, rows) => {
      const note = launchpadXySlotToNote(slot, cols, rows);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => {
      const out = [];
      for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) out.push({ kind: 'note_on', channel: 1, number: r * 10 + c });
      return out;
    },
    buildLedMessage: (control, hexColor, state = 'normal') =>
      buildLaunchpadMk2RgbSysEx(control.number, hexColor, state)
  },
  {
    id: 'launchpad_classic',
    name: 'Novation Launchpad S / Mini (MK1-MK2)',
    brand: 'Novation',
    grid: { cols: 8, rows: 8 },
    supportsLedFeedback: true,
    ledType: 'Bicolor (Rojo / Verde / Ámbar)',
    notes: 'Layout XY clásico (0–119). Botones superiores (CC 104–111) cambian de página.',
    matchPatterns: [/launchpad\s*s\b/i, /launchpad\s*mini/i, /\blaunchpad\b/i],
    initMessages: [
      [0xb0, 0x00, 0x00] // Reset all LEDs
    ],
    pageSwitchControls: [104, 105, 106, 107, 108, 109, 110, 111].map((cc, idx) => ({ kind: 'cc', channel: 1, number: cc, pageIndex: idx })),
    slotToControl: (slot, cols) => {
      const note = launchpadClassicSlotToNote(slot, cols);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => {
      const out = [];
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) out.push({ kind: 'note_on', channel: 1, number: r * 16 + c });
      return out;
    },
    buildLedMessage: (control, hexColor, state = 'normal') => {
      if (state === 'off') return [0x90, control.number, 0x0c];
      if (state === 'flash') return [0x90, control.number, 0x3f];
      if (state === 'pulse_red') return [0x90, control.number, 0x0f];
      const hue = classifyColorHue(hexColor);
      return [0x90, control.number, LP_CLASSIC_VEL[hue] ?? 0x3c];
    }
  },
  {
    id: 'apc_mini_mk2',
    name: 'Akai APC Mini MK2',
    brand: 'Akai',
    grid: { cols: 8, rows: 8 },
    supportsLedFeedback: true,
    ledType: 'RGB 128 colores + parpadeo',
    notes: 'Pads 0–63 (arriba-izq = 56). Botones laterales de escena (112–119) cambian de página.',
    matchPatterns: [/apc\s*mini.*mk2/i, /apc\s*mini\s*2/i],
    initMessages: [],
    pageSwitchControls: [112, 113, 114, 115, 116, 117, 118, 119].map((n, idx) => ({ kind: 'note_on', channel: 1, number: n, pageIndex: idx })),
    slotToControl: (slot, cols) => {
      const note = apcMiniSlotToNote(slot, cols);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => Array.from({ length: 64 }, (_, i) => ({ kind: 'note_on', channel: 1, number: i })),
    defaultControls: [
      { name: 'Fader 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 48, mode: 'absolute', target: 'system_volume' },
      { name: 'Fader 2 (OBS Mic)', kind: 'cc', channel: 1, number: 49, mode: 'absolute', target: 'obs_input_volume', inputName: 'Mic/Aux' },
      { name: 'Fader 3 (OBS Audio PC)', kind: 'cc', channel: 1, number: 50, mode: 'absolute', target: 'obs_input_volume', inputName: 'Desktop Audio' },
      { name: 'Fader 9 Master (Pro Tools Zoom)', kind: 'cc', channel: 1, number: 56, mode: 'absolute', target: 'daw_zoom_h', daw: 'protools', sensitivity: 4 }
    ],
    buildLedMessage: (control, hexColor, state = 'normal') => {
      if (state === 'off') return [0x90, control.number, 0];
      if (state === 'flash') return [0x96, control.number, 3]; // 100% solid white
      if (state === 'pulse_red') return [0x99, control.number, 5]; // pulsing red
      const hue = classifyColorHue(hexColor);
      const status = state === 'dim' ? 0x91 : 0x96; // Ch 7 (0x96) = 100% solid brightness
      return [status, control.number, APC_MK2_VEL[hue] ?? 45];
    }
  },
  {
    id: 'apc_mini_mk1',
    name: 'Akai APC Mini (MK1)',
    brand: 'Akai',
    grid: { cols: 8, rows: 8 },
    supportsLedFeedback: true,
    ledType: 'Tricolor (Verde / Rojo / Amarillo + Parpadeo)',
    notes: 'Pads 0–63. Botones laterales de escena (82–89) cambian de página.',
    matchPatterns: [/apc\s*mini/i],
    initMessages: [],
    pageSwitchControls: [82, 83, 84, 85, 86, 87, 88, 89].map((n, idx) => ({ kind: 'note_on', channel: 1, number: n, pageIndex: idx })),
    slotToControl: (slot, cols) => {
      const note = apcMiniSlotToNote(slot, cols);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => Array.from({ length: 64 }, (_, i) => ({ kind: 'note_on', channel: 1, number: i })),
    defaultControls: [
      { name: 'Fader 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 48, mode: 'absolute', target: 'system_volume' },
      { name: 'Fader 2 (OBS Mic)', kind: 'cc', channel: 1, number: 49, mode: 'absolute', target: 'obs_input_volume', inputName: 'Mic/Aux' },
      { name: 'Fader 3 (OBS Audio PC)', kind: 'cc', channel: 1, number: 50, mode: 'absolute', target: 'obs_input_volume', inputName: 'Desktop Audio' },
      { name: 'Fader 9 Master (Pro Tools Zoom)', kind: 'cc', channel: 1, number: 56, mode: 'absolute', target: 'daw_zoom_h', daw: 'protools', sensitivity: 4 }
    ],
    buildLedMessage: (control, hexColor, state = 'normal') => {
      if (state === 'off') return [0x90, control.number, 0];
      if (state === 'flash') return [0x90, control.number, 5];
      if (state === 'pulse_red') return [0x90, control.number, 4]; // blinking red
      const hue = classifyColorHue(hexColor);
      return [0x90, control.number, APC_MK1_VEL[hue] ?? 1];
    }
  },
  {
    id: 'midi_fighter_3d',
    name: 'DJ TechTools Midi Fighter 3D / Spectra',
    brand: 'DJ TechTools',
    grid: { cols: 4, rows: 4 },
    supportsLedFeedback: true,
    ledType: 'RGB Arcade (Canal 3)',
    notes: '16 botones arcade 4×4 (notas 36–51 en Canal 3) con anillos LED RGB sincronizados.',
    matchPatterns: [/midi\s*fighter\s*(3d|spectra)/i, /midifighter\s*(3d|spectra)/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const note = pad4x4SlotToNote(slot, cols);
      return note === null ? null : { kind: 'note_on', channel: 3, number: note };
    },
    allPadControls: () => Array.from({ length: 16 }, (_, i) => ({ kind: 'note_on', channel: 3, number: 36 + i })),
    buildLedMessage: (control, hexColor, state = 'normal') => {
      const status = 0x92; // Channel 3 Note On
      if (state === 'off') return [status, control.number, 0];
      if (state === 'flash') return [status, control.number, 127];
      if (state === 'pulse_red') return [status, control.number, 13];
      const hue = classifyColorHue(hexColor);
      return [status, control.number, MF3D_VEL[hue] ?? 85];
    }
  },
  {
    id: 'akai_mpd',
    name: 'Akai MPD218 / MPD226 / MPD232',
    brand: 'Akai',
    grid: { cols: 4, rows: 4 },
    supportsLedFeedback: false,
    ledType: 'Iluminación interna del pad',
    notes: '16 pads 4×4 (Banco A notas 36–51 en cualquier canal). Ideal para Pro Tools / LUNA / OBS.',
    matchPatterns: [/\bmpd\s*2\d\d/i, /\bmpd\d+/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const note = pad4x4SlotToNote(slot, cols);
      return note === null ? null : { kind: 'note_on', channel: 0, number: note }; // channel 0 = match any channel
    },
    allPadControls: () => [],
    defaultControls: [
      { name: 'Knob 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 3, mode: 'absolute', target: 'system_volume' },
      { name: 'Knob 2 (Pro Tools Zoom H)', kind: 'cc', channel: 1, number: 9, mode: 'absolute', target: 'daw_zoom_h', daw: 'protools', sensitivity: 4 },
      { name: 'Knob 3 (Pro Tools Clip Gain)', kind: 'cc', channel: 1, number: 12, mode: 'absolute', target: 'daw_clip_gain', daw: 'protools', sensitivity: 4 },
      { name: 'Knob 4 (OBS Mic)', kind: 'cc', channel: 1, number: 13, mode: 'absolute', target: 'obs_input_volume', inputName: 'Mic/Aux' }
    ],
    buildLedMessage: null
  },
  {
    id: 'akai_mpk_mini',
    name: 'Akai MPK Mini (MK2 / MK3 / Play)',
    brand: 'Akai',
    grid: { cols: 4, rows: 2 },
    supportsLedFeedback: false,
    ledType: 'Iluminación interna del pad',
    notes: '8 pads (Banco A notas 36–43, Banco B 44–51) + 8 knobs (CC 70–77).',
    matchPatterns: [/mpk\s*mini/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const idx = Math.floor(slot / cols) * cols + (slot % cols);
      if (idx < 0 || idx >= 16) return null;
      return { kind: 'note_on', channel: 0, number: 36 + idx };
    },
    allPadControls: () => [],
    defaultControls: [
      { name: 'Knob 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 70, mode: 'absolute', target: 'system_volume' },
      { name: 'Knob 2 (Pro Tools Zoom H)', kind: 'cc', channel: 1, number: 71, mode: 'absolute', target: 'daw_zoom_h', daw: 'protools', sensitivity: 4 },
      { name: 'Knob 3 (Pro Tools Clip Gain)', kind: 'cc', channel: 1, number: 72, mode: 'absolute', target: 'daw_clip_gain', daw: 'protools', sensitivity: 4 },
      { name: 'Knob 4 (OBS Mic)', kind: 'cc', channel: 1, number: 73, mode: 'absolute', target: 'obs_input_volume', inputName: 'Mic/Aux' }
    ],
    buildLedMessage: null
  },
  {
    id: 'korg_nanopad2',
    name: 'Korg nanoPAD2',
    brand: 'Korg',
    grid: { cols: 8, rows: 2 },
    supportsLedFeedback: false,
    ledType: 'Sin feedback externo',
    notes: '16 pads ultracompactos (Escena 1 notas 36–51). Compatible con cualquier página 4×3 o 4×4.',
    matchPatterns: [/nanopad/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const note = grid8x2SlotToNote(slot, cols, 36);
      return note === null ? null : { kind: 'note_on', channel: 0, number: note };
    },
    allPadControls: () => [],
    buildLedMessage: null
  },
  {
    id: 'behringer_xtouch_mini',
    name: 'Behringer X-Touch Mini (Modo MC)',
    brand: 'Behringer',
    grid: { cols: 8, rows: 2 },
    supportsLedFeedback: true,
    ledType: 'LED On / Parpadeo / Off',
    notes: '16 botones iluminados (notas 0–15 en Modo MC). Mantén pulsado MC al enchufar el USB.',
    matchPatterns: [/x-touch\s*mini/i, /xtouch\s*mini/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const note = grid8x2SlotToNote(slot, cols, 0);
      return note === null ? null : { kind: 'note_on', channel: 1, number: note };
    },
    allPadControls: () => Array.from({ length: 16 }, (_, i) => ({ kind: 'note_on', channel: 1, number: i })),
    defaultControls: [
      { name: 'Knob 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 16, mode: 'relative_signbit', target: 'system_volume', ledRingCc: 48 },
      { name: 'Knob 2 (Pro Tools Zoom H)', kind: 'cc', channel: 1, number: 17, mode: 'relative_signbit', target: 'daw_zoom_h', daw: 'protools', ledRingCc: 49 },
      { name: 'Knob 3 (Pro Tools Clip Gain)', kind: 'cc', channel: 1, number: 18, mode: 'relative_signbit', target: 'daw_clip_gain', daw: 'protools', ledRingCc: 50 },
      { name: 'Knob 4 (Altura de Pista)', kind: 'cc', channel: 1, number: 19, mode: 'relative_signbit', target: 'daw_track_height', daw: 'protools', ledRingCc: 51 },
      { name: 'Fader Master (OBS Mic)', kind: 'pitch_bend', channel: 9, number: 0, mode: 'pitch_bend', target: 'obs_input_volume', inputName: 'Mic/Aux' }
    ],
    buildLedRingMessage: (ledRingCc, norm01) => {
      if (!ledRingCc) return null;
      const step = Math.max(1, Math.min(11, Math.round(norm01 * 10) + 1));
      return [0xb0, ledRingCc, step];
    },
    buildLedMessage: (control, _hexColor, state = 'normal') => {
      if (state === 'off') return [0x90, control.number, 0];
      if (state === 'pulse_red') return [0x90, control.number, 1]; // blink
      return [0x90, control.number, 127]; // solid on
    }
  },
  {
    id: 'korg_nanokontrol2',
    name: 'Korg nanoKONTROL2',
    brand: 'Korg',
    grid: { cols: 8, rows: 3 },
    supportsLedFeedback: true,
    ledType: 'LEDs de botones S/M/R y Transporte',
    notes: '8 faders (CC 0–7), 8 knobs (CC 16–23) y botones S/M/R (CC 32–71) + Transporte (CC 41–46).',
    matchPatterns: [/nanokontrol/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const idx = Math.floor(slot / cols) * cols + (slot % cols);
      // Map top buttons: Solo (32-39), Mute (48-55), Rec (64-71)
      if (idx >= 0 && idx < 8) return { kind: 'cc', channel: 1, number: 32 + idx };
      if (idx >= 8 && idx < 16) return { kind: 'cc', channel: 1, number: 48 + (idx - 8) };
      if (idx >= 16 && idx < 24) return { kind: 'cc', channel: 1, number: 64 + (idx - 16) };
      return null;
    },
    allPadControls: () => [
      ...Array.from({ length: 8 }, (_, i) => ({ kind: 'cc', channel: 1, number: 32 + i })),
      ...Array.from({ length: 8 }, (_, i) => ({ kind: 'cc', channel: 1, number: 48 + i })),
      ...Array.from({ length: 8 }, (_, i) => ({ kind: 'cc', channel: 1, number: 64 + i }))
    ],
    defaultControls: [
      { name: 'Fader 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 0, mode: 'absolute', target: 'system_volume' },
      { name: 'Fader 2 (OBS Mic)', kind: 'cc', channel: 1, number: 1, mode: 'absolute', target: 'obs_input_volume', inputName: 'Mic/Aux' },
      { name: 'Fader 3 (OBS Audio PC)', kind: 'cc', channel: 1, number: 2, mode: 'absolute', target: 'obs_input_volume', inputName: 'Desktop Audio' },
      { name: 'Knob 1 (Pro Tools Zoom H)', kind: 'cc', channel: 1, number: 16, mode: 'absolute', target: 'daw_zoom_h', daw: 'protools', sensitivity: 4 },
      { name: 'Knob 2 (Pro Tools Clip Gain)', kind: 'cc', channel: 1, number: 17, mode: 'absolute', target: 'daw_clip_gain', daw: 'protools', sensitivity: 4 },
      { name: 'Knob 3 (Altura de Pista)', kind: 'cc', channel: 1, number: 18, mode: 'absolute', target: 'daw_track_height', daw: 'protools', sensitivity: 5 }
    ],
    buildLedMessage: (control, _hexColor, state = 'normal') => {
      if (state === 'off') return [0xb0, control.number, 0];
      return [0xb0, control.number, 127];
    }
  },
  {
    id: 'midi_fighter_twister',
    name: 'DJ TechTools Midi Fighter Twister',
    brand: 'DJ TechTools',
    grid: { cols: 4, rows: 4 },
    supportsLedFeedback: true,
    ledType: 'Anillos LED + RGB por encoder',
    notes: '16 encoders rotatorios infinitos con pulsador (CC 0–15 Ch 1, clic Ch 2) y anillos LED.',
    matchPatterns: [/midi\s*fighter\s*twister/i, /twister/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const idx = Math.floor(slot / cols) * cols + (slot % cols);
      if (idx < 0 || idx >= 16) return null;
      return { kind: 'cc', channel: 2, number: idx }; // push-switches on Ch 2
    },
    allPadControls: () => Array.from({ length: 16 }, (_, i) => ({ kind: 'cc', channel: 2, number: i })),
    defaultControls: [
      { name: 'Encoder 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 0, mode: 'absolute', target: 'system_volume', ledRingCc: 0 },
      { name: 'Encoder 2 (Pro Tools Zoom H)', kind: 'cc', channel: 1, number: 1, mode: 'absolute', target: 'daw_zoom_h', daw: 'protools', sensitivity: 3, ledRingCc: 1 },
      { name: 'Encoder 3 (Pro Tools Clip Gain)', kind: 'cc', channel: 1, number: 2, mode: 'absolute', target: 'daw_clip_gain', daw: 'protools', sensitivity: 3, ledRingCc: 2 },
      { name: 'Encoder 4 (OBS Mic)', kind: 'cc', channel: 1, number: 3, mode: 'absolute', target: 'obs_input_volume', inputName: 'Mic/Aux', ledRingCc: 3 }
    ],
    buildLedRingMessage: (ledRingCc, norm01) => {
      if (ledRingCc === undefined || ledRingCc === null) return null;
      return [0xb0, ledRingCc, Math.max(0, Math.min(127, Math.round(norm01 * 127)))];
    },
    buildLedMessage: (control, hexColor, state = 'normal') => {
      const hue = classifyColorHue(hexColor);
      if (state === 'off') return [0xb1, control.number, 0];
      return [0xb1, control.number, MF3D_VEL[hue] ?? 85];
    }
  },
  {
    id: 'arturia_beatstep',
    name: 'Arturia BeatStep / MiniLab',
    brand: 'Arturia',
    grid: { cols: 8, rows: 2 },
    supportsLedFeedback: false,
    ledType: 'Iluminación interna',
    notes: 'Pads (notas 36–51) + 16/8 encoders rotatorios (CC 10, 74, 71, 76, 77, 93, 73, 75…).',
    matchPatterns: [/beatstep/i, /minilab/i, /arturia/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: (slot, cols) => {
      const note = grid8x2SlotToNote(slot, cols, 36);
      return note === null ? null : { kind: 'note_on', channel: 0, number: note };
    },
    allPadControls: () => [],
    defaultControls: [
      { name: 'Knob 1 (Volumen PC/Mac)', kind: 'cc', channel: 1, number: 10, mode: 'absolute', target: 'system_volume' },
      { name: 'Knob 2 (Pro Tools Zoom H)', kind: 'cc', channel: 1, number: 74, mode: 'absolute', target: 'daw_zoom_h', daw: 'protools', sensitivity: 3 },
      { name: 'Knob 3 (Pro Tools Clip Gain)', kind: 'cc', channel: 1, number: 71, mode: 'absolute', target: 'daw_clip_gain', daw: 'protools', sensitivity: 3 },
      { name: 'Knob 4 (Pro Tools Nudge)', kind: 'cc', channel: 1, number: 76, mode: 'absolute', target: 'daw_nudge', daw: 'protools', sensitivity: 4 }
    ],
    buildLedMessage: null
  },
  {
    id: 'presonus_faderport',
    name: 'PreSonus FaderPort / Mackie MCU',
    brand: 'PreSonus / MCU',
    grid: { cols: 4, rows: 2 },
    supportsLedFeedback: false,
    ledType: 'MCU / HUI',
    notes: 'Fader motorizado 14-bit (Pitch Bend Ch 1) + encoder rotatorio (CC 16) en modo MCU.',
    matchPatterns: [/faderport/i, /mackie/i, /mcu/i, /platform\s*m/i],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: () => null,
    allPadControls: () => [],
    defaultControls: [
      { name: 'Fader Principal (Volumen PC/Mac)', kind: 'pitch_bend', channel: 1, number: 0, mode: 'pitch_bend', target: 'system_volume' },
      { name: 'Encoder (Pro Tools Zoom H)', kind: 'cc', channel: 1, number: 16, mode: 'relative_signbit', target: 'daw_zoom_h', daw: 'protools' }
    ],
    buildLedMessage: null
  },
  {
    id: 'generic',
    name: 'Genérico / MIDI Learn libre',
    brand: 'Universal',
    grid: { cols: 4, rows: 4 },
    supportsLedFeedback: false,
    ledType: 'Depende del aparato',
    notes: 'Funciona con cualquier teclado, pad, pedalera o controlador MIDI USB usando MIDI Learn.',
    matchPatterns: [],
    initMessages: [],
    pageSwitchControls: [],
    slotToControl: () => null,
    allPadControls: () => [],
    buildLedMessage: null
  }
];

const PROFILE_MAP = new Map(MIDI_PROFILES.map((p) => [p.id, p]));

export function getMidiProfile(id) {
  return PROFILE_MAP.get(id) || PROFILE_MAP.get('generic');
}

export function detectMidiProfile(portName) {
  const name = String(portName || '');
  for (const profile of MIDI_PROFILES) {
    if (!profile.matchPatterns?.length) continue;
    if (profile.matchPatterns.some((re) => re.test(name))) {
      return profile;
    }
  }
  return PROFILE_MAP.get('generic');
}

export function listPublicMidiProfiles() {
  return MIDI_PROFILES.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    grid: p.grid,
    supportsLedFeedback: p.supportsLedFeedback,
    ledType: p.ledType,
    notes: p.notes,
    hasDefaultControls: Array.isArray(p.defaultControls) && p.defaultControls.length > 0,
    defaultControls: p.defaultControls || []
  }));
}
