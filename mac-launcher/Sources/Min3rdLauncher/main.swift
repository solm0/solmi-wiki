import AppKit
import Darwin
import SwiftUI

struct ProcessIdentity: Codable, Hashable {
  let pid: Int32
  let seconds: Int64
  let microseconds: Int32
}

func processIdentity(_ pid: Int32) -> ProcessIdentity? {
  var name: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, pid]
  var info = kinfo_proc()
  var size = MemoryLayout<kinfo_proc>.size
  guard sysctl(&name, u_int(name.count), &info, &size, nil, 0) == 0, size > 0 else { return nil }
  return ProcessIdentity(pid: pid, seconds: Int64(info.kp_proc.p_starttime.tv_sec), microseconds: Int32(info.kp_proc.p_starttime.tv_usec))
}

func descendants(of roots: [Int32]) -> [ProcessIdentity] {
  var name: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_ALL, 0]
  var size = 0
  guard sysctl(&name, u_int(name.count), nil, &size, nil, 0) == 0 else { return roots.compactMap(processIdentity) }
  var entries = [kinfo_proc](repeating: kinfo_proc(), count: size / MemoryLayout<kinfo_proc>.stride + 128)
  size = entries.count * MemoryLayout<kinfo_proc>.stride
  guard sysctl(&name, u_int(name.count), &entries, &size, nil, 0) == 0 else { return roots.compactMap(processIdentity) }
  let active = entries.prefix(size / MemoryLayout<kinfo_proc>.stride)
  var ids = Set(roots)
  var changed = true
  while changed {
    changed = false
    for entry in active where ids.contains(entry.kp_eproc.e_ppid) {
      if ids.insert(entry.kp_proc.p_pid).inserted { changed = true }
    }
  }
  return ids.compactMap(processIdentity)
}

struct OwnedProcess: Codable {
  let owner: ProcessIdentity
  let leader: ProcessIdentity
}

final class OwnedProcessStore {
  private let key = "ownedProcessGroupsV1"
  private var records: [OwnedProcess] = []
  private let owner = processIdentity(getpid())

  init() {
    if let data = UserDefaults.standard.data(forKey: key), let saved = try? JSONDecoder().decode([OwnedProcess].self, from: data) { records = saved }
  }

  private func save() {
    if let data = try? JSONEncoder().encode(records) { UserDefaults.standard.set(data, forKey: key) }
  }

  func remember(_ pid: Int32) {
    guard let owner, let leader = processIdentity(pid), getpgid(pid) == pid else { return }
    records.append(OwnedProcess(owner: owner, leader: leader))
    save()
  }

  func cleanPrevious() {
    records = records.filter { record in
      if processIdentity(record.owner.pid) == record.owner { return true }
      if processIdentity(record.owner.pid) == nil && (kill(record.owner.pid, 0) == 0 || errno == EPERM) { return true }
      guard processIdentity(record.leader.pid) == record.leader, getpgid(record.leader.pid) == record.leader.pid else { return false }
      return kill(-record.leader.pid, SIGTERM) != 0
    }
    save()
  }

  func forget(_ pid: Int32) {
    records.removeAll { $0.leader.pid == pid && $0.owner == owner }
    save()
  }
}

func listeners(on port: Int) throws -> [ProcessIdentity] {
  let command = Process()
  let output = Pipe()
  let errors = Pipe()
  command.executableURL = URL(fileURLWithPath: "/usr/sbin/lsof")
  command.arguments = ["-nP", "-t", "-iTCP:\(port)", "-sTCP:LISTEN"]
  command.standardOutput = output
  command.standardError = errors
  try command.run()
  let data = output.fileHandleForReading.readDataToEndOfFile()
  let errorData = errors.fileHandleForReading.readDataToEndOfFile()
  command.waitUntilExit()
  guard errorData.isEmpty, command.terminationStatus == 0 || command.terminationStatus == 1 else { throw NSError(domain: "lsof", code: Int(command.terminationStatus), userInfo: [NSLocalizedDescriptionKey: String(decoding: errorData, as: UTF8.self)]) }
  let pids = Set(String(decoding: data, as: UTF8.self).split(whereSeparator: \.isNewline).compactMap { Int32($0) })
  let identities = pids.compactMap(processIdentity)
  guard identities.count == pids.count else { throw NSError(domain: "process identity", code: 1) }
  return identities.sorted { $0.pid < $1.pid }
}

