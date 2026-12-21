# MacDeck — Stream Deck para Android, macOS y Windows

Convierte cualquier móvil Android en un **Stream Deck táctil** por Wi-Fi para controlar tu **Mac o PC con Windows**, con editor visual *drag & drop*, icono nativo en la barra de menú / bandeja del sistema, telemetría en vivo, control de **OBS Studio**, **165 comandos de Pro Tools** y soporte completo para **Universal Audio LUNA**.

---

## Instalación rápida

### Requisitos
- **Node.js 18+** ([nodejs.org](https://nodejs.org/))
- Tu móvil Android y tu ordenador en la **misma red Wi-Fi**

---

### En macOS
1. Clona o descarga este repositorio.
2. Haz doble clic en **`MacDeck.command`** (instala dependencias, compila la app nativa de barra de menú `MacDeck.app` y abre **MacDeck Studio**):
   ```bash
   git clone https://github.com/andonisonido-design/macdeck.git
   cd macdeck
   ./MacDeck.command
   ```
3. Aparecerá el icono de cuadrícula **`⊞`** en la barra de menú superior y se abrirá `http://127.0.0.1:8877/studio/`.
4. **Permisos (solo la primera vez):** Para atajos de teclado, Pro Tools y LUNA, abre **`⊞` → Permisos de Accesibilidad…** y activa **MacDeck**.

---

### En Windows 10 / 11
1. Clona o descarga este repositorio (o descarga el ZIP desde GitHub):
   ```powershell
   git clone https://github.com/andonisonido-design/macdeck.git
   cd macdeck
   ```
2. Haz doble clic en **`MacDeck-Windows.bat`**:
   - Instala automáticamente `npm install` la primera vez.
   - Lanza el icono nativo en la **bandeja del sistema de Windows** (sin dejar consola negra abierta).
   - Abre **MacDeck Studio** en `http://127.0.0.1:8877/studio/`.
3. **Firewall de Windows (para que el móvil Android pueda conectar):**
   - Haz clic derecho en el icono de MacDeck en la bandeja del sistema → **Abrir Firewall de Windows (puerto 8877)** (o ejecuta `windows\abrir-firewall.bat` como Administrador).

---

### Conectar el móvil Android (PWA a pantalla completa)
1. En **MacDeck Studio**, escanea el **código QR** con la cámara de tu móvil Android.
2. En Chrome de Android, abre **⋮ → Añadir a pantalla de inicio** (o *Instalar aplicación*).
3. Ábrelo desde tu pantalla de inicio: se ejecutará a pantalla completa con respuesta háptica, pantalla siempre encendida (*Wake Lock*) y adaptación automática vertical/horizontal.

---

## Funciones principales

- **Editor visual Drag & Drop (`/studio/`)**:
  - Arrastra botones para reorganizarlos o intercambiarlos con sincronización instantánea por WebSocket.
  - Múltiples páginas y tamaños de cuadrícula (`3×2`, `4×2`, `4×3`, `5×3`, `4×4`).
  - Galería de iconos SVG + soporte para emojis + colores personalizados.
  - **Grabador de atajos (`🎙️ Capturar teclas`)** para mapear cualquier combinación de tu teclado (incluyendo `F1–F12`, flechas y teclado numérico `Num 0–9`).
  - Exportar / Importar configuración en JSON.
- **Pro Tools (165 comandos para macOS y Windows)**:
  - Transporte, grabación, QuickPunch, Loop, modos Shuffle/Slip/Spot/Grid, herramientas `F5–F10`, Clip Gain, Playlists, Fades, Strip Silence, **Memory Locations 1–8**, ventanas, Bounce Mix y MIDI.
  - Mapa nativo en Windows: `Ctrl`, `Alt`, `Win (Start)` y `Shift`, incluyendo excepciones oficiales de Windows (`Ctrl+Enter`, `Ctrl+Tab`, `Num Enter` extendido).
- **Compatibilidad MIDI Bidireccional (Botoneras, Knobs, Faders y Puerto MIDI Virtual)**:
  - **Entrada MIDI de Pads y Botones (USB → MacDeck)**: conecta botoneras y pads MIDI por USB para disparar cualquier acción (Pro Tools, LUNA, OBS, macros, apps) con **MIDI Learn** en vivo, auto-mapeo de cuadrícula y **feedback de LEDs RGB sincronizados**.
  - **Knobs y Faders continuos**: soporta potenciómetros/faders absolutos (`CC 0–127`), **faders motorizados 14-bit (`Pitch Bend`)** y **encoders rotatorios infinitos** (modos *2's Complement*, *Binary Offset* y *Sign-Bit MCU*) para controlar **Volumen maestro**, **Volumen de fuentes OBS** (curva logarítmica), **Zoom / Clip Gain / Altura de pistas / Nudge en Pro Tools y LUNA**, pares de teclas personalizados o **re-mapeo MIDI CC** — con **anillos LED** en vivo.
  - **Perfiles integrados (16+ aparatos)**: Novation Launchpad Mini MK3 / X / Pro MK3 / MK2 / S / Mini, Akai APC Mini MK2 y MK1, DJ TechTools Midi Fighter 3D / Spectra / Twister, Korg nanoKONTROL2 y nanoPAD2, Behringer X-Touch Mini, Arturia BeatStep / MiniLab, Akai MPD218/226/232, Akai MPK Mini, PreSonus FaderPort / MCU y Genérico (MIDI Learn).
  - **Salida MIDI (Móvil / MacDeck → DAWs y hardware)**: envía **Note On/Off**, **Control Change (CC)** (con modo Toggle), **Program Change (PC)**, **MMC Transport** y **SysEx** a través del puerto virtual nativo **`MacDeck Virtual Out`** (CoreMIDI en macOS) o cualquier puerto físico / `loopMIDI` (Windows).
- **Universal Audio LUNA**:
  - Detecta y carga automáticamente los 7 perfiles de atajos instalados en tu `LUNA` (LUNA, Pro Tools, Logic, Ableton Live, Cubase, Studio One, FL Studio) con buscador en tiempo real y personalización por botón.
- **Multimedia y Sistema**:
  - Play/Pausa inteligente (controla Pro Tools, LUNA, Logic, Ableton, REAPER, Cubase o GarageBand si el DAW está en primer plano; en cualquier otra app controla Spotify, Música, YouTube/navegador vía MediaRemote en macOS o Win32 Media Keys en Windows).
  - Control de volumen exacto, silencio, abrir apps/carpetas/URLs, texto rápido sin perder el portapapeles, terminal (`zsh` / PowerShell), AppleScript (macOS), macros multi-paso y acciones de sistema.
- **Widgets con estado en vivo**:
  - CPU, RAM, Batería, Volumen, Canción actual (macOS), Reloj y estado en vivo de OBS.
- **Control de OBS Studio (WebSocket v5)**:
  - Cambio de escenas con indicador de escena activa, piloto rojo pulsante para Directo y Grabación, Replay Buffer, mutear fuentes y Modo Estudio.
