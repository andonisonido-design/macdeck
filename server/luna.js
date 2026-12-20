import fs from 'node:fs';
import path from 'node:path';

const LUNA_SHORTCUTS_CANDIDATES = process.platform === 'win32'
  ? [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Universal Audio', 'LUNA', 'resources', 'shortcuts'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Universal Audio', 'LUNA', 'resources', 'shortcuts'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Universal Audio', 'LUNA', 'Contents', 'Resources', 'shortcuts')
    ]
  : ['/Applications/LUNA.app/Contents/Resources/shortcuts'];

function resolveLunaShortcutsDir() {
  for (const dir of LUNA_SHORTCUTS_CANDIDATES) {
    if (dir && fs.existsSync(dir)) return dir;
  }
  return LUNA_SHORTCUTS_CANDIDATES[0];
}

export const LUNA_PROFILES = [
  { id: 'luna', label: 'LUNA (por defecto)', file: 'shortcuts.json' },
  { id: 'pro_tools', label: 'Pro Tools (en LUNA)', file: 'shortcuts_pt.json' },
  { id: 'logic', label: 'Logic Pro (en LUNA)', file: 'shortcuts_logic.json' },
  { id: 'ableton_live', label: 'Ableton Live (en LUNA)', file: 'shortcuts_live.json' },
  { id: 'cubase', label: 'Cubase (en LUNA)', file: 'shortcuts_cubase.json' },
  { id: 'studio_one', label: 'Studio One (en LUNA)', file: 'shortcuts_studioone.json' },
  { id: 'fl_studio', label: 'FL Studio (en LUNA)', file: 'shortcuts_flstudio.json' }
];

export const LUNA_KEY_CODES = {
  space: 49,
  return: 36,
  enter: 36,
  tab: 48,
  backspace: 51,
  delete: 117,
  forwarddelete: 117,
  escape: 53,
  esc: 53,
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
  f12: 111,
  num_pad_0: 82,
  num_pad_1: 83,
  num_pad_2: 84,
  num_pad_3: 85,
  num_pad_4: 86,
  num_pad_5: 87,
  num_pad_6: 88,
  num_pad_7: 89,
  num_pad_8: 91,
  num_pad_9: 92,
  num_pad_enter: 76,
  num_pad_equal: 81,
  num_pad_plus: 69,
  num_pad_minus: 78,
  num_pad_multiply: 67,
  num_pad_divide: 75,
  num_pad_decimal: 65
};

function categorizeCommand(id) {
  if (/playback|record|return_to_zero|loop_|metronome|count_in|pre_post_roll|stop_mode|update_loop/.test(id)) {
    return 'Transporte y Grabación';
  }
  if (/track|bus|folder|group|mixer_|mute_tracks|solo_tracks|rec_enable|input_mon|instrument|preset|lane_views/.test(id)) {
    return 'Pistas y Mezcla';
  }
  if (/clip_editor|transpose|midi_keyboard|quantize/.test(id)) {
    return 'MIDI y Editor de Clips';
  }
  if (/fade|consolidate|separate|trim|nudge|clear|cut|copy|paste|delete|duplicate_selection|mute_clips|undo|redo|heal|reverse|strip_silence|shift_|write_control/.test(id)) {
    return 'Edición y Clips';
  }
  if (/zoom|frame_|scroll|move_selection|extend_selection|marker|grid|align_|select_all|set_selection/.test(id)) {
    return 'Navegación, Zoom y Marcadores';
  }
  return 'Vistas, Ventanas y Sesión';
}

