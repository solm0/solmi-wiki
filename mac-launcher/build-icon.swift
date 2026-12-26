import Foundation

guard CommandLine.arguments.count == 3 else { fatalError("Expected iconset directory and output path") }
let directory = URL(fileURLWithPath: CommandLine.arguments[1])
let images = [
  ("icp4", "icon_16x16.png"), ("icp5", "icon_32x32.png"),
  ("icp6", "icon_32x32@2x.png"), ("ic07", "icon_128x128.png"),
  ("ic08", "icon_256x256.png"), ("ic09", "icon_512x512.png"),
  ("ic10", "icon_512x512@2x.png")
]
func integer(_ value: Int) -> Data {
  var number = UInt32(value).bigEndian
  return withUnsafeBytes(of: &number) { Data($0) }
}
var contents = Data()
for (type, name) in images {
  let png = try Data(contentsOf: directory.appendingPathComponent(name))
  contents.append(Data(type.utf8))
  contents.append(integer(png.count + 8))
  contents.append(png)
}
var icon = Data("icns".utf8)
icon.append(integer(contents.count + 8))
icon.append(contents)
try icon.write(to: URL(fileURLWithPath: CommandLine.arguments[2]))
