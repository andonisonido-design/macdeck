import { formatShortcutLabel } from './luna.js';

// Comprehensive Avid Pro Tools commands catalog for macOS & Windows (165 commands).
// Modifier mapping between macOS and Windows in Pro Tools:
//   macOS Command (⌘) -> Windows Ctrl
//   macOS Option  (⌥) -> Windows Alt
//   macOS Control (⌃) -> Windows Start (Win)
//   macOS Shift   (⇧) -> Windows Shift
// Plus explicit `win` overrides for shortcuts that differ on Windows
// (e.g., Go to End = Ctrl+Enter, Previous Transient = Ctrl+Tab, Mix/Edit = Ctrl+=, etc.).
const RAW_COMMANDS = [
  // ========================
  // 1. Transporte y Grabación
  // ========================
  { id: 'play_pause', name: 'Play / Stop', category: 'Transporte y Grabación', key: 'space', modifiers: [] },
  { id: 'play_half_speed', name: 'Reproducir a mitad de velocidad', category: 'Transporte y Grabación', key: 'space', modifiers: ['shift'] },
  { id: 'record', name: 'Grabar (F12)', category: 'Transporte y Grabación', key: 'f12', modifiers: [] },
  { id: 'record_num3', name: 'Grabar (Num 3)', category: 'Transporte y Grabación', key: 'num_pad_3', modifiers: [] },
  { id: 'record_half_speed', name: 'Grabar a mitad de velocidad', category: 'Transporte y Grabación', key: 'f12', modifiers: ['shift'] },
  { id: 'abort_record', name: 'Abortar y borrar grabación', category: 'Transporte y Grabación', key: '.', modifiers: ['command'] },
  { id: 'quickpunch', name: 'Activar / Desactivar QuickPunch', category: 'Transporte y Grabación', key: 'p', modifiers: ['command', 'shift'] },
  { id: 'loop', name: 'Loop Playback', category: 'Transporte y Grabación', key: 'l', modifiers: ['command', 'shift'] },
  { id: 'loop_num4', name: 'Loop Playback (Num 4)', category: 'Transporte y Grabación', key: 'num_pad_4', modifiers: [] },
  { id: 'loop_record', name: 'Loop Record', category: 'Transporte y Grabación', key: 'l', modifiers: ['option'] },
  { id: 'return_zero', name: 'Volver al inicio (0:00)', category: 'Transporte y Grabación', key: 'return', modifiers: [] },
  {
    id: 'go_session_end',
    name: 'Ir al final de la sesión',
    category: 'Transporte y Grabación',
    key: 'return',
    modifiers: ['option'],
    win: { key: 'return', modifiers: ['ctrl'] }
  },
  { id: 'rewind', name: 'Rebobinar (Num 1)', category: 'Transporte y Grabación', key: 'num_pad_1', modifiers: [] },
  { id: 'fast_forward', name: 'Avance rápido (Num 2)', category: 'Transporte y Grabación', key: 'num_pad_2', modifiers: [] },
  { id: 'pre_post_roll', name: 'Activar Pre / Post-Roll', category: 'Transporte y Grabación', key: 'k', modifiers: ['command'] },
  { id: 'metronome_click', name: 'Activar / Desactivar Click (Num 7)', category: 'Transporte y Grabación', key: 'num_pad_7', modifiers: [] },
  { id: 'count_off', name: 'Activar Cuenta Atrás / Count Off (Num 8)', category: 'Transporte y Grabación', key: 'num_pad_8', modifiers: [] },
  { id: 'midi_merge', name: 'MIDI Merge (Num 9)', category: 'Transporte y Grabación', key: 'num_pad_9', modifiers: [] },
  { id: 'conductor_mode', name: 'Modo Conductor / Tempo (Num 5)', category: 'Transporte y Grabación', key: 'num_pad_5', modifiers: [] },
  { id: 'dynamic_transport', name: 'Dynamic Transport', category: 'Transporte y Grabación', key: 'p', modifiers: ['command', 'control'] },
  { id: 'insertion_follows_playback', name: 'Insertion Follows Playback', category: 'Transporte y Grabación', key: 'n', modifiers: [] },
  { id: 'center_playhead', name: 'Centrar vista en cursor', category: 'Transporte y Grabación', key: 'q', modifiers: [] },
  { id: 'audition_pre_roll', name: 'Audicionar Pre-Roll', category: 'Transporte y Grabación', key: 'left', modifiers: ['option'] },
  { id: 'audition_post_roll', name: 'Audicionar Post-Roll', category: 'Transporte y Grabación', key: 'right', modifiers: ['option'] },

  // ========================
  // 2. Edición de Clips y Fades
  // ========================
  { id: 'separate_clip', name: 'Separar clip en cursor', category: 'Edición de Clips y Fades', key: 'e', modifiers: ['command'] },
  { id: 'separate_grid', name: 'Separar en rejilla', category: 'Edición de Clips y Fades', key: 'e', modifiers: ['command', 'option'] },
  { id: 'heal_separation', name: 'Sanar separación / Heal', category: 'Edición de Clips y Fades', key: 'h', modifiers: ['command'] },
  { id: 'consolidate', name: 'Consolidar clip', category: 'Edición de Clips y Fades', key: '3', modifiers: ['option', 'shift'] },
  { id: 'create_fades', name: 'Ventana Crear Fades', category: 'Edición de Clips y Fades', key: 'f', modifiers: ['command'] },
  { id: 'smart_fade', name: 'Crossfade / Fade rápido', category: 'Edición de Clips y Fades', key: 'f', modifiers: [] },
  { id: 'fade_to_start', name: 'Fade hasta inicio de clip', category: 'Edición de Clips y Fades', key: 'd', modifiers: [] },
  { id: 'fade_to_end', name: 'Fade hasta fin de clip', category: 'Edición de Clips y Fades', key: 'g', modifiers: [] },
  { id: 'trim_to_selection', name: 'Recortar clip a selección', category: 'Edición de Clips y Fades', key: 't', modifiers: ['command'] },
  { id: 'trim_start_to_cursor', name: 'Recortar inicio hasta cursor', category: 'Edición de Clips y Fades', key: 'a', modifiers: [] },
  { id: 'trim_end_to_cursor', name: 'Recortar fin desde cursor', category: 'Edición de Clips y Fades', key: 's', modifiers: [] },
  { id: 'mute_clip', name: 'Mutear / Desmutear clip', category: 'Edición de Clips y Fades', key: 'm', modifiers: ['command'] },
  { id: 'lock_clip', name: 'Bloquear / Desbloquear clip', category: 'Edición de Clips y Fades', key: 'l', modifiers: ['command'] },
  { id: 'strip_silence', name: 'Strip Silence', category: 'Edición de Clips y Fades', key: 'u', modifiers: ['command'] },
  { id: 'duplicate', name: 'Duplicar selección', category: 'Edición de Clips y Fades', key: 'd', modifiers: ['command'] },
  { id: 'repeat_selection', name: 'Repetir selección', category: 'Edición de Clips y Fades', key: 'r', modifiers: ['option'] },
  { id: 'capture_clip', name: 'Capturar clip en lista', category: 'Edición de Clips y Fades', key: 'r', modifiers: ['command'] },
  { id: 'sync_point', name: 'Identificar Sync Point', category: 'Edición de Clips y Fades', key: ',', modifiers: ['command'] },
  { id: 'undo', name: 'Deshacer', category: 'Edición de Clips y Fades', key: 'z', modifiers: ['command'] },
  { id: 'redo', name: 'Rehacer', category: 'Edición de Clips y Fades', key: 'z', modifiers: ['command', 'shift'] },
  { id: 'cut', name: 'Cortar', category: 'Edición de Clips y Fades', key: 'x', modifiers: ['command'] },
  { id: 'copy', name: 'Copiar', category: 'Edición de Clips y Fades', key: 'c', modifiers: ['command'] },
  { id: 'paste', name: 'Pegar', category: 'Edición de Clips y Fades', key: 'v', modifiers: ['command'] },
  { id: 'paste_repeat', name: 'Pegar y repetir para llenar selección', category: 'Edición de Clips y Fades', key: 'v', modifiers: ['option', 'command'] },
  { id: 'clear_selection', name: 'Borrar selección', category: 'Edición de Clips y Fades', key: 'backspace', modifiers: [] },
  { id: 'select_all', name: 'Seleccionar todo', category: 'Edición de Clips y Fades', key: 'a', modifiers: ['command'] },
  { id: 'nudge_left', name: 'Desplazar / Nudge izquierda', category: 'Edición de Clips y Fades', key: ',', modifiers: [] },
  { id: 'nudge_right', name: 'Desplazar / Nudge derecha', category: 'Edición de Clips y Fades', key: '.', modifiers: [] },
  { id: 'nudge_left_big', name: 'Nudge izquierda grande', category: 'Edición de Clips y Fades', key: 'm', modifiers: [] },
  { id: 'nudge_right_big', name: 'Nudge derecha grande', category: 'Edición de Clips y Fades', key: '/', modifiers: [] },
  { id: 'clip_gain_line', name: 'Mostrar / Ocultar línea Clip Gain', category: 'Edición de Clips y Fades', key: '-', modifiers: ['control', 'shift'] },
  { id: 'clip_gain_info', name: 'Mostrar / Ocultar icono Clip Gain', category: 'Edición de Clips y Fades', key: '=', modifiers: ['control', 'shift'] },
  { id: 'clip_gain_up', name: 'Subir Clip Gain', category: 'Edición de Clips y Fades', key: 'up', modifiers: ['control', 'shift'] },
  { id: 'clip_gain_down', name: 'Bajar Clip Gain', category: 'Edición de Clips y Fades', key: 'down', modifiers: ['control', 'shift'] },
  { id: 'clip_gain_bypass', name: 'Bypass Clip Gain', category: 'Edición de Clips y Fades', key: 'b', modifiers: ['control', 'shift'] },
  { id: 'clip_gain_render', name: 'Renderizar Clip Gain', category: 'Edición de Clips y Fades', key: 'b', modifiers: ['control', 'shift', 'option'] },
  { id: 'clip_group_create', name: 'Agrupar clips', category: 'Edición de Clips y Fades', key: 'g', modifiers: ['command', 'option'] },
  { id: 'clip_group_ungroup', name: 'Desagrupar clips', category: 'Edición de Clips y Fades', key: 'u', modifiers: ['command', 'option'] },
  { id: 'clip_group_regroup', name: 'Reagrupar clips', category: 'Edición de Clips y Fades', key: 'r', modifiers: ['command', 'option'] },

  // ========================
  // 3. Herramientas y Modos
  // ========================
  { id: 'mode_shuffle', name: 'Modo Shuffle', category: 'Herramientas y Modos', key: 'f1', modifiers: [] },
  { id: 'mode_slip', name: 'Modo Slip', category: 'Herramientas y Modos', key: 'f2', modifiers: [] },
  { id: 'mode_spot', name: 'Modo Spot', category: 'Herramientas y Modos', key: 'f3', modifiers: [] },
  { id: 'mode_grid', name: 'Modo Grid', category: 'Herramientas y Modos', key: 'f4', modifiers: [] },
  { id: 'tool_zoomer', name: 'Herramienta Zoomer', category: 'Herramientas y Modos', key: 'f5', modifiers: [] },
  { id: 'tool_trim', name: 'Herramienta Trim', category: 'Herramientas y Modos', key: 'f6', modifiers: [] },
  { id: 'tool_selector', name: 'Herramienta Selector', category: 'Herramientas y Modos', key: 'f7', modifiers: [] },
  { id: 'tool_grabber', name: 'Herramienta Grabber', category: 'Herramientas y Modos', key: 'f8', modifiers: [] },
  { id: 'tool_scrubber', name: 'Herramienta Scrubber', category: 'Herramientas y Modos', key: 'f9', modifiers: [] },
  { id: 'tool_pencil', name: 'Herramienta Pencil', category: 'Herramientas y Modos', key: 'f10', modifiers: [] },
  { id: 'cycle_tools', name: 'Ciclar herramientas', category: 'Herramientas y Modos', key: 'escape', modifiers: [] },
  { id: 'tab_to_transients', name: 'Alternar Tab to Transients', category: 'Herramientas y Modos', key: 'tab', modifiers: ['command', 'option'] },
  { id: 'link_timeline_edit', name: 'Link Timeline & Edit Selection', category: 'Herramientas y Modos', key: '/', modifiers: ['shift'] },
  { id: 'link_track_edit', name: 'Link Track & Edit Selection', category: 'Herramientas y Modos', key: 't', modifiers: ['shift'] },
  { id: 'keyboard_focus', name: 'Alternar Keyboard Focus (a..z)', category: 'Herramientas y Modos', key: '1', modifiers: ['command', 'option'] },

  // ========================
  // 4. Pistas, Mezcla y Playlists
  // ========================
  { id: 'new_track', name: 'Nueva pista', category: 'Pistas, Mezcla y Playlists', key: 'n', modifiers: ['command', 'shift'] },
  { id: 'duplicate_track', name: 'Duplicar pista', category: 'Pistas, Mezcla y Playlists', key: 'd', modifiers: ['option', 'shift'] },
  { id: 'track_mute', name: 'Mutear pista seleccionada', category: 'Pistas, Mezcla y Playlists', key: 'm', modifiers: ['shift'] },
  { id: 'track_solo', name: 'Solo pista seleccionada', category: 'Pistas, Mezcla y Playlists', key: 's', modifiers: ['shift'] },
  { id: 'track_rec_arm', name: 'Armar grabación pista', category: 'Pistas, Mezcla y Playlists', key: 'r', modifiers: ['shift'] },
  { id: 'track_input_mon', name: 'Input Monitor pista', category: 'Pistas, Mezcla y Playlists', key: 'i', modifiers: ['shift'] },
  { id: 'new_group', name: 'Crear grupo de pistas', category: 'Pistas, Mezcla y Playlists', key: 'g', modifiers: ['command'] },
  { id: 'suspend_groups', name: 'Suspender todos los grupos', category: 'Pistas, Mezcla y Playlists', key: 'g', modifiers: ['command', 'shift'] },
  { id: 'track_height_up', name: 'Subir altura de pista', category: 'Pistas, Mezcla y Playlists', key: 'up', modifiers: ['control'] },
  { id: 'track_height_down', name: 'Bajar altura de pista', category: 'Pistas, Mezcla y Playlists', key: 'down', modifiers: ['control'] },
  { id: 'all_tracks_height_up', name: 'Subir altura todas las pistas', category: 'Pistas, Mezcla y Playlists', key: 'up', modifiers: ['control', 'option'] },
  { id: 'all_tracks_height_down', name: 'Bajar altura todas las pistas', category: 'Pistas, Mezcla y Playlists', key: 'down', modifiers: ['control', 'option'] },
  { id: 'fit_tracks_window', name: 'Ajustar pistas a la ventana', category: 'Pistas, Mezcla y Playlists', key: 'up', modifiers: ['control', 'option', 'command'] },
  { id: 'playlist_new', name: 'Nueva Playlist en pista', category: 'Pistas, Mezcla y Playlists', key: '\\', modifiers: ['control'] },
  { id: 'playlist_duplicate', name: 'Duplicar Playlist en pista', category: 'Pistas, Mezcla y Playlists', key: '\\', modifiers: ['control', 'command'] },
  { id: 'playlist_new_all', name: 'Nueva Playlist en TODAS las pistas', category: 'Pistas, Mezcla y Playlists', key: '\\', modifiers: ['control', 'option'] },
  { id: 'playlist_dup_all', name: 'Duplicar Playlist en TODAS las pistas', category: 'Pistas, Mezcla y Playlists', key: '\\', modifiers: ['control', 'option', 'command'] },
  { id: 'track_view_toggle', name: 'Alternar vista Waveform / Volume', category: 'Pistas, Mezcla y Playlists', key: '-', modifiers: [] },
  { id: 'track_view_prev', name: 'Vista anterior de pista', category: 'Pistas, Mezcla y Playlists', key: 'left', modifiers: ['control', 'command'] },
  { id: 'track_view_next', name: 'Vista siguiente de pista', category: 'Pistas, Mezcla y Playlists', key: 'right', modifiers: ['control', 'command'] },
  { id: 'all_tracks_view_toggle', name: 'Alternar vista en TODAS las pistas', category: 'Pistas, Mezcla y Playlists', key: '-', modifiers: ['option'] },
  { id: 'automation_suspend', name: 'Suspender automatización', category: 'Pistas, Mezcla y Playlists', key: '4', modifiers: ['command', 'option'] },

  // ========================
  // 5. Zoom y Navegación
  // ========================
  { id: 'zoom_in', name: 'Zoom horizontal +', category: 'Zoom y Navegación', key: ']', modifiers: ['command'] },
  { id: 'zoom_out', name: 'Zoom horizontal −', category: 'Zoom y Navegación', key: '[', modifiers: ['command'] },
  { id: 'zoom_in_quick', name: 'Zoom rápido +', category: 'Zoom y Navegación', key: 't', modifiers: [] },
  { id: 'zoom_out_quick', name: 'Zoom rápido −', category: 'Zoom y Navegación', key: 'r', modifiers: [] },
  { id: 'zoom_toggle', name: 'Zoom Toggle / Encuadrar selección', category: 'Zoom y Navegación', key: 'e', modifiers: [] },
  { id: 'zoom_fit_all', name: 'Encuadrar toda la sesión', category: 'Zoom y Navegación', key: 'a', modifiers: ['option'] },
  { id: 'zoom_audio_in', name: 'Zoom vertical forma de onda +', category: 'Zoom y Navegación', key: ']', modifiers: ['command', 'option'] },
  { id: 'zoom_audio_out', name: 'Zoom vertical forma de onda −', category: 'Zoom y Navegación', key: '[', modifiers: ['command', 'option'] },
  { id: 'zoom_audio_reset', name: 'Reset Zoom forma de onda', category: 'Zoom y Navegación', key: '[', modifiers: ['command', 'option', 'control'] },
  { id: 'zoom_preset_1', name: 'Zoom Preset 1', category: 'Zoom y Navegación', key: '1', modifiers: [] },
  { id: 'zoom_preset_2', name: 'Zoom Preset 2', category: 'Zoom y Navegación', key: '2', modifiers: [] },
  { id: 'zoom_preset_3', name: 'Zoom Preset 3', category: 'Zoom y Navegación', key: '3', modifiers: [] },
  { id: 'zoom_preset_4', name: 'Zoom Preset 4', category: 'Zoom y Navegación', key: '4', modifiers: [] },
  { id: 'zoom_preset_5', name: 'Zoom Preset 5', category: 'Zoom y Navegación', key: '5', modifiers: [] },
  { id: 'scroll_sel_start', name: 'Ver inicio de selección', category: 'Zoom y Navegación', key: 'left', modifiers: [] },
  { id: 'scroll_sel_end', name: 'Ver fin de selección', category: 'Zoom y Navegación', key: 'right', modifiers: [] },
  { id: 'next_transient', name: 'Ir al siguiente transiente / clip', category: 'Zoom y Navegación', key: 'tab', modifiers: [] },
  {
    id: 'prev_transient',
    name: 'Ir al transiente / clip anterior',
    category: 'Zoom y Navegación',
    key: 'tab',
    modifiers: ['option'],
    win: { key: 'tab', modifiers: ['ctrl'] }
  },
  { id: 'extend_next_transient', name: 'Extender selección al sig. transiente', category: 'Zoom y Navegación', key: 'tab', modifiers: ['shift'] },
  {
    id: 'extend_prev_transient',
    name: 'Extender selección al ant. transiente',
    category: 'Zoom y Navegación',
    key: 'tab',
    modifiers: ['option', 'shift'],
    win: { key: 'tab', modifiers: ['ctrl', 'shift'] }
  },
  { id: 'move_sel_up', name: 'Subir selección a pista superior', category: 'Zoom y Navegación', key: 'p', modifiers: [] },
  { id: 'move_sel_down', name: 'Bajar selección a pista inferior', category: 'Zoom y Navegación', key: ';', modifiers: [] },
  { id: 'extend_sel_up', name: 'Extender selección arriba', category: 'Zoom y Navegación', key: 'p', modifiers: ['shift'] },
  { id: 'extend_sel_down', name: 'Extender selección abajo', category: 'Zoom y Navegación', key: ';', modifiers: ['shift'] },
  { id: 'extend_to_start', name: 'Seleccionar hasta inicio sesión', category: 'Zoom y Navegación', key: 'return', modifiers: ['shift'] },
  {
    id: 'extend_to_end',
    name: 'Seleccionar hasta fin sesión',
    category: 'Zoom y Navegación',
    key: 'return',
    modifiers: ['option', 'shift'],
    win: { key: 'return', modifiers: ['ctrl', 'shift'] }
  },

  // ========================
  // 6. Marcadores y Memory Locations
  // ========================
  { id: 'new_marker', name: 'Nuevo Marcador / Memory Location', category: 'Marcadores y Memory Locations', key: 'num_pad_enter', modifiers: [] },
  { id: 'win_memory_locations', name: 'Ventana Memory Locations', category: 'Marcadores y Memory Locations', key: 'num_pad_5', modifiers: ['command'] },
  { id: 'mem_loc_1', name: 'Ir a Memory Location 1', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_1', 'num_pad_decimal'], shortcutLabel: 'Num .1.' },
  { id: 'mem_loc_2', name: 'Ir a Memory Location 2', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_2', 'num_pad_decimal'], shortcutLabel: 'Num .2.' },
  { id: 'mem_loc_3', name: 'Ir a Memory Location 3', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_3', 'num_pad_decimal'], shortcutLabel: 'Num .3.' },
  { id: 'mem_loc_4', name: 'Ir a Memory Location 4', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_4', 'num_pad_decimal'], shortcutLabel: 'Num .4.' },
  { id: 'mem_loc_5', name: 'Ir a Memory Location 5', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_5', 'num_pad_decimal'], shortcutLabel: 'Num .5.' },
  { id: 'mem_loc_6', name: 'Ir a Memory Location 6', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_6', 'num_pad_decimal'], shortcutLabel: 'Num .6.' },
  { id: 'mem_loc_7', name: 'Ir a Memory Location 7', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_7', 'num_pad_decimal'], shortcutLabel: 'Num .7.' },
  { id: 'mem_loc_8', name: 'Ir a Memory Location 8', category: 'Marcadores y Memory Locations', sequence: ['num_pad_decimal', 'num_pad_8', 'num_pad_decimal'], shortcutLabel: 'Num .8.' },

  // ========================
  // 7. Ventanas y Vistas
  // ========================
  {
    id: 'mix_edit',
    name: 'Alternar ventana Mix / Edit',
    category: 'Ventanas y Vistas',
    key: 'num_pad_equal',
    modifiers: ['command'],
    win: { key: '=', modifiers: ['ctrl'] }
  },
  { id: 'win_transport', name: 'Ventana Transport', category: 'Ventanas y Vistas', key: 'num_pad_1', modifiers: ['command'] },
  { id: 'win_session_setup', name: 'Ventana Session Setup', category: 'Ventanas y Vistas', key: 'num_pad_2', modifiers: ['command'] },
  { id: 'win_big_counter', name: 'Ventana Big Counter', category: 'Ventanas y Vistas', key: 'num_pad_3', modifiers: ['command'] },
  { id: 'win_automation', name: 'Ventana Automation', category: 'Ventanas y Vistas', key: 'num_pad_4', modifiers: ['command'] },
  { id: 'win_video', name: 'Ventana Video', category: 'Ventanas y Vistas', key: 'num_pad_9', modifiers: ['command'] },
  { id: 'win_midi_editor', name: 'Ventana MIDI Editor', category: 'Ventanas y Vistas', key: '=', modifiers: ['control'] },
  { id: 'win_score_editor', name: 'Ventana Score Editor', category: 'Ventanas y Vistas', key: '=', modifiers: ['control', 'option'] },
  { id: 'win_workspace', name: 'Ventana Workspace', category: 'Ventanas y Vistas', key: ';', modifiers: ['option'] },
  { id: 'win_task_manager', name: 'Ventana Task Manager', category: 'Ventanas y Vistas', key: "'", modifiers: ['option'] },
  { id: 'win_system_usage', name: 'Ventana System Usage', category: 'Ventanas y Vistas', key: 'u', modifiers: ['option'] },
  { id: 'close_floating', name: 'Cerrar ventanas flotantes / plugins', category: 'Ventanas y Vistas', key: 'w', modifiers: ['command', 'option'] },
  { id: 'toggle_tracks_list', name: 'Mostrar / Ocultar lista de Pistas', category: 'Ventanas y Vistas', key: 't', modifiers: ['command', 'option', 'shift'] },
  { id: 'toggle_clips_list', name: 'Mostrar / Ocultar lista de Clips', category: 'Ventanas y Vistas', key: 'c', modifiers: ['command', 'option', 'shift'] },

  // ========================
  // 8. Sesión, Bounce, Importar y MIDI
  // ========================
  { id: 'save', name: 'Guardar sesión', category: 'Sesión, Bounce y MIDI', key: 's', modifiers: ['command'] },
  { id: 'bounce_mix', name: 'Bounce Mix', category: 'Sesión, Bounce y MIDI', key: 'b', modifiers: ['command', 'option'] },
  { id: 'export_clips', name: 'Exportar clips como archivos', category: 'Sesión, Bounce y MIDI', key: 'k', modifiers: ['command', 'shift'] },
  { id: 'import_audio', name: 'Importar Audio', category: 'Sesión, Bounce y MIDI', key: 'i', modifiers: ['command', 'shift'] },
  { id: 'import_session_data', name: 'Importar Datos de Sesión', category: 'Sesión, Bounce y MIDI', key: 'i', modifiers: ['option', 'shift'] },
  { id: 'import_midi', name: 'Importar MIDI', category: 'Sesión, Bounce y MIDI', key: 'i', modifiers: ['command', 'option'] },
  { id: 'identify_beat', name: 'Identificar Beat', category: 'Sesión, Bounce y MIDI', key: 'i', modifiers: ['command'] },
  { id: 'beat_detective', name: 'Beat Detective', category: 'Sesión, Bounce y MIDI', key: 'num_pad_8', modifiers: ['command'] },
  { id: 'elastic_properties', name: 'Elastic Properties', category: 'Sesión, Bounce y MIDI', key: 'num_pad_5', modifiers: ['option'] },
  { id: 'midi_quantize', name: 'Event Operations: Quantize', category: 'Sesión, Bounce y MIDI', key: '0', modifiers: ['option'] },
  { id: 'midi_transpose', name: 'Event Operations: Transpose', category: 'Sesión, Bounce y MIDI', key: 't', modifiers: ['option'] },
  { id: 'midi_velocity', name: 'Event Operations: Velocity', category: 'Sesión, Bounce y MIDI', key: 'v', modifiers: ['option'] },
  { id: 'close_session', name: 'Cerrar sesión', category: 'Sesión, Bounce y MIDI', key: 'w', modifiers: ['command', 'shift'] },
  { id: 'open_session', name: 'Abrir sesión', category: 'Sesión, Bounce y MIDI', key: 'o', modifiers: ['command'] },
  { id: 'new_session', name: 'Nueva sesión', category: 'Sesión, Bounce y MIDI', key: 'n', modifiers: ['command'] }
];

// Official Avid Pro Tools macOS -> Windows modifier translation
function mapMacModsToWinProTools(modifiers = []) {
  return modifiers.map((raw) => {
    const m = String(raw).toLowerCase();
    if (m === 'command' || m === 'cmd') return 'ctrl';
    if (m === 'option' || m === 'alt') return 'alt';
    if (m === 'control' || m === 'ctrl') return 'win';
    if (m === 'shift') return 'shift';
    return m;
  });
}

function buildCommandMap(platform = process.platform) {
  const isWin = platform === 'win32';
  const map = new Map();
  for (const c of RAW_COMMANDS) {
    const key = isWin ? (c.win?.key ?? c.key) : c.key;
    const modifiers = isWin
      ? (c.win?.modifiers ?? mapMacModsToWinProTools(c.modifiers || []))
      : (c.modifiers || []);
    const sequence = isWin ? (c.win?.sequence ?? c.sequence) : c.sequence;
    const shortcutLabel = isWin ? (c.win?.shortcutLabel ?? c.shortcutLabel) : c.shortcutLabel;

    map.set(c.id, {
      id: c.id,
      name: c.name,
      category: c.category,
      ...(key ? { key } : {}),
      ...(modifiers ? { modifiers } : {}),
      ...(sequence ? { sequence } : {}),
      shortcut: shortcutLabel || formatShortcutLabel(key, modifiers, platform)
    });
  }
  return map;
}

const DEFAULT_COMMAND_MAP = buildCommandMap(process.platform);

export function getProToolsCommand(id, platform = process.platform) {
  if (platform === process.platform) {
    return DEFAULT_COMMAND_MAP.get(id) || null;
  }
  return buildCommandMap(platform).get(id) || null;
}

export function listProToolsCommands(platform = process.platform) {
  if (platform === process.platform) {
    return Array.from(DEFAULT_COMMAND_MAP.values());
  }
  return Array.from(buildCommandMap(platform).values());
}
