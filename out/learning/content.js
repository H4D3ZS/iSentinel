"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RULE_GUIDE = exports.TOPIC_CONTENT = void 0;
exports.ruleIdOf = ruleIdOf;
exports.explainFinding = explainFinding;
/**
 * Vulnerability Explanation and Remediation Guidance content (revised paper: Learning Feedback).
 * Beginner-level explanations per topic, plus a per-rule table that the scanner findings and the
 * fix-challenge assessment both use. Android/Kotlin examples; references are OWASP MASVS v2
 * control ids and OWASP MASTG test ids.
 */
const models_1 = require("../analyzer/models");
exports.TOPIC_CONTENT = {
    AUTH_SESSION: {
        summary: 'Authentication proves who the user is; the session keeps them signed in afterwards. On a phone, both must be decided by the server, because anything inside the app can be read and changed by whoever holds the device.',
        whyItMatters: 'An attacker can decompile the app, flip a stored "isLoggedIn" flag or patch a client-side password check, and walk straight past the login screen. Tokens kept in plain storage can be copied from a rooted device or a backup and replayed against the API.',
        howToFix: [
            'Send the username and password to your backend over HTTPS and let the server decide; never compare passwords inside the app.',
            'Treat the server-issued token as the only proof of a session, and check it on every API call on the server side.',
            'Store tokens in Android Keystore-backed storage such as EncryptedSharedPreferences, never in plain SharedPreferences.',
            'Bind biometric login to a Keystore key by passing a BiometricPrompt.CryptoObject, so a hooked callback cannot fake success.',
            'Send credentials in the Authorization header or request body, never in the URL.'
        ],
        insecureExample: [
            'fun onLogin(user: String, password: String) {',
            '    if (password == "admin123") {          // check runs on the device',
            '        prefs.edit().putBoolean("isLoggedIn", true).apply()',
            '        openHome()',
            '    }',
            '}'
        ].join('\n'),
        secureExample: [
            'suspend fun onLogin(user: String, password: String) {',
            '    val result = authApi.login(user, password)   // HTTPS, server decides',
            '    if (result.isSuccess) {',
            '        securePrefs.edit().putString("auth_token", result.token).apply()',
            '        openHome()',
            '    }',
            '}',
            '// securePrefs = EncryptedSharedPreferences.create(...) with a MasterKey'
        ].join('\n'),
        references: ['MASVS-AUTH-1', 'MASVS-AUTH-2', 'MASVS-STORAGE-1', 'MASTG-TEST-0017', 'MASTG-TEST-0018']
    },
    NETWORK: {
        summary: 'Network communication security means every request leaves the app encrypted (HTTPS/TLS) and the app only talks to the real server, by checking its certificate.',
        whyItMatters: 'On public Wi-Fi anyone on the same network can read plain HTTP traffic, including passwords and tokens, and can change responses. If certificate checks are switched off, an attacker can present any certificate and read HTTPS traffic as well.',
        howToFix: [
            'Use https:// for every endpoint.',
            'Leave cleartext traffic blocked (the default since Android 9): remove android:usesCleartextTraffic="true" and cleartextTrafficPermitted="true".',
            'Never write a TrustManager that accepts every certificate or a HostnameVerifier that returns true; use the platform defaults.',
            'Trust user-installed CAs only inside <debug-overrides> of network_security_config.xml.',
            'For high-risk apps, add certificate pinning with a backup pin and a rotation plan.'
        ],
        insecureExample: [
            'private const val BASE_URL = "http://api.shop.app/"',
            '',
            'val trustAll = object : X509TrustManager {',
            '    override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {}',
            '    override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}',
            '    override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()',
            '}'
        ].join('\n'),
        secureExample: [
            'private const val BASE_URL = "https://api.shop.app/"',
            '',
            '// The default OkHttpClient validates certificates and hostnames.',
            'val client = OkHttpClient.Builder().build()'
        ].join('\n'),
        references: ['MASVS-NETWORK-1', 'MASVS-NETWORK-2', 'MASTG-TEST-0019', 'MASTG-TEST-0020', 'MASTG-TEST-0021', 'MASTG-TEST-0022']
    },
    SENSITIVE_DATA: {
        summary: 'Sensitive data exposure happens when secrets (API keys, passwords, tokens, personal data) are built into the app, saved in plain files, or written to logs.',
        whyItMatters: 'An APK can be unpacked in seconds, so every string in it is public. Plain SharedPreferences files and logcat output can be read on rooted devices, through backups, or by other tools during debugging.',
        howToFix: [
            'Do not ship secret keys or passwords in the app; keep them on your backend and have the app ask the backend.',
            'If a key must ship (for example a Maps key), restrict it on the provider side to your package name and signing certificate.',
            'Do not store passwords at all; store only a server-issued token, in EncryptedSharedPreferences.',
            'Never log passwords, tokens or personal data; strip debug logs from release builds.'
        ],
        insecureExample: [
            'const val PAYMENT_API_KEY = "sk9Qd3Lx7Vb2Nt8Rw4Zm"',
            '',
            'prefs.edit().putString("user_password", password).apply()',
            'Log.d(TAG, "token=" + token)'
        ].join('\n'),
        secureExample: [
            '// The secret stays on the backend; the app gets a short-lived session.',
            'val session = backend.createPaymentSession(amountCents)',
            '',
            '// Only non-sensitive data in plain preferences, nothing sensitive in logs.',
            'prefs.edit().putString("display_name", name).apply()',
            'Log.d(TAG, "login finished")'
        ].join('\n'),
        references: ['MASVS-STORAGE-1', 'MASVS-STORAGE-2', 'MASVS-CRYPTO-2', 'MASTG-TEST-0001', 'MASTG-TEST-0003']
    },
    ACCESS_CONTROL: {
        summary: 'Access control decides who may use a component or a piece of data. On Android, any app on the device can start an exported activity, service or receiver, or query an exported content provider.',
        whyItMatters: 'An exported admin screen or provider without a permission lets any installed app (including malware) open internal screens or read private data. World-readable files can be read by every app on the device.',
        howToFix: [
            'Set android:exported="false" on every component that other apps do not need.',
            'If a component must be exported, protect it with android:permission using a signature-level permission.',
            'Share files through a non-exported FileProvider with android:grantUriPermissions="true" instead of an open provider.',
            'Create files with MODE_PRIVATE; MODE_WORLD_READABLE and MODE_WORLD_WRITEABLE are deprecated and unsafe.',
            'Check on the server that the logged-in user owns the object an ID refers to.'
        ],
        insecureExample: [
            '<activity android:name=".AdminActivity" android:exported="true" />',
            '<provider android:name=".NotesProvider"',
            '    android:authorities="app.notes.provider" android:exported="true" />'
        ].join('\n'),
        secureExample: [
            '<activity android:name=".AdminActivity" android:exported="false" />',
            '<provider android:name="androidx.core.content.FileProvider"',
            '    android:authorities="app.notes.files" android:exported="false"',
            '    android:grantUriPermissions="true" />'
        ].join('\n'),
        references: ['MASVS-PLATFORM-1', 'MASVS-STORAGE-1', 'MASTG-TEST-0024', 'MASTG-TEST-0029']
    },
    WEBVIEW: {
        summary: 'A WebView shows web content inside the app. Its settings decide what that content may do: run JavaScript, read local files, call into Kotlin code, or mix HTTP into HTTPS pages.',
        whyItMatters: 'If a WebView loads a URL an attacker controls while JavaScript bridges or file access are enabled, the page can call app code, read local files, or steal tokens. Mixed content lets a network attacker inject scripts into a secure page.',
        howToFix: [
            'Only load URLs you trust: check the scheme is https and the host is on an allow-list before calling loadUrl().',
            'Avoid addJavascriptInterface(); if you need it, never expose it to pages you do not control.',
            'Keep setAllowFileAccess, setAllowContentAccess and the FileURL access settings at false.',
            'Use MIXED_CONTENT_NEVER_ALLOW.',
            'Enable WebView debugging only when BuildConfig.DEBUG is true.'
        ],
        insecureExample: [
            'webView.settings.javaScriptEnabled = true',
            'webView.addJavascriptInterface(WalletBridge(token), "wallet")',
            'webView.loadUrl(intent.getStringExtra("url")!!)'
        ].join('\n'),
        secureExample: [
            'val uri = intent.data ?: return',
            'if (uri.scheme == "https" && uri.host in ALLOWED_HOSTS) {',
            '    webView.loadUrl(uri.toString())',
            '}'
        ].join('\n'),
        references: ['MASVS-PLATFORM-2', 'MASVS-CODE-4', 'MASTG-TEST-0027', 'MASTG-TEST-0031', 'MASTG-TEST-0033']
    }
};
/** Per-rule explanations for the core rules used by the challenges and the dashboard. */
exports.RULE_GUIDE = {
    'AUTH-001': {
        whatItMeans: 'The app compares the password (or username/PIN) with a fixed value inside the app. Anyone can read that value from the APK or patch the comparison.',
        howToFix: ['Remove the comparison and send the credentials to your backend login endpoint over HTTPS.'],
        stillWrong: 'the password is still checked against a hardcoded value on the device'
    },
    'AUTH-002': {
        whatItMeans: 'BiometricPrompt.authenticate() is called without a CryptoObject, so the "success" callback is only a UI event that a hooking tool can trigger.',
        howToFix: ['Create a Keystore key with setUserAuthenticationRequired(true), wrap a Cipher in BiometricPrompt.CryptoObject and use the authenticated cipher to unlock the session.'],
        stillWrong: 'biometric login is still not bound to a Keystore CryptoObject'
    },
    'AUTH-003': {
        whatItMeans: 'A "logged in" flag is saved in preferences. Changing it from false to true skips the login screen.',
        howToFix: ['Derive the signed-in state from a server-issued token and let the server reject invalid tokens.'],
        stillWrong: 'a logged-in flag is still saved in preferences'
    },
    'API-013': {
        whatItMeans: 'A session or API token is written to plain SharedPreferences/UserDefaults, which are unencrypted files.',
        howToFix: ['Store the token with EncryptedSharedPreferences (Android Keystore) or the iOS Keychain.'],
        stillWrong: 'the token is still written to plain SharedPreferences'
    },
    'API-002': {
        whatItMeans: 'A credential is placed in the URL query string, where servers, proxies and analytics tools log it.',
        howToFix: ['Remove the credential from the URL; send runtime credentials in the Authorization header.'],
        stillWrong: 'a credential is still part of the URL'
    },
    'API-001': {
        whatItMeans: 'The app talks to a server over plain http://, so traffic can be read and changed on the network.',
        howToFix: ['Change the endpoint to https://.'],
        stillWrong: 'the endpoint still uses plain http://'
    },
    'API-014': {
        whatItMeans: 'The manifest or network security config explicitly allows unencrypted HTTP traffic.',
        howToFix: ['Remove usesCleartextTraffic="true" / cleartextTrafficPermitted="true"; HTTP is blocked by default.'],
        stillWrong: 'cleartext HTTP is still allowed'
    },
    'API-015': {
        whatItMeans: 'Certificate or hostname validation is switched off, so any certificate is accepted and HTTPS can be intercepted.',
        howToFix: ['Delete the trust-all TrustManager / HostnameVerifier and use the default OkHttpClient.', 'In a WebView, call handler.cancel() in onReceivedSslError.'],
        stillWrong: 'certificate or hostname validation is still disabled'
    },
    'API-016': {
        whatItMeans: 'Release builds trust certificate authorities the user installed, which lets anyone who adds a CA intercept traffic.',
        howToFix: ['Trust only system CAs in <base-config>; move <certificates src="user"/> into <debug-overrides>.'],
        stillWrong: 'user-installed CAs are still trusted outside <debug-overrides>'
    },
    'HS-005': {
        whatItMeans: 'A password is written directly in the source code and ships inside the app.',
        howToFix: ['Delete the password from the code and change it on the server; it is already public.'],
        stillWrong: 'a password is still hardcoded'
    },
    'HS-006': {
        whatItMeans: 'An API key or secret is written directly in the source code. Anyone can extract it from the APK.',
        howToFix: ['Move the secret to your backend and have the app call the backend instead.'],
        stillWrong: 'an API key or secret is still hardcoded'
    },
    'IS-007': {
        whatItMeans: 'A sensitive value (password, PIN, key) is saved in plain SharedPreferences.',
        howToFix: ['Do not store passwords at all; for other secrets use EncryptedSharedPreferences.'],
        stillWrong: 'a sensitive value is still saved in plain SharedPreferences'
    },
    'IS-010': {
        whatItMeans: 'A password, token or other sensitive value is written to the log, where other tools and crash reports can read it.',
        howToFix: ['Remove the value from the log message; log only that the event happened.'],
        stillWrong: 'a sensitive value is still written to the log'
    },
    'AC-001': {
        whatItMeans: 'An activity, service or receiver is exported without a permission, so any app on the device can start it.',
        howToFix: ['Set android:exported="false", or require a signature-level android:permission.'],
        stillWrong: 'the component is still exported without a permission'
    },
    'AC-002': {
        whatItMeans: 'A content provider is exported without read/write permissions, so any app can query its data.',
        howToFix: ['Set android:exported="false" and share single files with grantUriPermissions, or add signature permissions.'],
        stillWrong: 'the content provider is still exported without permissions'
    },
    'AC-003': {
        whatItMeans: 'A file or preference is created world-readable or world-writable, so every app can read or change it.',
        howToFix: ['Use Context.MODE_PRIVATE.'],
        stillWrong: 'a world-readable or world-writable mode is still used'
    },
    'AC-004': {
        whatItMeans: 'An object is fetched by an ID that comes from the client. This is only an indicator: the server must check the user owns that object.',
        howToFix: ['Make the server check ownership of every ID it receives.'],
        stillWrong: 'an object is still fetched by a client-supplied ID'
    },
    'WV-001': {
        whatItMeans: 'addJavascriptInterface() exposes Kotlin methods to every page the WebView loads.',
        howToFix: ['Remove the JavaScript interface, or only add it for pages from your own https origin.'],
        stillWrong: 'a JavaScript interface is still exposed to web content'
    },
    'WV-002': {
        whatItMeans: 'A file:// page may read other local files or any website.',
        howToFix: ['Remove setAllowUniversalAccessFromFileURLs(true) and setAllowFileAccessFromFileURLs(true).'],
        stillWrong: 'universal or file-URL access is still enabled'
    },
    'WV-003': {
        whatItMeans: 'The WebView may open local files or content:// URIs.',
        howToFix: ['Set setAllowFileAccess(false) and setAllowContentAccess(false); load bundled pages with WebViewAssetLoader.'],
        stillWrong: 'file or content access is still enabled'
    },
    'WV-004': {
        whatItMeans: 'WebView debugging is always on, so anyone with USB access can inspect pages and steal session data with Chrome DevTools.',
        howToFix: ['Enable it only in debug builds: WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG).'],
        stillWrong: 'WebView debugging is still enabled in release builds'
    },
    'WV-005': {
        whatItMeans: 'HTTPS pages may load HTTP scripts and images, which a network attacker can replace.',
        howToFix: ['Use WebSettings.MIXED_CONTENT_NEVER_ALLOW.'],
        stillWrong: 'mixed content is still always allowed'
    },
    'WV-006': {
        whatItMeans: 'A JavaScript-enabled WebView loads a URL taken straight from an Intent, so another app can make it open any page.',
        howToFix: ['Parse the URL, require https and an allow-listed host before calling loadUrl().'],
        stillWrong: 'a URL from the Intent is still loaded without validation'
    }
};
/** Rule id without per-report suffixes. */
function ruleIdOf(f) {
    return (f.ruleId ?? f.id).split('.')[0];
}
/** Student-facing explanation of a core finding; undefined for supplementary findings. */
function explainFinding(f) {
    const topic = (0, models_1.topicOf)(f);
    if (!topic) {
        return undefined;
    }
    const content = exports.TOPIC_CONTENT[topic];
    const guide = exports.RULE_GUIDE[ruleIdOf(f)];
    const whatItMeans = guide ? `${guide.whatItMeans} In this app: ${f.description}` : f.description;
    const howToFix = [...new Set([f.recommendation, ...(guide?.howToFix ?? []), ...content.howToFix].filter(Boolean))];
    const references = [...new Set([...[f.masvs, f.cwe, f.owasp].filter((r) => !!r), ...content.references])];
    return {
        topic,
        topicLabel: models_1.TOPIC_LABELS[topic],
        whatItMeans,
        whyItMatters: content.whyItMatters,
        howToFix,
        insecureExample: content.insecureExample,
        secureExample: content.secureExample,
        references
    };
}
//# sourceMappingURL=content.js.map