package com.showremote.demo;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.view.WindowManager;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.ConnectionPool;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

public final class MainActivity extends Activity {
    private static final String APP_URL = "file:///android_asset/index.html";
    private final ExecutorService network = Executors.newFixedThreadPool(3);
    private final OkHttpClient http = new OkHttpClient.Builder()
        .retryOnConnectionFailure(false)
        .followRedirects(false)
        .followSslRedirects(false)
        .addNetworkInterceptor(chain -> {
            Response result = chain.proceed(chain.request());
            // OkHttp can follow a 503 with Retry-After: 0 even when connection retries are off.
            return result.code() == 503 ? result.newBuilder().removeHeader("Retry-After").build() : result;
        })
        .connectionPool(new ConnectionPool(0, 1, TimeUnit.SECONDS))
        .callTimeout(3, TimeUnit.SECONDS)
        .build();
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView webView;
    private UpdateController updates;
    private LogoCommand logoCommand;
    private volatile boolean foreground;
    private boolean presentationAwake;

    private void applyScreenPolicy() {
        if (foreground && presentationAwake) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }
    private volatile StagePreview stagePreview;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FrameLayout content = new FrameLayout(this);
        content.setBackgroundColor(0xff15110f);
        content.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        webView = new WebView(this);
        webView.setBackgroundColor(0xff15110f);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowContentAccess(false);
        webView.getSettings().setAllowFileAccess(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !APP_URL.equals(request.getUrl().toString());
            }
        });
        webView.addJavascriptInterface(new NetworkBridge(), "LifeShowNative");
        content.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(content);
        webView.loadUrl(APP_URL);
        updates = new UpdateController(this);
        updates.start(savedInstanceState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
        applyScreenPolicy();
        updates.resume();
    }

    @Override
    protected void onPause() {
        foreground = false;
        applyScreenPolicy();
        stopStagePreview();
        updates.pause();
        if (logoCommand != null) logoCommand.cancel();
        webView.evaluateJavascript("window.pauseLifeShow && window.pauseLifeShow()", null);
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        updates.save(state);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        updates.activityResult(request);
    }

    @Override
    protected void onDestroy() {
        stopStagePreview();
        updates.close();
        http.dispatcher().cancelAll();
        network.shutdownNow();
        webView.removeJavascriptInterface("LifeShowNative");
        webView.destroy();
        super.onDestroy();
    }

    private void respond(int requestId, int code, String body) {
        if (!isDestroyed()) {
            webView.evaluateJavascript("window.receiveLifeShow(" + requestId + "," + code + ","
                + JSONObject.quote(body) + ")", null);
        }
    }

    private final class LogoCommand extends WebSocketListener {
        private final int requestId;
        private final Runnable timeout = () -> failed("PP7 Remote timed out.");
        private WebSocket socket;
        private boolean sent;

        private LogoCommand(int requestId) {
            this.requestId = requestId;
        }

        void start(HttpUrl address, String password) throws JSONException {
            String authentication = new JSONObject()
                .put("action", "authenticate")
                .put("protocol", "701")
                .put("password", password)
                .toString();
            socket = http.newWebSocket(new Request.Builder().url(address).build(), this);
            // Authentication is sent only from onOpen, after the upgrade succeeds.
            authMessage = authentication;
            main.postDelayed(timeout, 3500);
        }

        private String authMessage;

        @Override
        public void onOpen(WebSocket ws, Response response) {
            main.post(() -> {
                if (logoCommand != this) return;
                if (!ws.send(authMessage)) failed("PP7 Remote could not send authentication.");
                authMessage = null;
            });
        }

        @Override
        public void onMessage(WebSocket ws, String text) {
            main.post(() -> {
                if (logoCommand != this || sent) return;
                try {
                    JSONObject reply = new JSONObject(text);
                    if (!"authenticate".equals(reply.optString("action"))) return;
                    if (!"1".equals(reply.optString("authenticated"))
                            || !"1".equals(reply.optString("controller"))) {
                        failed("PP7 Remote rejected controller authentication.");
                        return;
                    }
                    if (!foreground || !ws.send("{\"action\":\"clearToLogo\"}")) {
                        failed("PP7 Remote could not send Clear to Logo.");
                        return;
                    }
                    sent = true;
                    ws.close(1000, null);
                } catch (JSONException error) {
                    failed("PP7 Remote returned an unexpected response.");
                }
            });
        }

        @Override
        public void onClosing(WebSocket ws, int code, String reason) {
            ws.close(1000, null);
        }

        @Override
        public void onClosed(WebSocket ws, int code, String reason) {
            main.post(() -> {
                if (sent && code == 1000) finish(202, "");
                else failed("PP7 Remote closed the connection.");
            });
        }

        @Override
        public void onFailure(WebSocket ws, Throwable error, Response response) {
            main.post(() -> failed("Could not complete the PP7 Remote connection. Check its port and Controller settings."));
        }

        void cancel() {
            failed("Clear to Logo cancelled.");
        }

        void failed(String message) {
            finish(sent ? 0 : 422, message);
        }

        private void finish(int code, String message) {
            if (logoCommand != this) return;
            logoCommand = null;
            authMessage = null;
            main.removeCallbacks(timeout);
            if (code != 202 && socket != null) socket.cancel();
            respond(requestId, code, message);
        }
    }

    private void stopStagePreview() {
        StagePreview previous = stagePreview;
        stagePreview = null;
        if (previous != null) previous.socket.cancel();
    }

    private final class StagePreview extends WebSocketListener {
        final int token;
        final String password;
        final String layout;
        WebSocket socket;
        private boolean authenticated;
        private boolean subscribed;
        private long lastFrame;
        private boolean stopped;

        StagePreview(int token, String password, String layout) {
            this.token = token;
            this.password = password;
            this.layout = layout;
        }

        void emit(String kind, String value) {
            runOnUiThread(() -> {
                if (stagePreview != this || !foreground || isDestroyed()) return;
                webView.evaluateJavascript("window.receiveStagePreview(" + token + ","
                    + JSONObject.quote(kind) + "," + JSONObject.quote(value) + ")", null);
            });
        }

        void fail(String reason) {
            stopped = true;
            emit("error", reason);
            socket.cancel();
        }

        @Override public void onOpen(WebSocket ws, Response response) {
            if (stagePreview != this) return;
            try {
                ws.send(new JSONObject().put("acn", "ath").put("ptl", 610).put("pwd", password).toString());
            } catch (JSONException error) { fail("Stage App authentication failed."); }
        }

        @Override public void onMessage(WebSocket ws, String text) {
            if (stagePreview != this || text.length() > 1400000) return;
            try {
                JSONObject message = new JSONObject(text);
                String action = message.optString("acn");
                if ("ath".equals(action) && !authenticated) {
                    if (!message.optBoolean("ath") && message.optInt("ath") != 1) {
                        fail("Check the Stage App password.");
                        return;
                    }
                    authenticated = true;
                    ws.send("{\"acn\":\"asl\"}");
                } else if ("asl".equals(action) && authenticated && !subscribed) {
                    org.json.JSONArray layouts = message.optJSONArray("ary");
                    String uid = "";
                    if (layouts != null) for (int index = 0; index < layouts.length(); index++) {
                        JSONObject entry = layouts.optJSONObject(index);
                        if (entry == null || !(layout.equals(entry.optString("nme")) || layout.equalsIgnoreCase(entry.optString("uid")))) continue;
                        if (!uid.isEmpty()) { fail("More than one Stage layout has that name."); return; }
                        uid = entry.optString("uid");
                    }
                    if (!uid.matches("[a-zA-Z0-9-]{1,80}")) {
                        fail("Stage preview layout was not found.");
                        return;
                    }
                    subscribed = ws.send(new JSONObject().put("acn", "fv").put("uid", uid).toString());
                    if (subscribed) emit("waiting", "Waiting for Stage App frames");
                } else if (subscribed && "RVLiveStream_frameData".equals(message.optString("RVLiveStream_action"))) {
                    long now = android.os.SystemClock.elapsedRealtime();
                    if (now - lastFrame < 125) return;
                    String payload = message.optString("RVLiveStream_frameData");
                    if (!payload.startsWith("/9j/") || !payload.matches("[A-Za-z0-9+/=]{4,1399000}")) return;
                    lastFrame = now;
                    emit("frame", "data:image/jpeg;base64," + payload);
                }
            } catch (JSONException ignored) {
                // Additional Stage App messages can be ignored by this preview.
            }
        }

        @Override public void onClosing(WebSocket ws, int code, String reason) {
            ws.close(1000, null);
            emit("error", "Stage App preview disconnected.");
        }

        @Override public void onFailure(WebSocket ws, Throwable error, Response response) {
            if (stagePreview == this && !stopped) emit("error", "Stage App preview connection unavailable.");
        }
    }

    private final class NetworkBridge {
        @JavascriptInterface
        public void setPresentationAwake(boolean awake) {
            main.post(() -> {
                if (isDestroyed()) return;
                presentationAwake = awake;
                applyScreenPolicy();
            });
        }

        @JavascriptInterface
        public void clearToLogo(int requestId, String address, int port, String password) {
            main.post(() -> {
                HttpUrl server = HttpUrl.parse(address);
                if (!foreground || logoCommand != null || server == null
                        || !server.username().isEmpty() || !server.password().isEmpty()
                        || port < 1 || port > 65535 || password == null || password.isEmpty()) {
                    respond(requestId, 422, "Check the PP7 Remote port and Controller password.");
                    return;
                }
                LogoCommand command = new LogoCommand(requestId);
                logoCommand = command;
                try {
                    command.start(server.newBuilder().port(port).encodedPath("/remote").build(), password);
                } catch (JSONException | RuntimeException error) {
                    command.failed("Could not start the PP7 Remote connection.");
                }
            });
        }

        @JavascriptInterface
        public void cancelLogo() {
            main.post(() -> {
                if (logoCommand != null) logoCommand.cancel();
            });
        }

        @JavascriptInterface
        public void startStagePreview(int token, String address, int port, String password, String layout) {
            main.post(() -> {
                stopStagePreview();
                HttpUrl host = HttpUrl.parse(address);
                if (!foreground || host == null || !host.username().isEmpty() || !host.password().isEmpty()
                        || port < 1 || port > 65535 || layout.isEmpty()) return;
                StagePreview preview = new StagePreview(token, password, layout);
                stagePreview = preview;
                preview.socket = http.newWebSocket(new Request.Builder()
                    .url(host.newBuilder().port(port).encodedPath("/stagedisplay").build()).build(), preview);
            });
        }

        @JavascriptInterface
        public void closeStagePreview() {
            main.post(() -> stopStagePreview());
        }

        @JavascriptInterface
        public void getImage(int requestId, String address, String path) {
            network.execute(() -> {
                int code = 0;
                String result = "";
                try {
                    HttpUrl server = HttpUrl.parse(address);
                    if (server == null || !server.username().isEmpty() || !server.password().isEmpty()
                            || !path.matches("/v1/(?:presentation/[a-zA-Z0-9-]+|playlist/[a-zA-Z0-9-]+/[0-9]+)/thumbnail/[0-9]+")) {
                        throw new IOException("Invalid slide image address.");
                    }
                    Request request = new Request.Builder().url(server.newBuilder().encodedPath(path).build())
                        .header("Accept", "image/jpeg, image/png").build();
                    try (Response response = http.newCall(request).execute()) {
                        if (response.isSuccessful() && response.body() != null) {
                            String type = response.header("Content-Type", "").split(";")[0].trim();
                            if ("image/jpeg".equals(type) || "image/png".equals(type)) {
                                try (InputStream input = response.body().byteStream();
                                     ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                                    byte[] buffer = new byte[8192];
                                    for (int count; (count = input.read(buffer)) != -1;) {
                                        if (output.size() + count > 1024 * 1024) throw new IOException("Slide image is too large.");
                                        output.write(buffer, 0, count);
                                    }
                                    result = "data:" + type + ";base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
                                    code = 200;
                                }
                            }
                        } else {
                            code = response.code();
                        }
                    }
                } catch (IOException | RuntimeException ignored) {
                    // Remote can continue displaying the current slide text.
                }
                final int responseCode = code;
                final String responseBody = result;
                runOnUiThread(() -> respond(requestId, responseCode, responseBody));
            });
        }

        @JavascriptInterface
        public void get(int requestId, String address, String path) {
            network.execute(() -> {
                int code = 0;
                String body;
                try {
                    HttpUrl server = HttpUrl.parse(address);
                    if (server == null || !server.username().isEmpty() || !server.password().isEmpty()
                            || !server.encodedPath().equals("/") || server.query() != null
                            || server.fragment() != null || !path.matches("/(?:version|v1/[a-zA-Z0-9_/%.-]+)")
                            || path.contains("..")) {
                        throw new IOException("Enter a ProPresenter HTTP address and port.");
                    }
                    HttpUrl url = server.newBuilder().encodedPath(path).build();
                    Request request = new Request.Builder().url(url)
                        .header("Accept", "application/json")
                        .header("Connection", "close")
                        .header("Cache-Control", "no-store")
                        .get().build();
                    try (Response response = http.newCall(request).execute()) {
                        code = response.code();
                        body = response.body() == null ? "" : response.body().string();
                    }
                } catch (IOException | RuntimeException error) {
                    body = error.getMessage() == null ? "Connection failed" : error.getMessage();
                }
                final int responseCode = code;
                final String responseBody = body;
                runOnUiThread(() -> respond(requestId, responseCode, responseBody));
            });
        }
    }
}
