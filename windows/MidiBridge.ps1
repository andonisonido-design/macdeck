# Native Windows WinMM bidirectional MIDI bridge for MacDeck.
# Uses winmm.dll directly (zero native npm build tools required).
# Emits JSON lines on stdout and reads JSON commands on stdin.

$ErrorActionPreference = 'Stop'

$csharp = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class MacDeckWinMidi {
  private const int CALLBACK_FUNCTION = 0x30000;
  private const int MIM_DATA = 0x3C3;

  public delegate void MidiInProc(IntPtr hMidiIn, int wMsg, IntPtr dwInstance, IntPtr dwParam1, IntPtr dwParam2);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct MIDIINCAPS {
    public ushort wMid;
    public ushort wPid;
    public uint vDriverVersion;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string szPname;
    public uint dwSupport;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct MIDIOUTCAPS {
    public ushort wMid;
    public ushort wPid;
    public uint vDriverVersion;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
    public string szPname;
    public ushort wTechnology;
    public ushort wVoices;
    public ushort wNotes;
    public ushort wChannelMask;
    public uint dwSupport;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MIDIHDR {
    public IntPtr lpData;
    public uint dwBufferLength;
    public uint dwBytesRecorded;
    public IntPtr dwUser;
    public uint dwFlags;
    public IntPtr lpNext;
    public IntPtr reserved;
    public uint dwOffset;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 8)]
    public IntPtr[] dwReserved;
  }

  [DllImport("winmm.dll")] public static extern uint midiInGetNumDevs();
  [DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern uint midiInGetDevCaps(uint uDeviceID, out MIDIINCAPS lpCaps, uint cbCaps);
  [DllImport("winmm.dll")] public static extern uint midiInOpen(out IntPtr lphMidiIn, uint uDeviceID, MidiInProc dwCallback, IntPtr dwCallbackInstance, int dwFlags);
  [DllImport("winmm.dll")] public static extern uint midiInStart(IntPtr hMidiIn);
  [DllImport("winmm.dll")] public static extern uint midiInStop(IntPtr hMidiIn);
  [DllImport("winmm.dll")] public static extern uint midiInClose(IntPtr hMidiIn);

  [DllImport("winmm.dll")] public static extern uint midiOutGetNumDevs();
  [DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern uint midiOutGetDevCaps(uint uDeviceID, out MIDIOUTCAPS lpCaps, uint cbCaps);
  [DllImport("winmm.dll")] public static extern uint midiOutOpen(out IntPtr lphMidiOut, uint uDeviceID, IntPtr dwCallback, IntPtr dwCallbackInstance, int dwFlags);
  [DllImport("winmm.dll")] public static extern uint midiOutShortMsg(IntPtr hMidiOut, uint dwMsg);
  [DllImport("winmm.dll")] public static extern uint midiOutPrepareHeader(IntPtr hMidiOut, IntPtr lpMidiOutHdr, uint cbMidiOutHdr);
  [DllImport("winmm.dll")] public static extern uint midiOutLongMsg(IntPtr hMidiOut, IntPtr lpMidiOutHdr, uint cbMidiOutHdr);
  [DllImport("winmm.dll")] public static extern uint midiOutUnprepareHeader(IntPtr hMidiOut, IntPtr lpMidiOutHdr, uint cbMidiOutHdr);
  [DllImport("winmm.dll")] public static extern uint midiOutClose(IntPtr hMidiOut);

  private static readonly object _outLock = new object();
  private static readonly Dictionary<IntPtr, string> _inHandles = new Dictionary<IntPtr, string>();
  private static readonly Dictionary<string, IntPtr> _outHandles = new Dictionary<string, IntPtr>(StringComparer.OrdinalIgnoreCase);
  private static readonly List<MidiInProc> _callbacks = new List<MidiInProc>();
  private static MidiInProc _sharedCallback;

  private static string Esc(string s) {
    if (s == null) return "";
    return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "");
  }

  public static void Emit(string json) {
    lock (_outLock) {
      Console.WriteLine(json);
      Console.Out.Flush();
    }
  }

  private static void OnMidiIn(IntPtr hMidiIn, int wMsg, IntPtr dwInstance, IntPtr dwParam1, IntPtr dwParam2) {
    if (wMsg != MIM_DATA) return;
    string portName;
    if (!_inHandles.TryGetValue(hMidiIn, out portName)) portName = "MIDI In";

    uint msg = (uint)dwParam1.ToInt64();
    byte status = (byte)(msg & 0xFF);
    if (status >= 0xF8) return; // ignore MIDI clock / active sensing

    int d1 = (int)((msg >> 8) & 0xFF);
    int d2 = (int)((msg >> 16) & 0xFF);
    int msgType = status & 0xF0;
    int channel = (status & 0x0F) + 1;

    string kind = null;
    if (msgType == 0x90) kind = d2 > 0 ? "note_on" : "note_off";
    else if (msgType == 0x80) kind = "note_off";
    else if (msgType == 0xB0) kind = "cc";
    else if (msgType == 0xC0) { kind = "pc"; d2 = 127; }
    else if (msgType == 0xE0) { kind = "pitch_bend"; d2 = (d2 << 7) | d1; d1 = 0; }

    if (kind != null) {
      Emit("{\"type\":\"midi_in\",\"port\":\"" + Esc(portName) + "\",\"kind\":\"" + kind + "\",\"channel\":" + channel + ",\"number\":" + d1 + ",\"value\":" + d2 + "}");
    }
  }

  public static void CloseAllInputs() {
    foreach (var kv in _inHandles) {
      try { midiInStop(kv.Key); midiInClose(kv.Key); } catch {}
    }
    _inHandles.Clear();
  }

  public static void CloseAllOutputs() {
    foreach (var kv in _outHandles) {
      try { midiOutClose(kv.Key); } catch {}
    }
    _outHandles.Clear();
  }

  public static void OpenAllAndEmitPorts() {
    CloseAllInputs();
    CloseAllOutputs();
    if (_sharedCallback == null) {
      _sharedCallback = new MidiInProc(OnMidiIn);
      _callbacks.Add(_sharedCallback);
    }

    var inList = new StringBuilder("[");
    uint inCount = midiInGetNumDevs();
    for (uint i = 0; i < inCount; i++) {
      MIDIINCAPS caps;
      if (midiInGetDevCaps(i, out caps, (uint)Marshal.SizeOf(typeof(MIDIINCAPS))) == 0) {
        IntPtr hIn;
        if (midiInOpen(out hIn, i, _sharedCallback, IntPtr.Zero, CALLBACK_FUNCTION) == 0) {
          _inHandles[hIn] = caps.szPname;
          midiInStart(hIn);
        }
        if (inList.Length > 1) inList.Append(",");
        inList.Append("{\"id\":" + i + ",\"name\":\"" + Esc(caps.szPname) + "\",\"manufacturer\":\"\",\"virtual\":false}");
      }
    }
    inList.Append("]");

    var outList = new StringBuilder("[");
    uint outCount = midiOutGetNumDevs();
    for (uint i = 0; i < outCount; i++) {
      MIDIOUTCAPS caps;
      if (midiOutGetDevCaps(i, out caps, (uint)Marshal.SizeOf(typeof(MIDIOUTCAPS))) == 0) {
        if (outList.Length > 1) outList.Append(",");
        outList.Append("{\"id\":" + i + ",\"name\":\"" + Esc(caps.szPname) + "\",\"manufacturer\":\"\",\"virtual\":false}");
      }
    }
    outList.Append("]");

    Emit("{\"type\":\"ports\",\"inputs\":" + inList + ",\"outputs\":" + outList + ",\"virtualOut\":null,\"virtualIn\":null}");
  }

  private static IntPtr GetOrOpenOutput(string targetPort) {
    uint outCount = midiOutGetNumDevs();
    string resolvedName = null;
    uint resolvedId = 0;
    bool found = false;

    for (uint i = 0; i < outCount; i++) {
      MIDIOUTCAPS caps;
      if (midiOutGetDevCaps(i, out caps, (uint)Marshal.SizeOf(typeof(MIDIOUTCAPS))) == 0) {
        if (string.IsNullOrEmpty(targetPort) || targetPort == "__virtual__") {
          if (caps.szPname.IndexOf("loopMIDI", StringComparison.OrdinalIgnoreCase) >= 0 ||
              caps.szPname.IndexOf("MacDeck", StringComparison.OrdinalIgnoreCase) >= 0) {
            resolvedName = caps.szPname; resolvedId = i; found = true; break;
          }
          if (!found && caps.szPname.IndexOf("Microsoft GS Wavetable", StringComparison.OrdinalIgnoreCase) < 0) {
            resolvedName = caps.szPname; resolvedId = i; found = true;
          }
        } else if (caps.szPname.Equals(targetPort, StringComparison.OrdinalIgnoreCase)) {
          resolvedName = caps.szPname; resolvedId = i; found = true; break;
        } else if (!found && caps.szPname.IndexOf(targetPort, StringComparison.OrdinalIgnoreCase) >= 0) {
          resolvedName = caps.szPname; resolvedId = i; found = true;
        }
      }
    }

    if (!found || resolvedName == null) return IntPtr.Zero;
    IntPtr existing;
    if (_outHandles.TryGetValue(resolvedName, out existing)) return existing;

    IntPtr hOut;
    if (midiOutOpen(out hOut, resolvedId, IntPtr.Zero, IntPtr.Zero, 0) == 0) {
      _outHandles[resolvedName] = hOut;
      return hOut;
    }
    return IntPtr.Zero;
  }

  public static void SendBytes(string port, byte[] data) {
    if (data == null || data.Length == 0) return;
    IntPtr hOut = GetOrOpenOutput(port);
    if (hOut == IntPtr.Zero) return;

    if (data[0] == 0xF0 || data.Length > 3) {
      IntPtr buf = Marshal.AllocHGlobal(data.Length);
      IntPtr hdrPtr = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(MIDIHDR)));
      try {
        Marshal.Copy(data, 0, buf, data.Length);
        MIDIHDR hdr = new MIDIHDR();
        hdr.lpData = buf;
        hdr.dwBufferLength = (uint)data.Length;
        hdr.dwBytesRecorded = (uint)data.Length;
        hdr.dwFlags = 0;
        hdr.dwReserved = new IntPtr[8];
        Marshal.StructureToPtr(hdr, hdrPtr, false);
        uint hdrSize = (uint)Marshal.SizeOf(typeof(MIDIHDR));
        if (midiOutPrepareHeader(hOut, hdrPtr, hdrSize) == 0) {
          midiOutLongMsg(hOut, hdrPtr, hdrSize);
          System.Threading.Thread.Sleep(5);
          midiOutUnprepareHeader(hOut, hdrPtr, hdrSize);
        }
      } finally {
        Marshal.FreeHGlobal(hdrPtr);
        Marshal.FreeHGlobal(buf);
      }
    } else {
      uint msg = data[0];
      if (data.Length > 1) msg |= ((uint)data[1] << 8);
      if (data.Length > 2) msg |= ((uint)data[2] << 16);
      midiOutShortMsg(hOut, msg);
    }
  }
}
"@