func processPath(_ pid: Int32) -> String {
  var path = [CChar](repeating: 0, count: 4096)
  let count = proc_pidpath(pid, &path, UInt32(path.count))
  return count > 0 ? String(cString: path) : "Unknown"
}

func processDirectory(_ pid: Int32) -> String {
  let command = Process()
  let output = Pipe()
  command.executableURL = URL(fileURLWithPath: "/usr/sbin/lsof")
  command.arguments = ["-nP", "-a", "-p", String(pid), "-d", "cwd", "-Fn"]
  command.standardOutput = output
  command.standardError = FileHandle.nullDevice
  guard (try? command.run()) != nil else { return "Unknown" }
  let data = output.fileHandleForReading.readDataToEndOfFile()
  command.waitUntilExit()
  return String(decoding: data, as: UTF8.self).split(whereSeparator: \.isNewline).first(where: { $0.hasPrefix("n") }).map { String($0.dropFirst()) } ?? "Unknown"
}

final class LogTextView: NSTextView {
  override func copy(_ sender: Any?) {
    let range = selectedRange()
    guard range.length > 0, NSMaxRange(range) <= (string as NSString).length else { return }
    let selected = (string as NSString).substring(with: range)
      .replacingOccurrences(of: "\r\n", with: "\n")
      .replacingOccurrences(of: "\r", with: "\n")
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(selected, forType: .string)
  }
}

struct TaskDefinition {
  let id: String
  let title: String
  let group: String
  let command: String
  let scripts: [(String, String)]
  let persistent: Bool
  let url: String?
}

final class CommandRunner {
  private(set) var process: Process?
  private let output: (String) -> Void
  private let completed: (Int32) -> Void
  private let started: (Int32) -> Void

  init(output: @escaping (String) -> Void, started: @escaping (Int32) -> Void, completed: @escaping (Int32) -> Void) {
    self.output = output
    self.started = started
    self.completed = completed
  }

  var isRunning: Bool { process?.isRunning == true }

