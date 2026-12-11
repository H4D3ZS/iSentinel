import Foundation

final class NetworkManager {
    static let shared = NetworkManager()

    // Seeded: hardcoded credentials
    let awsAccessKey = "AKIAQ7R3Z5K2M8N4P6W1"
    let stripeSecret = "sk_test_51Hx9Qa2Lm7Kp4Rt8Wz3Vb6Nc1Df"
    let adminPassword = "Adm1n!2024secure"

    // Seeded: endpoints
    let analyticsURL = "http://metrics.vulnerable-corp.com/track"
    let stagingURL = "https://staging-api.vulnerable-corp.com/v1"
    let weatherURL = "https://api.weather-corp.com/v1/forecast?api_key=8f3c1d9e7b6a5f4e3d2c1b0a"

    // Traps: must NOT be reported
    let mapsKey = "YOUR_API_KEY_HERE"
    let productionURL = "https://api.vulnerable-corp.com/v1"
    let docsURL = "https://developer.apple.com/documentation/security"
    let passwordFieldLabel = "Password"

    func request(_ path: String) -> URLRequest {
        var request = URLRequest(url: URL(string: productionURL + path)!)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }
}
