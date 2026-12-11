package com.example.vulnsource

import android.app.Activity
import android.os.Bundle
import android.webkit.WebSettings
import android.webkit.WebView

class WebViewActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        // Seeded: JavaScript bridge
        webView.addJavascriptInterface(JsBridge(), "Android")
        // Seeded: file URLs may read any origin
        webView.settings.allowUniversalAccessFromFileURLs = true
        // Seeded: file access enabled
        webView.settings.allowFileAccess = true
        // Seeded: mixed content allowed
        webView.settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        // Seeded: remote debugging always on
        WebView.setWebContentsDebuggingEnabled(true)
        // Seeded: URL taken from the launching Intent
        webView.loadUrl(intent.getStringExtra("url") ?: "https://app.vulnerable-corp.com")
    }
}
