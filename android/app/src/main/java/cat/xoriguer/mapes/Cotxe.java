package cat.xoriguer.mapes;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Presentation;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.Surface;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;
import androidx.car.app.AppManager;
import androidx.car.app.CarContext;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.Lifecycle;
import androidx.lifecycle.LifecycleOwner;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * La pantalla del cotxe: el mapa és l'app web en un WebView pintat sobre la superfície que dona Android Auto (una pantalla
 * virtual + Presentation). La web fa la ruta, la veu i els avisos; d'aquí li arriben el GPS i l'àrea lliure de la pantalla,
 * i ella hi envia l'estat de la navegació (PantallaNav el converteix en la plantilla).
 */
public class Cotxe implements SurfaceCallback, DefaultLifecycleObserver {
    final CarContext cc;
    final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService xarxa = Executors.newFixedThreadPool(2);
    PantallaNav pantalla;
    JSONObject textos = new JSONObject();
    private WebView web;
    private VirtualDisplay vd;
    private Presentation pres;
    private float dens = 1f;
    private boolean llest = false;
    private final List<String> cua = new ArrayList<>();
    final Map<String, ValueCallback<String>> cerques = new HashMap<>();
    private TextToSpeech tts;
    private boolean ttsLlest = false;
    private int genVeu = 0;
    private AudioManager am;
    private Object focus;
    private LocationManager lm;
    private Location darrera;   // per desar on s'aparca quan s'acaba Android Auto
    private Rect area;

