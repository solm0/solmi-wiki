import AppKit
import SwiftUI

private enum AgentStyle {
  static let title = Font.system(size: 22, weight: .bold)
  static let section = Font.system(size: 14, weight: .semibold)
  static let item = Font.system(size: 14, weight: .medium)
  static let secondary = Font.system(size: 12)
  static let space: CGFloat = 16
}

private struct ServersView: NSViewRepresentable {
  let view: NSView
  func makeNSView(context: Context) -> NSView { view }
  func updateNSView(_ nsView: NSView, context: Context) {}
}

// Handle only right-clicks so the list's normal selection does not change.
private struct RightClickDelete: NSViewRepresentable {
  let onDelete: () -> Void
  func makeNSView(context: Context) -> RightClickDeleteView { RightClickDeleteView() }
  func updateNSView(_ view: RightClickDeleteView, context: Context) { view.onDelete = onDelete }
}

private final class RightClickDeleteView: NSView {
  var onDelete: (() -> Void)?
  override func hitTest(_ point: NSPoint) -> NSView? {
    guard NSApp.currentEvent?.type == .rightMouseDown, bounds.contains(convert(point, from: superview)) else { return nil }
    return self
  }
  override func rightMouseDown(with event: NSEvent) {
    let menu = NSMenu()
    let item = NSMenuItem(title: "Delete", action: #selector(deleteItem), keyEquivalent: "")
    item.target = self
    menu.addItem(item)
    NSMenu.popUpContextMenu(menu, with: event, for: self)
  }
  @objc private func deleteItem() { onDelete?() }
}

struct LauncherShell: View {
  let servers: NSView
  @State private var page = "Generate"
  @StateObject private var agent: AgentState

  init(servers: NSView, workspace: URL) {
    self.servers = servers
    _agent = StateObject(wrappedValue: AgentState(workspace: workspace))
  }
  var body: some View {
    HStack(spacing: 0) {
      VStack(alignment: .leading, spacing: 8) {
        Text("Min3rd").font(AgentStyle.section).padding(.bottom, 12)
        Text("Agent").font(AgentStyle.secondary).foregroundStyle(.secondary)
        ForEach(["Generate", "Annotations", "Threads"], id: \.self) { name in
          Button { page = name; agent.refresh(page) } label: {
            Text(name).frame(maxWidth: .infinity, alignment: .leading).padding(7).background(page == name ? Color.primary.opacity(0.09) : Color.clear).cornerRadius(5)
          }.buttonStyle(.plain)
        }
        Divider().padding(.vertical, 5)
        Button { page = "Servers" } label: { Text("Servers").frame(maxWidth: .infinity, alignment: .leading).padding(7).background(page == "Servers" ? Color.primary.opacity(0.09) : Color.clear).cornerRadius(5) }.buttonStyle(.plain)
        Spacer()
      }.padding(16).frame(width: 150).background(Color(nsColor: .controlBackgroundColor))
      Divider()
      if page == "Servers" { ServersView(view: servers) }
      else { AgentPage(page: $page, state: agent) }
    }.onAppear { agent.refresh("Generate") }
  }
}

final class AgentState: ObservableObject {
  typealias Row = [String: Any]
  enum Operation { case signIn, generate, compare, send }
  @Published var models: [String] = []
  @Published var ollamaModels: [String] = []
  @Published var chatModels: [String] = []
  @Published var chatSession: Row = [:]
  @Published var noCreditConfirmed = false
  @Published var comparisonOllama = ""
  @Published var comparisonChat = ""
  @Published var comparison: [Row] = []
  @Published var model = ""
  @Published var posts: [Row] = []
  @Published var annotations: [Row] = []
  @Published var generated: [Row] = []
  @Published var threads: [Row] = []
  @Published var messages: [Row] = []
  @Published var generationRun: Row?
  @Published var lastGeneration: Row?
  @Published var postID = ""
  @Published var annotationID = ""
  @Published var threadID = ""
  @Published var pendingAnnotationID = ""
  @Published var search = ""
  @Published var draft = ""
  @Published var error = ""
  @Published var activeOperation: Operation?
  var busy: Bool { activeOperation != nil }
  private let directory: URL

