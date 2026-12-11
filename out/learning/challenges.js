"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHALLENGES = void 0;
exports.getChallenge = getChallenge;
/** Code blocks below are written flush-left; this drops the first newline of the template. */
const code = (s) => s.replace(/^\n/, '');
const file = (path, content) => ({ path, content: code(content) });
const LAUNCHER_ACTIVITY = `        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>`;
// ---------------------------------------------------------------- Authentication & Session
const AUTH_API = file('app/src/main/java/app/campusbank/auth/AuthApi.kt', `
package app.campusbank.auth

import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.POST

data class LoginRequest(val username: String, val password: String)
data class LoginResult(val success: Boolean, val token: String?)

interface AuthService {
    @POST("auth/login")
    suspend fun login(@Body body: LoginRequest): LoginResult
}

/** Sends the credentials to the backend over HTTPS. The server decides whether they are valid. */
class AuthApi(private val service: AuthService) {

    suspend fun login(username: String, password: String): LoginResult =
        service.login(LoginRequest(username, password))

    companion object {
        fun create(): AuthApi = AuthApi(
            Retrofit.Builder()
                .baseUrl("https://api.campusbank.app/v1/")
                .addConverterFactory(GsonConverterFactory.create())
                .build()
                .create(AuthService::class.java)
        )
    }
}
`);
const LOGIN_HEAD = `
package app.campusbank.auth

import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import app.campusbank.R
import kotlinx.coroutines.launch

class LoginActivity : AppCompatActivity() {

    private val authApi = AuthApi.create()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_login)
        val username = findViewById<EditText>(R.id.username)
        val password = findViewById<EditText>(R.id.password)
        findViewById<Button>(R.id.login).setOnClickListener {
            signIn(username.text.toString(), password.text.toString())
        }
    }
`;
const LOGIN_TAIL = `
    private fun showError() {
        Toast.makeText(this, "Wrong username or password", Toast.LENGTH_SHORT).show()
    }

    private fun openDashboard() {
        // Navigation to the dashboard screen.
    }
}
`;
const AUTH_FIX_1 = {
    id: 'AUTH-FIX-1',
    topic: 'AUTH_SESSION',
    kind: 'fix',
    difficulty: 1,
    title: 'The Prototype Password',
    objective: 'Move the credential check from the app to the server.',
    brief: 'CampusBank shipped its login screen straight from the prototype. A student on the forum posted "username admin, password admin123 opens any account". The backend login endpoint is ready in AuthApi.kt. Make the app ask the server instead of deciding by itself.',
    points: 60,
    hints: [
        'Look at signIn() in LoginActivity.kt: who decides whether the password is correct?',
        'AuthApi.login(username, password) is a suspend function; call it inside lifecycleScope.launch { }.',
        'Open the dashboard only when the server answers result.success == true.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/auth/LoginActivity.kt',
    files: [
        file('app/src/main/java/app/campusbank/auth/LoginActivity.kt', LOGIN_HEAD + `
    private fun signIn(username: String, password: String) {
        // Prototype shortcut, kept because the backend was not ready yet.
        if (username == "admin" && password == "admin123") {
            openDashboard()
        } else {
            showError()
        }
    }
` + LOGIN_TAIL),
        AUTH_API
    ],
    solution: [
        file('app/src/main/java/app/campusbank/auth/LoginActivity.kt', LOGIN_HEAD + `
    private fun signIn(username: String, password: String) {
        lifecycleScope.launch {
            val result = authApi.login(username, password)
            if (result.success) openDashboard() else showError()
        }
    }
` + LOGIN_TAIL),
        AUTH_API
    ],
    assessment: {
        mustNotFire: ['AUTH-001'],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/auth/LoginActivity.kt', pattern: /\b(password|pass|pwd|pin|username|user)\s*==\s*"/.source, message: 'LoginActivity.kt still compares a credential with a fixed string.' },
            { file: 'app/src/main/java/app/campusbank/auth/LoginActivity.kt', pattern: /\.equals\(\s*"/.source, message: 'LoginActivity.kt still compares a credential with .equals("...").' }
        ],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/auth/LoginActivity.kt', pattern: /authApi\.login\(/.source, message: 'signIn() should send the credentials to the server with authApi.login(username, password).' }
        ]
    },
    debrief: 'Anything compiled into an APK can be read and patched, so a password compared on the device protects nothing. The server is the only place that can decide who is allowed in.',
    reference: 'MASVS-AUTH-1'
};
const SESSION_HEAD = `
package app.campusbank.auth

import android.content.Context
import android.content.SharedPreferences
`;
const AUTH_FIX_2 = {
    id: 'AUTH-FIX-2',
    topic: 'AUTH_SESSION',
    kind: 'fix',
    difficulty: 2,
    title: 'Flip the Switch',
    objective: 'Keep the session token in Keystore-backed storage and stop trusting a stored login flag.',
    brief: 'A security tester rooted a phone, opened CampusBank\'s preferences file, changed one word from false to true and was "logged in" without a password. The same file also held the API token in plain text. Lock the session down.',
    points: 90,
    hints: [
        'EncryptedSharedPreferences (androidx.security.crypto) works like SharedPreferences but encrypts keys and values with a MasterKey from the Android Keystore.',
        'You do not need an isLoggedIn flag: the user is signed in when you hold a token, and the server rejects invalid tokens.',
        'Replace getSharedPreferences(...) completely; the plain file should not be used for the session any more.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/auth/SessionManager.kt',
    files: [
        file('app/src/main/java/app/campusbank/auth/SessionManager.kt', SESSION_HEAD + `
class SessionManager(context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("session", Context.MODE_PRIVATE)

    fun onLoginSuccess(token: String) {
        prefs.edit()
            .putString("auth_token", token)
            .putBoolean("isLoggedIn", true)
            .apply()
    }

    fun isLoggedIn(): Boolean = prefs.getBoolean("isLoggedIn", false)

    fun token(): String? = prefs.getString("auth_token", null)

    fun logout() {
        prefs.edit().clear().apply()
    }
}
`)
    ],
    solution: [
        file('app/src/main/java/app/campusbank/auth/SessionManager.kt', SESSION_HEAD + `import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class SessionManager(context: Context) {

    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    // Keys and values are encrypted with a key that never leaves the Android Keystore.
    private val prefs: SharedPreferences = EncryptedSharedPreferences.create(
        context,
        "session_secure",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun onLoginSuccess(token: String) {
        prefs.edit().putString("auth_token", token).apply()
    }

    // Signed in means we hold a token; the server still validates it on every request.
    fun isLoggedIn(): Boolean = token() != null

    fun token(): String? = prefs.getString("auth_token", null)

    fun logout() {
        prefs.edit().clear().apply()
    }
}
`)
    ],
    assessment: {
        mustNotFire: ['API-013', 'AUTH-003'],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/auth/SessionManager.kt', pattern: /EncryptedSharedPreferences\.create\(/.source, message: 'Create the session storage with EncryptedSharedPreferences.create(...) and a MasterKey.' }
        ],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/auth/SessionManager.kt', pattern: /putBoolean\(\s*"is_?logged_?in"/.source, message: 'SessionManager.kt still saves an isLoggedIn flag; derive the state from the token instead.' },
            { file: 'app/src/main/java/app/campusbank/auth/SessionManager.kt', pattern: /getSharedPreferences\(/.source, message: 'SessionManager.kt still opens a plain SharedPreferences file with getSharedPreferences().' }
        ]
    },
    debrief: 'A boolean on the device is a suggestion, not a security decision. The token is the real credential: keep it encrypted with a Keystore key and let the server check it.',
    reference: 'MASVS-STORAGE-1, MASVS-AUTH-1'
};
const AUTH_QUIZ_1 = {
    id: 'AUTH-QUIZ-1',
    topic: 'AUTH_SESSION',
    kind: 'quiz',
    difficulty: 1,
    title: 'Spot the Bypass',
    objective: 'Recognise client-side authentication and session weaknesses in Kotlin code.',
    brief: 'Four code snippets from student projects landed on your review desk. Each one lets someone in who should stay out. Find out how.',
    points: 40,
    hints: ['Ask yourself: who makes the final decision, the phone or the server?'],
    questions: [
        {
            prompt: 'What is wrong with this unlock check?',
            code: code(`
fun onPinEntered(pin: String) {
    if (pin == "4821") unlockVault()
}`),
            options: [
                'The PIN is compared on the device with a value anyone can read from the APK.',
                'Four-digit PINs are not allowed on Android.',
                'Kotlin strings must be compared with ===.',
                'unlockVault() should be private.'
            ],
            answer: 0,
            explanation: 'The correct PIN is compiled into the app. Decompiling it reveals the PIN, and patching the if-statement removes the check.'
        },
        {
            prompt: 'An attacker has a rooted phone with this app installed. What can they do?',
            code: code(`
prefs.edit().putBoolean("isLoggedIn", true).apply()
// later, on start-up:
if (prefs.getBoolean("isLoggedIn", false)) showHome() else showLogin()`),
            options: [
                'Nothing, SharedPreferences are encrypted by Android.',
                'Edit the preferences XML file, set isLoggedIn to true, and skip the login screen.',
                'Only read the flag, not change it.',
                'Reset the app password through the flag.'
            ],
            answer: 1,
            explanation: 'SharedPreferences is a plain XML file. A stored flag can be flipped; the session must be proven by a server-issued token.'
        },
        {
            prompt: 'Why is this biometric login weak?',
            code: code(`
biometricPrompt.authenticate(promptInfo)
// callback:
override fun onAuthenticationSucceeded(result: AuthenticationResult) {
    showAccount()
}`),
            options: [
                'BiometricPrompt does not support fingerprints.',
                'The prompt text is missing.',
                'Success is not tied to a Keystore key (no CryptoObject), so hooking the callback opens the account.',
                'authenticate() must be called on a background thread.'
            ],
            answer: 2,
            explanation: 'Without a CryptoObject the result is only a UI event. Binding the prompt to a Keystore key means the unlock really needs the biometric.'
        },
        {
            prompt: 'What is the main problem with this login request?',
            code: code(`
val url = "https://api.shop.app/login?username=$user&password=$pass"
client.newCall(Request.Builder().url(url).build()).execute()`),
            options: [
                'HTTPS URLs cannot contain query strings.',
                'The password ends up in server, proxy and analytics logs because it is part of the URL.',
                'The username should be upper-case.',
                'GET requests are slower than POST requests.'
            ],
            answer: 1,
            explanation: 'URLs are logged in many places even over HTTPS. Send credentials in a POST body or the Authorization header.'
        }
    ],
    debrief: 'Authentication decisions belong on the server; the app only carries a token, stored securely, and biometric unlocks are bound to Keystore keys.',
    reference: 'MASVS-AUTH-1, MASVS-AUTH-2'
};
// ---------------------------------------------------------------- Network Communication
const MANIFEST_NET = (appAttrs) => code(`
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="app.campusbank">

    <uses-permission android:name="android.permission.INTERNET" />

    <application
        android:label="CampusBank"
        android:allowBackup="false"${appAttrs}>

${LAUNCHER_ACTIVITY}
    </application>
</manifest>
`);
const API_CLIENT = (baseUrl) => code(`
package app.campusbank

import okhttp3.OkHttpClient
import okhttp3.Request

object ApiClient {
    private const val BASE_URL = "${baseUrl}"
    val client = OkHttpClient()

    fun balanceRequest(token: String): Request =
        Request.Builder()
            .url(BASE_URL + "accounts/balance")
            .header("Authorization", "Bearer " + token)
            .build()
}
`);
const NET_FIX_1 = {
    id: 'NET-FIX-1',
    topic: 'NETWORK',
    kind: 'fix',
    difficulty: 1,
    title: 'Coffee Shop Wi-Fi',
    objective: 'Send all API traffic over HTTPS and keep cleartext traffic blocked.',
    brief: 'During the campus hackathon someone ran a packet sniffer on the cafeteria Wi-Fi and read CampusBank balance requests, bearer token included. The server already supports HTTPS. Close the gap in the client and in the manifest.',
    points: 60,
    hints: [
        'Check BASE_URL in ApiClient.kt.',
        'Android blocks plain HTTP by default since Android 9; something in AndroidManifest.xml turns that protection off.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/ApiClient.kt',
    files: [
        { path: 'app/src/main/AndroidManifest.xml', content: MANIFEST_NET('\n        android:usesCleartextTraffic="true"') },
        { path: 'app/src/main/java/app/campusbank/ApiClient.kt', content: API_CLIENT('http://api.campusbank.app/v1/') }
    ],
    solution: [
        { path: 'app/src/main/AndroidManifest.xml', content: MANIFEST_NET('') },
        { path: 'app/src/main/java/app/campusbank/ApiClient.kt', content: API_CLIENT('https://api.campusbank.app/v1/') }
    ],
    assessment: {
        mustNotFire: ['API-001', 'API-014'],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/ApiClient.kt', pattern: /"https:\/\/api\.campusbank\.app\//.source, message: 'BASE_URL should point to https://api.campusbank.app/v1/.' }
        ],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/ApiClient.kt', pattern: /"http:\/\//.source, message: 'ApiClient.kt still contains an http:// URL.' },
            { file: 'app/src/main/AndroidManifest.xml', pattern: /usesCleartextTraffic\s*=\s*"true"/.source, message: 'AndroidManifest.xml still sets android:usesCleartextTraffic="true".' }
        ]
    },
    debrief: 'HTTPS protects data in transit only if every request uses it. Keeping the platform cleartext block on means a forgotten http:// URL fails loudly in testing instead of leaking in production.',
    reference: 'MASVS-NETWORK-1'
};
const NSC = (body) => code(`
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
${body}
</network-security-config>
`);
const NET_FIX_2 = {
    id: 'NET-FIX-2',
    topic: 'NETWORK',
    kind: 'fix',
    difficulty: 3,
    title: 'The Temporary Trust',
    objective: 'Restore certificate and hostname validation, and trust user CAs only in debug builds.',
    brief: 'To debug traffic through a proxy, a teammate made the HTTP client accept every certificate and told the app to trust user-installed CAs. That was three releases ago. Anyone with a fake certificate can now read CampusBank traffic. Undo the "temporary" trust without breaking proxy debugging for developers.',
    points: 120,
    hints: [
        'The default OkHttpClient already validates the certificate chain and the hostname; you do not need a custom TrustManager.',
        'An empty checkServerTrusted() and a HostnameVerifier that returns true both accept anything.',
        'network_security_config.xml has a <debug-overrides> section that applies only to debuggable builds.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/net/HttpClientFactory.kt',
    files: [
        file('app/src/main/java/app/campusbank/net/HttpClientFactory.kt', `
package app.campusbank.net

import java.security.SecureRandom
import java.security.cert.X509Certificate
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
import okhttp3.OkHttpClient

object HttpClientFactory {

    // Temporary: lets the debugging proxy intercept traffic.
    fun create(): OkHttpClient {
        val trustAll = object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {}
            override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
        }
        val ssl = SSLContext.getInstance("TLS")
        ssl.init(null, arrayOf(trustAll), SecureRandom())
        return OkHttpClient.Builder()
            .sslSocketFactory(ssl.socketFactory, trustAll)
            .hostnameVerifier(HostnameVerifier { _, _ -> true })
            .build()
    }
}
`),
        {
            path: 'app/src/main/res/xml/network_security_config.xml', content: NSC(`    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
            <certificates src="user" />
        </trust-anchors>
    </base-config>`)
        }
    ],
    solution: [
        file('app/src/main/java/app/campusbank/net/HttpClientFactory.kt', `
package app.campusbank.net

import okhttp3.OkHttpClient

object HttpClientFactory {

    // The default client validates the certificate chain and the hostname.
    fun create(): OkHttpClient = OkHttpClient.Builder().build()
}
`),
        {
            path: 'app/src/main/res/xml/network_security_config.xml', content: NSC(`    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <debug-overrides>
        <trust-anchors>
            <certificates src="user" />
        </trust-anchors>
    </debug-overrides>`)
        }
    ],
    assessment: {
        mustNotFire: ['API-015', 'API-016'],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/net/HttpClientFactory.kt', pattern: /OkHttpClient\.Builder\(\)/.source, message: 'HttpClientFactory.create() should still build an OkHttpClient.' },
            { file: 'app/src/main/res/xml/network_security_config.xml', pattern: /<base-config[\s\S]*<certificates\s+src="system"/.source, message: 'The <base-config> should keep trusting the system CAs.' }
        ],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/net/HttpClientFactory.kt', pattern: /X509TrustManager/.source, message: 'HttpClientFactory.kt still defines a custom X509TrustManager; the default one already validates certificates.' },
            { file: 'app/src/main/java/app/campusbank/net/HttpClientFactory.kt', pattern: /HostnameVerifier\s*\{[^}]*->\s*true/.source, message: 'HttpClientFactory.kt still accepts every hostname.' },
            { file: 'app/src/main/res/xml/network_security_config.xml', pattern: /<base-config(?:(?!<\/base-config>)[\s\S])*src="user"/.source, message: 'User-installed CAs are still trusted in <base-config>; move them into <debug-overrides>.' }
        ]
    },
    debrief: 'Turning off certificate validation removes the "S" from HTTPS. Debug-only needs belong in <debug-overrides>, which release builds ignore.',
    reference: 'MASVS-NETWORK-1'
};
const NET_QUIZ_1 = {
    id: 'NET-QUIZ-1',
    topic: 'NETWORK',
    kind: 'quiz',
    difficulty: 1,
    title: 'Wiretap Alert',
    objective: 'Recognise cleartext traffic and broken certificate validation.',
    brief: 'An anonymous tip says one of these apps can be wiretapped from the next table in a cafe. Work out which mistakes make that possible.',
    points: 40,
    hints: ['HTTPS only helps if the app checks that the certificate belongs to the real server.'],
    questions: [
        {
            prompt: 'A student uses this app on public Wi-Fi. What can another person on the same network do?',
            code: code(`
private const val BASE_URL = "http://api.studyhub.app/v1/"`),
            options: [
                'Nothing, Wi-Fi passwords encrypt the traffic end to end.',
                'Read and change every request and response, including passwords and tokens.',
                'Only see which server the app talks to.',
                'Only slow the app down.'
            ],
            answer: 1,
            explanation: 'Plain HTTP has no encryption or integrity protection; anyone on the path can read and modify it.'
        },
        {
            prompt: 'What does this WebView code do when the certificate is invalid?',
            code: code(`
override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
    handler.proceed()
}`),
            options: [
                'It shows a warning and stops loading.',
                'It loads the page anyway, so an attacker\'s certificate is accepted.',
                'It retries over HTTP.',
                'It reports the error to Google.'
            ],
            answer: 1,
            explanation: 'proceed() ignores the error. The safe default is handler.cancel().'
        },
        {
            prompt: 'This network_security_config.xml is used in the release build. What does it allow?',
            code: code(`
<base-config>
    <trust-anchors>
        <certificates src="system" />
        <certificates src="user" />
    </trust-anchors>
</base-config>`),
            options: [
                'Only Google-approved certificates.',
                'Anyone who gets a CA installed on the device can intercept the app\'s HTTPS traffic.',
                'Users can choose their own server.',
                'Nothing, user certificates are ignored on Android 7+.'
            ],
            answer: 1,
            explanation: 'Since Android 7 apps ignore user CAs unless they opt in like this. Put user CAs inside <debug-overrides> instead.'
        },
        {
            prompt: 'Your company API uses a private CA and requests fail with "trust anchor not found". What is the right fix?',
            options: [
                'Add a TrustManager whose checkServerTrusted() is empty.',
                'Add the company CA as <certificates src="@raw/company_ca"/> in network_security_config.xml.',
                'Return true from the HostnameVerifier.',
                'Switch the API to http://.'
            ],
            answer: 1,
            explanation: 'Trust the specific CA you need; never disable validation for everyone.'
        }
    ],
    debrief: 'Use HTTPS everywhere, keep certificate and hostname validation on, and limit any extra trust to exactly what you need.',
    reference: 'MASVS-NETWORK-1'
};
// ---------------------------------------------------------------- Sensitive Data Exposure
const PAYMENT_HEAD = `
package app.campusbank.payments

import app.campusbank.Config
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
`;
const DATA_FIX_1 = {
    id: 'DATA-FIX-1',
    topic: 'SENSITIVE_DATA',
    kind: 'fix',
    difficulty: 1,
    title: 'Keys in the Glovebox',
    objective: 'Remove hardcoded secrets from the app and let the backend hold them.',
    brief: 'A curious first-year unzipped the CampusBank APK and found the payment gateway key and a support admin password in plain sight. The gateway key can issue refunds. Get the secrets out of the app: the backend already offers POST payments/charge for signed-in users.',
    points: 60,
    hints: [
        'Every string in an APK is public. There is no safe place to hide a secret in the app.',
        'Charge through your own backend: Config.BASE_URL + "payments/charge" with the user\'s session token.',
        'Delete the secret constants from Config.kt; the support password is not needed by the app at all.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/Config.kt',
    files: [
        file('app/src/main/java/app/campusbank/Config.kt', `
package app.campusbank

object Config {
    const val BASE_URL = "https://api.campusbank.app/v1/"
    const val PAYMENT_API_KEY = "sk9Qd3Lx7Vb2Nt8Rw4Zm"
    const val SUPPORT_ADMIN_PASSWORD = "Kampus#Desk2026"
}
`),
        file('app/src/main/java/app/campusbank/payments/PaymentRepository.kt', PAYMENT_HEAD + `
class PaymentRepository(private val sessionToken: () -> String?) {

    fun chargeRequest(amountCents: Long): Request =
        Request.Builder()
            .url("https://pay.gatewayhub.io/v2/charges")
            .header("X-Api-Key", Config.PAYMENT_API_KEY)
            .post(JSONObject().put("amount", amountCents).toString()
                .toRequestBody("application/json".toMediaType()))
            .build()
}
`)
    ],
    solution: [
        file('app/src/main/java/app/campusbank/Config.kt', `
package app.campusbank

object Config {
    const val BASE_URL = "https://api.campusbank.app/v1/"
}
`),
        file('app/src/main/java/app/campusbank/payments/PaymentRepository.kt', PAYMENT_HEAD + `
class PaymentRepository(private val sessionToken: () -> String?) {

    // The gateway key stays on our backend, which charges the card for the signed-in user.
    fun chargeRequest(amountCents: Long): Request =
        Request.Builder()
            .url(Config.BASE_URL + "payments/charge")
            .header("Authorization", "Bearer " + sessionToken())
            .post(JSONObject().put("amount", amountCents).toString()
                .toRequestBody("application/json".toMediaType()))
            .build()
}
`)
    ],
    assessment: {
        mustNotFire: ['HS-005', 'HS-006'],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/Config.kt', pattern: /(KEY|SECRET|PASSWORD)\w*\s*=\s*"/.source, message: 'Config.kt still contains a key, secret or password value.' },
            { file: 'app/src/main/java/app/campusbank/payments/PaymentRepository.kt', pattern: /PAYMENT_API_KEY|X-Api-Key/.source, message: 'PaymentRepository.kt still sends the gateway key from the app.' }
        ],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/payments/PaymentRepository.kt', pattern: /BASE_URL|api\.campusbank\.app/.source, message: 'Send the charge to your own backend (Config.BASE_URL + "payments/charge").' }
        ]
    },
    debrief: 'Obfuscation and string tricks only slow an attacker down. Secrets that can move money or open admin tools must live on a server; rotate any key that has already shipped.',
    reference: 'MASVS-STORAGE-1, MASVS-CRYPTO-2'
};
const ACCOUNT_HEAD = `
package app.campusbank.account

import android.content.Context
import android.util.Log

class AccountRepository(context: Context) {

    private val prefs = context.getSharedPreferences("account", Context.MODE_PRIVATE)
`;
const ACCOUNT_TAIL = `
    companion object {
        private const val TAG = "AccountRepository"
    }
}
`;
const DATA_FIX_2 = {
    id: 'DATA-FIX-2',
    topic: 'SENSITIVE_DATA',
    kind: 'fix',
    difficulty: 2,
    title: 'Remember Me, Not My Password',
    objective: 'Stop storing and logging the user\'s password while keeping the "remember username" feature.',
    brief: 'Support asked for a "remember me" checkbox, and it shipped fast. Too fast: the password now sits in a plain preferences file and is printed to logcat on every login, where bug-report tools collect it. Keep remembering the username; forget everything else.',
    points: 90,
    hints: [
        'You never need the plain password after login: the server gives the app a token.',
        'Logs are not private. Log that something happened, not the values involved.',
        'Keep putString("username", ...) so the login screen can still pre-fill the name.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/account/AccountRepository.kt',
    files: [
        file('app/src/main/java/app/campusbank/account/AccountRepository.kt', ACCOUNT_HEAD + `
    fun rememberLogin(username: String, password: String) {
        Log.d(TAG, "Saving login for " + username + " password=" + password)
        prefs.edit()
            .putString("username", username)
            .putString("user_password", password)
            .apply()
    }

    fun savedUsername(): String? = prefs.getString("username", null)

    fun savedPassword(): String? = prefs.getString("user_password", null)
` + ACCOUNT_TAIL)
    ],
    solution: [
        file('app/src/main/java/app/campusbank/account/AccountRepository.kt', ACCOUNT_HEAD + `
    // Only the username is remembered; the password is never stored.
    fun rememberLogin(username: String) {
        Log.d(TAG, "Remembering the last username")
        prefs.edit().putString("username", username).apply()
    }

    fun savedUsername(): String? = prefs.getString("username", null)
` + ACCOUNT_TAIL)
    ],
    assessment: {
        mustNotFire: ['IS-007', 'IS-010'],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/account/AccountRepository.kt', pattern: /putString\(\s*"username"/.source, message: 'Keep remembering the username with putString("username", ...).' }
        ],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/account/AccountRepository.kt', pattern: /put\w*\(\s*"[^"]*(pass|pwd|pin)/.source, message: 'AccountRepository.kt still saves the password in preferences.' },
            { file: 'app/src/main/java/app/campusbank/account/AccountRepository.kt', pattern: /Log\.\w+\([^\n]*(\+\s*|\$\{?)(password|pass|pwd|pin|token)\b/.source, message: 'AccountRepository.kt still writes the password to the log.' }
        ]
    },
    debrief: 'The safest secret is the one you never store. Plain preferences and logcat are readable on rooted devices, in backups and in bug reports.',
    reference: 'MASVS-STORAGE-1, MASVS-STORAGE-2'
};
const DATA_QUIZ_1 = {
    id: 'DATA-QUIZ-1',
    topic: 'SENSITIVE_DATA',
    kind: 'quiz',
    difficulty: 1,
    title: 'Leaky Vault',
    objective: 'Recognise where sensitive data leaks from an Android app.',
    brief: 'A data-protection audit is coming next week. Before the auditors arrive, find out where these snippets leak information.',
    points: 40,
    hints: ['Think about who else can read the place where the data ends up.'],
    questions: [
        {
            prompt: 'Who can read this value once the app is published?',
            code: code(`
object Keys {
    const val MAPS_SECRET = "a1b2c3d4e5f6g7h8"
}`),
            options: [
                'Only the developer, because Kotlin constants are compiled away.',
                'Anyone who downloads the APK and unpacks it.',
                'Only Google Play reviewers.',
                'Nobody, because ProGuard encrypts strings.'
            ],
            answer: 1,
            explanation: 'String constants stay in the DEX file; tools like jadx show them in seconds. ProGuard/R8 renames code but does not encrypt strings.'
        },
        {
            prompt: 'What is the risk of this line in a release build?',
            code: code(`
Log.d("Auth", "token=$token")`),
            options: [
                'None, logcat is cleared on reboot.',
                'The token can be collected from logcat by debugging tools and bug reports.',
                'The app will crash if token is null.',
                'It slows down the login.'
            ],
            answer: 1,
            explanation: 'Logs end up in bug reports and debugging sessions. Never log credentials or tokens.'
        },
        {
            prompt: 'The app needs to "remember" a card for the next purchase. What is the safest option?',
            code: code(`
prefs.edit().putString("card_number", number).apply()`),
            options: [
                'Keep it as shown; SharedPreferences with MODE_PRIVATE is enough.',
                'Base64-encode the number first.',
                'Do not store the card number; keep the payment provider\'s token for the card instead.',
                'Save it in a file whose name starts with a dot.'
            ],
            answer: 2,
            explanation: 'Payment providers tokenise cards so apps never have to hold the number. Base64 is encoding, not encryption.'
        },
        {
            prompt: 'What does android:allowBackup="true" mean for this app\'s private files?',
            code: code(`
<application android:allowBackup="true" ...>`),
            options: [
                'They can be copied off the device through Android backup and restored elsewhere.',
                'They are encrypted with the user\'s screen lock.',
                'They are deleted when the app updates.',
                'Nothing, backups only include photos.'
            ],
            answer: 0,
            explanation: 'App data, including SharedPreferences and databases, is included in backups unless you exclude it.'
        }
    ],
    debrief: 'Sensitive data leaks through the APK itself, plain storage, backups and logs. Do not ship secrets, store as little as possible, and log nothing sensitive.',
    reference: 'MASVS-STORAGE-1, MASVS-STORAGE-2'
};
// ---------------------------------------------------------------- Access Control
const MANIFEST_APP = (pkg, label, components) => code(`
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${pkg}">

    <application
        android:label="${label}"
        android:allowBackup="false">

${LAUNCHER_ACTIVITY}

${components}
    </application>
</manifest>
`);
const ACCESS_FIX_1 = {
    id: 'ACCESS-FIX-1',
    topic: 'ACCESS_CONTROL',
    kind: 'fix',
    difficulty: 1,
    title: 'The Unlocked Staff Room',
    objective: 'Stop exposing an internal admin screen to other apps.',
    brief: 'CampusBank\'s staff screen resets student PINs. A tester launched it from a one-line adb command, and any installed app could do the same. Only CampusBank itself opens this screen. Lock the door.',
    points: 60,
    hints: [
        'android:exported="true" means any app on the device may start the component.',
        'AdminActivity is only opened from inside CampusBank, so it does not need to be exported.'
    ],
    entryFile: 'app/src/main/AndroidManifest.xml',
    files: [
        { path: 'app/src/main/AndroidManifest.xml', content: MANIFEST_APP('app.campusbank', 'CampusBank', `        <!-- Staff tools: reset student PINs, refund payments. -->
        <activity android:name=".AdminActivity" android:exported="true" />

        <activity android:name=".SettingsActivity" android:exported="false" />`) }
    ],
    solution: [
        { path: 'app/src/main/AndroidManifest.xml', content: MANIFEST_APP('app.campusbank', 'CampusBank', `        <!-- Staff tools: reset student PINs, refund payments. -->
        <activity android:name=".AdminActivity" android:exported="false" />

        <activity android:name=".SettingsActivity" android:exported="false" />`) }
    ],
    assessment: {
        mustNotFire: ['AC-001'],
        mustContain: [
            { file: 'app/src/main/AndroidManifest.xml', pattern: /android:name="\.AdminActivity"/.source, message: 'Keep the AdminActivity declaration; staff still need the screen.' }
        ],
        mustNotContain: [
            { file: 'app/src/main/AndroidManifest.xml', pattern: /<activity\s+android:name="\.AdminActivity"(?![^>]*android:permission)[^>]*android:exported\s*=\s*"true"/.source, message: 'AdminActivity is still exported to every app; set android:exported="false" (or protect it with a signature permission).' }
        ]
    },
    debrief: 'Every exported component is a public entry point. Export only what other apps genuinely need, and protect it with a permission when you do.',
    reference: 'MASVS-PLATFORM-1'
};
const NOTES_HEAD = `
package app.campusnotes.data

import android.content.Context

class NotesExporter(private val context: Context) {
`;
const ACCESS_FIX_2 = {
    id: 'ACCESS-FIX-2',
    topic: 'ACCESS_CONTROL',
    kind: 'fix',
    difficulty: 2,
    title: 'Open House',
    objective: 'Make the notes provider and the export file private while still allowing per-file sharing.',
    brief: 'CampusNotes lets students share a note with a classmate. To make that work quickly, the notes provider was exported to everyone and the export file was made world-readable. Now any app can read every student\'s notes. Keep sharing possible through temporary URI grants; close everything else.',
    points: 90,
    hints: [
        'A provider with android:exported="false" and android:grantUriPermissions="true" can still share single URIs with FLAG_GRANT_READ_URI_PERMISSION.',
        'MODE_WORLD_READABLE is deprecated and throws on Android 7+; files should be MODE_PRIVATE.'
    ],
    entryFile: 'app/src/main/AndroidManifest.xml',
    files: [
        { path: 'app/src/main/AndroidManifest.xml', content: MANIFEST_APP('app.campusnotes', 'CampusNotes', `        <provider
            android:name=".data.NotesProvider"
            android:authorities="app.campusnotes.notes"
            android:exported="true" />`) },
        file('app/src/main/java/app/campusnotes/data/NotesExporter.kt', NOTES_HEAD + `
    /** Writes the notes so the classmate's app can read them. */
    @Suppress("DEPRECATION")
    fun export(notes: List<String>) {
        context.openFileOutput("notes_export.txt", Context.MODE_WORLD_READABLE).use { out ->
            out.write(notes.joinToString(System.lineSeparator()).toByteArray())
        }
    }
}
`)
    ],
    solution: [
        { path: 'app/src/main/AndroidManifest.xml', content: MANIFEST_APP('app.campusnotes', 'CampusNotes', `        <provider
            android:name=".data.NotesProvider"
            android:authorities="app.campusnotes.notes"
            android:exported="false"
            android:grantUriPermissions="true" />`) },
        file('app/src/main/java/app/campusnotes/data/NotesExporter.kt', NOTES_HEAD + `
    /** Private file; single notes are shared through NotesProvider URIs with a temporary read grant. */
    fun export(notes: List<String>) {
        context.openFileOutput("notes_export.txt", Context.MODE_PRIVATE).use { out ->
            out.write(notes.joinToString(System.lineSeparator()).toByteArray())
        }
    }
}
`)
    ],
    assessment: {
        mustNotFire: ['AC-002', 'AC-003'],
        mustContain: [
            { file: 'app/src/main/AndroidManifest.xml', pattern: /NotesProvider/.source, message: 'Keep the NotesProvider declaration; sharing still needs it.' },
            { file: 'app/src/main/java/app/campusnotes/data/NotesExporter.kt', pattern: /MODE_PRIVATE/.source, message: 'Create the export file with Context.MODE_PRIVATE.' }
        ],
        mustNotContain: [
            { file: 'app/src/main/AndroidManifest.xml', pattern: /<provider(?![^>]*android:(?:readPermission|writePermission|permission)\s*=)[^>]*android:exported\s*=\s*"true"/.source, message: 'NotesProvider is still exported without a permission; set android:exported="false" and android:grantUriPermissions="true".' },
            { file: 'app/src/main/java/app/campusnotes/data/NotesExporter.kt', pattern: /MODE_WORLD_(READABLE|WRITEABLE)/.source, message: 'NotesExporter.kt still creates a world-readable or world-writable file.' }
        ]
    },
    debrief: 'Share the minimum: one URI, for one recipient, for a limited time. Exported providers and world-readable files share everything with everyone.',
    reference: 'MASVS-PLATFORM-1, MASVS-STORAGE-1'
};
const ACCESS_QUIZ_1 = {
    id: 'ACCESS-QUIZ-1',
    topic: 'ACCESS_CONTROL',
    kind: 'quiz',
    difficulty: 1,
    title: 'Open Doors',
    objective: 'Recognise exported components, open providers and missing ownership checks.',
    brief: 'The building plan of an app is its manifest. Walk the corridors below and find the doors that anyone can open.',
    points: 40,
    hints: ['On Android, "exported" means "other apps may use this".'],
    questions: [
        {
            prompt: 'Who can start this activity?',
            code: code(`
<activity android:name=".ResetPinActivity" android:exported="true" />`),
            options: [
                'Only the app itself.',
                'Any app installed on the device.',
                'Only apps signed with the same key.',
                'Only the user, from the launcher.'
            ],
            answer: 1,
            explanation: 'Without a permission, an exported activity can be started by any app, for example with an explicit Intent.'
        },
        {
            prompt: 'What can another app do with this provider?',
            code: code(`
<provider android:name=".NotesProvider"
    android:authorities="app.notes.provider"
    android:exported="true" />`),
            options: [
                'Nothing, providers need a login.',
                'Query content://app.notes.provider/ and read the notes.',
                'Only see that the provider exists.',
                'Only write, never read.'
            ],
            answer: 1,
            explanation: 'An exported provider without readPermission/writePermission is open to every app.'
        },
        {
            prompt: 'What is wrong with this file write?',
            code: code(`
context.openFileOutput("profile.json", Context.MODE_WORLD_READABLE)`),
            options: [
                'Nothing, internal storage is always private.',
                'Every app could read the file, and since Android 7 the call throws a SecurityException.',
                'JSON files must be stored in assets.',
                'openFileOutput is only for images.'
            ],
            answer: 1,
            explanation: 'World-readable modes are deprecated and unsafe. Use MODE_PRIVATE and share with URI grants.'
        },
        {
            prompt: 'The app calls GET /api/orders/{id} with the id of the order the user tapped. What must the server do?',
            options: [
                'Nothing, the app only shows the user\'s own orders.',
                'Check that the order belongs to the signed-in user before returning it.',
                'Hide the id with Base64.',
                'Use POST instead of GET.'
            ],
            answer: 1,
            explanation: 'Anyone can change the id in the request (IDOR). Ownership must be checked on the server for every object.'
        }
    ],
    debrief: 'Keep components private by default, protect the ones you export, and let the server enforce who owns which data.',
    reference: 'MASVS-PLATFORM-1'
};
// ---------------------------------------------------------------- WebView
const HELP_HEAD = `
package app.campusbank.help

import android.os.Bundle
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
`;
const WV_FIX_1 = {
    id: 'WV-FIX-1',
    topic: 'WEBVIEW',
    kind: 'fix',
    difficulty: 1,
    title: 'The Help Desk Window',
    objective: 'Turn off WebView file access and limit WebView debugging to debug builds.',
    brief: 'CampusBank\'s offline help pages live in assets/help/. The WebView showing them was configured with every switch on: file URLs can read any local file and send it anywhere, and anyone with a USB cable can inspect the page. Keep the help pages working; switch the rest off.',
    points: 60,
    hints: [
        'file:///android_asset/ pages load even when setAllowFileAccess(false).',
        'setAllowFileAccessFromFileURLs and setAllowUniversalAccessFromFileURLs should be false.',
        'WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG) enables debugging only in debug builds.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/help/HelpActivity.kt',
    files: [
        file('app/src/main/java/app/campusbank/help/HelpActivity.kt', HELP_HEAD + `
class HelpActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val webView = WebView(this)
        setContentView(webView)

        WebView.setWebContentsDebuggingEnabled(true)

        val settings = webView.settings
        settings.setAllowFileAccess(true)
        settings.setAllowFileAccessFromFileURLs(true)
        settings.setAllowUniversalAccessFromFileURLs(true)

        // Offline help pages are bundled in assets/help/.
        webView.loadUrl("file:///android_asset/help/index.html")
    }
}
`)
    ],
    solution: [
        file('app/src/main/java/app/campusbank/help/HelpActivity.kt', HELP_HEAD + `import app.campusbank.BuildConfig

class HelpActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val webView = WebView(this)
        setContentView(webView)

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        // Bundled assets stay readable (file:///android_asset is always allowed); other files do not.
        val settings = webView.settings
        settings.setAllowFileAccess(false)
        settings.setAllowFileAccessFromFileURLs(false)
        settings.setAllowUniversalAccessFromFileURLs(false)

        webView.loadUrl("file:///android_asset/help/index.html")
    }
}
`)
    ],
    assessment: {
        mustNotFire: ['WV-002', 'WV-003', 'WV-004'],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/help/HelpActivity.kt', pattern: /loadUrl\(/.source, message: 'HelpActivity should still load the help pages with loadUrl().' }
        ],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/help/HelpActivity.kt', pattern: /setAllow(?:Universal|File)AccessFromFileURLs\(\s*true/.source, message: 'File URLs may still read other files (setAllow...AccessFromFileURLs(true)).' },
            { file: 'app/src/main/java/app/campusbank/help/HelpActivity.kt', pattern: /setAllow(?:File|Content)Access\(\s*true/.source, message: 'File or content access is still enabled (setAllowFileAccess(true)).' },
            { file: 'app/src/main/java/app/campusbank/help/HelpActivity.kt', pattern: /(?<!BuildConfig\.DEBUG\)\s*\{?\s*(?:WebView\.)?)setWebContentsDebuggingEnabled\(\s*true/.source, message: 'WebView debugging is still always on; pass BuildConfig.DEBUG instead of true.' }
        ]
    },
    debrief: 'WebView settings are a permission system. Start from the safe defaults and only switch on what the page truly needs.',
    reference: 'MASVS-PLATFORM-2'
};
const PROMO_HEAD = `
package app.campusbank.promo

import android.annotation.SuppressLint
`;
const WV_FIX_2 = {
    id: 'WV-FIX-2',
    topic: 'WEBVIEW',
    kind: 'fix',
    difficulty: 3,
    title: 'The Promo Trap',
    objective: 'Validate URLs before loading them, remove the JavaScript bridge and block mixed content.',
    brief: 'Marketing opens promo pages in CampusBank through a link with a "url" extra. Any app can send that link with its own URL, and the page then gets a JavaScript bridge that hands out the session token. Mixed content is allowed too. Make the promo screen load only CampusBank\'s own HTTPS pages, with nothing exposed to them.',
    points: 120,
    hints: [
        'Parse the extra with Uri.parse(url) and check uri.scheme == "https" and the host against an allow-list before calling loadUrl().',
        'Promo pages never need the session token: remove addJavascriptInterface() and the bridge class.',
        'WebSettings.MIXED_CONTENT_NEVER_ALLOW blocks HTTP resources on HTTPS pages.'
    ],
    entryFile: 'app/src/main/java/app/campusbank/promo/PromoActivity.kt',
    files: [
        file('app/src/main/java/app/campusbank/promo/PromoActivity.kt', PROMO_HEAD + `import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import app.campusbank.auth.SessionManager

class PromoActivity : AppCompatActivity() {

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val webView = WebView(this)
        setContentView(webView)

        webView.settings.setJavaScriptEnabled(true)
        webView.settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW)
        webView.addJavascriptInterface(WalletBridge(SessionManager(this)), "wallet")

        webView.loadUrl(intent.getStringExtra("url")!!)
    }

    class WalletBridge(private val session: SessionManager) {
        @JavascriptInterface
        fun sessionToken(): String? = session.token()
    }
}
`)
    ],
    solution: [
        file('app/src/main/java/app/campusbank/promo/PromoActivity.kt', PROMO_HEAD + `import android.net.Uri
import android.os.Bundle
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity

class PromoActivity : AppCompatActivity() {

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val webView = WebView(this)
        setContentView(webView)

        webView.settings.setJavaScriptEnabled(true)
        webView.settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW)
        // No JavaScript bridge: promo pages never need the session token.

        val target = Uri.parse(intent.getStringExtra("url") ?: "")
        if (isTrusted(target)) {
            webView.loadUrl(target.toString())
        } else {
            finish()
        }
    }

    private fun isTrusted(uri: Uri): Boolean =
        uri.scheme == "https" && uri.host in ALLOWED_HOSTS

    companion object {
        private val ALLOWED_HOSTS = setOf("promo.campusbank.app")
    }
}
`)
    ],
    assessment: {
        mustNotFire: ['WV-001', 'WV-005', 'WV-006'],
        mustContain: [
            { file: 'app/src/main/java/app/campusbank/promo/PromoActivity.kt', pattern: /"https"/.source, message: 'Check that the URL scheme is "https" before loading it.' },
            { file: 'app/src/main/java/app/campusbank/promo/PromoActivity.kt', pattern: /\.host\b/.source, message: 'Check the URL host against an allow-list of CampusBank domains.' }
        ],
        mustNotContain: [
            { file: 'app/src/main/java/app/campusbank/promo/PromoActivity.kt', pattern: /addJavascriptInterface/.source, message: 'PromoActivity.kt still exposes a JavaScript interface to the page.' },
            { file: 'app/src/main/java/app/campusbank/promo/PromoActivity.kt', pattern: /MIXED_CONTENT_ALWAYS_ALLOW/.source, message: 'Mixed content is still always allowed; use MIXED_CONTENT_NEVER_ALLOW.' },
            { file: 'app/src/main/java/app/campusbank/promo/PromoActivity.kt', pattern: /loadUrl\(\s*intent\./.source, message: 'loadUrl() still receives the Intent value directly, without validation.' }
        ]
    },
    debrief: 'A WebView is a browser inside your app with your app\'s privileges. Decide exactly which origins it may load, and never hand those pages a bridge to sensitive code.',
    reference: 'MASVS-PLATFORM-2, MASVS-CODE-4'
};
const WV_QUIZ_1 = {
    id: 'WV-QUIZ-1',
    topic: 'WEBVIEW',
    kind: 'quiz',
    difficulty: 1,
    title: 'Hostile Page',
    objective: 'Recognise dangerous WebView settings and weak URL checks.',
    brief: 'Assume the page inside the WebView was written by an attacker. For each snippet, decide what that page can now do.',
    points: 40,
    hints: ['A WebView runs someone else\'s code inside your app.'],
    questions: [
        {
            prompt: 'The WebView loads a URL from an Intent extra. What can a malicious page do here?',
            code: code(`
webView.settings.javaScriptEnabled = true
webView.addJavascriptInterface(AccountBridge(), "account")
webView.loadUrl(intent.getStringExtra("url")!!)`),
            options: [
                'Nothing, JavaScript cannot reach Kotlin code.',
                'Call the @JavascriptInterface methods of AccountBridge from its own JavaScript.',
                'Only change the page title.',
                'Only read cookies of its own domain.'
            ],
            answer: 1,
            explanation: 'Every page the WebView loads can call the exposed bridge, and the URL comes from another app.'
        },
        {
            prompt: 'What does this setting allow?',
            code: code(`
settings.setAllowUniversalAccessFromFileURLs(true)`),
            options: [
                'Faster loading of local pages.',
                'A file:// page can read other local files and send them to any website.',
                'Offline caching of HTTPS pages.',
                'Access to the camera.'
            ],
            answer: 1,
            explanation: 'Universal access removes the same-origin policy for file URLs.'
        },
        {
            prompt: 'Why should this line not run in a release build?',
            code: code(`
WebView.setWebContentsDebuggingEnabled(true)`),
            options: [
                'It makes the app larger.',
                'Anyone with USB access can inspect pages, cookies and storage with Chrome DevTools.',
                'It disables JavaScript.',
                'It is only allowed on emulators.'
            ],
            answer: 1,
            explanation: 'Remote debugging exposes everything inside the WebView. Use BuildConfig.DEBUG.'
        },
        {
            prompt: 'Which check correctly limits the WebView to help.shop.app?',
            options: [
                'url.contains("shop.app")',
                'url.startsWith("https://help.shop.app")',
                'uri.scheme == "https" && uri.host == "help.shop.app"',
                'url.endsWith(".html")'
            ],
            answer: 2,
            explanation: 'contains() accepts https://evil.example/?shop.app and startsWith() accepts https://help.shop.app.evil.example. Parse the URL and compare scheme and host exactly.'
        }
    ],
    debrief: 'Treat every page as untrusted: validate URLs by parsing them, keep file access and bridges off, and debug only debug builds.',
    reference: 'MASVS-PLATFORM-2'
};
exports.CHALLENGES = [
    AUTH_QUIZ_1, AUTH_FIX_1, AUTH_FIX_2,
    NET_QUIZ_1, NET_FIX_1, NET_FIX_2,
    DATA_QUIZ_1, DATA_FIX_1, DATA_FIX_2,
    ACCESS_QUIZ_1, ACCESS_FIX_1, ACCESS_FIX_2,
    WV_QUIZ_1, WV_FIX_1, WV_FIX_2
];
function getChallenge(id) {
    return exports.CHALLENGES.find(c => c.id === id);
}
//# sourceMappingURL=challenges.js.map