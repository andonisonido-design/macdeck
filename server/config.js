import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const CONFIG_PATH = path.join(DATA_DIR, 'config.json');

export function generateToken() {
  return crypto.randomBytes(6).toString('hex');
}

export function createDefaultConfig(existingToken = null) {
  return {
    version: 1,
    server: {
      port: 8877,
      token: existingToken || generateToken(),
      requireToken: true
    },
    obs: {
      enabled: false,
      host: '127.0.0.1',
      port: 4455,
      password: ''
    },
    midi: {
      enabled: true,
      activePageId: 'protools',
      devices: {},
      controls: []
    },
    appearance: {
      haptics: true,
      keepAwake: true,
      showLabels: true,
      theme: 'oled'
    },
    pages: [
      {
        id: 'main',
        name: 'Principal',
        icon: 'home',
        cols: 4,
        rows: 3,
        buttons: [
          {
            id: 'btn-cpu',
            slot: 0,
            label: 'CPU',
            icon: 'cpu',
            color: '#0ea5e9',
            widget: 'cpu',
            action: { type: 'open', subtype: 'app', target: 'Activity Monitor' }
          },
          {
            id: 'btn-ram',
            slot: 1,
            label: 'RAM',
            icon: 'memory',
            color: '#8b5cf6',
            widget: 'ram',
            action: { type: 'open', subtype: 'app', target: 'Activity Monitor' }
          },
          {
            id: 'btn-battery',
            slot: 2,
            label: 'Batería',
            icon: 'battery',
            color: '#10b981',
            widget: 'battery',
            action: { type: 'system', command: 'toggle_dark_mode' }
          },
          {
            id: 'btn-vol-live',
            slot: 3,
            label: 'Volumen',
            icon: 'volume',
            color: '#f59e0b',
            widget: 'volume',
            action: { type: 'media', command: 'volume_mute' }
          },
          {
            id: 'btn-vol-down',
            slot: 4,
            label: 'Vol -',
            icon: 'volume-down',
            color: '#334155',
            action: { type: 'media', command: 'volume_down', step: 10 }
          },
          {
            id: 'btn-play',
            slot: 5,
            label: 'Play / Pausa',
            icon: 'play-pause',
            color: '#22c55e',
            action: { type: 'media', command: 'play_pause' }
          },
          {
            id: 'btn-vol-up',
            slot: 6,
            label: 'Vol +',
            icon: 'volume-up',
            color: '#334155',
            action: { type: 'media', command: 'volume_up', step: 10 }
          },
          {
            id: 'btn-next',
            slot: 7,
            label: 'Siguiente',
            icon: 'skip-forward',
            color: '#3b82f6',
            action: { type: 'media', command: 'next' }
          },
          {
            id: 'btn-shot',
            slot: 8,
            label: 'Captura',
            icon: 'camera',
            color: '#ec4899',
            action: { type: 'hotkey', modifiers: ['command', 'shift'], key: '4' }
          },
          {
            id: 'btn-browser',
            slot: 9,
            label: 'Safari',
            icon: 'globe',
            color: '#0284c7',
            action: { type: 'open', subtype: 'app', target: 'Safari' }
          },
          {
            id: 'btn-terminal',
            slot: 10,
            label: 'Terminal',
            icon: 'terminal',
            color: '#1e293b',
            action: { type: 'open', subtype: 'app', target: 'Terminal' }
          },
          {
            id: 'btn-lock',
            slot: 11,
            label: 'Bloquear',
            icon: 'lock',
            color: '#ef4444',
            action: { type: 'system', command: 'lock_screen' }
          }
        ]
      },
      {
        id: 'media',
        name: 'Multimedia',
        icon: 'music',
        cols: 4,
        rows: 3,
        buttons: [
          {
            id: 'btn-now-playing',
            slot: 0,
            label: 'Sonando',
            icon: 'music',
            color: '#1db954',
            widget: 'now_playing',
            action: { type: 'media', command: 'play_pause' }
          },
          {
            id: 'btn-m-prev',
            slot: 1,
            label: 'Anterior',
            icon: 'skip-back',
            color: '#334155',
            action: { type: 'media', command: 'prev' }
          },
          {
            id: 'btn-m-play',
            slot: 2,
            label: 'Play / Pausa',
            icon: 'play-pause',
            color: '#22c55e',
            action: { type: 'media', command: 'play_pause' }
          },
          {
            id: 'btn-m-next',
            slot: 3,
            label: 'Siguiente',
            icon: 'skip-forward',
            color: '#334155',
            action: { type: 'media', command: 'next' }
          },
          {
            id: 'btn-m-mute',
            slot: 4,
            label: 'Silenciar',
            icon: 'volume-mute',
            color: '#ef4444',
            widget: 'volume',
            action: { type: 'media', command: 'volume_mute' }
          },
          {
            id: 'btn-m-vdown',
            slot: 5,
            label: 'Bajar Vol',
            icon: 'volume-down',
            color: '#475569',
            action: { type: 'media', command: 'volume_down', step: 10 }
          },
          {
            id: 'btn-m-vup',
            slot: 6,
            label: 'Subir Vol',
            icon: 'volume-up',
            color: '#475569',
            action: { type: 'media', command: 'volume_up', step: 10 }
          },
          {
            id: 'btn-m-v50',
            slot: 7,
            label: 'Vol 50%',
            icon: 'sliders',
            color: '#f59e0b',
            action: { type: 'media', command: 'volume_set', value: 50 }
          },
          {
            id: 'btn-app-spotify',
            slot: 8,
            label: 'Spotify',
            icon: 'disc',
            color: '#16a34a',
            action: { type: 'open', subtype: 'app', target: 'Spotify' }
          },
          {
            id: 'btn-app-music',
            slot: 9,
            label: 'Música',
            icon: 'headphones',
            color: '#e11d48',
            action: { type: 'open', subtype: 'app', target: 'Music' }
          },
          {
            id: 'btn-url-yt',
            slot: 10,
            label: 'YouTube',
            icon: 'video',
            color: '#dc2626',
            action: { type: 'open', subtype: 'url', target: 'https://www.youtube.com' }
          },
          {
            id: 'btn-clock',
            slot: 11,
            label: 'Reloj',
            icon: 'clock',
            color: '#6366f1',
            widget: 'clock',
            action: { type: 'navigate', pageId: 'main' }
          }
        ]
      },
      {
        id: 'macros',
        name: 'Atajos y Macros',
        icon: 'zap',
        cols: 4,
        rows: 3,
        buttons: [
          {
            id: 'btn-copy',
            slot: 0,
            label: 'Copiar',
            icon: 'copy',
            color: '#2563eb',
            action: { type: 'hotkey', modifiers: ['command'], key: 'c' }
          },
          {
            id: 'btn-paste',
            slot: 1,
            label: 'Pegar',
            icon: 'clipboard',
            color: '#0891b2',
            action: { type: 'hotkey', modifiers: ['command'], key: 'v' }
          },
          {
            id: 'btn-undo',
            slot: 2,
            label: 'Deshacer',
            icon: 'undo',
            color: '#7c3aed',
            action: { type: 'hotkey', modifiers: ['command'], key: 'z' }
          },
          {
            id: 'btn-spotlight',
            slot: 3,
            label: 'Spotlight',
            icon: 'search',
            color: '#0ea5e9',
            action: { type: 'hotkey', modifiers: ['command'], key: 'space' }
          },
          {
            id: 'btn-mission',
            slot: 4,
            label: 'Ventanas',
            icon: 'grid',
            color: '#4f46e5',
            action: { type: 'system', command: 'mission_control' }
          },
          {
            id: 'btn-darkmode',
            slot: 5,
            label: 'Modo Oscuro',
            icon: 'moon',
            color: '#334155',
            action: { type: 'system', command: 'toggle_dark_mode' }
          },
          {
            id: 'btn-downloads',
            slot: 6,
            label: 'Descargas',
            icon: 'folder',
            color: '#d97706',
            action: { type: 'open', subtype: 'folder', target: '~/Downloads' }
          },
          {
            id: 'btn-desktop',
            slot: 7,
            label: 'Escritorio',
            icon: 'monitor',
            color: '#059669',
            action: { type: 'open', subtype: 'folder', target: '~/Desktop' }
          },
          {
            id: 'btn-quicktext',
            slot: 8,
            label: 'Texto Rápido',
            icon: 'type',
            color: '#db2777',
            action: { type: 'text', text: '¡Hola! Enviado desde MacDeck 🚀', pressEnter: false }
          },
          {
            id: 'btn-shell-ip',
            slot: 9,
            label: 'Notificar IP',
            icon: 'terminal',
            color: '#0f766e',
            action: {
              type: 'shell',
              command: 'IP=$(ipconfig getifaddr en0 || echo "Sin Wi-Fi"); osascript -e "display notification \\"IP local: $IP\\" with title \\"MacDeck\\""'
            }
          },
          {
            id: 'btn-applescript',
            slot: 10,
            label: 'Aviso Mac',
            icon: 'bell',
            color: '#9333ea',
            action: {
              type: 'applescript',
              script: 'display notification "¡Botón de AppleScript funcionando!" with title "MacDeck" sound name "Glass"'
            }
          },
          {
            id: 'btn-macro-work',
            slot: 11,
            label: 'Modo Trabajo',
            icon: 'zap',
            color: '#ea580c',
            action: {
              type: 'macro',
              steps: [
                { type: 'media', command: 'volume_set', value: 35, delayMs: 200 },
                { type: 'open', subtype: 'app', target: 'Terminal', delayMs: 300 },
                { type: 'applescript', script: 'display notification "Modo Trabajo activado" with title "MacDeck"' }
              ]
            }
          }
        ]
      },
      {
        id: 'obs',
        name: 'OBS & Stream',
        icon: 'video',
        cols: 4,
        rows: 3,
        buttons: [
          {
            id: 'btn-obs-status',
            slot: 0,
            label: 'OBS Studio',
            icon: 'radio',
            color: '#334155',
            widget: 'obs_status',
            action: { type: 'open', subtype: 'app', target: 'OBS' }
          },
          {
            id: 'btn-obs-stream',
            slot: 1,
            label: 'Directo',
            icon: 'broadcast',
            color: '#dc2626',
            widget: 'obs_stream',
            action: { type: 'obs', command: 'toggle_stream' }
          },
          {
            id: 'btn-obs-record',
            slot: 2,
            label: 'Grabar',
            icon: 'circle-dot',
            color: '#e11d48',
            widget: 'obs_record',
            action: { type: 'obs', command: 'toggle_record' }
          },
          {
            id: 'btn-obs-replay',
            slot: 3,
            label: 'Guardar Clip',
            icon: 'bookmark',
            color: '#7c3aed',
            action: { type: 'obs', command: 'save_replay' }
          },
          {
            id: 'btn-obs-scene1',
            slot: 4,
            label: 'Escena 1',
            icon: 'layers',
            color: '#2563eb',
            widget: 'obs_scene',
            action: { type: 'obs', command: 'switch_scene', sceneName: 'Principal' }
          },
          {
            id: 'btn-obs-scene2',
            slot: 5,
            label: 'Pantalla',
            icon: 'monitor',
            color: '#0284c7',
            widget: 'obs_scene',
            action: { type: 'obs', command: 'switch_scene', sceneName: 'Pantalla' }
          },
          {
            id: 'btn-obs-scene3',
            slot: 6,
            label: 'Cámara',
            icon: 'camera',
            color: '#0891b2',
            widget: 'obs_scene',
            action: { type: 'obs', command: 'switch_scene', sceneName: 'Camara' }
          },
          {
            id: 'btn-obs-scene4',
            slot: 7,
            label: 'Vuelvo Ya',
            icon: 'coffee',
            color: '#d97706',
            widget: 'obs_scene',
            action: { type: 'obs', command: 'switch_scene', sceneName: 'BRB' }
          },
          {
            id: 'btn-obs-mic',
            slot: 8,
            label: 'Mutear Mic',
            icon: 'mic-off',
            color: '#b91c1c',
            action: { type: 'obs', command: 'toggle_mute', inputName: 'Mic/Aux' }
          },
          {
            id: 'btn-obs-desktop',
            slot: 9,
            label: 'Audio PC',
            icon: 'volume-mute',
            color: '#475569',
            action: { type: 'obs', command: 'toggle_mute', inputName: 'Desktop Audio' }
          },
          {
            id: 'btn-obs-studio',
            slot: 10,
            label: 'Modo Estudio',
            icon: 'layout',
            color: '#4f46e5',
            action: { type: 'obs', command: 'toggle_studio_mode' }
          },
          {
            id: 'btn-obs-home',
            slot: 11,
            label: 'Inicio',
            icon: 'home',
            color: '#1e293b',
            action: { type: 'navigate', pageId: 'main' }
          }
        ]
      },
      {
        id: 'protools',
        name: 'Pro Tools',
        icon: 'sliders',
        cols: 4,
        rows: 3,
        buttons: [
          {
            id: 'btn-pt-rtz',
            slot: 0,
            label: 'Inicio (0:00)',
            icon: 'skip-back',
            color: '#334155',
            action: { type: 'protools', command: 'return_zero', focusApp: true }
          },
          {
            id: 'btn-pt-play',
            slot: 1,
            label: 'Play / Stop',
            icon: 'play-pause',
            color: '#22c55e',
            action: { type: 'protools', command: 'play_pause', focusApp: true }
          },
          {
            id: 'btn-pt-rec',
            slot: 2,
            label: 'Grabar',
            icon: 'circle-dot',
            color: '#dc2626',
            action: { type: 'protools', command: 'record', focusApp: true }
          },
          {
            id: 'btn-pt-loop',
            slot: 3,
            label: 'Loop',
            icon: 'disc',
            color: '#2563eb',
            action: { type: 'protools', command: 'loop', focusApp: true }
          },
          {
            id: 'btn-pt-rew',
            slot: 4,
            label: 'Rebobinar',
            icon: 'skip-back',
            color: '#475569',
            action: { type: 'protools', command: 'rewind', focusApp: true }
          },
          {
            id: 'btn-pt-ff',
            slot: 5,
            label: 'Avanzar',
            icon: 'skip-forward',
            color: '#475569',
            action: { type: 'protools', command: 'fast_forward', focusApp: true }
          },
          {
            id: 'btn-pt-marker',
            slot: 6,
            label: 'Marcador',
            icon: 'bookmark',
            color: '#f59e0b',
            action: { type: 'protools', command: 'new_marker', focusApp: true }
          },
          {
            id: 'btn-pt-mixedit',
            slot: 7,
            label: 'Mix / Edit',
            icon: 'layout',
            color: '#6366f1',
            action: { type: 'protools', command: 'mix_edit', focusApp: true }
          },
          {
            id: 'btn-pt-undo',
            slot: 8,
            label: 'Deshacer',
            icon: 'undo',
            color: '#7c3aed',
            action: { type: 'protools', command: 'undo', focusApp: true }
          },
          {
            id: 'btn-pt-mute',
            slot: 9,
            label: 'Mutear Clip',
            icon: 'volume-mute',
            color: '#b91c1c',
            action: { type: 'protools', command: 'mute_clip', focusApp: true }
          },
          {
            id: 'btn-pt-save',
            slot: 10,
            label: 'Guardar',
            icon: 'star',
            color: '#059669',
            action: { type: 'protools', command: 'save', focusApp: true }
          },
          {
            id: 'btn-pt-home',
            slot: 11,
            label: 'PT Edición',
            icon: 'sparkles',
            color: '#0f766e',
            action: { type: 'navigate', pageId: 'protools-edit' }
          }
        ]
      },
      {
        id: 'protools-edit',
        name: 'Pro Tools Edición',
        icon: 'sparkles',
        cols: 4,
        rows: 4,
        buttons: [
          {
            id: 'btn-pte-sep',
            slot: 0,
            label: 'Separar Clip',
            icon: 'zap',
            color: '#2563eb',
            action: { type: 'protools', command: 'separate_clip', focusApp: true }
          },
          {
            id: 'btn-pte-cons',
            slot: 1,
            label: 'Consolidar',
            icon: 'layers',
            color: '#4f46e5',
            action: { type: 'protools', command: 'consolidate', focusApp: true }
          },
          {
            id: 'btn-pte-fades',
            slot: 2,
            label: 'Crear Fades',
            icon: 'sliders',
            color: '#0891b2',
            action: { type: 'protools', command: 'create_fades', focusApp: true }
          },
          {
            id: 'btn-pte-strip',
            slot: 3,
            label: 'Strip Silence',
            icon: 'volume-mute',
            color: '#b91c1c',
            action: { type: 'protools', command: 'strip_silence', focusApp: true }
          },
          {
            id: 'btn-pte-fstart',
            slot: 4,
            label: 'Fade Inicio',
            icon: 'skip-back',
            color: '#334155',
            action: { type: 'protools', command: 'fade_to_start', focusApp: true }
          },
          {
            id: 'btn-pte-fend',
            slot: 5,
            label: 'Fade Fin',
            icon: 'skip-forward',
            color: '#334155',
            action: { type: 'protools', command: 'fade_to_end', focusApp: true }
          },
          {
            id: 'btn-pte-trim',
            slot: 6,
            label: 'Recortar Sel.',
            icon: 'code',
            color: '#7c3aed',
            action: { type: 'protools', command: 'trim_to_selection', focusApp: true }
          },
          {
            id: 'btn-pte-heal',
            slot: 7,
            label: 'Heal / Unir',
            icon: 'heart',
            color: '#059669',
            action: { type: 'protools', command: 'heal_separation', focusApp: true }
          },
          {
            id: 'btn-pte-slip',
            slot: 8,
            label: 'Modo Slip',
            icon: 'sliders',
            color: '#0284c7',
            action: { type: 'protools', command: 'mode_slip', focusApp: true }
          },
          {
            id: 'btn-pte-grid',
            slot: 9,
            label: 'Modo Grid',
            icon: 'grid',
            color: '#0ea5e9',
            action: { type: 'protools', command: 'mode_grid', focusApp: true }
          },
          {
            id: 'btn-pte-zin',
            slot: 10,
            label: 'Zoom +',
            icon: 'search',
            color: '#1e293b',
            action: { type: 'protools', command: 'zoom_in', focusApp: true }
          },
          {
            id: 'btn-pte-zout',
            slot: 11,
            label: 'Zoom −',
            icon: 'monitor',
            color: '#1e293b',
            action: { type: 'protools', command: 'zoom_out', focusApp: true }
          },
          {
            id: 'btn-pte-newtrk',
            slot: 12,
            label: 'Nueva Pista',
            icon: 'music',
            color: '#16a34a',
            action: { type: 'protools', command: 'new_track', focusApp: true }
          },
          {
            id: 'btn-pte-group',
            slot: 13,
            label: 'Crear Grupo',
            icon: 'layers',
            color: '#d97706',
            action: { type: 'protools', command: 'new_group', focusApp: true }
          },
          {
            id: 'btn-pte-bounce',
            slot: 14,
            label: 'Bounce Mix',
            icon: 'disc',
            color: '#ea580c',
            action: { type: 'protools', command: 'bounce_mix', focusApp: true }
          },
          {
            id: 'btn-pte-back',
            slot: 15,
            label: 'Pro Tools',
            icon: 'sliders',
            color: '#0f172a',
            action: { type: 'navigate', pageId: 'protools' }
          }
        ]
      },
      {
        id: 'luna-transport',
        name: 'LUNA Transporte',
        icon: 'moon',
        cols: 4,
        rows: 4,
        buttons: [
          {
            id: 'btn-luna-rtz',
            slot: 0,
            label: 'Inicio (0:00)',
            icon: 'skip-back',
            color: '#334155',
            action: { type: 'luna', command: 'return_to_zero', focusApp: true }
          },
          {
            id: 'btn-luna-play',
            slot: 1,
            label: 'Play / Stop',
            icon: 'play-pause',
            color: '#22c55e',
            action: { type: 'luna', command: 'toggle_playback', focusApp: true }
          },
          {
            id: 'btn-luna-rec',
            slot: 2,
            label: 'Grabar',
            icon: 'circle-dot',
            color: '#dc2626',
            action: { type: 'luna', command: 'toggle_record', focusApp: true }
          },
          {
            id: 'btn-luna-abort',
            slot: 3,
            label: 'Abortar Rec',
            icon: 'trash',
            color: '#991b1b',
            action: { type: 'luna', command: 'abort_record', focusApp: true }
          },
          {
            id: 'btn-luna-loop',
            slot: 4,
            label: 'Loop',
            icon: 'disc',
            color: '#2563eb',
            action: { type: 'luna', command: 'loop_playback', focusApp: true }
          },
          {
            id: 'btn-luna-click',
            slot: 5,
            label: 'Metrónomo',
            icon: 'clock',
            color: '#0891b2',
            action: { type: 'luna', command: 'toggle_metronome', focusApp: true }
          },
          {
            id: 'btn-luna-countin',
            slot: 6,
            label: 'Cuenta Atrás',
            icon: 'bell',
            color: '#0284c7',
            action: { type: 'luna', command: 'toggle_count_in_enabled', focusApp: true }
          },
          {
            id: 'btn-luna-preroll',
            slot: 7,
            label: 'Pre/Post-Roll',
            icon: 'sliders',
            color: '#4f46e5',
            action: { type: 'luna', command: 'toggle_pre_post_roll', focusApp: true }
          },
          {
            id: 'btn-luna-recarm',
            slot: 8,
            label: 'Armar Pista',
            icon: 'mic',
            color: '#e11d48',
            action: { type: 'luna', command: 'toggle_rec_enable_tracks', focusApp: true }
          },
          {
            id: 'btn-luna-inmon',
            slot: 9,
            label: 'Input Mon',
            icon: 'headphones',
            color: '#d97706',
            action: { type: 'luna', command: 'toggle_input_mon_tracks', focusApp: true }
          },
          {
            id: 'btn-luna-solo',
            slot: 10,
            label: 'Solo Pista',
            icon: 'star',
            color: '#eab308',
            action: { type: 'luna', command: 'toggle_solo_tracks', focusApp: true }
          },
          {
            id: 'btn-luna-mute',
            slot: 11,
            label: 'Mute Pista',
            icon: 'volume-mute',
            color: '#b91c1c',
            action: { type: 'luna', command: 'toggle_mute_tracks', focusApp: true }
          },
          {
            id: 'btn-luna-marker',
            slot: 12,
            label: 'Marcador',
            icon: 'bookmark',
            color: '#f59e0b',
            action: { type: 'luna', command: 'create_marker', focusApp: true }
          },
          {
            id: 'btn-luna-mixedit',
            slot: 13,
            label: 'Mix / Timeline',
            icon: 'layout',
            color: '#6366f1',
            action: { type: 'luna', command: 'toggle_mix_edit', focusApp: true }
          },
          {
            id: 'btn-luna-undo',
            slot: 14,
            label: 'Deshacer',
            icon: 'undo',
            color: '#7c3aed',
            action: { type: 'luna', command: 'undo', focusApp: true }
          },
          {
            id: 'btn-luna-editpage',
            slot: 15,
            label: 'LUNA Edición',
            icon: 'sparkles',
            color: '#0f766e',
            action: { type: 'navigate', pageId: 'luna-edit' }
          }
        ]
      },
      {
        id: 'luna-edit',
        name: 'LUNA Edición',
        icon: 'sparkles',
        cols: 4,
        rows: 4,
        buttons: [
          {
            id: 'btn-le-sep',
            slot: 0,
            label: 'Separar Clip',
            icon: 'zap',
            color: '#2563eb',
            action: { type: 'luna', command: 'separate_clips', focusApp: true }
          },
          {
            id: 'btn-le-cons',
            slot: 1,
            label: 'Consolidar',
            icon: 'layers',
            color: '#4f46e5',
            action: { type: 'luna', command: 'consolidate_selection', focusApp: true }
          },
          {
            id: 'btn-le-fades',
            slot: 2,
            label: 'Crear Fades',
            icon: 'sliders',
            color: '#0891b2',
            action: { type: 'luna', command: 'create_fades', focusApp: true }
          },
          {
            id: 'btn-le-muteclip',
            slot: 3,
            label: 'Mutear Clip',
            icon: 'volume-mute',
            color: '#b91c1c',
            action: { type: 'luna', command: 'mute_clips', focusApp: true }
          },
          {
            id: 'btn-le-fadestart',
            slot: 4,
            label: 'Fade Inicio',
            icon: 'skip-back',
            color: '#334155',
            action: { type: 'luna', command: 'fade_to_clip_start', focusApp: true }
          },
          {
            id: 'btn-le-fadeend',
            slot: 5,
            label: 'Fade Fin',
            icon: 'skip-forward',
            color: '#334155',
            action: { type: 'luna', command: 'fade_to_clip_stop', focusApp: true }
          },
          {
            id: 'btn-le-trim',
            slot: 6,
            label: 'Recortar Sel.',
            icon: 'code',
            color: '#7c3aed',
            action: { type: 'luna', command: 'trim_to_selection', focusApp: true }
          },
          {
            id: 'btn-le-dup',
            slot: 7,
            label: 'Duplicar',
            icon: 'copy',
            color: '#0284c7',
            action: { type: 'luna', command: 'duplicate_selection', focusApp: true }
          },
          {
            id: 'btn-le-snap',
            slot: 8,
            label: 'Snap Rejilla',
            icon: 'grid',
            color: '#059669',
            action: { type: 'luna', command: 'toggle_grid_snap_enabled', focusApp: true }
          },
          {
            id: 'btn-le-quant',
            slot: 9,
            label: 'Cuantizar',
            icon: 'keyboard',
            color: '#9333ea',
            action: { type: 'luna', command: 'quantize_selection', focusApp: true }
          },
          {
            id: 'btn-le-zoomin',
            slot: 10,
            label: 'Zoom +',
            icon: 'search',
            color: '#1e293b',
            action: { type: 'luna', command: 'zoom_in', focusApp: true }
          },
          {
            id: 'btn-le-zoomout',
            slot: 11,
            label: 'Zoom -',
            icon: 'monitor',
            color: '#1e293b',
            action: { type: 'luna', command: 'zoom_out', focusApp: true }
          },
          {
            id: 'btn-le-newtrk',
            slot: 12,
            label: 'Nueva Pista',
            icon: 'music',
            color: '#16a34a',
            action: { type: 'luna', command: 'new_tracks', focusApp: true }
          },
          {
            id: 'btn-le-bus',
            slot: 13,
            label: 'Crear Bus',
            icon: 'radio',
            color: '#d97706',
            action: { type: 'luna', command: 'create_bus', focusApp: true }
          },
          {
            id: 'btn-le-bounce',
            slot: 14,
            label: 'Bounce / Mix',
            icon: 'disc',
            color: '#ea580c',
            action: { type: 'luna', command: 'bounce_session', focusApp: true }
          },
          {
            id: 'btn-le-back',
            slot: 15,
            label: 'LUNA Transp.',
            icon: 'moon',
            color: '#0f172a',
            action: { type: 'navigate', pageId: 'luna-transport' }
          }
        ]
      }
    ]
  };
}

