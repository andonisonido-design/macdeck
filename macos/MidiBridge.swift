import Foundation
import CoreMIDI

// Native macOS CoreMIDI bidirectional bridge for MacDeck.
// - Creates virtual ports ("MacDeck Virtual Out" & "MacDeck Virtual In")
// - Connects to all physical MIDI inputs with hot-plug detection
// - Emits JSON lines to stdout and reads JSON commands from stdin

let VIRTUAL_OUT_NAME = "MacDeck Virtual Out"
let VIRTUAL_IN_NAME = "MacDeck Virtual In"

let outputLock = NSLock()
func emitJSON(_ dict: [String: Any]) {
    outputLock.lock()
    defer { outputLock.unlock() }
    if let data = try? JSONSerialization.data(withJSONObject: dict, options: []),
       let line = String(data: data, encoding: .utf8) {
        print(line)
        fflush(stdout)
    }
}

func getEndpointName(_ endpoint: MIDIEndpointRef) -> String {
    var displayName: Unmanaged<CFString>?
    if MIDIObjectGetStringProperty(endpoint, kMIDIPropertyDisplayName, &displayName) == noErr,
       let name = displayName?.takeRetainedValue() as String?, !name.isEmpty {
        return name
    }
    var nameRef: Unmanaged<CFString>?
    if MIDIObjectGetStringProperty(endpoint, kMIDIPropertyName, &nameRef) == noErr,
       let name = nameRef?.takeRetainedValue() as String?, !name.isEmpty {
        return name
    }
    return "MIDI Device"
}

func getEndpointManufacturer(_ endpoint: MIDIEndpointRef) -> String {
    var mfg: Unmanaged<CFString>?
    if MIDIObjectGetStringProperty(endpoint, kMIDIPropertyManufacturer, &mfg) == noErr,
       let str = mfg?.takeRetainedValue() as String? {
        return str
    }
    return ""
}

final class MidiBridge {
    private var client = MIDIClientRef()
    private var inputPort = MIDIPortRef()
    private var outputPort = MIDIPortRef()
    private var virtualSource = MIDIEndpointRef()
    private var virtualDest = MIDIEndpointRef()
    private var connectedSources = Set<MIDIEndpointRef>()
    private var sourceNames: [MIDIEndpointRef: String] = [:]
    private let stateLock = NSLock()

    func start() -> Bool {
        let clientStatus = MIDIClientCreateWithBlock("MacDeck MIDI" as CFString, &client) { [weak self] notificationPtr in
            let msgID = notificationPtr.pointee.messageID
            if msgID == .msgSetupChanged || msgID == .msgObjectAdded || msgID == .msgObjectRemoved {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                    self?.refreshConnections()
                    self?.emitPorts()
                }
            }
        }
        guard clientStatus == noErr else {
            emitJSON(["type": "error", "message": "CoreMIDI client failed: \(clientStatus)"])
            return false
        }

        let inStatus = MIDIInputPortCreateWithBlock(client, "MacDeck Input" as CFString, &inputPort) { [weak self] packetListPtr, srcConnRefCon in
            guard let self = self else { return }
            let portName: String
            if let refCon = srcConnRefCon {
                let endpoint = MIDIEndpointRef(UInt(bitPattern: refCon))
                self.stateLock.lock()
                portName = self.sourceNames[endpoint] ?? getEndpointName(endpoint)
                self.stateLock.unlock()
            } else {
                portName = "MIDI In"
            }
            self.handlePacketList(packetListPtr, portName: portName)
        }
        guard inStatus == noErr else {
            emitJSON(["type": "error", "message": "CoreMIDI input port failed: \(inStatus)"])
            return false
        }

        let outStatus = MIDIOutputPortCreate(client, "MacDeck Output" as CFString, &outputPort)
        guard outStatus == noErr else {
            emitJSON(["type": "error", "message": "CoreMIDI output port failed: \(outStatus)"])
            return false
        }

        // Virtual source: DAWs (Pro Tools, LUNA, Ableton, Logic) receive MIDI from MacDeck here
        MIDISourceCreate(client, VIRTUAL_OUT_NAME as CFString, &virtualSource)

        // Virtual destination: external apps can also send MIDI directly to MacDeck
        MIDIDestinationCreateWithBlock(client, VIRTUAL_IN_NAME as CFString, &virtualDest) { [weak self] packetListPtr, _ in
            self?.handlePacketList(packetListPtr, portName: VIRTUAL_IN_NAME)
        }

