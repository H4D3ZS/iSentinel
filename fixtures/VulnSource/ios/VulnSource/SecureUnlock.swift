import LocalAuthentication
import Security
import WebKit

// Traps: biometrics bound to a Keychain item, a modern web view, and logs without secrets
final class SecureUnlock {
    let helpView = WKWebView()

    func makeAccess() -> SecAccessControl? {
        return SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .biometryCurrentSet, nil)
    }

    func prompt(context: LAContext) {
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Unlock") { _, _ in }
        print("Unlock prompt shown")
    }

    func isAdmin(role: String) -> Bool {
        return role == "admin"
    }
}