export function loadConfig() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(CONFIG_PATH)) {
    const def = createDefaultConfig();
    saveConfig(def);
    return def;
  }
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed.server) parsed.server = { port: 8877, token: generateToken(), requireToken: true };
    if (!parsed.server.token) parsed.server.token = generateToken();
    if (!parsed.obs) parsed.obs = { enabled: false, host: '127.0.0.1', port: 4455, password: '' };
    if (!parsed.midi) parsed.midi = { enabled: true, activePageId: parsed.pages?.[0]?.id || 'protools', devices: {}, controls: [] };
    if (!parsed.midi.devices) parsed.midi.devices = {};
    if (!Array.isArray(parsed.midi.controls)) parsed.midi.controls = [];
    if (!parsed.appearance) parsed.appearance = { haptics: true, keepAwake: true, showLabels: true, theme: 'oled' };
    if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) {
      parsed.pages = createDefaultConfig(parsed.server.token).pages;
    }
    return parsed;
  } catch (err) {
    console.error('[config] Error reading config.json, regenerating defaults:', err.message);
    const def = createDefaultConfig();
    saveConfig(def);
    return def;
  }
}

export function saveConfig(config) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${CONFIG_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf8');
  fs.renameSync(tmpPath, CONFIG_PATH);
  return config;
}
