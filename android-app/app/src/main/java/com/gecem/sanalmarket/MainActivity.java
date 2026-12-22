package com.gecem.sanalmarket;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.WebChromeClient;
import android.webkit.ConsoleMessage;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.content.Intent;
import android.net.Uri;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Button;
import android.graphics.Color;

public class MainActivity extends Activity {
    private static final String HOME = "https://jet-market-site.vercel.app/";
    private static final int PERMISSION_REQUEST = 7101;
    private WebView webView;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean pageFinished = false;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(20, 70, 45));
        getWindow().setNavigationBarColor(Color.BLACK);
        showWebView();
        if (state == null) webView.loadUrl(HOME);
        else webView.restoreState(state);
        requestAppPermissions();
    }

    private void requestAppPermissions() {
        java.util.ArrayList<String> permissions = new java.util.ArrayList<>();
        if (Build.VERSION.SDK_INT >= 23) {
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED)
                permissions.add(Manifest.permission.ACCESS_FINE_LOCATION);
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED)
                permissions.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            permissions.add(Manifest.permission.POST_NOTIFICATIONS);
        if (!permissions.isEmpty())
            requestPermissions(permissions.toArray(new String[0]), PERMISSION_REQUEST);
    }

    private boolean hasLocationPermission() {
        return Build.VERSION.SDK_INT < 23 ||
                checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void showWebView() {
        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setLoadsImagesAutomatically(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    showError("JavaScript hatası: " + message.message() +
                            "\nDosya: " + message.sourceId() + ":" + message.lineNumber());
                }
                return true;
            }
            @Override public void onProgressChanged(WebView view, int progress) {
                if (progress == 100) {
                    handler.postDelayed(() -> inspectRenderedPage(), 4000);
                }
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                Uri uri = Uri.parse(origin);
                boolean trusted = "https".equals(uri.getScheme()) &&
                        "jet-market-site.vercel.app".equals(uri.getHost());
                if (!trusted) { callback.invoke(origin, false, false); return; }
                if (hasLocationPermission()) callback.invoke(origin, true, false);
                else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestAppPermissions();
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(url);
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                pageFinished = false;
            }
            @Override public void onPageFinished(WebView view, String url) {
                pageFinished = true;
                handler.postDelayed(() -> inspectRenderedPage(), 4000);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                if (request.isForMainFrame()) showError("Sayfa yüklenemedi: " + error.getDescription());
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, android.webkit.WebResourceResponse response) {
                if (request.isForMainFrame()) showError("Sunucu hatası: HTTP " + response.getStatusCode() +
                        " (" + response.getReasonPhrase() + ")");
            }
        });
        setContentView(webView);
    }

    private void inspectRenderedPage() {
        if (webView == null || isFinishing() || !pageFinished) return;
        String script = "(function(){var a=document.getElementById('app');return JSON.stringify({ready:document.readyState,url:location.href,title:document.title,appFound:!!a,appChildren:a?a.children.length:-1,appText:a?(a.innerText||'').slice(0,300):'',bodyText:(document.body.innerText||'').slice(0,300),bodyHeight:document.body.scrollHeight});})()";
        webView.evaluateJavascript(script, value -> {
            if (value == null) return;
            try {
                String decoded = value;
                if (decoded.startsWith("\"") && decoded.endsWith("\""))
                    decoded = decoded.substring(1, decoded.length() - 1)
                            .replace("\\n", "\n").replace("\\\"", "\"").replace("\\\\", "\\");
                org.json.JSONObject data = new org.json.JSONObject(decoded);
                String bodyText = data.optString("bodyText", "").trim();
                int children = data.optInt("appChildren", -1);
                int height = data.optInt("bodyHeight", 0);
                if (bodyText.isEmpty() && (children <= 0 || height <= 0)) {
                    showError("WebView adresi açtı fakat sayfa içeriği oluşmadı.\n\n" +
                            "Hazır olma: " + data.optString("ready") +
                            "\nBaşlık: " + data.optString("title") +
                            "\nUygulama alanı bulundu: " + data.optBoolean("appFound") +
                            "\nUygulama öğe sayısı: " + children +
                            "\nSayfa yüksekliği: " + height +
                            "\nAdres: " + data.optString("url"));
                }
            } catch (Exception e) {
                showError("Sayfa kontrol edilemedi: " + e.getMessage() + "\nHam sonuç: " + value);
            }
        });
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERMISSION_REQUEST && pendingGeoCallback != null) {
            boolean granted = hasLocationPermission();
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        }
    }

    private boolean handleUrl(String url) {
        Uri uri = Uri.parse(url);
        String host = uri.getHost() == null ? "" : uri.getHost();
        if ("https".equals(uri.getScheme()) &&
                (host.equals("jet-market-site.vercel.app") || host.endsWith(".supabase.co"))) return false;
        if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("whatsapp://") || url.startsWith("tel:") || url.startsWith("mailto:")) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
            return true;
        }
        return false;
    }

    private void showError(String detail) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(40, 80, 40, 40);
        box.setBackgroundColor(Color.WHITE);
        TextView message = new TextView(this);
        message.setText("GECEM SANAL MARKET açılış kontrolü\n\n" + detail);
        message.setTextColor(Color.DKGRAY);
        message.setTextSize(16);
        Button retry = new Button(this);
        retry.setText("Tekrar dene");
        retry.setOnClickListener(v -> { pageFinished = false; setContentView(webView); webView.loadUrl(HOME); });
        box.addView(message);
        box.addView(retry);
        setContentView(box);
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        if (webView != null) webView.saveState(out);
        super.onSaveInstanceState(out);
    }

    @Override protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (webView != null) { webView.stopLoading(); webView.destroy(); }
        super.onDestroy();
    }
}