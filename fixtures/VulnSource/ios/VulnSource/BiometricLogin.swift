import UIKit
import LocalAuthentication

final class BiometricLogin {
    // Seeded: deprecated web view
    let helpView = UIWebView()

    func unlock(completion: @escaping (Bool) -> Void) {
        // Seeded: biometric result is only a boolean
        LAContext().evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Unlock") { ok, _ in
            completion(ok)
        }
    }

    func checkPin(_ pin: String) -> Bool {
        // Seeded: PIN compared with a literal
        return pin == "4321"
    }

    func orderURL(_ orderId: String) -> URL? {
        // Seeded: object ID in the request path (indicator only)
        return URL(string: "https://api.vulnerable-corp.com/orders/\(orderId)")
    }
}
