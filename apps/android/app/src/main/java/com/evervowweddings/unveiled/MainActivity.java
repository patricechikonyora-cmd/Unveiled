package com.evervowweddings.unveiled;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Map;

/**
 * Shows the Unveiled app full screen. Only Unveiled's own address is ever opened here; every other link opens in the
 * phone's browser. The preview edition answers that address from files inside the app, so it needs no server.
 */
public class MainActivity extends Activity {
    private static final int SAVE_FILE = 1;
    private final Uri start = Uri.parse(BuildConfig.START_URL);
    private FrameLayout root;
    private View offline;
    private boolean failed;
    private String pendingFile;
    private int top;
    private int bottom;
    WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // Profiles and letters are private: no screenshots, and nothing shown in the recent-apps list.
        if (!BuildConfig.PREVIEW) getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);

        root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        web.setBackgroundColor(getColor(R.color.plum));
        edgeToEdge();
        setUpWeb();
        if (Build.VERSION.SDK_INT >= 33) {
            OnBackInvokedCallback back = this::goBack;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, back);
        }
        if (state == null || web.restoreState(state) == null) web.loadUrl(BuildConfig.START_URL);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void setUpWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setGeolocationEnabled(false);
        // The app recognises itself by this (see inStoreApp in app.js).
        s.setUserAgentString(s.getUserAgentString() + " UnveiledApp/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        // Safe because no other site is ever loaded in this view.
        web.addJavascriptInterface(new Bridge(), "UnveiledApp");
        web.setWebViewClient(new Client());
    }

    private boolean isOurs(Uri u) {
        return start.getScheme() != null && start.getScheme().equals(u.getScheme()) && start.getAuthority() != null && start.getAuthority().equals(u.getAuthority());
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (isOurs(u)) return false;
            String scheme = u.getScheme();
            if ("https".equals(scheme) || "mailto".equals(scheme)) open(new Intent(Intent.ACTION_VIEW, u));
            else if ("tel".equals(scheme)) open(new Intent(Intent.ACTION_DIAL, u));
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return BuildConfig.PREVIEW ? bundled(request.getUrl()) : null;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) { failed = false; }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            if (failed) return; // this is the browser's own error page
            hideOffline();
            sendInsets();
            // The bars at the top and bottom follow the page: light on most screens, dark on the welcome screen.
            view.evaluateJavascript("(()=>{const m=document.querySelector('meta[name=\"theme-color\"]');if(!m||m.dataset.app)return;m.dataset.app=1;"
                + "const f=()=>UnveiledApp.theme(m.content);new MutationObserver(f).observe(m,{attributes:true,attributeFilter:['content']});f();})()", null);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) { failed = true; showOffline(); }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
            recreate(); // the page ran out of memory: start again instead of closing the app
            return true;
        }
    }

    /** Preview edition only: serves the files inside the app, and nothing else. */
    private WebResourceResponse bundled(Uri u) {
        Map<String, String> none = Collections.emptyMap();
        if (!isOurs(u) || u.getPath() == null) return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", none, null);
        String path = u.getPath().substring(1);
        try {
            return new WebResourceResponse(mime(path), "utf-8", 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), getAssets().open(path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", none, null);
        }
    }

    static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".woff")) return "font/woff";
        return "application/octet-stream";
    }

    /** What the web page may ask the phone to do: set the bar colours, and save the member's own data. */
    private final class Bridge {
        @JavascriptInterface
        public void theme(String colour) {
            runOnUiThread(() -> {
                try {
                    int c = Color.parseColor(colour);
                    web.setBackgroundColor(c);
                    lightBars(Color.luminance(c) > 0.5f);
                } catch (IllegalArgumentException ignored) { /* not a colour: keep the current one */ }
            });
        }

        @JavascriptInterface
        public void saveFile(String name, String text) {
            runOnUiThread(() -> {
                pendingFile = text;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(i, SAVE_FILE); } catch (ActivityNotFoundException e) { say(R.string.no_app); }
            });
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE_FILE) return;
        String text = pendingFile;
        pendingFile = null;
        if (result != RESULT_OK || data == null || data.getData() == null || text == null) return;
        try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
            if (out == null) throw new IOException("no stream");
            out.write(text.getBytes(StandardCharsets.UTF_8));
            say(R.string.saved);
        } catch (IOException e) {
            say(R.string.not_saved);
        }
    }

    private void open(Intent i) {
        try { startActivity(i); } catch (ActivityNotFoundException e) { say(R.string.no_app); }
    }

    private void say(int text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    // ---- Back button ----

    private void goBack() {
        if (offline == null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    @SuppressWarnings("deprecation") // used on Android 12 and older
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() { goBack(); }

    // ---- Drawing behind the phone's bars ----

    private void edgeToEdge() {
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int left, right, keyboard = 0;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                left = bars.left; right = bars.right; top = bars.top; bottom = bars.bottom;
                keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
            } else {
                left = insets.getSystemWindowInsetLeft(); right = insets.getSystemWindowInsetRight();
                top = insets.getSystemWindowInsetTop(); bottom = insets.getSystemWindowInsetBottom();
            }
            if (keyboard > 0) bottom = 0; // the keyboard covers the bar; the page ends above the keyboard
            v.setPadding(left, 0, right, keyboard);
            sendInsets();
            return insets;
        });
    }

    private void sendInsets() {
        float d = getResources().getDisplayMetrics().density;
        web.evaluateJavascript("document.documentElement&&(document.documentElement.style.setProperty('--safe-top','" + Math.round(top / d)
            + "px'),document.documentElement.style.setProperty('--safe-bottom','" + Math.round(bottom / d) + "px'))", null);
    }

    private void lightBars(boolean light) {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (c != null) c.setSystemBarsAppearance(light ? both : 0, both);
        } else {
            int both = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            int now = root.getSystemUiVisibility();
            root.setSystemUiVisibility(light ? now | both : now & ~both);
        }
    }

    // ---- No connection ----

    private void showOffline() {
        if (offline != null) return;
        float d = getResources().getDisplayMetrics().density;
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(getColor(R.color.paper));
        int pad = Math.round(28 * d);
        box.setPadding(pad, pad, pad, pad);
        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextSize(28);
        title.setTextColor(getColor(R.color.ink));
        TextView text = new TextView(this);
        text.setText(R.string.offline_text);
        text.setTextSize(17);
        text.setGravity(Gravity.CENTER);
        text.setTextColor(getColor(R.color.ink));
        text.setPadding(0, pad / 3, 0, pad);
        Button again = new Button(this);
        again.setText(R.string.try_again);
        again.setAllCaps(false);
        again.setOnClickListener(v -> web.loadUrl(BuildConfig.START_URL)); // the notice goes once the app appears
        box.addView(title, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        box.addView(text, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        box.addView(again, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        offline = box;
        root.addView(box, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        lightBars(true);
    }

    private void hideOffline() {
        if (offline == null) return;
        root.removeView(offline);
        offline = null;
    }

    // ---- Life cycle ----

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { root.removeView(web); web.destroy(); super.onDestroy(); }
}