Add-Type -TypeDefinition $csharp
[MacDeckWinMidi]::Emit('{"type":"ready","platform":"win32","virtualOut":null,"virtualIn":null}')
[MacDeckWinMidi]::OpenAllAndEmitPorts()

try {
  while ($null -ne ($line = [Console]::In.ReadLine())) {
    $trimmed = $line.Trim()
    if (-not $trimmed) { continue }
    try {
      $obj = $trimmed | ConvertFrom-Json
      switch ($obj.cmd) {
        'list' { [MacDeckWinMidi]::OpenAllAndEmitPorts() }
        'rescan' { [MacDeckWinMidi]::OpenAllAndEmitPorts() }
        'send' {
          $port = if ($obj.port) { [string]$obj.port } else { '__virtual__' }
          [byte[]]$bytes = @($obj.bytes | ForEach-Object { [byte][Math]::Max(0, [Math]::Min(255, [int]$_)) })
          [MacDeckWinMidi]::SendBytes($port, $bytes)
        }
        'send_batch' {
          $port = if ($obj.port) { [string]$obj.port } else { '__virtual__' }
          foreach ($m in $obj.messages) {
            [byte[]]$bytes = @($m | ForEach-Object { [byte][Math]::Max(0, [Math]::Min(255, [int]$_)) })
            [MacDeckWinMidi]::SendBytes($port, $bytes)
          }
        }
        'quit' { break }
      }
    } catch {}
  }
} finally {
  [MacDeckWinMidi]::CloseAllInputs()
  [MacDeckWinMidi]::CloseAllOutputs()
}