        refreshConnections()
        emitJSON([
            "type": "ready",
            "platform": "darwin",
            "virtualOut": VIRTUAL_OUT_NAME,
            "virtualIn": VIRTUAL_IN_NAME
        ])
        emitPorts()
        return true
    }

    func refreshConnections() {
        stateLock.lock()
        defer { stateLock.unlock() }

        var current = Set<MIDIEndpointRef>()
        let count = MIDIGetNumberOfSources()
        for i in 0..<count {
            let src = MIDIGetSource(i)
            if src == 0 || src == virtualSource { continue }
            let name = getEndpointName(src)
            if name == VIRTUAL_OUT_NAME { continue }
            current.insert(src)
            sourceNames[src] = name
            if !connectedSources.contains(src) {
                let refCon = UnsafeMutableRawPointer(bitPattern: UInt(src))
                if MIDIPortConnectSource(inputPort, src, refCon) == noErr {
                    connectedSources.insert(src)
                }
            }
        }

        for old in connectedSources where !current.contains(old) {
            MIDIPortDisconnectSource(inputPort, old)
            connectedSources.remove(old)
            sourceNames.removeValue(forKey: old)
        }
    }

    func emitPorts() {
        var inputs: [[String: Any]] = []
        let srcCount = MIDIGetNumberOfSources()
        for i in 0..<srcCount {
            let src = MIDIGetSource(i)
            if src == 0 || src == virtualSource { continue }
            let name = getEndpointName(src)
            if name == VIRTUAL_OUT_NAME { continue }
            inputs.append([
                "id": Int(src),
                "name": name,
                "manufacturer": getEndpointManufacturer(src),
                "virtual": false
            ])
        }
        inputs.append([
            "id": -1,
            "name": VIRTUAL_IN_NAME,
            "manufacturer": "MacDeck",
            "virtual": true
        ])

        var outputs: [[String: Any]] = [
            [
                "id": -1,
                "name": VIRTUAL_OUT_NAME,
                "manufacturer": "MacDeck",
                "virtual": true
            ]
        ]
        let dstCount = MIDIGetNumberOfDestinations()
        for i in 0..<dstCount {
            let dst = MIDIGetDestination(i)
            if dst == 0 || dst == virtualDest { continue }
            let name = getEndpointName(dst)
            if name == VIRTUAL_IN_NAME { continue }
            outputs.append([
                "id": Int(dst),
                "name": name,
                "manufacturer": getEndpointManufacturer(dst),
                "virtual": false
            ])
        }

        emitJSON([
            "type": "ports",
            "inputs": inputs,
            "outputs": outputs,
            "virtualOut": VIRTUAL_OUT_NAME,
            "virtualIn": VIRTUAL_IN_NAME
        ])
    }

    private func handlePacketList(_ packetListPtr: UnsafePointer<MIDIPacketList>, portName: String) {
        let numPackets = packetListPtr.pointee.numPackets
        guard let packetOffset = MemoryLayout<MIDIPacketList>.offset(of: \MIDIPacketList.packet) else { return }
        var packetPtr = UnsafeRawPointer(packetListPtr)
            .advanced(by: packetOffset)
            .assumingMemoryBound(to: MIDIPacket.self)

        for _ in 0..<numPackets {
            let length = Int(packetPtr.pointee.length)
            if length > 0 {
                var bytes = [UInt8](repeating: 0, count: length)
                let dataOffset = MemoryLayout<MIDIPacket>.offset(of: \MIDIPacket.data) ?? 10
                let dataPtr = UnsafeRawPointer(packetPtr).advanced(by: dataOffset).assumingMemoryBound(to: UInt8.self)
                for idx in 0..<length {
                    bytes[idx] = dataPtr[idx]
                }
                parseMidiBytes(bytes, portName: portName)
            }
            packetPtr = UnsafePointer<MIDIPacket>(MIDIPacketNext(packetPtr))
        }
    }

    private func parseMidiBytes(_ bytes: [UInt8], portName: String) {
        var i = 0
        var runningStatus: UInt8 = 0
        while i < bytes.count {
            let b = bytes[i]
            // Ignore realtime single-byte messages (clock 0xF8, active sensing 0xFE, etc.)
            if b >= 0xF8 {
                i += 1
                continue
            }
            if b == 0xF0 {
                // SysEx
                var end = i + 1
                while end < bytes.count && bytes[end] != 0xF7 {
                    end += 1
                }
                let sliceEnd = min(end + 1, bytes.count)
                let sysex = Array(bytes[i..<sliceEnd]).map { Int($0) }
                emitJSON([
                    "type": "midi_in",
                    "port": portName,
                    "kind": "sysex",
                    "bytes": sysex
                ])
                i = sliceEnd
                continue
            }

            var status = b
            if status >= 0x80 {
                runningStatus = status
                i += 1
            } else {
                status = runningStatus
            }

            let msgType = status & 0xF0
            let channel = Int(status & 0x0F) + 1

            switch msgType {
            case 0x80, 0x90, 0xA0, 0xB0, 0xE0:
                guard i + 1 < bytes.count else { return }
                let d1 = Int(bytes[i])
                let d2 = Int(bytes[i + 1])
                i += 2

                if msgType == 0x90 {
                    let kind = d2 > 0 ? "note_on" : "note_off"
                    emitJSON([
                        "type": "midi_in",
                        "port": portName,
                        "kind": kind,
                        "channel": channel,
                        "number": d1,
                        "value": d2
                    ])
                } else if msgType == 0x80 {
                    emitJSON([
                        "type": "midi_in",
                        "port": portName,
                        "kind": "note_off",
                        "channel": channel,
                        "number": d1,
                        "value": d2
                    ])
                } else if msgType == 0xB0 {
                    emitJSON([
                        "type": "midi_in",
                        "port": portName,
                        "kind": "cc",
                        "channel": channel,
                        "number": d1,
                        "value": d2
                    ])
                } else if msgType == 0xE0 {
                    emitJSON([
                        "type": "midi_in",
                        "port": portName,
                        "kind": "pitch_bend",
                        "channel": channel,
                        "number": 0,
                        "value": (d2 << 7) | d1
                    ])
                }

            case 0xC0, 0xD0:
                guard i < bytes.count else { return }
                let d1 = Int(bytes[i])
                i += 1
                if msgType == 0xC0 {
                    emitJSON([
                        "type": "midi_in",
                        "port": portName,
                        "kind": "pc",
                        "channel": channel,
                        "number": d1,
                        "value": 127
                    ])
                }

            default:
                i += 1
            }
        }
    }

    private func findDestination(named target: String) -> MIDIEndpointRef? {
        let lower = target.lowercased()
        let count = MIDIGetNumberOfDestinations()
        var partialMatch: MIDIEndpointRef? = nil
        for i in 0..<count {
            let dst = MIDIGetDestination(i)
            if dst == 0 || dst == virtualDest { continue }
            let name = getEndpointName(dst)
            if name.lowercased() == lower {
                return dst
            }
            if partialMatch == nil && name.lowercased().contains(lower) {
                partialMatch = dst
            }
        }
        return partialMatch
    }

    func sendBytes(_ rawBytes: [UInt8], port: String) {
        guard !rawBytes.isEmpty else { return }
        let isVirtual = port.isEmpty || port == "__virtual__" || port.lowercased() == VIRTUAL_OUT_NAME.lowercased()

        let bufferSize = max(1024, rawBytes.count + 64)
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: bufferSize, alignment: MemoryLayout<MIDIPacketList>.alignment)
        defer { buffer.deallocate() }

        let packetList = buffer.bindMemory(to: MIDIPacketList.self, capacity: 1)
        let firstPacket = MIDIPacketListInit(packetList)
        _ = rawBytes.withUnsafeBufferPointer { ptr -> UnsafeMutablePointer<MIDIPacket>? in
            guard let base = ptr.baseAddress else { return nil }
            return MIDIPacketListAdd(packetList, bufferSize, firstPacket, 0, rawBytes.count, base)
        }

        if isVirtual {
            MIDIReceived(virtualSource, packetList)
        } else if let dst = findDestination(named: port) {
            MIDISend(outputPort, dst, packetList)
        }
    }

    func handleCommandLine(_ line: String) {
        guard let data = line.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let cmd = obj["cmd"] as? String else {
            return
        }

        switch cmd {
        case "list", "rescan":
            refreshConnections()
            emitPorts()

        case "send":
            let port = (obj["port"] as? String) ?? "__virtual__"
            if let arr = obj["bytes"] as? [Int] {
                let bytes = arr.map { UInt8(clamping: $0) }
                sendBytes(bytes, port: port)
            }

        case "send_batch":
            let port = (obj["port"] as? String) ?? "__virtual__"
            if let messages = obj["messages"] as? [[Int]] {
                for msg in messages {
                    let bytes = msg.map { UInt8(clamping: $0) }
                    sendBytes(bytes, port: port)
                }
            }

        case "quit":
            exit(0)

        default:
            break
        }
    }
}

let bridge = MidiBridge()
guard bridge.start() else {
    exit(1)
}

DispatchQueue.global(qos: .userInteractive).async {
    while let line = readLine(strippingNewline: true) {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty {
            bridge.handleCommandLine(trimmed)
        }
    }
    exit(0)
}

RunLoop.main.run()
