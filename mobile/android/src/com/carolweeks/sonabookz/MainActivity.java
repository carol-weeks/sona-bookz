/*
 * Book Adventures With Sona for Android. Shows the app (assets/www) in a WebView and connects it
 * to Android: TalkBack announcements, the phone's text-to-speech voice, the Back button,
 * and the Now playing notification that keeps a book going in the background (PlaybackService).
 * Copyright (C) 2026 Carol and Josh (jhdrummer3). GNU AGPL v3 or later.
 */
package com.carolweeks.sonabookz;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

public class MainActivity extends Activity implements TextToSpeech.OnInitListener {
    // The app is served from this made-up https address so it can save progress
    // (localStorage) like a normal web page.
    private static final String HOST = "appassets.sonabookz.local";
    private static final String START = "https://" + HOST + "/www/index.html";

    private WebView web;
    private volatile boolean bookPlaying = false;
    private boolean askedNotify = false;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        // Follow the text size chosen in the phone's own settings.
        s.setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100));
        web.setWebViewClient(new AssetClient());
        web.setWebChromeClient(new android.webkit.WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "AppNative");
        setContentView(web);
        tts = new TextToSpeech(this, this);
        if (state != null) web.restoreState(state);
        else web.loadUrl(START);
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS) {
            tts.setLanguage(Locale.getDefault());
            // Tell the app when a paragraph has been read, so it can read the next one.
            tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { spoken(id); }
                @Override @SuppressWarnings("deprecation") public void onError(String id) { spoken(id); }
            });
            ttsReady = true;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        // The book keeps playing with the screen off or in another app; only the place is saved.
        web.evaluateJavascript("window.appPause && appPause()", null);
    }

    @Override
    protected void onResume() {
        super.onResume();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Play or Pause pressed in the Now playing notification.
        if (intent != null && PlaybackService.ACTION_TOGGLE.equals(intent.getAction())) {
            web.evaluateJavascript("window.appToggle && appToggle()", null);
            moveTaskToBack(true);
        }
    }

    @Override
    protected void onDestroy() {
        PlaybackService.update(this, false, null, null, true);
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // Let the app go back first.
        web.evaluateJavascript("window.appBack ? appBack() : false", value -> {
            if ("true".equals(value)) return;
            // A book is playing: keep it going and just leave the app, like a music app.
            if (bookPlaying) moveTaskToBack(true); else finish();
        });
    }

    /** Serves files from the APK's assets folder. */
    private class AssetClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            String host = req.getUrl().getHost();
            if (host != null && (host.equals("archive.org") || host.endsWith(".archive.org"))) {
                return null;   // the books themselves come from the Internet Archive
            }
            if (!HOST.equals(host)) {
                // Nothing else comes from the internet.
                return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, null);
            }
            String path = req.getUrl().getPath();
            if (path == null || path.contains("..")) return null;
            try {
                InputStream in = getAssets().open(path.substring(1));
                return new WebResourceResponse(mime(path), "utf-8", in);
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null);
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            return !HOST.equals(req.getUrl().getHost());
        }

        private String mime(String p) {
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js")) return "application/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".ogg")) return "audio/ogg";
            if (p.endsWith(".png")) return "image/png";
            return "application/octet-stream";
        }
    }

    private void spoken(final String id) {
        if (id == null || !id.matches("p\\d+")) return;
        runOnUiThread(() -> web.evaluateJavascript("window.appSpoken && appSpoken('" + id + "')", null));
    }

    /** Functions the app can call as window.AppNative.*. */
    private class Bridge {
        /** Read one paragraph of a book; appSpoken(id) is called when it is done. */
        @JavascriptInterface
        public synchronized void read(String text, float rate, String name, String id) {
            if (!ttsReady) { spoken(id); return; }
            android.speech.tts.Voice use = tts.getDefaultVoice();
            if (name != null && !name.isEmpty()) {
                for (android.speech.tts.Voice v : english()) if (v.getName().equals(name)) use = v;
            }
            if (use != null) tts.setVoice(use);
            tts.setPitch(1f);
            tts.setSpeechRate(Math.max(0.5f, Math.min(2.5f, rate)));
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id);
        }

        /** Speak with a certain pitch and voice. An empty name is the phone's own voice. */
        @JavascriptInterface
        public synchronized void speakAs(String text, float rate, float pitch, String name, boolean urgent) {
            if (!ttsReady) return;
            android.speech.tts.Voice use = tts.getDefaultVoice();
            if (name != null && !name.isEmpty()) {
                for (android.speech.tts.Voice v : english()) if (v.getName().equals(name)) use = v;
            }
            if (use != null) tts.setVoice(use);
            tts.setPitch(Math.max(0.4f, Math.min(2f, pitch)));
            tts.setSpeechRate(Math.max(0.5f, Math.min(2.5f, rate)));
            tts.speak(text, urgent ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, "sonabookz");
        }

        /** The names of the English voices that need no internet, as a JSON list. */
        @JavascriptInterface
        public String voices() {
            org.json.JSONArray out = new org.json.JSONArray();
            if (ttsReady) for (android.speech.tts.Voice v : english()) out.put(v.getName());
            return out.toString();
        }

        private java.util.List<android.speech.tts.Voice> english() {
            java.util.List<android.speech.tts.Voice> out = new java.util.ArrayList<>();
            java.util.Set<android.speech.tts.Voice> all = tts.getVoices();
            if (all == null) return out;
            for (android.speech.tts.Voice v : all) {
                if (v.getLocale().getLanguage().equals("en") && !v.isNetworkConnectionRequired()
                        && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) out.add(v);
            }
            out.sort((a, b) -> a.getName().compareTo(b.getName()));
            return out;
        }

        /** Speak with the phone's voice. urgent = interrupt what is being said now. */
        @JavascriptInterface
        public void speak(String text, float rate, boolean urgent) {
            if (!ttsReady) return;
            tts.setSpeechRate(Math.max(0.5f, Math.min(2.5f, rate)));
            tts.speak(text, urgent ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, "sonabookz");
        }

        @JavascriptInterface
        public void stop() {
            if (ttsReady) tts.stop();
        }

        /** The book started or stopped: show it in the Now playing notification and keep it going. */
        @JavascriptInterface
        public void playing(final boolean on, final String title, final String detail) {
            bookPlaying = on;
            runOnUiThread(() -> {
                if (on && Build.VERSION.SDK_INT >= 33 && !askedNotify
                        && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    askedNotify = true;
                    requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 7);
                }
                PlaybackService.update(MainActivity.this, on, title, detail, false);
            });
        }

        /** No book is open any more: take the notification away. */
        @JavascriptInterface
        public void stopped() {
            bookPlaying = false;
            runOnUiThread(() -> PlaybackService.update(MainActivity.this, false, null, null, true));
        }

        /** Have TalkBack read a message right away. */
        @JavascriptInterface
        public void announce(final String text) {
            runOnUiThread(() -> web.announceForAccessibility(text));
        }

        @JavascriptInterface
        public boolean isScreenReaderOn() {
            AccessibilityManager am = (AccessibilityManager) getSystemService(Context.ACCESSIBILITY_SERVICE);
            return am != null && am.isEnabled() && am.isTouchExplorationEnabled();
        }

        /** Open the Song of the day's YouTube search in another app. Only those links are allowed. */
        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || !url.startsWith("https://www.youtube.com/results?search_query=")) return;
            runOnUiThread(() -> {
                try { startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url))); }
                catch (android.content.ActivityNotFoundException e) { /* no browser */ }
            });
        }

        /** Keep the screen on. */
        @JavascriptInterface
        public void keepAwake(final boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }
}
