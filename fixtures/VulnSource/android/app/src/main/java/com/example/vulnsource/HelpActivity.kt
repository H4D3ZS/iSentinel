package com.example.vulnsource

import android.app.Activity
import android.os.Bundle
import android.webkit.WebSettings
import android.webkit.WebView

// Traps: secure WebView settings that must NOT be reported
class HelpActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.allowFileAccess = false
        webView.settings.allowFileAccessFromFileURLs = false
        webView.settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        webView.loadUrl("https://help.vulnerable-corp.com/faq")
    }
}
