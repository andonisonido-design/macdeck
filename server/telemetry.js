import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import { winGetBattery, winGetVolume } from './win32.js';

const execFileAsync = promisify(execFile);
const IS_WIN = process.platform === 'win32';

export class TelemetryMonitor {
  constructor(onUpdate) {
    this.onUpdate = onUpdate;
    this.prevCpu = this._sampleCpuRaw();
    this.timer = null;
    this.polling = false;
    this.lastSlowPoll = 0;
    this.state = {
      cpu: 0,
      ram: { percent: 0, usedGb: 0, totalGb: Number((os.totalmem() / 1073741824).toFixed(1)) },
      battery: { percent: null, charging: false, present: false },
      volume: { percent: 50, muted: false },
      nowPlaying: { playing: false, app: null, title: '', artist: '' },
      clock: this._formatClock(),
      hostname: os.hostname().replace(/\.local$/, ''),
      updatedAt: Date.now()
    };
  }

  _sampleCpuRaw() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
      for (const t of Object.values(cpu.times)) total += t;
      idle += cpu.times.idle;
    }
    return { idle, total };
  }

  _computeCpuPercent() {
    const curr = this._sampleCpuRaw();
    const idleDiff = curr.idle - this.prevCpu.idle;
    const totalDiff = curr.total - this.prevCpu.total;
    this.prevCpu = curr;
    if (totalDiff <= 0) return this.state.cpu;
    return Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
  }

  _formatClock() {
    const now = new Date();
    return now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  async _readRam() {
    const totalBytes = os.totalmem();
    const totalGb = Number((totalBytes / 1073741824).toFixed(1));
    if (IS_WIN) {
      const usedBytes = totalBytes - os.freemem();
      return {
        percent: Math.max(0, Math.min(100, Math.round((usedBytes / totalBytes) * 100))),
        usedGb: Number((usedBytes / 1073741824).toFixed(1)),
        totalGb
      };
    }
    try {
      const { stdout } = await execFileAsync('vm_stat', [], { timeout: 2000 });
      const pageSizeMatch = stdout.match(/page size of (\d+) bytes/);
      const pageSize = pageSizeMatch ? Number(pageSizeMatch[1]) : 16384;

      const getPages = (label) => {
        const m = stdout.match(new RegExp(`${label}:\\s+(\\d+)\\.`));
        return m ? Number(m[1]) : 0;
      };

      const active = getPages('Pages active');
      const wired = getPages('Pages wired down');
      const compressed = getPages('Pages occupied by compressor');
      const usedBytes = (active + wired + compressed) * pageSize;
      const usedGb = Number((usedBytes / 1073741824).toFixed(1));
      const percent = Math.max(0, Math.min(100, Math.round((usedBytes / totalBytes) * 100)));
      return { percent, usedGb, totalGb };
    } catch {
      const usedBytes = totalBytes - os.freemem();
      return {
        percent: Math.round((usedBytes / totalBytes) * 100),
        usedGb: Number((usedBytes / 1073741824).toFixed(1)),
        totalGb
      };
    }
  }

  async _readBattery() {
    if (IS_WIN) return await winGetBattery();
    try {
      const { stdout } = await execFileAsync('pmset', ['-g', 'batt'], { timeout: 2000 });
      const pctMatch = stdout.match(/(\d+)%/);
      if (!pctMatch) {
        return { percent: null, charging: false, present: false };
      }
      const charging = /AC Power|charging|charged/i.test(stdout) && !/discharging/i.test(stdout);
      return { percent: Number(pctMatch[1]), charging, present: true };
    } catch {
      return { percent: null, charging: false, present: false };
    }
  }

  async _readVolume() {
    if (IS_WIN) return await winGetVolume();
    try {
      const { stdout } = await execFileAsync('osascript', ['-e', 'get volume settings'], { timeout: 2000 });
      const volMatch = stdout.match(/output volume:(\d+)/);
      const muteMatch = stdout.match(/output muted:(true|false)/);
      return {
        percent: volMatch ? Number(volMatch[1]) : this.state.volume.percent,
        muted: muteMatch ? muteMatch[1] === 'true' : this.state.volume.muted
      };
    } catch {
      return this.state.volume;
    }
  }

  async _readNowPlaying() {
    if (IS_WIN) return { playing: false, app: null, title: '', artist: '' };
    const script = `
      tell application "System Events"
        set runningApps to name of every process
      end tell
      if runningApps contains "Spotify" then
        try
          tell application "Spotify"
            set st to player state as string
            if st is "playing" or st is "paused" then
              return "Spotify|||" & st & "|||" & (name of current track) & "|||" & (artist of current track)
            end if
          end tell
        end try
      end if
      if runningApps contains "Music" then
        try
          tell application "Music"
            set st to player state as string
            if st is "playing" or st is "paused" then
              return "Music|||" & st & "|||" & (name of current track) & "|||" & (artist of current track)
            end if
          end tell
        end try
      end if
      return ""
    `;
    try {
      const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 2500 });
      const trimmed = stdout.trim();
      if (!trimmed) return { playing: false, app: null, title: '', artist: '' };
      const [app, st, title, artist] = trimmed.split('|||');
      return {
        playing: st === 'playing',
        app: app || null,
        title: title || '',
        artist: artist || ''
      };
    } catch {
      return this.state.nowPlaying;
    }
  }

  async poll(forceSlow = false) {
    if (this.polling) return this.state;
    this.polling = true;
    try {
      const now = Date.now();
      const doSlow = forceSlow || now - this.lastSlowPoll > 4500;
      const cpu = this._computeCpuPercent();
      const clock = this._formatClock();

      const tasks = [this._readRam(), this._readVolume()];
      if (doSlow) {
        this.lastSlowPoll = now;
        tasks.push(this._readBattery(), this._readNowPlaying());
      }

      const results = await Promise.all(tasks);
      this.state = {
        ...this.state,
        cpu,
        ram: results[0],
        volume: results[1],
        battery: doSlow ? results[2] : this.state.battery,
        nowPlaying: doSlow ? results[3] : this.state.nowPlaying,
        clock,
        updatedAt: now
      };

      if (this.onUpdate) this.onUpdate(this.state);
      return this.state;
    } finally {
      this.polling = false;
    }
  }

  start(intervalMs = 2000) {
    if (this.timer) return;
    this.poll(true);
    this.timer = setInterval(() => this.poll(false), intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getState() {
    return this.state;
  }
}
