import Foundation

enum Workspace {
  static func resolve(environment: [String: String], bundledPath: String?) throws -> URL {
    let configured = environment["MIN3RD_WORKSPACE"].flatMap { $0.isEmpty ? nil : $0 }
    guard let path = configured ?? bundledPath, !path.isEmpty else {
      throw WorkspaceError("Set MIN3RD_WORKSPACE to the absolute path of the project, or rebuild the app from the project.")
    }
    let expanded = (path as NSString).expandingTildeInPath
    guard (expanded as NSString).isAbsolutePath else {
      throw WorkspaceError("MIN3RD_WORKSPACE must be an absolute path.")
    }
    let url = URL(fileURLWithPath: expanded, isDirectory: true).standardizedFileURL
    for project in ["dashboard", "front"] {
      guard FileManager.default.fileExists(atPath: url.appendingPathComponent(project).appendingPathComponent("package.json").path) else {
        throw WorkspaceError("The workspace does not contain the dashboard and front projects. Check MIN3RD_WORKSPACE or rebuild the app from the project.")
      }
    }
    return url
  }
}

private struct WorkspaceError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}
