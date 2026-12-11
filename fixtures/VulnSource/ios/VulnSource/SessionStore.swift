import Foundation
import Security

final class SessionStore {
    let defaults = UserDefaults.standard

    func save(token: String, password: String) {
        // Seeded: token and password in UserDefaults
        UserDefaults.standard.set(token, forKey: "authToken")
        UserDefaults.standard.set(password, forKey: "userPassword")

        // Trap: non-sensitive preference
        UserDefaults.standard.set(true, forKey: "hasSeenOnboarding")
    }

    func saveRefreshToken(_ value: String) {
        // Seeded: weak Keychain accessibility
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: "refresh",
            kSecValueData as String: Data(value.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAlways
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    func saveDeviceId(_ value: String) {
        // Trap: correct accessibility class
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: "device",
            kSecValueData as String: Data(value.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    func exportProfile(_ data: Data, to url: URL) throws {
        // Seeded: file written without Data Protection
        try data.write(to: url, options: .noFileProtection)

        // Trap: protected write
        try data.write(to: url, options: .completeFileProtection)
    }

    func isUnprotected(_ level: FileProtectionType) -> Bool {
        // Traps: a comparison and a comment mentioning FileProtectionType.none are not writes
        return level == FileProtectionType.none
    }
}
