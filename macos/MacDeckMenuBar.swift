import Cocoa
import ApplicationServices

struct HealthInfo: Decodable {
    let ok: Bool
    let port: Int
    let lanIp: String
    let pairingUrl: String
    let studioUrl: String
    let connectedDecks: Int
    let obsConnected: Bool
}

@MainActor
final class MacDeckAppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private var statusMenuItem: NSMenuItem!
    private var clientsMenuItem: NSMenuItem!
    private var serverProcess: Process?
    private var pollTimer: Timer?
    private var latestHealth: HealthInfo?

    private let projectDir: String
    private let port: Int = 8877

    override init() {
        // Walk up from executable path until we locate server/index.js (works from macos/ or MacDeck.app/Contents/MacOS/)
        var dir = URL(fileURLWithPath: CommandLine.arguments[0]).standardizedFileURL.deletingLastPathComponent()
        var found = dir.deletingLastPathComponent().path
        for _ in 0..<5 {
            if FileManager.default.fileExists(atPath: dir.appendingPathComponent("server/index.js").path) {
                found = dir.path
                break
            }
            dir = dir.deletingLastPathComponent()
        }
        self.projectDir = found
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        setupMenuBar()
        ensureServerRunning()
        startHealthPolling()
    }

    func applicationWillTerminate(_ notification: Notification) {
        pollTimer?.invalidate()
        stopOwnedServer()
    }

    private func setupMenuBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            if let img = NSImage(systemSymbolName: "square.grid.2x2.fill", accessibilityDescription: "MacDeck") {
                img.isTemplate = true
                button.image = img
            } else {
                button.title = "MD"
            }
            button.toolTip = "MacDeck — Stream Deck para Android y Mac"
        }

        let menu = NSMenu()

        statusMenuItem = NSMenuItem(title: "Iniciando MacDeck…", action: nil, keyEquivalent: "")
        statusMenuItem.isEnabled = false
        menu.addItem(statusMenuItem)

        clientsMenuItem = NSMenuItem(title: "Móviles conectados: 0", action: nil, keyEquivalent: "")
        clientsMenuItem.isEnabled = false
        menu.addItem(clientsMenuItem)

        menu.addItem(.separator())

        let openStudioItem = NSMenuItem(title: "Abrir MacDeck Studio (Editor y QR)", action: #selector(openStudio), keyEquivalent: "s")
        openStudioItem.target = self
        menu.addItem(openStudioItem)

        let copyUrlItem = NSMenuItem(title: "Copiar enlace para Android", action: #selector(copyPairingUrl), keyEquivalent: "c")
        copyUrlItem.target = self
        menu.addItem(copyUrlItem)

        menu.addItem(.separator())

        let accessItem = NSMenuItem(title: "Permisos de Accesibilidad…", action: #selector(openAccessibilitySettings), keyEquivalent: "")
        accessItem.target = self
        menu.addItem(accessItem)

        let restartItem = NSMenuItem(title: "Reiniciar servidor", action: #selector(restartServer), keyEquivalent: "r")
        restartItem.target = self
        menu.addItem(restartItem)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "Salir de MacDeck", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    private func findNodeBinary() -> String {
        let candidates = [
            "/opt/homebrew/bin/node",
            "/usr/local/bin/node",
            "/usr/bin/node"
        ]
        for path in candidates {
            if FileManager.default.isExecutableFile(atPath: path) {
                return path
            }
        }
        return "/usr/bin/env"
    }

    private func ensureServerRunning() {
        checkHealthOnce { [weak self] info in
            guard let self else { return }
            if let info {
                self.updateMenu(with: info)
            } else {
                self.startServerProcess()
            }
        }
    }

    private func startServerProcess() {
        stopOwnedServer()
        let nodeBin = findNodeBinary()
        let proc = Process()
        proc.currentDirectoryURL = URL(fileURLWithPath: projectDir)
        if nodeBin == "/usr/bin/env" {
            proc.executableURL = URL(fileURLWithPath: "/usr/bin/env")
            proc.arguments = ["node", "server/index.js"]
        } else {
            proc.executableURL = URL(fileURLWithPath: nodeBin)
            proc.arguments = ["server/index.js"]
        }
        proc.standardOutput = FileHandle.nullDevice
        proc.standardError = FileHandle.nullDevice
        do {
            try proc.run()
            self.serverProcess = proc
        } catch {
            statusMenuItem.title = "Error al iniciar Node.js"
        }
    }

    private func stopOwnedServer() {
        if let proc = serverProcess, proc.isRunning {
            proc.terminate()
        }
        serverProcess = nil
    }

    private func startHealthPolling() {
        pollTimer?.invalidate()
        pollTimer = Timer.scheduledTimer(withTimeInterval: 3.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.checkHealthOnce { info in
                    self?.updateMenu(with: info)
                }
            }
        }
    }

    private func checkHealthOnce(completion: @escaping @MainActor (HealthInfo?) -> Void) {
        guard let url = URL(string: "http://127.0.0.1:\(port)/api/health") else {
            completion(nil)
            return
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 1.8
        URLSession.shared.dataTask(with: req) { data, _, _ in
            let parsed = data.flatMap { try? JSONDecoder().decode(HealthInfo.self, from: $0) }
            Task { @MainActor in
                completion(parsed)
            }
        }.resume()
    }

    private func updateMenu(with info: HealthInfo?) {
        latestHealth = info
        if let info {
            statusMenuItem.title = "● Activo en \(info.lanIp):\(info.port)"
            clientsMenuItem.title = "📱 Móviles conectados: \(info.connectedDecks)" + (info.obsConnected ? " · OBS OK" : "")
        } else {
            statusMenuItem.title = "○ Servidor detenido"
            clientsMenuItem.title = "📱 Móviles conectados: 0"
        }
    }

    @objc private func openStudio() {
        let urlStr = latestHealth?.studioUrl ?? "http://127.0.0.1:\(port)/studio/"
        if let url = URL(string: urlStr) {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func copyPairingUrl() {
        guard let urlStr = latestHealth?.pairingUrl else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(urlStr, forType: .string)
    }

    @objc private func openAccessibilitySettings() {
        // Trigger native macOS Accessibility prompt so MacDeck appears in the list
        let key = "AXTrustedCheckOptionPrompt" as CFString
        let options = [key: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(options)
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func restartServer() {
        statusMenuItem.title = "Reiniciando servidor…"
        startServerProcess()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
            self?.checkHealthOnce { info in
                self?.updateMenu(with: info)
            }
        }
    }

    @objc private func quitApp() {
        stopOwnedServer()
        NSApp.terminate(nil)
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = MacDeckAppDelegate()
    app.delegate = delegate
    app.run()
}