    private final LocationListener gps = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location l) {
            darrera = l;
            js(String.format(Locale.ROOT, "XM_COTXE.gps(%.7f,%.7f,%.1f,%.2f,%.1f,%d)", l.getLongitude(), l.getLatitude(), l.getAccuracy(),
                    l.hasSpeed() ? l.getSpeed() : -1f, l.hasBearing() ? l.getBearing() : -1f, l.getTime()));
        }
        @Override public void onStatusChanged(String p, int s, Bundle b) {}
        @Override public void onProviderEnabled(@NonNull String p) {}
        @Override public void onProviderDisabled(@NonNull String p) {}
    };

    /** Hi ha una sessió d'Android Auto oberta: «Surt» al mòbil no ha de tancar el procés. */
    static volatile boolean enMarxa = false;

    Cotxe(CarContext cc, Lifecycle lc) {
        this.cc = cc;
        enMarxa = true;
        ServeiCotxe.engega(cc);
        am = (AudioManager) cc.getSystemService(Context.AUDIO_SERVICE);
        lc.addObserver(this);
        cc.getCarService(AppManager.class).setSurfaceCallback(this);
        tts = new TextToSpeech(cc, (st) -> ttsLlest = st == TextToSpeech.SUCCESS);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) { main.post(Cotxe.this::deixaFocus); }
            @Override public void onError(String id) { main.post(Cotxe.this::deixaFocus); }
        });
        try {
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
        } catch (Exception ignored) {}
        comencaGps();
    }

    @SuppressLint("MissingPermission")
    void comencaGps() {
        if (cc.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return;
        lm = (LocationManager) cc.getSystemService(Context.LOCATION_SERVICE);
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, gps, Looper.getMainLooper());
            Location l = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (l == null) l = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if (l != null) gps.onLocationChanged(l);
        } catch (Exception ignored) {}
    }

    boolean teGps() { return cc.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; }

    @Override
    public void onDestroy(@NonNull LifecycleOwner o) {
        enMarxa = false;
        ServeiCotxe.atura(cc);
        try { Aparcat.desa(cc, "auto", darrera); } catch (Exception ignored) {}
        if (lm != null) lm.removeUpdates(gps);
        if (pres != null) pres.dismiss();
        if (vd != null) vd.release();
        if (web != null) { web.destroy(); web = null; }
        if (tts != null) tts.shutdown();
        xarxa.shutdownNow();
    }

    // ---------------------------------------------------------------- superfície del cotxe

    @Override
    public void onSurfaceAvailable(@NonNull SurfaceContainer sc) {
        Surface s = sc.getSurface();
        if (s == null || sc.getWidth() <= 0) return;
        dens = sc.getDpi() / 160f;
        DisplayManager dm = (DisplayManager) cc.getSystemService(Context.DISPLAY_SERVICE);
        if (pres != null) pres.dismiss();
        if (vd != null) vd.release();
        vd = dm.createVirtualDisplay("XoriguerMapes", sc.getWidth(), sc.getHeight(), sc.getDpi(), s, DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY);
        pres = new Presentation(cc, vd.getDisplay());
        if (web == null) creaWeb(pres.getContext());
        else if (web.getParent() != null) ((ViewGroup) web.getParent()).removeView(web);
        pres.setContentView(web);
        try { pres.show(); } catch (Exception e) { android.util.Log.e("XMCotxe", "Presentation", e); }
        if (area != null) onVisibleAreaChanged(area);
    }

    @Override
    public void onSurfaceDestroyed(@NonNull SurfaceContainer sc) {
        if (pres != null) { pres.dismiss(); pres = null; }
        if (vd != null) { vd.release(); vd = null; }
    }

    @Override
    public void onVisibleAreaChanged(@NonNull Rect r) {
        area = r;
        js(String.format(Locale.ROOT, "XM_COTXE.area(%d,%d,%d,%d)", Math.round(r.left / dens), Math.round(r.top / dens), Math.round(r.right / dens), Math.round(r.bottom / dens)));
    }

    @Override public void onStableAreaChanged(@NonNull Rect r) {}

    @Override
    public void onScroll(float dx, float dy) { js(String.format(Locale.ROOT, "XM_COTXE.pan(%.1f,%.1f)", dx / dens, dy / dens)); }

    @Override
    public void onScale(float x, float y, float f) { js(String.format(Locale.ROOT, "XM_COTXE.zoom(%.3f)", f)); }

    @SuppressLint("SetJavaScriptEnabled")
    private void creaWeb(Context ctx) {
        web = new WebView(ctx);
        WebSettings w = web.getSettings();
        w.setJavaScriptEnabled(true);
        w.setDomStorageEnabled(true);
        w.setMediaPlaybackRequiresUserGesture(false);
        web.setBackgroundColor(0xFF1E2A3B);
        web.addJavascriptInterface(new Pont(), "XMCotxe");
        web.setWebViewClient(new WebViewClient() {
            /** Si Android mata el procés del mapa (memòria), es torna a fer en lloc de tancar tota l'app. */
            @Override
            public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                android.util.Log.w("XMCotxe", "el mapa s'ha tancat: el torno a obrir");
                if (v.getParent() != null) ((ViewGroup) v.getParent()).removeView(v);
                v.destroy();
                if (v == web) { web = null; llest = false; if (pres != null) { creaWeb(pres.getContext()); pres.setContentView(web); } }
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                // Els fitxers de l'app (assets/public), al mateix origen que la de Capacitor (https://localhost): comparteixen
                // el localStorage (Casa, Feina, preferits, ajustos).
                if (!"localhost".equals(req.getUrl().getHost())) return null;
                String path = req.getUrl().getPath();
                if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
                try {
                    InputStream in = cc.getAssets().open("public" + path);
                    WebResourceResponse r = new WebResourceResponse(mime(path), "UTF-8", in);
                    Map<String, String> h = new HashMap<>();
                    h.put("Cache-Control", "no-cache");
                    r.setResponseHeaders(h);
                    return r;
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "No", null, null);
                }
            }
        });
        web.loadUrl("https://localhost/index.html?cotxe=1");
    }

    private static String mime(String p) {
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }

    /** Executa codi a la web (quan ja s'ha carregat). */
    void js(String codi) {
        main.post(() -> {
            if (web == null) return;
            if (!llest) { cua.add(codi); return; }
            web.evaluateJavascript(codi, null);
        });
    }

    void jsValor(String codi, ValueCallback<String> cb) {
        main.post(() -> { if (web != null && llest) web.evaluateJavascript(codi, cb); else cb.onReceiveValue(null); });
    }

    void obre(String text) { js("XM_COTXE.obre(" + JSONObject.quote(text) + ")"); }

    String t(String k, String perDefecte) { return textos.optString(k, perDefecte); }

    // ---------------------------------------------------------------- veu

    private void demanaFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
            AudioFocusRequest r = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()).build();
            am.requestAudioFocus(r);
            focus = r;
        }
    }

    private void deixaFocus() {
        if (Build.VERSION.SDK_INT >= 26 && focus != null) { am.abandonAudioFocusRequest((AudioFocusRequest) focus); focus = null; }
    }

    /** Pont amb la web del cotxe (window.XMCotxe). */
    class Pont {
        @JavascriptInterface
        public void llest(String t) {
            main.post(() -> {
                try { textos = new JSONObject(t); } catch (Exception ignored) {}
                llest = true;
                for (String c : cua) web.evaluateJavascript(c, null);
                cua.clear();
                if (area != null) onVisibleAreaChanged(area);
                if (pantalla != null) pantalla.invalidate();
            });
        }

        @JavascriptInterface
        public void parla(String text, double ritme, String idioma) {
            main.post(() -> {
                if (!ttsLlest || text == null || text.isEmpty()) return;
                try { tts.setLanguage(Locale.forLanguageTag(idioma)); } catch (Exception ignored) {}
                tts.setSpeechRate((float) Math.max(0.5, Math.min(2, ritme)));
                demanaFocus();
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "xm" + System.currentTimeMillis());
            });
        }

        /** Amb la veu natural de Mapes, si està baixada; si no (o si falla), la del mòbil. */
        @JavascriptInterface
        public void parla(String text, double ritme, String idioma, String neural) {
            if (text == null || text.isEmpty()) return;
            if (neural == null || neural.isEmpty() || !VeuNeural.instalada(cc, neural)) { parla(text, ritme, idioma); return; }
            main.post(() -> {
                final int n = ++genVeu;
                if (ttsLlest) tts.stop();
                deixaFocus(); demanaFocus();
                AudioAttributes a = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
                VeuNeural.parla(cc, neural, text, (float) Math.max(0.5, Math.min(2, ritme)), a, (ok) -> main.post(() -> {
                    if (n != genVeu) return;
                    deixaFocus();
                    if (!ok) parla(text, ritme, idioma);
                }));
            });
        }

        @JavascriptInterface
        public void prepara(String neural, String json, double ritme) {
            try {
                org.json.JSONArray a = new org.json.JSONArray(json);
                List<String> l = new ArrayList<>();
                for (int i = 0; i < a.length(); i++) l.add(a.getString(i));
                VeuNeural.precarrega(cc, neural, l, (float) Math.max(0.5, Math.min(2, ritme)));
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public String veus() {
            JSONObject r = new JSONObject();
            try { for (String id : VeuNeural.MODELS.keySet()) r.put(id, new JSONObject().put("instalada", VeuNeural.instalada(cc, id))); } catch (Exception ignored) {}
            return r.toString();
        }

        /** Pregunta amb «Sí» i «No» a la pantalla del cotxe (canviar de camí, descansar, aparcar...). */
        @JavascriptInterface
        public void proposta(String json) { main.post(() -> { try { if (pantalla != null) pantalla.proposta(new JSONObject(json)); } catch (Exception e) { android.util.Log.w("XMCotxe", "proposta: " + e); } }); }

        @JavascriptInterface
        public void tancaProposta() { main.post(() -> { try { if (pantalla != null) pantalla.tancaProposta(); } catch (Exception ignored) {} }); }

        @JavascriptInterface
        public void xiulet() {
            main.post(() -> {
                try {
                    ToneGenerator tg = new ToneGenerator(AudioManager.STREAM_MUSIC, ToneGenerator.MAX_VOLUME);
                    tg.startTone(ToneGenerator.TONE_PROP_BEEP2, 400);
                    main.postDelayed(tg::release, 800);
                } catch (RuntimeException ignored) {}
            });
        }

        /** Baixada sense CORS (Servei Català de Trànsit, DGT): respon amb window.__xmResp(id, ok, text). */
        @JavascriptInterface
        public void baixa(String url, String id, int ms) {
            xarxa.execute(() -> {
                boolean ok = false;
                String text;
                HttpURLConnection c = null;
                try {
                    if (!url.startsWith("https://")) throw new IOException("només https");
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(ms);
                    c.setReadTimeout(ms);
                    c.setInstanceFollowRedirects(true);
                    c.setRequestProperty("User-Agent", "XoriguerMapes");
                    int codi = c.getResponseCode();
                    InputStream in = codi < 400 ? c.getInputStream() : c.getErrorStream();
                    ByteArrayOutputStream b = new ByteArrayOutputStream();
                    byte[] buf = new byte[65536];
                    int n;
                    while (in != null && (n = in.read(buf)) > 0) b.write(buf, 0, n);
                    Charset cs = StandardCharsets.UTF_8;
                    String ct = c.getContentType();
                    if (ct != null && ct.toLowerCase(Locale.ROOT).contains("charset=")) {
                        try { cs = Charset.forName(ct.substring(ct.toLowerCase(Locale.ROOT).indexOf("charset=") + 8).replace("\"", "").trim()); } catch (Exception ignored) {}
                    }
                    text = new String(b.toByteArray(), cs);
                    ok = codi < 400;
                } catch (Exception e) {
                    text = String.valueOf(e.getMessage());
                } finally {
                    if (c != null) c.disconnect();
                }
                js("window.__xmResp(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(text) + ")");
            });
        }

        @JavascriptInterface
        public void estat(String json) {
            main.post(() -> { try { if (pantalla != null) pantalla.actualitza(new JSONObject(json)); } catch (Exception ignored) {} });
        }

        @JavascriptInterface
        public void resultats(String id, String json) {
            main.post(() -> { ValueCallback<String> cb = cerques.remove(id); if (cb != null) cb.onReceiveValue(json); });
        }

        @JavascriptInterface
        public void error(String t) {
            main.post(() -> { if (pantalla != null) pantalla.missatge(t); });
        }
    }
}