  init(workspace: URL) {
    directory = workspace.appendingPathComponent("dashboard", isDirectory: true)
  }

  func request(_ payload: [String: Any], operation: Operation? = nil, done: @escaping (Any) -> Void) {
    error = ""
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let process = Process(); process.executableURL = URL(fileURLWithPath: "/bin/zsh")
        process.arguments = ["-lc", "exec ./node_modules/.bin/tsx scripts/learning-agent.ts"]
        process.currentDirectoryURL = self.directory
        let input = Pipe(), output = Pipe(), errors = Pipe()
        process.standardInput = input; process.standardOutput = output; process.standardError = errors
        try process.run(); input.fileHandleForWriting.write(try JSONSerialization.data(withJSONObject: payload)); try input.fileHandleForWriting.close()
        let data = output.fileHandleForReading.readDataToEndOfFile(); process.waitUntilExit()
        let response = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard response?["ok"] as? Bool == true else {
          let stderr = String(data: errors.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
          throw NSError(domain: "Agent", code: 1, userInfo: [NSLocalizedDescriptionKey: response?["error"] as? String ?? (stderr.isEmpty ? "The agent service failed." : stderr)])
        }
        DispatchQueue.main.async { done(response?["data"] ?? NSNull()) }
      } catch { DispatchQueue.main.async { if let operation, self.activeOperation == operation { self.activeOperation = nil }; self.error = error.localizedDescription } }
    }
  }
  func refresh(_ page: String) {
    if page == "Generate" { loadModels(); searchPosts() }
    if page == "Annotations" { loadAnnotations() }
    if page == "Threads" { loadThreads() }
  }
  func rebuildModels() { models = ollamaModels + chatModels; if !models.contains(model) { model = models.first ?? "" }; if !ollamaModels.contains(comparisonOllama) { comparisonOllama = ollamaModels.first ?? "" }; if !chatModels.contains(comparisonChat) { comparisonChat = chatModels.first ?? "" } }
  func loadModels() {
    request(["action": "models"]) { value in self.ollamaModels = value as? [String] ?? []; self.rebuildModels() }
    request(["action": "chatgptStatus"]) { value in self.chatSession = value as? Row ?? [:]; if self.chatSession["sharing"] as? Bool == true { self.loadChatModels() } else { self.chatModels = []; self.rebuildModels() } }
  }
  func loadChatModels() { request(["action": "chatgptModels"]) { value in self.chatModels = (value as? [Row] ?? []).compactMap { ($0["slug"] as? String).map { "chatgpt:" + $0 } }; self.rebuildModels() } }
  func signIn() { activeOperation = .signIn; request(["action": "chatgptSignIn"], operation: .signIn) { value in self.activeOperation = nil; self.chatSession = value as? Row ?? [:]; if self.chatSession["sharing"] as? Bool == true { self.loadChatModels() } else { self.error = "ChatGPT plan usage was not enabled." } } }
  func disconnect() { request(["action": "chatgptDisconnect"]) { _ in self.chatSession = [:]; self.chatModels = []; self.noCreditConfirmed = false; self.rebuildModels() } }
  func searchPosts() { request(["action": "posts", "search": search]) { self.posts = $0 as? [Row] ?? [] } }
  func loadAnnotations() { request(["action": "annotations"]) { self.annotations = $0 as? [Row] ?? [] } }
  func loadThreads() { request(["action": "threads"]) { self.threads = $0 as? [Row] ?? [] } }
  func loadGenerationRun(_ id: String) { request(["action": "generationRun", "id": id]) { self.generationRun = $0 as? Row } }
  func loadMessages() { guard !threadID.isEmpty else { messages = []; return }; request(["action": "messages", "threadId": threadID]) { self.messages = $0 as? [Row] ?? [] } }
  func generate() { guard !postID.isEmpty, !model.isEmpty else { error = "Select a post and a model."; return }; guard !model.hasPrefix("chatgpt:") || noCreditConfirmed else { error = "Disable credit use for apps in ChatGPT Settings and confirm below."; return }; activeOperation = .generate; generated = []; comparison = []; lastGeneration = nil; request(["action": "generate", "postId": postID, "model": model, "creditsDisabledConfirmed": noCreditConfirmed], operation: .generate) { let result = $0 as? Row ?? [:]; self.lastGeneration = result; self.generated = result["annotations"] as? [Row] ?? []; self.activeOperation = nil } }
  func compare() {
    guard !postID.isEmpty, !comparisonOllama.isEmpty, !comparisonChat.isEmpty else { error = "Select a post and one model from each provider."; return }
    guard noCreditConfirmed else { error = "Disable credit use for apps in ChatGPT Settings and confirm below."; return }
    let selectedPost = postID, first = comparisonOllama, second = comparisonChat
    activeOperation = .compare; generated = []; comparison = []; lastGeneration = nil
    request(["action": "generate", "postId": selectedPost, "model": first], operation: .compare) { value in
      var result = value as? Row ?? [:]; result["model"] = first; self.comparison = [result]
      self.request(["action": "generate", "postId": selectedPost, "model": second, "creditsDisabledConfirmed": self.noCreditConfirmed], operation: .compare) { value in
        var result = value as? Row ?? [:]; result["model"] = second; self.comparison.append(result); self.activeOperation = nil
        if let firstHash = self.comparison.first?["sourceHash"] as? String, let secondHash = result["sourceHash"] as? String, firstHash != secondHash { self.error = "The post changed during comparison. These results used different versions." }
      }
    }
  }
  func update(_ row: Row, rating: String?, followUp: String) { request(["action": "update", "id": row["id"] ?? "", "rating": rating as Any? ?? NSNull(), "followUp": followUp]) { _ in self.loadAnnotations() } }
  func delete(_ row: Row) { let id = row["id"] as? String ?? ""; request(["action": "delete", "id": id]) { _ in if self.annotationID == id { self.annotationID = "" }; self.loadAnnotations() } }
  func deleteThread(_ row: Row) { let id = row["id"] as? String ?? ""; request(["action": "deleteThread", "id": id]) { _ in if self.threadID == id { self.threadID = ""; self.messages = [] }; self.loadThreads() } }
  func openThread(_ row: Row, page: Binding<String>) { let id = row["id"] as? String ?? ""; request(["action": "threadForAnnotation", "annotationId": id]) { value in self.threadID = (value as? Row)?["id"] as? String ?? ""; self.pendingAnnotationID = id; self.messages = []; page.wrappedValue = "Threads"; self.loadThreads(); self.loadMessages() } }
  func send() { let text = draft.trimmingCharacters(in: .whitespacesAndNewlines); guard !text.isEmpty, !model.isEmpty else { error = "Enter a message and select a model."; return }; guard !model.hasPrefix("chatgpt:") || noCreditConfirmed else { error = "Disable credit use for apps in ChatGPT Settings and confirm below."; return }; activeOperation = .send; request(["action": "send", "text": text, "model": model, "threadId": threadID, "annotationId": pendingAnnotationID, "creditsDisabledConfirmed": noCreditConfirmed], operation: .send) { value in let result = value as? Row ?? [:]; self.threadID = result["id"] as? String ?? ""; self.draft = ""; self.activeOperation = nil; self.loadThreads(); self.loadMessages(); if let warning = result["warning"] as? String { self.error = warning } } }
}

