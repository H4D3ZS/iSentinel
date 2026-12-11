package com.example.vulnsource

import android.content.Context
import android.util.Log
import androidx.biometric.BiometricPrompt
import javax.crypto.Cipher

class LoginActivity(private val context: Context) {
    private val prefs = context.getSharedPreferences("app", Context.MODE_PRIVATE)

    fun login(username: String, password: String, token: String): Boolean {
        // Seeded: credential checked against a hardcoded value
        if (password == "admin123") {
            // Seeded: login state kept as a local flag
            prefs.edit().putBoolean("isLoggedIn", true).apply()
            // Seeded: session token written to the log
            Log.d("Login", "Logged in, token=$token")
            return true
        }
        // Traps: empty-field check, and a log line without a sensitive value
        if (password == "") { Log.i("Login", "Enter your password") }
        // Trap: non-sensitive flag
        prefs.edit().putBoolean("hasSeenTutorial", true).apply()
        return false
    }

    fun unlock(prompt: BiometricPrompt, promptInfo: BiometricPrompt.PromptInfo, cipher: Cipher) {
        // Seeded: biometric result not bound to a key
        prompt.authenticate(promptInfo)
        // Trap: biometric bound to a Keystore cipher
        prompt.authenticate(promptInfo, BiometricPrompt.CryptoObject(cipher))
    }

    fun exportNotes() {
        // Seeded: world-readable file
        context.openFileOutput("notes.txt", Context.MODE_WORLD_READABLE).use { it.write(byteArrayOf()) }
    }
}
