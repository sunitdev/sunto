import AppKit
import Foundation

// The Mac app's storage helper. It stays running for the app's lifetime and
// answers one request per line on stdin, each a JSON object with `command`
// and `data`, with one line on stdout: {"result": …} or {"error": "…"}.
// JSON text never holds a raw newline, so lines can't split a message.
guard CommandLine.arguments.count == 2 else {
  FileHandle.standardError.write(Data("Usage: sunto-storage <folder>\n".utf8))
  exit(1)
}
let root = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)

func handle(_ line: String) throws -> [String: Any] {
  guard let options = try JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
    let command = options["command"] as? String
  else {
    throw NSError(
      domain: "Sunto", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid request"])
  }
  let core = try StorageCore(root: root)
  guard command == "choose" else {
    return try core.request(command, data: options["data"] as? String)
  }
  let app = NSApplication.shared
  app.setActivationPolicy(.accessory)
  app.activate(ignoringOtherApps: true)
  let panel = NSOpenPanel()
  panel.title = "Choose the same iCloud Drive/Sunto folder on both devices"
  panel.canChooseDirectories = true
  panel.canChooseFiles = false
  panel.canCreateDirectories = true
  guard panel.runModal() == .OK, let url = panel.url else { return [:] }
  try core.select(url)
  return ["folder": url.lastPathComponent]
}

while let line = readLine(strippingNewline: true) {
  var reply: [String: Any]
  do {
    reply = ["result": try handle(line)]
  } catch {
    reply = ["error": error.localizedDescription]
  }
  let data =
    (try? JSONSerialization.data(withJSONObject: reply))
    ?? Data(#"{"error":"Cannot encode reply"}"#.utf8)
  FileHandle.standardOutput.write(data + Data("\n".utf8))
}
