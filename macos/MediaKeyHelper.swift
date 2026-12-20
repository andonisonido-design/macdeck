import Foundation

let args = CommandLine.arguments
guard args.count >= 2 else {
    fputs("Usage: MediaKeyHelper <play_pause|next|prev|play|pause>\n", stderr)
    exit(1)
}

// MediaRemote MRCommand enum values
let mrCommand: Int32
switch args[1] {
case "play":
    mrCommand = 0 // kMRPlay
case "pause":
    mrCommand = 1 // kMRPause
case "play_pause":
    mrCommand = 2 // kMRTogglePlayPause
case "next":
    mrCommand = 4 // kMRNextTrack
case "prev":
    mrCommand = 5 // kMRPreviousTrack
default:
    fputs("Unknown media key: \(args[1])\n", stderr)
    exit(1)
}

typealias SendCommandFn = @convention(c) (Int32, UnsafeRawPointer?) -> Bool

guard let handle = dlopen("/System/Library/PrivateFrameworks/MediaRemote.framework/MediaRemote", RTLD_NOW),
      let sym = dlsym(handle, "MRMediaRemoteSendCommand") else {
    fputs("MediaRemote framework unavailable\n", stderr)
    exit(2)
}

let sendCommand = unsafeBitCast(sym, to: SendCommandFn.self)
let ok = sendCommand(mrCommand, nil)

// Keep RunLoop alive briefly so the XPC command to mediaremoted flushes completely
RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.18))

if !ok {
    fputs("MRMediaRemoteSendCommand returned false\n", stderr)
    exit(3)
}
