import Foundation
import Security
import CryptoKit

struct Request: Decodable { let action: String; let value: String }
struct Response: Encodable { let value: String }
enum HelperError: Error { case keychain(OSStatus), invalidInput }

func key(create: Bool) throws -> SymmetricKey {
  let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "com.solmi.min3rd.chatgpt", kSecAttrAccount as String: "credential-key",
    kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
  var item: CFTypeRef?
  let status = SecItemCopyMatching(query as CFDictionary, &item)
  if status == errSecSuccess, let data = item as? Data, data.count == 32 { return SymmetricKey(data: data) }
  guard status == errSecItemNotFound, create else { throw HelperError.keychain(status) }
  var bytes = [UInt8](repeating: 0, count: 32)
  let randomStatus = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
  guard randomStatus == errSecSuccess else { throw HelperError.keychain(randomStatus) }
  let data = Data(bytes)
  let attributes: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "com.solmi.min3rd.chatgpt", kSecAttrAccount as String: "credential-key",
    kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
  let added = SecItemAdd(attributes as CFDictionary, nil)
  if added == errSecDuplicateItem { return try key(create: false) }
  guard added == errSecSuccess else { throw HelperError.keychain(added) }
  return SymmetricKey(data: data)
}

do {
  let request = try JSONDecoder().decode(Request.self, from: FileHandle.standardInput.readDataToEndOfFile())
  let result: String
  switch request.action {
  case "encrypt":
    let sealed = try AES.GCM.seal(Data(request.value.utf8), using: key(create: true))
    guard let combined = sealed.combined else { throw HelperError.invalidInput }
    result = combined.base64EncodedString()
  case "decrypt":
    guard let data = Data(base64Encoded: request.value) else { throw HelperError.invalidInput }
    let opened = try AES.GCM.open(AES.GCM.SealedBox(combined: data), using: key(create: false))
    guard let value = String(data: opened, encoding: .utf8) else { throw HelperError.invalidInput }
    result = value
  default: throw HelperError.invalidInput
  }
  FileHandle.standardOutput.write(try JSONEncoder().encode(Response(value: result)))
} catch {
  FileHandle.standardError.write(Data("Unable to access the credential key in macOS Keychain.\n".utf8))
  exit(1)
}
