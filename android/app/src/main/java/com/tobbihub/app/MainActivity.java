package com.tobbihub.app;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.WebChromeClient;
import android.webkit.URLUtil;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;

import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private int savedCustomViewCutoutMode = -1;
    private String pendingRoute = null;
    private boolean pageLoaded = false;
    private final OnBackPressedCallback backCallback = new OnBackPressedCallback(false) {
        @Override
        public void handleOnBackPressed() {
            exitCustomView();
        }
    };

    private void enqueueNativeDownload(String url, String userAgent, String contentDisposition, String mimeType) {
        if (url == null || url.trim().isEmpty()) {
            return;
        }

        String normalized = url.trim();
        String lower = normalized.toLowerCase(Locale.US);
        boolean isMedia = lower.contains(".m3u8") || lower.contains(".mp4") || lower.contains(".mkv")
                || lower.contains(".webm") || lower.contains(".vtt") || lower.contains(".srt")
                || lower.contains(".ass") || lower.contains(".ssa");

        if (!isMedia) {
            return;
        }

        try {
            String fileName = URLUtil.guessFileName(normalized, contentDisposition, mimeType);
            if (fileName == null || fileName.trim().isEmpty()) {
                fileName = "tobbihub-download";
            }

            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(normalized));
            request.setMimeType(mimeType != null ? mimeType : "application/octet-stream");
            request.addRequestHeader("User-Agent", userAgent != null ? userAgent : "TobbihubApp");
            request.addRequestHeader("Accept", "*/*");
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setTitle(fileName);
            request.setDescription("Downloading media");
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);

            DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager != null) {
                manager.enqueue(request);
                Toast.makeText(this, "Download started: " + fileName, Toast.LENGTH_LONG).show();
                Log.d("MainActivity", "Queued media download: " + normalized);
            }
        } catch (Exception e) {
            Log.e("MainActivity", "Queued media download failed", e);
            Toast.makeText(this, "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void enterCustomView(View view, WebChromeClient.CustomViewCallback callback) {
        if (customView != null) {
            callback.onCustomViewHidden();
            return;
        }
        customView = view;
        customViewCallback = callback;
        FrameLayout decor = (FrameLayout) getWindow().getDecorView();
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT);
        decor.addView(view, params);
        WebView webview = getBridge().getWebView();
        if (webview != null) {
            webview.setVisibility(View.GONE);
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            savedCustomViewCutoutMode = lp.layoutInDisplayCutoutMode;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            } else {
                lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }
            getWindow().setAttributes(lp);
        }
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
                getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.hide(WindowInsets.Type.systemBars());
            controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
        backCallback.setEnabled(true);
    }

    private void exitCustomView() {
        if (customView == null) return;
        FrameLayout decor = (FrameLayout) getWindow().getDecorView();
        decor.removeView(customView);
        customView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        WebView webview = getBridge().getWebView();
        if (webview != null) {
            webview.setVisibility(View.VISIBLE);
        }
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
                getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.show(WindowInsets.Type.systemBars());
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && savedCustomViewCutoutMode != -1) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = savedCustomViewCutoutMode;
            getWindow().setAttributes(lp);
            savedCustomViewCutoutMode = -1;
        }
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        backCallback.setEnabled(false);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MediaSnifferPlugin.class);
        registerPlugin(StreamResolverPlugin.class);
        registerPlugin(ImmersivePlugin.class);
        registerPlugin(DownloaderPlugin.class);
        super.onCreate(savedInstanceState);

        Bridge bridge = getBridge();
        WebView webview = bridge.getWebView();
        WebSettings webSettings = webview.getSettings();
        webSettings.setSupportMultipleWindows(true);
        webSettings.setJavaScriptCanOpenWindowsAutomatically(true);

        handleRouteIntent(getIntent());

        webview.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                enqueueNativeDownload(url, userAgent, contentDisposition, mimeType);
            }
        });

        webview.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) {
                    return true;
                }

                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if (scheme == null) {
                    return true;
                }

                if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                    Log.d("MainActivity", "Blocked non-http(s) scheme: " + uri);
                    return true;
                }

                if (!request.isForMainFrame()) {
                    return false;
                }

                String host = uri.getHost();
                boolean allowedHost = "moviereact-zzye.onrender.com".equals(host)
                        || "localhost".equals(host)
                        || "127.0.0.1".equals(host)
                        || "10.0.2.2".equals(host)
                        || "0.0.0.0".equals(host)
                        || "::1".equals(host);

                if (allowedHost) {
                    return false;
                }

                Log.d("MainActivity", "Blocked main-frame navigation: " + uri);
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request != null && request.getUrl() != null) {
                    MediaSnifferPlugin sniffer = MediaSnifferPlugin.getInstance();
                    if (sniffer != null && sniffer.isEnabled()) {
                        try {
                            String url = request.getUrl().toString();
                            if (url != null) {
                                sniffer.recordFound(url, request.getRequestHeaders());
                            }
                        } catch (Exception e) {
                            Log.e("MainActivity", "Media sniffer inspect failed", e);
                        }
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!pageLoaded) {
                    pageLoaded = true;
                    if (pendingRoute != null) {
                        final String r = pendingRoute; pendingRoute = null;
                        new Handler(Looper.getMainLooper()).postDelayed(() -> applyRoute(r), 800);
                    }
                }
            }
        });

        webview.setWebChromeClient(new BridgeWebChromeClient(bridge) {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                if (resultMsg == null) {
                    Log.d("MainActivity", "Blocked popup: no resultMsg");
                    return true;
                }

                final WebView popup = new WebView(view.getContext());
                popup.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        return true;
                    }

                    @Override
                    public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                        super.onPageStarted(v, url, favicon);
                        v.destroy();
                    }
                });

                WebSettings popupSettings = popup.getSettings();
                popupSettings.setSupportMultipleWindows(true);
                popupSettings.setJavaScriptCanOpenWindowsAutomatically(true);

                try {
                    WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                    transport.setWebView(popup);
                    resultMsg.sendToTarget();
                } catch (Exception e) {
                    Log.d("MainActivity", "attach popup failed: " + e);
                    popup.destroy();
                    return true;
                }

                return true;
            }

            @Override
            public void onShowCustomView(View view, WebChromeClient.CustomViewCallback callback) {
                enterCustomView(view, callback);
            }

            @Override
            public void onHideCustomView() {
                exitCustomView();
            }
        });

        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleRouteIntent(intent);
    }

    private void handleRouteIntent(Intent intent) {
        if (intent == null || !intent.hasExtra("route")) return;
        String route = intent.getStringExtra("route");
        if (route == null || route.isEmpty()) return;
        if (!pageLoaded) { pendingRoute = route; return; }
        applyRoute(route);
    }

    private void applyRoute(String route) {
        Bridge bridge = getBridge();
        if (bridge == null || bridge.getWebView() == null) return;
        String js = "window.history.pushState({},''," + escapeJsString(route) + ");window.dispatchEvent(new PopStateEvent('popstate'));";
        bridge.getWebView().evaluateJavascript(js, null);
    }

    private String escapeJsString(String s) {
        StringBuilder sb = new StringBuilder();
        sb.append('"');
        for (char c : s.toCharArray()) {
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
        return sb.toString();
    }
}