private struct AgentPage: View {
  private struct PendingDeletion: Identifiable {
    let id = UUID()
    let row: AgentState.Row
    let isThread: Bool
  }
  @Binding var page: String
  @ObservedObject var state: AgentState
  @State private var confirmDelete = false
  @State private var pendingDeletion: PendingDeletion?
  private var selected: AgentState.Row? { state.annotations.first { ($0["id"] as? String) == state.annotationID } }
  private func str(_ row: AgentState.Row, _ key: String) -> String { row[key] as? String ?? "" }
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        Text(page).font(AgentStyle.title)
        Spacer()
        Picker("Model", selection: $state.model) { if state.models.isEmpty { Text("No models").tag("") }; ForEach(state.models, id: \.self) { Text($0.hasPrefix("chatgpt:") ? "ChatGPT · " + String($0.dropFirst(8)) : "Ollama · " + $0).tag($0) } }.frame(width: 240)
        Button("Reconnect") { state.loadModels() }
      }.padding(AgentStyle.space)
      HStack {
        if state.chatSession["sharing"] as? Bool == true {
          Text("Using ChatGPT plan · " + ((state.chatSession["identity"] as? AgentState.Row)?["email"] as? String ?? "Connected")).font(AgentStyle.secondary).foregroundStyle(.secondary)
          Button("Disconnect") { state.disconnect() }.disabled(state.busy)
        } else { Button("Continue with ChatGPT") { state.signIn() }.disabled(state.busy) }
        Button("Manage usage") { if let url = URL(string: "https://chatgpt.com/settings/usage") { NSWorkspace.shared.open(url) } }
        Spacer()
      }.padding(.horizontal, AgentStyle.space).padding(.bottom, 6)
      if state.chatSession["sharing"] as? Bool == true {
        Toggle("I disabled credit use for apps in ChatGPT Settings", isOn: $state.noCreditConfirmed).toggleStyle(.checkbox).font(AgentStyle.secondary).padding(.horizontal, AgentStyle.space)
        Text("ChatGPT requests send post content to OpenAI. Included usage is limited; this app cannot verify your credit settings.").font(AgentStyle.secondary).foregroundStyle(.secondary).padding(.horizontal, AgentStyle.space).padding(.bottom, 8)
      }
      if !state.error.isEmpty { Text(state.error).font(AgentStyle.secondary).foregroundStyle(.red).textSelection(.enabled).padding(.horizontal, AgentStyle.space).padding(.bottom, 8) }
      Divider()
      if page == "Generate" { generateView }
      else if page == "Annotations" { annotationsView }
      else { threadsView }
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .alert(item: $pendingDeletion) { pending in
        Alert(title: Text(pending.isThread ? "Delete this thread?" : "Delete this annotation?"),
              message: Text(pending.isThread ? "Its messages will also be deleted." : "Its attached thread and messages will also be deleted."),
              primaryButton: .destructive(Text("Delete")) { if pending.isThread { state.deleteThread(pending.row) } else { state.delete(pending.row) } },
              secondaryButton: .cancel())
      }
  }
  private var generateView: some View {
    HStack(spacing: 0) {
      VStack(alignment: .leading, spacing: 10) {
        HStack { TextField("Search posts", text: $state.search).onSubmit { state.searchPosts() }; Button("Search") { state.searchPosts() } }
        List(selection: $state.postID) { ForEach(state.posts, id: \.idString) { row in VStack(alignment: .leading) { Text(str(row,"title")).font(AgentStyle.item); Text(str(row,"status")).font(AgentStyle.secondary).foregroundStyle(.secondary) }.tag(str(row,"id")) } }
        Button(state.activeOperation == .generate ? "Generating…" : "Generate questions") { state.generate() }.disabled(state.busy || state.postID.isEmpty || state.model.isEmpty)
        Divider().padding(.vertical, 4)
        Text("Compare models").font(AgentStyle.section)
        Picker("Ollama", selection: $state.comparisonOllama) { if state.ollamaModels.isEmpty { Text("No models").tag("") }; ForEach(state.ollamaModels, id: \.self) { Text($0).tag($0) } }
        Picker("ChatGPT", selection: $state.comparisonChat) { if state.chatModels.isEmpty { Text("Not connected").tag("") }; ForEach(state.chatModels, id: \.self) { Text(String($0.dropFirst(8))).tag($0) } }
        Button(state.activeOperation == .compare ? "Working…" : "Compare on this post") { state.compare() }.disabled(state.busy || state.postID.isEmpty || state.comparisonOllama.isEmpty || state.comparisonChat.isEmpty)
      }.padding().frame(minWidth: 250, maxWidth: 330)
      Divider()
      if !state.comparison.isEmpty {
        HStack(alignment: .top, spacing: 0) {
          ForEach(Array(state.comparison.enumerated()), id: \.offset) { _, result in
            ScrollView { VStack(alignment: .leading, spacing: 16) {
              Text(str(result, "model")).font(AgentStyle.section)
              if let duration = result["durationMs"] as? NSNumber { Text(String(format: "Generation: %.1f seconds", duration.doubleValue / 1000)).font(AgentStyle.secondary).foregroundStyle(.secondary) }
              let rows = result["annotations"] as? [AgentState.Row] ?? []
              if rows.isEmpty { Text("No suitable questions were found.").foregroundStyle(.secondary) }
              ForEach(rows, id: \.idString) { row in annotationContent(row, controls: false); Divider() }
            }.padding().frame(maxWidth: .infinity, alignment: .leading) }.frame(maxWidth: .infinity)
            if state.comparison.count > 1 && str(result,"model") == str(state.comparison[0],"model") { Divider() }
          }
        }
      } else { ScrollView { VStack(alignment: .leading, spacing: 22) {
        if let result = state.lastGeneration, let duration = result["durationMs"] as? NSNumber, let runID = result["runId"] as? String {
          HStack { Text(String(format: "Generation: %.1f seconds", duration.doubleValue / 1000)).font(AgentStyle.secondary).foregroundStyle(.secondary); Button("Load generation trace") { state.loadGenerationRun(runID) } }
          if let run = state.generationRun, str(run,"id") == runID { DisclosureGroup("Generation trace") { Text(jsonString(run["trace"])).textSelection(.enabled) } }
        }
        if state.generated.isEmpty { Text(state.lastGeneration == nil ? "Generated questions will appear here." : "No suitable questions were found.").foregroundStyle(.secondary) }
        ForEach(state.generated, id: \.idString) { row in annotationContent(row, controls: false); Divider() }
      }.padding().frame(maxWidth: .infinity, alignment: .leading) } }
    }
  }
  private var annotationsView: some View {
    HStack(spacing: 0) {
      List(selection: $state.annotationID) { ForEach(state.annotations, id: \.idString) { row in VStack(alignment: .leading, spacing: 5) { Text(str(row,"question")).font(AgentStyle.item).lineLimit(2); Text(str(row,"postTitle")).font(AgentStyle.secondary).foregroundStyle(.secondary).lineLimit(1); Text("\(str(row,"createdAt").prefix(10)) · \(str(row,"rating").isEmpty ? "Unrated" : str(row,"rating"))").font(AgentStyle.secondary).foregroundStyle(.tertiary) }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 5).overlay(RightClickDelete { pendingDeletion = PendingDeletion(row: row, isThread: false) }).tag(str(row,"id")) } }.frame(minWidth: 260, maxWidth: 340)
      Divider()
      ScrollView { if let row = selected { annotationContent(row, controls: true).padding().frame(maxWidth: .infinity, alignment: .leading) } else { Text("Select an annotation.").foregroundStyle(.secondary).padding() } }
    }
  }
  @ViewBuilder private func annotationContent(_ row: AgentState.Row, controls: Bool) -> some View {
    VStack(alignment: .leading, spacing: 14) {
      Text(str(row,"question")).font(.system(size: 17, weight: .medium)).textSelection(.enabled)
      Text(str(row,"postTitle")).font(AgentStyle.secondary).foregroundStyle(.secondary)
      detail("Original", str(row,"excerpt")); detail("Why this question", str(row,"reason")); detail("Sources", "No verified sources yet.")
      if let settings = row["settings"] as? AgentState.Row, let passages = settings["relatedPassages"] as? [AgentState.Row], !passages.isEmpty {
        detail("Related passages", passages.map { str($0, "excerpt") }.joined(separator: "\n\n"))
      }
      if let settings = row["settings"] as? AgentState.Row, let duration = settings["durationMs"] as? NSNumber {
        Text(String(format: "Generation: %.1f seconds", duration.doubleValue / 1000)).font(AgentStyle.secondary).foregroundStyle(.secondary)
      }
      if controls {
        detail("Status", (row["replied"] as? Bool == true ? "Replied" : "Not replied") + " · Unresolved question · " + String(str(row,"createdAt").prefix(10)))
        Picker("Interest", selection: Binding(get: { str(row,"rating") }, set: { state.update(row, rating: $0.isEmpty ? nil : $0, followUp: str(row,"followUp")) })) { Text("Unrated").tag(""); Text("Interesting").tag("interesting"); Text("Neutral").tag("neutral"); Text("Not interesting").tag("not_interesting") }.frame(maxWidth: 300)
        Picker("Led to a post", selection: Binding(get: { str(row,"followUp") }, set: { state.update(row, rating: str(row,"rating").isEmpty ? nil : str(row,"rating"), followUp: $0) })) { Text("Unknown").tag("unknown"); Text("Yes").tag("yes"); Text("No").tag("no") }.frame(maxWidth: 300)
        DisclosureGroup("Generation details") {
          detail("Settings", jsonString(row["settings"])); detail("Block", "\(str(row,"blockId")) · \(jsonString(row["blockPath"])) · \(row["rangeStart"] ?? "")–\(row["rangeEnd"] ?? "")"); detail("Context", str(row,"context"))
          if let settings = row["settings"] as? AgentState.Row, let runID = settings["runId"] as? String {
            Button("Load generation trace") { state.loadGenerationRun(runID) }
            if let run = state.generationRun, str(run,"id") == runID { detail("Generation trace", jsonString(run["trace"])) }
          }
        }
        HStack { Button("Open thread") { state.openThread(row, page: $page) }; Button("Delete") { confirmDelete = true }.confirmationDialog("Delete this annotation and its thread?", isPresented: $confirmDelete) { Button("Delete", role: .destructive) { state.delete(row) } } }
      }
    }
  }
  private func jsonString(_ value: Any?) -> String { guard let value, JSONSerialization.isValidJSONObject(value), let data = try? JSONSerialization.data(withJSONObject: value, options: [.prettyPrinted, .sortedKeys]), let s = String(data: data, encoding: .utf8) else { return "" }; return s }
  private func detail(_ title: String, _ text: String) -> some View { VStack(alignment: .leading, spacing: 5) { Text(title).font(AgentStyle.section); Text(text).font(.body).foregroundStyle(.secondary).textSelection(.enabled) }.frame(maxWidth: .infinity, alignment: .leading) }
  private var threadsView: some View {
    HStack(spacing: 0) {
      VStack { Button("New conversation") { state.threadID = ""; state.pendingAnnotationID = ""; state.messages = [] }; List(selection: $state.threadID) { ForEach(state.threads, id: \.idString) { row in VStack(alignment: .leading, spacing: 4) { Text(str(row,"title")).font(AgentStyle.item).lineLimit(2); Text(str(row,"postTitle")).font(AgentStyle.secondary).foregroundStyle(.secondary) }.frame(maxWidth: .infinity, alignment: .leading).overlay(RightClickDelete { pendingDeletion = PendingDeletion(row: row, isThread: true) }).tag(str(row,"id")) } }.onChange(of: state.threadID) { id in if !id.isEmpty { state.pendingAnnotationID = "" }; state.loadMessages() } }.padding(.top).frame(minWidth: 220, maxWidth: 280)
      Divider()
      VStack(alignment: .leading) {
        if !state.pendingAnnotationID.isEmpty, let row = state.annotations.first(where: { str($0,"id") == state.pendingAnnotationID }) { Text(str(row,"question")).font(AgentStyle.secondary).foregroundStyle(.secondary).padding(.horizontal) }
        if let thread = state.threads.first(where: { str($0,"id") == state.threadID }), !str(thread,"annotationQuestion").isEmpty { Text(str(thread,"annotationQuestion")).font(AgentStyle.secondary).foregroundStyle(.secondary).padding(.horizontal) }
        ScrollView { VStack(alignment: .leading, spacing: 16) { ForEach(state.messages, id: \.idString) { row in VStack(alignment: .leading, spacing: 4) { detail(str(row,"role") == "user" ? "You" : "Agent", str(row,"content")); Text("\(str(row,"createdAt")) · \((row["settings"] as? AgentState.Row)?["model"] as? String ?? "")").font(AgentStyle.secondary).foregroundStyle(.tertiary) } } }.padding().frame(maxWidth: .infinity, alignment: .leading) }
        HStack(alignment: .bottom) { TextField("Write a message", text: $state.draft, axis: .vertical).lineLimit(2...6); Button(state.activeOperation == .send ? "Sending…" : "Send") { state.send() }.disabled(state.busy) }.padding()
      }.padding(.top)
    }
  }
}

private extension Dictionary where Key == String, Value == Any {
  var idString: String { self["id"] as? String ?? "" }
}
