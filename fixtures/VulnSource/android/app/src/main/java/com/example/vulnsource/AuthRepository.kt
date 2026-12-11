package com.example.vulnsource

import android.content.Context
import java.security.cert.X509Certificate
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.X509TrustManager

class AuthRepository(private val context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)

    fun saveSession(token: String, password: String) {
        // Seeded: token and password in plaintext SharedPreferences
        prefs.edit().putString("auth_token", token).apply()
        prefs.edit().putString("user_password", password).apply()

        // Trap: non-sensitive preference
        prefs.edit().putBoolean("dark_mode", true).apply()
    }

    // Seeded: certificate validation disabled
    val trustAll = object : X509TrustManager {
        override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}
        override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {}
        override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
    }

    val acceptAnyHost = HostnameVerifier { _, _ -> true }
}