  func run(_ command: String) {
    let task = Process()
    let pipe = Pipe()
    task.executableURL = URL(fileURLWithPath: "/bin/zsh")
    task.arguments = ["-lc", command]
    task.standardOutput = pipe
    task.standardError = pipe
    pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let data = handle.availableData
      guard !data.isEmpty else { return }
      let text = String(decoding: data, as: UTF8.self)
      DispatchQueue.main.async { self?.output(text) }
    }
    task.terminationHandler = { [weak self] finished in
      pipe.fileHandleForReading.readabilityHandler = nil
      let remainder = pipe.fileHandleForReading.readDataToEndOfFile()
      DispatchQueue.main.async {
        if !remainder.isEmpty { self?.output(String(decoding: remainder, as: UTF8.self)) }
        self?.process = nil
        self?.completed(finished.terminationStatus)
      }
    }
    do { try task.run(); process = task; started(task.processIdentifier) }
    catch { output("Could not start command: \(error.localizedDescription)\n"); completed(1) }
  }

  func stop() {
    guard let process, process.isRunning else { return }
    if kill(-process.processIdentifier, SIGTERM) != 0 { process.terminate() }
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
  private var workspace = ""
  private var runners: [String: CommandRunner] = [:]
  private var buttons: [String: NSButton] = [:]
  private var statuses: [String: NSTextField] = [:]
  private var links: [String: NSButton] = [:]
  private var stopping: Set<String> = []
  private var logView: NSTextView!
  private var window: NSWindow?
  private let ownedProcesses = OwnedProcessStore()
  private var preparing: Set<String> = []
  private var terminating = false
  private var trackedProcesses: Set<ProcessIdentity> = []
  private var trackingTimer: Timer?

  private let tasks = [
    TaskDefinition(id: "export", title: "Generate Front Data", group: "Data", command: "cd dashboard && npm run export:front", scripts: [("dashboard", "export:front"), ("front", "index:search")], persistent: false, url: nil),
    // TaskDefinition(id: "back", title: "Back (Legacy)", group: "Servers", command: "cd back && npm run dev", scripts: [("back", "dev")], persistent: true, url: "http://localhost:3000"),
    TaskDefinition(id: "dashboard", title: "Dashboard", group: "Servers", command: "cd dashboard && npm run dev", scripts: [("dashboard", "dev")], persistent: true, url: "http://localhost:3002"),
    TaskDefinition(id: "front", title: "Front", group: "Servers", command: "cd front && npm run dev", scripts: [("front", "dev"), ("dashboard", "watch:public")], persistent: true, url: "http://localhost:3001"),
    TaskDefinition(id: "metadata-lab", title: "Metadata Lab", group: "Servers", command: "node photobook-lab/server.mjs", scripts: [], persistent: true, url: "http://127.0.0.1:4177"),
    TaskDefinition(id: "deploy", title: "Redeploy Front", group: "Deployment", command: "cd dashboard && npm run publish", scripts: [("dashboard", "publish"), ("dashboard", "export:front"), ("front", "index:search")], persistent: false, url: nil)
  ]

  func applicationDidFinishLaunching(_ notification: Notification) {
    let workspaceURL: URL
    do {
      workspaceURL = try Workspace.resolve(environment: ProcessInfo.processInfo.environment, bundledPath: Bundle.main.object(forInfoDictionaryKey: "Min3rdWorkspace") as? String)
      workspace = workspaceURL.path
    } catch {
      let alert = NSAlert()
      alert.messageText = "Workspace not found"
      alert.informativeText = error.localizedDescription
      alert.runModal()
      NSApp.terminate(nil)
      return
    }
    ownedProcesses.cleanPrevious()
    trackingTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.refreshTrackedProcesses() }
    let menu = NSMenu()
    let appItem = NSMenuItem()
    let appMenu = NSMenu()
    appMenu.addItem(withTitle: "Quit Min3rd Launcher", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appItem.submenu = appMenu
    menu.addItem(appItem)
    let editItem = NSMenuItem()
    let editMenu = NSMenu(title: "Edit")
    editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    editItem.submenu = editMenu
    menu.addItem(editItem)
    NSApp.mainMenu = menu
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1000, height: 700), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.contentMinSize = NSSize(width: 1000, height: 600)
    window.isReleasedWhenClosed = false
    self.window = window
    window.title = "Min3rd Launcher"
    window.center()
    window.contentView = NSHostingView(rootView: LauncherShell(servers: makeContentView(), workspace: workspaceURL))
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    if terminating { return .terminateLater }
    terminating = true
    trackingTimer?.invalidate()
    refreshTrackedProcesses()
    let owned = Array(trackedProcesses)
    runners.values.forEach { $0.stop() }
    for process in owned where processIdentity(process.pid) == process { _ = kill(process.pid, SIGTERM) }
    guard !owned.isEmpty else { return .terminateNow }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      for process in owned where processIdentity(process.pid) == process { _ = kill(process.pid, SIGKILL) }
      sender.reply(toApplicationShouldTerminate: true)
    }
    return .terminateLater
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

  private func refreshTrackedProcesses() {
    trackedProcesses = trackedProcesses.filter { processIdentity($0.pid) == $0 }
    let roots = runners.values.compactMap { $0.process?.processIdentifier } + trackedProcesses.map(\.pid)
    trackedProcesses.formUnion(descendants(of: roots))
  }

  private func script(_ directory: String, _ name: String) -> String {
    let url = URL(fileURLWithPath: workspace).appendingPathComponent(directory).appendingPathComponent("package.json")
    guard let data = try? Data(contentsOf: url),
          let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
          let scripts = json["scripts"] as? [String: String], let value = scripts[name] else { return "(script not found)" }
    return value
  }

  private func makeContentView() -> NSView {
    let root = NSView()
    let heading = NSTextField(labelWithString: "Min3rd Launcher")
    heading.font = .systemFont(ofSize: 24, weight: .bold)
    heading.translatesAutoresizingMaskIntoConstraints = false
    var columns: [NSStackView] = []
    for group in ["Data", "Servers", "Deployment"] {
      let column = NSStackView()
      column.orientation = .vertical
      column.alignment = .leading
      column.spacing = 10
      column.translatesAutoresizingMaskIntoConstraints = false
      column.setContentHuggingPriority(.required, for: .vertical)
      let label = NSTextField(labelWithString: group)
      label.font = .systemFont(ofSize: 14, weight: .bold)
      column.addArrangedSubview(label)
      for task in tasks where task.group == group {
        let row = makeTaskRow(task)
        column.addArrangedSubview(row)
        row.widthAnchor.constraint(equalTo: column.widthAnchor).isActive = true
      }
      columns.append(column)
    }
    let logHeading = NSTextField(labelWithString: "Log")
    logHeading.font = .systemFont(ofSize: 14, weight: .semibold)
    logHeading.translatesAutoresizingMaskIntoConstraints = false
    let scroll = NSScrollView()
    scroll.translatesAutoresizingMaskIntoConstraints = false
    scroll.hasVerticalScroller = true
    scroll.borderType = .bezelBorder
    logView = LogTextView(frame: NSRect(x: 0, y: 0, width: 900, height: 200))
    logView.isEditable = false
    logView.isSelectable = true
    logView.isVerticallyResizable = true
    logView.autoresizingMask = [.width]
    logView.textContainer?.widthTracksTextView = true
    logView.font = .monospacedSystemFont(ofSize: 12, weight: .regular)
    scroll.documentView = logView
    root.addSubview(heading)
    columns.forEach { root.addSubview($0) }
    root.addSubview(logHeading)
    root.addSubview(scroll)
    NSLayoutConstraint.activate([
      heading.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 20),
      heading.topAnchor.constraint(equalTo: root.topAnchor, constant: 16),
      columns[0].leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 20),
      columns[1].leadingAnchor.constraint(equalTo: columns[0].trailingAnchor, constant: 20),
      columns[2].leadingAnchor.constraint(equalTo: columns[1].trailingAnchor, constant: 20),
      columns[2].trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -20),
      columns[1].widthAnchor.constraint(equalTo: columns[0].widthAnchor),
      columns[2].widthAnchor.constraint(equalTo: columns[0].widthAnchor),
      logHeading.leadingAnchor.constraint(equalTo: columns[0].leadingAnchor),
      scroll.leadingAnchor.constraint(equalTo: columns[0].leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: columns[2].trailingAnchor),
      scroll.topAnchor.constraint(equalTo: logHeading.bottomAnchor, constant: 8),
      scroll.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -16),
      scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: 120)
    ])
    for column in columns {
      column.topAnchor.constraint(equalTo: heading.bottomAnchor, constant: 24).isActive = true
      logHeading.topAnchor.constraint(greaterThanOrEqualTo: column.bottomAnchor, constant: 8).isActive = true
    }
    let compactSpacing = logHeading.topAnchor.constraint(equalTo: columns[0].bottomAnchor, constant: 8)
    compactSpacing.priority = .defaultLow
    compactSpacing.isActive = true
    return root
  }

  private func makeTaskRow(_ task: TaskDefinition) -> NSView {
    let title = NSTextField(labelWithString: task.title)
    title.font = .systemFont(ofSize: 14, weight: .semibold)
    let command = NSTextField(wrappingLabelWithString: task.command + (task.id == "front" ? "\ncd dashboard && npm run watch:public" : ""))
    command.font = .monospacedSystemFont(ofSize: 11, weight: .regular)
    command.textColor = NSColor.labelColor.withAlphaComponent(0.5)
    command.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    let details = NSTextField(wrappingLabelWithString: task.scripts.map { "\($0.0)/\($0.1): \(script($0.0, $0.1))" }.joined(separator: "\n"))
    details.font = .monospacedSystemFont(ofSize: 10, weight: .regular)
    details.textColor = NSColor.secondaryLabelColor.withAlphaComponent(0.2)
    details.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    let status = NSTextField(labelWithString: "Idle")
    status.textColor = .secondaryLabelColor
    statuses[task.id] = status
    let button = NSButton(title: "Run", target: self, action: #selector(runTask(_:)))
    button.identifier = NSUserInterfaceItemIdentifier(task.id)
    buttons[task.id] = button
    let header = NSStackView(views: [title, status, button])
    header.orientation = .horizontal
    header.alignment = .centerY
    header.spacing = 6
    title.setContentHuggingPriority(.defaultLow, for: .horizontal)
    let row = NSStackView(views: task.scripts.isEmpty ? [header, command] : [header, command, details])
    row.orientation = .vertical
    row.alignment = .leading
    row.spacing = 3
    header.widthAnchor.constraint(equalTo: row.widthAnchor).isActive = true
    command.widthAnchor.constraint(equalTo: row.widthAnchor).isActive = true
    if !task.scripts.isEmpty { details.widthAnchor.constraint(equalTo: row.widthAnchor).isActive = true }
    if let url = task.url {
      let link = NSButton(title: url, target: self, action: #selector(openURL(_:)))
      link.bezelStyle = .inline
      link.identifier = NSUserInterfaceItemIdentifier(url)
      link.isHidden = true
      links[task.id] = link
      row.addArrangedSubview(link)
    }
    return row
  }

  @objc private func openURL(_ sender: NSButton) {
    if let value = sender.identifier?.rawValue, let url = URL(string: value) { NSWorkspace.shared.open(url) }
  }

  @objc private func runTask(_ sender: NSButton) {
    guard let id = sender.identifier?.rawValue, let task = tasks.first(where: { $0.id == id }) else { return }
    if runners[id]?.isRunning == true {
      stopping.insert(id)
      append("\nStopping \(task.title)…\n")
      runners[id]?.stop()
      if id == "front" { runners["front-watch"]?.stop() }
      return
    }
    guard !preparing.contains(id) else { return }
    if let url = task.url, let port = URL(string: url)?.port {
      do {
        let occupied = try listeners(on: port)
        if !occupied.isEmpty {
          let alert = NSAlert()
          alert.messageText = "Port \(port) is already in use"
          alert.informativeText = occupied.map { "PID \($0.pid): \(processPath($0.pid))\nWorking directory: \(processDirectory($0.pid))" }.joined(separator: "\n") + "\n\nOpen the existing server, or stop the listed processes and restart."
          alert.addButton(withTitle: "Open Existing Server")
          alert.addButton(withTitle: "Stop and Restart")
          alert.addButton(withTitle: "Cancel")
          switch alert.runModal() {
          case .alertFirstButtonReturn:
            if let address = URL(string: url) { NSWorkspace.shared.open(address) }
          case .alertSecondButtonReturn:
            do {
              guard try listeners(on: port) == occupied, occupied.allSatisfy({ processIdentity($0.pid) == $0 }) else {
                append("\n[Cancelled because the processes using the port changed.]\n")
                return
              }
              for process in occupied {
                guard processIdentity(process.pid) == process, kill(process.pid, SIGTERM) == 0 else {
                  append("\n[Failed to stop PID \(process.pid).]\n")
                  return
                }
              }
              preparing.insert(id)
              sender.isEnabled = false
              waitForPort(port, task: task, sender: sender, attempts: 50, original: occupied, mayForce: true)
            } catch { append("\n[Failed to check port: \(error.localizedDescription)]\n") }
          default: break
          }
          return
        }
      } catch {
        append("\n[Failed to check port: \(error.localizedDescription)]\n")
        return
      }
    }
    launchTask(task, sender: sender)
  }

  private func waitForPort(_ port: Int, task: TaskDefinition, sender: NSButton, attempts: Int, original: [ProcessIdentity], mayForce: Bool) {
    var current: [ProcessIdentity]
    do {
      current = try listeners(on: port)
      if current.isEmpty {
        preparing.remove(task.id)
        sender.isEnabled = true
        launchTask(task, sender: sender)
        return
      }
    } catch {
      preparing.remove(task.id)
      sender.isEnabled = true
      append("\n[Failed to check port: \(error.localizedDescription)]\n")
      return
    }
    guard attempts > 0 else {
      if mayForce, current.allSatisfy({ original.contains($0) && processIdentity($0.pid) == $0 }) {
        let alert = NSAlert()
        alert.messageText = "The server did not stop"
        alert.informativeText = "Force quit PID \(current.map { String($0.pid) }.joined(separator: ", ")) on port \(port)? Unsaved work may be lost."
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Force Quit and Restart")
        if alert.runModal() == .alertSecondButtonReturn {
          do {
            guard try listeners(on: port) == current else { throw NSError(domain: "The processes using the port changed", code: 1) }
            for process in current {
              guard processIdentity(process.pid) == process, kill(process.pid, SIGKILL) == 0 else { throw NSError(domain: "Force quit failed", code: Int(errno)) }
            }
            waitForPort(port, task: task, sender: sender, attempts: 30, original: original, mayForce: false)
            return
          } catch { append("\n[Force quit failed: \(error.localizedDescription)]\n") }
        }
      }
      preparing.remove(task.id)
      sender.isEnabled = true
      append("\n[Did not restart because port \(port) is still in use.]\n")
      return
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self, weak sender] in
      guard let self, let sender else { return }
      self.waitForPort(port, task: task, sender: sender, attempts: attempts - 1, original: original, mayForce: mayForce)
    }
  }

  private func launchTask(_ task: TaskDefinition, sender: NSButton) {
    let id = task.id
    statuses[id]?.stringValue = "Running"
    statuses[id]?.textColor = .systemBlue
    sender.title = task.persistent ? "Stop" : "Running"
    sender.isEnabled = task.persistent
    links[id]?.isHidden = false
    start(id: id, command: task.command) { [weak self] code in
      guard let self else { return }
      if id == "front" { self.runners["front-watch"]?.stop() }
      let stopped = self.stopping.remove(id) != nil
      self.statuses[id]?.stringValue = stopped ? "Stopped" : (code == 0 ? "Completed" : "Failed")
      self.statuses[id]?.textColor = stopped ? .secondaryLabelColor : (code == 0 ? .systemGreen : .systemRed)
      self.buttons[id]?.title = "Run"
      self.buttons[id]?.isEnabled = true
      self.links[id]?.isHidden = true
    }
    if id == "front", runners[id]?.isRunning == true {
      start(id: "front-watch", command: "cd dashboard && npm run watch:public") { [weak self] code in
        guard let self, self.runners["front"]?.isRunning == true, !self.stopping.contains("front") else { return }
        self.append("\n[Watcher stopped; stopping Front to avoid stale data.]\n")
        self.runners["front"]?.stop()
      }
    }
  }

  private func start(id: String, command: String, finished: @escaping (Int32) -> Void) {
    append("\n$ \(command)\n")
    var processID: Int32?
    let runner = CommandRunner(output: { [weak self] text in self?.append("[\(id)] \(text)") }, started: { [weak self] pid in
      processID = pid
      self?.ownedProcesses.remember(pid)
    }, completed: { [weak self] code in
      if let processID { self?.ownedProcesses.forget(processID) }
      self?.append("\n[\(id) exited with code \(code)]\n")
      finished(code)
    })
    runners[id] = runner
    runner.run("cd '\(workspace.replacingOccurrences(of: "'", with: "'\\\"'\\\"'"))' && \(command)")
    refreshTrackedProcesses()
  }

  private func append(_ text: String) {
    logView.textStorage?.append(NSAttributedString(string: text, attributes: [.font: NSFont.monospacedSystemFont(ofSize: 12, weight: .regular), .foregroundColor: NSColor.textColor]))
    logView.scrollToEndOfDocument(nil)
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
