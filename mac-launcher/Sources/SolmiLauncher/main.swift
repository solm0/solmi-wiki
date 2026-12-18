import AppKit

struct TaskDefinition {
  let id: String
  let title: String
  let subtitle: String
  let command: String
  let persistent: Bool
}

final class CommandRunner {
  private(set) var process: Process?
  private let output: (String) -> Void
  private let completed: (Int32) -> Void

  init(output: @escaping (String) -> Void, completed: @escaping (Int32) -> Void) {
    self.output = output
    self.completed = completed
  }

  var isRunning: Bool { process?.isRunning == true }

  func run(_ command: String) {
    stop()
    let task = Process()
    let pipe = Pipe()
    task.executableURL = URL(fileURLWithPath: "/bin/zsh")
    task.arguments = ["-lc", command]
    task.standardOutput = pipe
    task.standardError = pipe

    pipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let data = handle.availableData
      guard !data.isEmpty, let text = String(data: data, encoding: .utf8) else { return }
      DispatchQueue.main.async { self?.output(text) }
    }
    task.terminationHandler = { [weak self] finished in
      pipe.fileHandleForReading.readabilityHandler = nil
      DispatchQueue.main.async {
        self?.completed(finished.terminationStatus)
        self?.process = nil
      }
    }
    do {
      try task.run()
      process = task
    } catch {
      output("Could not start command: \(error.localizedDescription)\n")
      completed(1)
    }
  }

  func stop() {
    guard let process, process.isRunning else { return }
    process.terminate()
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
  private let workspace = "/Users/solmi/projects/solmi-wiki"
  private var runners: [String: CommandRunner] = [:]
  private var buttons: [String: NSButton] = [:]
  private var statuses: [String: NSTextField] = [:]
  private var logView: NSTextView!

  private let tasks = [
    TaskDefinition(id: "back", title: "Back 실행", subtitle: "back · npm run dev", command: "cd back && npm run dev", persistent: true),
    TaskDefinition(id: "dashboard", title: "Dashboard 실행", subtitle: "dashboard · npm run dev", command: "cd dashboard && npm run dev", persistent: true),
    TaskDefinition(id: "front", title: "Front 실행", subtitle: "front · npm run dev", command: "cd front && npm run dev", persistent: true),
    TaskDefinition(id: "deploy", title: "Front 재배포", subtitle: "Vercel production build & deploy", command: "cd front && npx vercel@latest build --prod && npx vercel deploy --prebuilt --prod --archive=tgz", persistent: false)
  ]

  func applicationDidFinishLaunching(_ notification: Notification) {
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 720, height: 620), styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
    window.title = "Solmi Wiki Launcher"
    window.center()
    window.contentView = makeContentView()
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    runners.values.forEach { $0.stop() }
    return .terminateNow
  }

  private func makeContentView() -> NSView {
    let root = NSView()
    root.translatesAutoresizingMaskIntoConstraints = false

    let heading = NSTextField(labelWithString: "Solmi Wiki")
    heading.font = .systemFont(ofSize: 26, weight: .bold)
    let description = NSTextField(labelWithString: "로컬 개발 서버와 프로덕션 배포를 한곳에서 실행합니다.")
    description.textColor = .secondaryLabelColor

    let taskStack = NSStackView()
    taskStack.orientation = .vertical
    taskStack.spacing = 10
    tasks.forEach { taskStack.addArrangedSubview(makeTaskRow($0)) }

    let logHeading = NSTextField(labelWithString: "실행 로그")
    logHeading.font = .systemFont(ofSize: 14, weight: .semibold)
    let scroll = NSScrollView()
    scroll.hasVerticalScroller = true
    scroll.borderType = .bezelBorder
    logView = NSTextView()
    logView.isEditable = false
    logView.font = NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
    logView.backgroundColor = NSColor.textBackgroundColor
    scroll.documentView = logView

    let stack = NSStackView(views: [heading, description, taskStack, logHeading, scroll])
    stack.orientation = .vertical
    stack.alignment = .leading
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    root.addSubview(stack)
    NSLayoutConstraint.activate([
      stack.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 24),
      stack.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -24),
      stack.topAnchor.constraint(equalTo: root.topAnchor, constant: 24),
      stack.bottomAnchor.constraint(equalTo: root.bottomAnchor, constant: -24),
      taskStack.widthAnchor.constraint(equalTo: stack.widthAnchor),
      scroll.widthAnchor.constraint(equalTo: stack.widthAnchor),
      scroll.heightAnchor.constraint(greaterThanOrEqualToConstant: 210)
    ])
    return root
  }

  private func makeTaskRow(_ task: TaskDefinition) -> NSView {
    let title = NSTextField(labelWithString: task.title)
    title.font = .systemFont(ofSize: 15, weight: .semibold)
    let subtitle = NSTextField(labelWithString: task.subtitle)
    subtitle.font = .monospacedSystemFont(ofSize: 11, weight: .regular)
    subtitle.textColor = .secondaryLabelColor
    let labels = NSStackView(views: [title, subtitle])
    labels.orientation = .vertical
    labels.spacing = 3
    let status = NSTextField(labelWithString: "대기 중")
    status.textColor = .secondaryLabelColor
    status.alignment = .right
    statuses[task.id] = status

    let button = NSButton(title: task.persistent ? "실행" : "배포", target: self, action: #selector(runTask(_:)))
    button.identifier = NSUserInterfaceItemIdentifier(task.id)
    button.bezelStyle = .rounded
    buttons[task.id] = button
    let row = NSStackView(views: [labels, status, button])
    row.orientation = .horizontal
    row.alignment = .centerY
    row.spacing = 16
    status.widthAnchor.constraint(equalToConstant: 72).isActive = true
    button.widthAnchor.constraint(equalToConstant: 76).isActive = true
    row.widthAnchor.constraint(equalToConstant: 672).isActive = true
    return row
  }

  @objc private func runTask(_ sender: NSButton) {
    guard let id = sender.identifier?.rawValue, let task = tasks.first(where: { $0.id == id }) else { return }
    if runners[id]?.isRunning == true {
      append("\nStopping \(task.title)…\n")
      runners[id]?.stop()
      return
    }
    append("\n$ cd \(workspace) && \(task.command)\n\n")
    statuses[id]?.stringValue = task.persistent ? "실행 중" : "배포 중"
    statuses[id]?.textColor = .systemBlue
    sender.title = task.persistent ? "중지" : "진행 중"
    sender.isEnabled = task.persistent
    let runner = CommandRunner(output: { [weak self] text in self?.append(text) }, completed: { [weak self] code in
      guard let self else { return }
      let didSucceed = code == 0
      self.statuses[id]?.stringValue = didSucceed ? "완료" : (task.persistent ? "중지됨" : "실패")
      self.statuses[id]?.textColor = didSucceed ? .systemGreen : .systemRed
      self.buttons[id]?.title = task.persistent ? "실행" : "배포"
      self.buttons[id]?.isEnabled = true
      self.append("\n[\(task.title) exited with code \(code)]\n")
    })
    runners[id] = runner
    runner.run("cd \(shellQuote(workspace)) && \(task.command)")
  }

  private func append(_ text: String) {
    logView.textStorage?.append(NSAttributedString(string: text))
    logView.scrollToEndOfDocument(nil)
  }

  private func shellQuote(_ value: String) -> String {
    "'\(value.replacingOccurrences(of: "'", with: "'\\\"'\\\"'"))'"
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