export function formatShortcutLabel(key, modifiers = [], platform = process.platform) {
  if (!key) return 'Sin tecla';
  const isWin = platform === 'win32';

  if (isWin) {
    const winModOrder = ['ctrl', 'alt', 'win', 'shift'];
    const normMods = (modifiers || []).map((m) => {
      const low = String(m).toLowerCase();
      if (low === 'command' || low === 'cmd' || low === 'ctrl' || low === 'control') return 'ctrl';
      if (low === 'option' || low === 'alt') return 'alt';
      if (low === 'win' || low === 'start' || low === 'meta') return 'win';
      if (low === 'shift') return 'shift';
      return low;
    });
    const uniqueMods = [...new Set(normMods)].sort((a, b) => {
      const ia = winModOrder.indexOf(a);
      const ib = winModOrder.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    const winModNames = { ctrl: 'Ctrl', alt: 'Alt', win: 'Win', shift: 'Shift' };
    const winKeyLabels = {
      space: 'Espacio',
      return: 'Enter',
      enter: 'Enter',
      backspace: 'Backspace',
      delete: 'Del',
      forwarddelete: 'Del',
      tab: 'Tab',
      escape: 'Esc',
      esc: 'Esc',
      up: '↑',
      down: '↓',
      left: '←',
      right: '→',
      home: 'Inicio',
      end: 'Fin',
      pageup: 'RePág',
      pagedown: 'AvPág',
      num_pad_enter: 'Num Enter',
      num_pad_equal: 'Num =',
      num_pad_plus: 'Num +',
      num_pad_minus: 'Num -',
      num_pad_multiply: 'Num *',
      num_pad_divide: 'Num /',
      num_pad_decimal: 'Num .',
      num_pad_0: 'Num 0',
      num_pad_1: 'Num 1',
      num_pad_2: 'Num 2',
      num_pad_3: 'Num 3',
      num_pad_4: 'Num 4',
      num_pad_5: 'Num 5',
      num_pad_6: 'Num 6',
      num_pad_7: 'Num 7',
      num_pad_8: 'Num 8',
      num_pad_9: 'Num 9'
    };
    const k = winKeyLabels[String(key).toLowerCase()] || String(key).toUpperCase();
    const parts = [...uniqueMods.map((m) => winModNames[m] || m), k];
    return parts.join('+');
  }

  const modSymbols = {
    control: '⌃',
    ctrl: '⌃',
    option: '⌥',
    alt: '⌥',
    shift: '⇧',
    command: '⌘',
    cmd: '⌘',
    win: '⌃',
    start: '⌃'
  };
  const keyLabels = {
    space: 'Espacio',
    return: 'Return',
    enter: 'Return',
    backspace: '⌫',
    delete: '⌦',
    forwarddelete: '⌦',
    tab: 'Tab',
    escape: 'Esc',
    esc: 'Esc',
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
    num_pad_enter: 'Num Enter',
    num_pad_equal: 'Num =',
    num_pad_plus: 'Num +',
    num_pad_minus: 'Num -',
    num_pad_multiply: 'Num *',
    num_pad_divide: 'Num /',
    num_pad_decimal: 'Num .',
    num_pad_0: 'Num 0',
    num_pad_1: 'Num 1',
    num_pad_2: 'Num 2',
    num_pad_3: 'Num 3',
    num_pad_4: 'Num 4',
    num_pad_5: 'Num 5',
    num_pad_6: 'Num 6',
    num_pad_7: 'Num 7',
    num_pad_8: 'Num 8',
    num_pad_9: 'Num 9'
  };
  const mods = (modifiers || []).map((m) => modSymbols[String(m).toLowerCase()] || m).join('');
  const k = keyLabels[String(key).toLowerCase()] || String(key).toUpperCase();
  return `${mods}${k}`;
}

const cacheByProfile = new Map();

export function loadLunaCommands(profileId = 'luna') {
  const profile = LUNA_PROFILES.find((p) => p.id === profileId) || LUNA_PROFILES[0];
  if (cacheByProfile.has(profile.id)) return cacheByProfile.get(profile.id);

  const map = new Map();
  const filePath = path.join(resolveLunaShortcutsDir(), profile.file);
  try {
    if (fs.existsSync(filePath)) {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const [id, spec] of Object.entries(raw.commands || {})) {
        let key = spec.key || spec.alt_key || '';
        let modifiers = spec.key ? (spec.modifiers || []) : (spec.alt_modifiers || []);

        // Avoid macOS Spotlight collision when Command+Space is used for Record and num_pad_3 alt exists
        if (
          id === 'toggle_record' &&
          key === 'space' &&
          modifiers.length === 1 &&
          modifiers[0] === 'command' &&
          spec.alt_key
        ) {
          key = spec.alt_key;
          modifiers = spec.alt_modifiers || [];
        }
        // Avoid Spanish keyboard Shift+0 '=' ambiguity when num_pad_equal alt exists
        if (id === 'toggle_mix_edit' && key === '=' && spec.alt_key === 'num_pad_equal') {
          key = spec.alt_key;
          modifiers = spec.alt_modifiers || modifiers;
        }

        if (!key) continue;
        map.set(id, {
          id,
          name: spec.name || id,
          category: categorizeCommand(id),
          key: String(key),
          modifiers: Array.isArray(modifiers) ? modifiers : [],
          context: spec.context || null,
          shortcut: formatShortcutLabel(key, modifiers)
        });
      }
    }
  } catch (err) {
    console.error(`[luna] Error loading ${profile.file}:`, err.message);
  }

  if (map.size === 0) {
    const fallback = [
      ['toggle_playback', 'Toggle Playback', 'space', []],
      ['toggle_record', 'Toggle Record', 'num_pad_3', []],
      ['abort_record', 'Abort Recording', '.', ['command', 'shift']],
      ['return_to_zero', 'Return To Zero', 'return', []],
      ['loop_playback', 'Loop Playback', 'l', ['control']],
      ['toggle_metronome', 'Toggle Metronome', 'k', []],
      ['toggle_mix_edit', 'Toggle Timeline/Mixer', 'num_pad_equal', ['command']],
      ['create_marker', 'Create Marker', 'num_pad_enter', []],
      ['undo', 'Undo', 'z', ['command']],
      ['redo', 'Redo', 'z', ['command', 'shift']],
      ['save_bookmark', 'Save Bookmark...', 's', ['command']],
      ['separate_clips', 'Separate Selection', 'e', ['command']],
      ['create_fades', 'Create Fades', 'f', ['command']],
      ['bounce', 'Bounce', 'b', ['command']],
      ['bounce_session', 'Export Mixdown', 'b', ['option', 'command']]
    ];
    for (const [id, name, key, modifiers] of fallback) {
      map.set(id, {
        id,
        name,
        category: categorizeCommand(id),
        key,
        modifiers,
        context: null,
        shortcut: formatShortcutLabel(key, modifiers)
      });
    }
  }

  cacheByProfile.set(profile.id, map);
  return map;
}

export function getLunaCommand(id, profileId = 'luna') {
  return loadLunaCommands(profileId).get(id) || loadLunaCommands('luna').get(id) || null;
}

export function listLunaCommands(profileId = 'luna') {
  const order = [
    'Transporte y Grabación',
    'Pistas y Mezcla',
    'Edición y Clips',
    'Navegación, Zoom y Marcadores',
    'Vistas, Ventanas y Sesión',
    'MIDI y Editor de Clips'
  ];
  return Array.from(loadLunaCommands(profileId).values()).sort((a, b) => {
    const ca = order.indexOf(a.category);
    const cb = order.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    return a.name.localeCompare(b.name);
  });
}
