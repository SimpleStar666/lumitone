package com.lumitone.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * LumiTone 拾光调色 · Android 轻量 WebView 壳。
 *
 * 设计原则：
 *  - Web 产物（与 Windows / 浏览器共用同一份）放在 assets/www 下，通过本地虚拟域名
 *    https://appassets.androidplatform.net/ 提供，保证 ES Module 与 Web Worker 的同源行为；
 *  - 不申请任何危险权限：选图走系统文件选择器，导出在 Android 10+ 走 MediaStore，
 *    Android 8/9 存到应用专属图片目录；
 *  - 不依赖 AndroidX / Gradle，直接用 Android SDK 命令行工具构建。
 */
public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String APP_URL = "https://" + APP_HOST + "/index.html";
    private static final int REQUEST_PICK_IMAGE = 1001;

    private FrameLayout root;
    private WebView webView;
    private ValueCallback<Uri[]> pendingFileCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor("#0C0D10"));
        window.setNavigationBarColor(Color.parseColor("#0C0D10"));

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0C0D10"));
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0C0D10"));
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(webView);
        setContentView(root);

        // 便于用户与开发者通过 chrome://inspect 调试；不涉及任何远程代码加载
        WebView.setWebContentsDebuggingEnabled(true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setLoadsImagesAutomatically(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        String ua = settings.getUserAgentString();
        settings.setUserAgentString(ua + " LumiToneAndroid/1.1");

        webView.addJavascriptInterface(new AndroidBridge(), "LumiToneAndroid");
        webView.setWebViewClient(new LocalAssetClient());
        webView.setWebChromeClient(new FileChooserClient());

        if (savedInstanceState == null) {
            webView.loadUrl(APP_URL);
        } else {
            webView.restoreState(savedInstanceState);
            if (webView.getUrl() == null) webView.loadUrl(APP_URL);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            if (pendingFileCallback != null) {
                pendingFileCallback.onReceiveValue(null);
                pendingFileCallback = null;
            }
            if (root != null) root.removeView(webView);
            webView.removeJavascriptInterface("LumiToneAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        // 进入编辑器时前端会 pushState(#editor)，这里 goBack() 触发 popstate，
        // 页面回到首页而不是直接退出应用；只有已经在首页时才退出。
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQUEST_PICK_IMAGE) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (pendingFileCallback == null) return;

        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                results = new Uri[count];
                for (int i = 0; i < count; i++) {
                    results[i] = data.getClipData().getItemAt(i).getUri();
                }
            } else if (data.getData() != null) {
                results = new Uri[] { data.getData() };
            }
        }

        ValueCallback<Uri[]> callback = pendingFileCallback;
        pendingFileCallback = null;
        callback.onReceiveValue(results);
    }

    /** 把 https://appassets.androidplatform.net/... 映射到 assets/www/... */
    private class LocalAssetClient extends WebViewClient {
        private final Map<String, String> mimeFallback = new HashMap<>();

        LocalAssetClient() {
            mimeFallback.put("html", "text/html");
            mimeFallback.put("js", "application/javascript");
            mimeFallback.put("mjs", "application/javascript");
            mimeFallback.put("css", "text/css");
            mimeFallback.put("json", "application/json");
            mimeFallback.put("svg", "image/svg+xml");
            mimeFallback.put("png", "image/png");
            mimeFallback.put("jpg", "image/jpeg");
            mimeFallback.put("jpeg", "image/jpeg");
            mimeFallback.put("webp", "image/webp");
            mimeFallback.put("ico", "image/x-icon");
            mimeFallback.put("woff2", "font/woff2");
            mimeFallback.put("woff", "font/woff");
            mimeFallback.put("txt", "text/plain");
        }

        private String guessMime(String path) {
            String byName = URLConnection.guessContentTypeFromName(path);
            if (byName != null && !byName.isEmpty()) {
                if (byName.startsWith("text/") || byName.contains("javascript") || byName.contains("json")) {
                    return byName + "; charset=utf-8";
                }
                return byName;
            }
            int dot = path.lastIndexOf('.');
            if (dot >= 0) {
                String ext = path.substring(dot + 1).toLowerCase(Locale.US);
                String mime = mimeFallback.get(ext);
                if (mime != null) {
                    if (mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json")) {
                        return mime + "; charset=utf-8";
                    }
                    return mime;
                }
            }
            return "application/octet-stream";
        }

        private boolean isTextMime(String mime) {
            return mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json") || mime.contains("svg");
        }

        private WebResourceResponse makeResponse(int status, String reason, String mime, byte[] body) {
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            headers.put("X-Content-Type-Options", "nosniff");
            ByteArrayInputStream stream = new ByteArrayInputStream(body);
            if (isTextMime(mime)) {
                return new WebResourceResponse(mime, "utf-8", status, reason, headers, stream);
            }
            return new WebResourceResponse(mime, null, status, reason, headers, stream);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null || !"https".equals(uri.getScheme()) || !APP_HOST.equals(uri.getHost())) {
                return super.shouldInterceptRequest(view, request);
            }
            String path = uri.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
            String rel = path.startsWith("/") ? path.substring(1) : path;
            if (rel.contains("..") || rel.contains("\\")) {
                return makeResponse(403, "Forbidden", "text/plain; charset=utf-8", "Forbidden".getBytes(StandardCharsets.UTF_8));
            }
            try {
                InputStream stream = getAssets().open("www/" + rel);
                String mime = guessMime(rel);
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-cache");
                headers.put("X-Content-Type-Options", "nosniff");
                return new WebResourceResponse(mime, isTextMime(mime) ? "utf-8" : null, 200, "OK", headers, stream);
            } catch (IOException e) {
                return makeResponse(404, "Not Found", "text/plain; charset=utf-8", "Not found".getBytes(StandardCharsets.UTF_8));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) return false;
            if ("https".equals(uri.getScheme()) && APP_HOST.equals(uri.getHost())) return false;
            // 外部链接（例如 GitHub 仓库）交给系统浏览器打开
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (ActivityNotFoundException ignored) {
                // 没有可处理的应用时保持当前页面不变
            }
            return true;
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            Uri uri = Uri.parse(url);
            if (uri != null && "https".equals(uri.getScheme()) && APP_HOST.equals(uri.getHost())) return false;
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (ActivityNotFoundException ignored) {
                // 没有可处理的应用时保持当前页面不变
            }
            return true;
        }
    }

    /** 处理 <input type="file" accept="image/*"> 与 target=_blank 链接 */
    private class FileChooserClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback, FileChooserParams params) {
            if (pendingFileCallback != null) {
                pendingFileCallback.onReceiveValue(null);
            }
            pendingFileCallback = filePathCallback;
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
            intent.putExtra(Intent.EXTRA_LOCAL_ONLY, true);
            try {
                startActivityForResult(Intent.createChooser(intent, "选择照片"), REQUEST_PICK_IMAGE);
                return true;
            } catch (ActivityNotFoundException e) {
                pendingFileCallback = null;
                filePathCallback.onReceiveValue(null);
                return false;
            }
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
            WebView.HitTestResult result = view.getHitTestResult();
            String url = result != null ? result.getExtra() : null;
            if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (ActivityNotFoundException ignored) {}
            }
            return false;
        }
    }

    /** 暴露给前端的原生保存桥：window.LumiToneAndroid.saveImage(dataUrl, filename, mime) */
    private class AndroidBridge {
        @JavascriptInterface
        public String saveImage(String dataUrl, String filename, String mimeType) {
            return saveImageInternal(dataUrl, filename, mimeType);
        }
    }

    private String safeFileName(String filename, String ext) {
        String name = filename == null ? "" : filename.trim();
        if (name.isEmpty()) name = "LumiTone." + ext;
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        String lower = name.toLowerCase(Locale.US);
        if (!lower.endsWith("." + ext) && !(ext.equals("jpg") && lower.endsWith(".jpeg"))) {
            name = name + "." + ext;
        }
        if (name.length() > 80) {
            int dot = name.lastIndexOf('.');
            String tail = dot > 0 ? name.substring(dot) : "";
            name = name.substring(0, Math.max(1, 80 - tail.length())) + tail;
        }
        return name;
    }

    private JSONObject errorResult(String message) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("ok", false);
            obj.put("error", message == null ? "保存失败" : message);
        } catch (Exception ignored) {}
        return obj;
    }

    private String saveImageInternal(String dataUrl, String filename, String mimeType) {
        Uri insertedUri = null;
        try {
            if (dataUrl == null) throw new IllegalArgumentException("缺少图片数据");
            int comma = dataUrl.indexOf(',');
            if (comma < 0) throw new IllegalArgumentException("图片数据格式无效");
            String header = dataUrl.substring(0, comma);
            String base64 = dataUrl.substring(comma + 1);
            String mime = mimeType;
            if (mime == null || mime.isEmpty()) {
                int colon = header.indexOf(':');
                int semi = header.indexOf(';');
                if (colon >= 0) mime = header.substring(colon + 1, semi > colon ? semi : header.length());
            }
            if (mime == null || mime.isEmpty()) mime = "image/jpeg";
            boolean isPng = mime.toLowerCase(Locale.US).contains("png");
            String ext = isPng ? "png" : "jpg";
            if (!isPng) mime = "image/jpeg";
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            if (bytes == null || bytes.length == 0) throw new IllegalArgumentException("图片数据为空");
            String name = safeFileName(filename, ext);

            JSONObject result = new JSONObject();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                values.put(MediaStore.Images.Media.MIME_TYPE, mime);
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/LumiTone");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);
                insertedUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (insertedUri == null) throw new IOException("系统相册不可写");
                OutputStream os = getContentResolver().openOutputStream(insertedUri);
                if (os == null) throw new IOException("无法写入相册");
                try {
                    os.write(bytes);
                    os.flush();
                } finally {
                    os.close();
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Images.Media.IS_PENDING, 0);
                getContentResolver().update(insertedUri, done, null, null);
                result.put("ok", true);
                result.put("location", "Pictures/LumiTone/" + name);
                result.put("uri", insertedUri.toString());
                return result.toString();
            } else {
                File baseDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                if (baseDir == null) baseDir = new File(getFilesDir(), "Pictures");
                File dir = new File(baseDir, "LumiTone");
                if (!dir.exists() && !dir.mkdirs()) throw new IOException("无法创建保存目录");
                File outFile = new File(dir, name);
                int counter = 1;
                while (outFile.exists()) {
                    int dot = name.lastIndexOf('.');
                    String stem = dot > 0 ? name.substring(0, dot) : name;
                    String tail = dot > 0 ? name.substring(dot) : "";
                    outFile = new File(dir, stem + "_" + counter + tail);
                    counter++;
                }
                FileOutputStream fos = new FileOutputStream(outFile);
                try {
                    fos.write(bytes);
                    fos.flush();
                } finally {
                    fos.close();
                }
                MediaScannerConnection.scanFile(this, new String[] { outFile.getAbsolutePath() }, new String[] { mime }, null);
                result.put("ok", true);
                result.put("location", outFile.getAbsolutePath());
                result.put("uri", Uri.fromFile(outFile).toString());
                return result.toString();
            }
        } catch (Throwable t) {
            if (insertedUri != null) {
                try { getContentResolver().delete(insertedUri, null, null); } catch (Throwable ignored) {}
            }
            String msg = t.getMessage();
            if (msg == null || msg.isEmpty()) msg = t.getClass().getSimpleName();
            return errorResult(msg).toString();
        }
    }
}