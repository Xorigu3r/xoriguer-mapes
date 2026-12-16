package cat.xoriguer.mapes;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;

import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Veus naturals sense connexió (Piper, amb sherpa-onnx). Cada veu es baixa quan es tria (uns 21 MB) a filesDir/veus/<idioma>.
 * Els models són de github.com/k2-fsa/sherpa-onnx (tts-models) i porten les dades d'espeak-ng (GPL-3.0) per fer la pronúncia.
 */
@CapacitorPlugin(name = "VeuNeural")
public class VeuNeural extends Plugin {
    private static final String TAG = "XMVeuNeural";
    private static final String BASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/";
    /** idioma de l'app → model Piper (int8). Per a l'euskera i el gallec no n'hi ha cap: es fa servir la veu del mòbil. */
    static final Map<String, String> MODELS = new LinkedHashMap<>();
    static {
        MODELS.put("ca", "ca_ES-upc_ona-medium");
        MODELS.put("es", "es_ES-davefx-medium");
        MODELS.put("fr", "fr_FR-siwis-medium");
        MODELS.put("en", "en_GB-cori-medium");
        // La segona veu de cada idioma (home o dona): «ca-h» Pau, «es-d» la dona de sharvard, «fr-h» Tom, «en-h» home del nord d'Anglaterra
        MODELS.put("ca-h", "ca_ES-upc_pau-x_low");
        MODELS.put("es-d", "es_ES-sharvard-medium");
        MODELS.put("fr-h", "fr_FR-tom-medium");
        MODELS.put("en-h", "en_GB-northern_english_male-medium");
    }
    /** Models amb més d'una veu: quin parlant (sharvard: 0 home, 1 dona). */
    static final Map<String, Integer> SID = new LinkedHashMap<>();
    static { SID.put("es-d", 1); }
    static int sid(String id) { Integer v = SID.get(id); return v == null ? 0 : v; }
    static String llengua(String id) { return id == null ? "" : id.split("-")[0]; }

    /** Desa quina veu fa servir Mapes per a cada idioma (el motor de veu per a les altres apps tria la mateixa). */
    static void recorda(Context c, String id) {
        if (id == null || !MODELS.containsKey(id)) return;
        c.getSharedPreferences("xm_veus", Context.MODE_PRIVATE).edit().putString(llengua(id), id).apply();
    }
    /** La veu instal·lada per a l'idioma: la que fa servir Mapes i, si no, qualsevol de les baixades. */
    static String perIdioma(Context c, String llengua) {
        if (llengua == null) return null;
        String t = c.getSharedPreferences("xm_veus", Context.MODE_PRIVATE).getString(llengua, llengua);
        if (instalada(c, t)) return t;
        for (String id : MODELS.keySet()) if (llengua.equals(llengua(id)) && instalada(c, id)) return id;
        return null;
    }

    private static OfflineTts tts;
    private static String ttsIdioma;
    private static AudioTrack pista;
    private static final Object lock = new Object();
    /** Una sola síntesi alhora (la navegació de Mapes i el motor de veu per a les altres apps fan servir el mateix model). */
    static final Object GENERA = new Object();
    private static android.media.audiofx.LoudnessEnhancer veuForta;
    private static final ExecutorService fil = Executors.newSingleThreadExecutor();
    /** Frases ja fetes (el gir que ve es prepara abans d'arribar-hi): sonen a l'instant. */
    private static final java.util.LinkedHashMap<String, float[]> cau = new java.util.LinkedHashMap<String, float[]>(16, 0.75f, true) {
        @Override protected boolean removeEldestEntry(java.util.Map.Entry<String, float[]> e) { return size() > 12; }
    };
    private static String clau(String idioma, float ritme, String text) { return idioma + "|" + Math.round(ritme * 100) + "|" + text.trim(); }
    private static float[] deLaCau(String k) { synchronized (cau) { return cau.get(k); } }

    /** Prepara una frase en segon pla perquè després soni sense esperar. */
    static void precarrega(Context c, String idioma, String text, float ritme) {
        if (text == null || text.trim().isEmpty() || !instalada(c, idioma)) return;
        final String k = clau(idioma, ritme, text);
        if (deLaCau(k) != null) return;
        fil.execute(() -> {
            if (deLaCau(k) != null) return;
            try {
                OfflineTts m = motor(c, idioma);
                final java.util.ArrayList<float[]> trossos = new java.util.ArrayList<>();
                synchronized (GENERA) { m.generateWithCallback(text, sid(idioma), ritme, new Frase() {
                    @Override public Integer invoke(float[] mostres) { trossos.add(mostres.clone()); return 1; }
                }); }
                int n = 0; for (float[] f : trossos) n += f.length;
                float[] tot = new float[n]; int o = 0;
                for (float[] f : trossos) { System.arraycopy(f, 0, tot, o, f.length); o += f.length; }
                if (n > 0) synchronized (cau) { cau.put(k, tot); }
            } catch (Throwable e) { Log.w(TAG, "no he pogut preparar la frase", e); }
        });
    }
    private static volatile int gen = 0;
    private final ExecutorService baixades = Executors.newSingleThreadExecutor();
    private volatile boolean atura = false;

    static File carpeta(Context c, String idioma) { return new File(new File(c.getFilesDir(), "veus"), idioma); }

    static boolean instalada(Context c, String idioma) {
        String m = MODELS.get(idioma);
        if (m == null) return false;
        File d = carpeta(c, idioma);
        return new File(d, m + ".onnx").isFile() && new File(d, "tokens.txt").isFile() && new File(d, "espeak-ng-data/phontab").isFile()
                && new File(d, "fet").isFile();
    }

    /** Carrega el model (uns 1-2 s el primer cop; després queda a la memòria). */
    static OfflineTts motor(Context c, String idioma) {
        synchronized (lock) {
            if (tts != null && idioma.equals(ttsIdioma)) return tts;
            if (tts != null) { tts.release(); tts = null; ttsIdioma = null; }
            File d = carpeta(c, idioma);
            OfflineTtsVitsModelConfig v = new OfflineTtsVitsModelConfig();
            v.setModel(new File(d, MODELS.get(idioma) + ".onnx").getAbsolutePath());
            v.setTokens(new File(d, "tokens.txt").getAbsolutePath());
            v.setDataDir(new File(d, "espeak-ng-data").getAbsolutePath());
            OfflineTtsModelConfig mc = new OfflineTtsModelConfig();
            mc.setVits(v);
            mc.setNumThreads(Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
            mc.setProvider("cpu");
            OfflineTtsConfig cfg = new OfflineTtsConfig();
            cfg.setModel(mc);
            cfg.setMaxNumSentences(1);
            tts = new OfflineTts(null, cfg);
            ttsIdioma = idioma;
            return tts;
        }
    }

    /**
     * Diu el text amb la veu natural, frase a frase: la primera ja sona mentre es fan les altres.
     * Crida fet quan acaba (ok=false si ha fallat abans de sonar res: llavors es fa servir la veu del mòbil).
     */
    static void parla(Context c, String idioma, String text, float ritme, AudioAttributes atr, Callback fet) {
        final int g = ++gen;
        aturaPista();
        recorda(c, idioma);
        fil.execute(() -> {
            boolean sonat = false;
            AudioTrack t = null;
            try {
                long t0 = System.currentTimeMillis();
                OfflineTts m = motor(c, idioma);
                if (g != gen) return;
                int sr = m.sampleRate();
                int min = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
                t = new AudioTrack.Builder()
                        .setAudioAttributes(atr)
                        .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                                .setSampleRate(sr).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .setBufferSizeInBytes(Math.max(min, sr * 4))
                        .build();
                final AudioTrack pt = t;
                synchronized (lock) { pista = t; }
                final long[] escrit = {0};
                final boolean[] primer = {true};
                // Veu més forta que la música abaixada (+7 dB)
                try { veuForta = new android.media.audiofx.LoudnessEnhancer(t.getAudioSessionId()); veuForta.setTargetGain(700); veuForta.setEnabled(true); } catch (Throwable ignored) { veuForta = null; }
                final String k = clau(idioma, ritme, text);
                float[] fet0 = deLaCau(k);
                if (fet0 != null) {
                    Log.i(TAG, "frase ja preparada: sona a l'instant");
                    pt.play();
                    pt.write(fet0, 0, fet0.length, AudioTrack.WRITE_BLOCKING);
                    escrit[0] = fet0.length;
                } else
                // El codi natiu busca exactament invoke(float[]) → Integer: cal una classe, no una lambda
                synchronized (GENERA) { m.generateWithCallback(text, sid(idioma), ritme, new Frase() {
                    @Override public Integer invoke(float[] mostres) {
                        if (g != gen) return 0;
                        if (primer[0]) { primer[0] = false; Log.i(TAG, "primera frase en " + (System.currentTimeMillis() - t0) + " ms"); pt.play(); }
                        pt.write(mostres, 0, mostres.length, AudioTrack.WRITE_BLOCKING);
                        escrit[0] += mostres.length;
                        return 1;
                    }
                }); }
                if (g != gen || escrit[0] == 0) { if (escrit[0] == 0 && g == gen) fet.acabat(false); return; }
                sonat = true;
                // Espera que s'acabi de sentir (i un bocí de silenci perquè el Bluetooth no talli l'última síl·laba)
                long fi = System.currentTimeMillis() + 3000 + escrit[0] * 1000L / sr;
                while (g == gen && System.currentTimeMillis() < fi && t.getPlaybackHeadPosition() < escrit[0]) Thread.sleep(40);
                Thread.sleep(150);
            } catch (Throwable e) {
                Log.w(TAG, "no he pogut parlar", e);
            } finally {
                // Si ja havia sonat alguna cosa i després falla, no es diu tot de nou amb la veu del mòbil (sonava repetit)
                if (t != null && t.getPlaybackHeadPosition() > 0) sonat = true;
                if (t != null) {
                    synchronized (lock) { if (pista == t) pista = null; }
                    try { t.stop(); } catch (IllegalStateException ignored) {}
                    if (veuForta != null) { try { veuForta.release(); } catch (Throwable ignored) {} veuForta = null; }
                    t.release();
                }
            }
            if (g == gen) fet.acabat(sonat);
        });
    }

    /** Carrega el model abans de fer-lo servir (en començar la ruta), perquè el primer avís no s'esperi. */
    static void prepara(Context c, String idioma) {
        if (!instalada(c, idioma)) return;
        recorda(c, idioma);
        fil.execute(() -> { try { motor(c, idioma); } catch (Throwable e) { Log.w(TAG, "prepara", e); } });
    }

    static void calla() { gen++; aturaPista(); }

    private static void aturaPista() {
        synchronized (lock) {
            if (pista != null) { try { pista.stop(); } catch (IllegalStateException ignored) {} pista = null; }
        }
    }

    interface Callback { void acabat(boolean ok); }
    abstract static class Frase implements kotlin.jvm.functions.Function1<float[], Integer> {
        @Override public abstract Integer invoke(float[] mostres);
    }

    // ------------------------------------------------------------------ connector

    /** estat() → { ca: {instal·lada, mb}, es: …, fr: …, en: … } */
    /** precarrega({ idioma, textos: [..], ritme }): deixa fetes les frases que vindran (el proper gir). */
    @PluginMethod
    public void precarrega(PluginCall call) {
        String idioma = call.getString("idioma", "");
        float ritme = Math.max(0.5f, Math.min(2f, call.getFloat("ritme", 1f)));
        try {
            com.getcapacitor.JSArray a = call.getArray("textos");
            if (a != null) for (int j = 0; j < a.length(); j++) precarrega(getContext(), idioma, a.getString(j), ritme);
        } catch (Exception ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void estat(PluginCall call) {
        JSObject r = new JSObject();
        for (String i : MODELS.keySet()) {
            JSObject x = new JSObject();
            x.put("instalada", instalada(getContext(), i));
            x.put("model", MODELS.get(i));
            r.put(i, x);
        }
        call.resolve(r);
    }

    /** baixa({ idioma }) — envia «progres» { idioma, fet, total } i acaba quan la veu és a punt. */
    @PluginMethod
    public void baixa(PluginCall call) {
        String idioma = call.getString("idioma", "");
        String m = MODELS.get(idioma);
        if (m == null) { call.reject("No hi ha veu per a aquest idioma"); return; }
        atura = false;
        baixades.execute(() -> {
            File d = carpeta(getContext(), idioma);
            File tmp = new File(getContext().getCacheDir(), "veu-" + idioma + ".tar.bz2");
            try {
                esborraTot(d);
                // 1. Baixar
                HttpURLConnection con = (HttpURLConnection) new URL(BASE + "vits-piper-" + m + "-int8.tar.bz2").openConnection();
                con.setInstanceFollowRedirects(true);
                con.setConnectTimeout(15000);
                con.setReadTimeout(30000);
                long total = con.getContentLengthLong();
                try (InputStream in = new BufferedInputStream(con.getInputStream()); OutputStream out = new FileOutputStream(tmp)) {
                    byte[] b = new byte[65536];
                    long fet = 0, avisat = 0;
                    int n;
                    while ((n = in.read(b)) > 0) {
                        if (atura) throw new InterruptedException("aturat");
                        out.write(b, 0, n);
                        fet += n;
                        if (fet - avisat > 400000) { avisat = fet; progres(idioma, fet, total, false); }
                    }
                }
                progres(idioma, total, total, true);
                // 2. Descomprimir: el model, tokens.txt i espeak-ng-data (sense la carpeta de dalt)
                d.mkdirs();
                String arrel = d.getCanonicalPath() + File.separator;
                try (TarArchiveInputStream tar = new TarArchiveInputStream(new BZip2CompressorInputStream(new BufferedInputStream(new java.io.FileInputStream(tmp))))) {
                    TarArchiveEntry e;
                    byte[] b = new byte[65536];
                    while ((e = tar.getNextEntry()) != null) {
                        if (atura) throw new InterruptedException("aturat");
                        String nom = e.getName();
                        int k = nom.indexOf('/');
                        if (k < 0) continue;
                        nom = nom.substring(k + 1);
                        if (nom.isEmpty()) continue;
                        File f = new File(d, nom);
                        if (!f.getCanonicalPath().startsWith(arrel)) continue;   // res fora de la carpeta
                        if (e.isDirectory()) { f.mkdirs(); continue; }
                        if (!e.isFile()) continue;
                        f.getParentFile().mkdirs();
                        try (OutputStream o = new FileOutputStream(f)) { int n; while ((n = tar.read(b)) > 0) o.write(b, 0, n); }
                    }
                }
                new FileOutputStream(new File(d, "fet")).close();
                tmp.delete();
                if (!instalada(getContext(), idioma)) throw new IllegalStateException("falten fitxers");
                synchronized (lock) { if (idioma.equals(ttsIdioma) && tts != null) { tts.release(); tts = null; ttsIdioma = null; } }
                JSObject r = new JSObject();
                r.put("idioma", idioma);
                call.resolve(r);
            } catch (Throwable e) {
                Log.w(TAG, "baixada", e);
                tmp.delete();
                esborraTot(d);
                call.reject(atura ? "aturat" : String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void prepara(PluginCall call) { prepara(getContext(), call.getString("idioma", "")); call.resolve(); }

    @PluginMethod
    public void atura(PluginCall call) { atura = true; call.resolve(); }

    @PluginMethod
    public void esborra(PluginCall call) {
        String idioma = call.getString("idioma", "");
        synchronized (lock) { if (idioma.equals(ttsIdioma) && tts != null) { tts.release(); tts = null; ttsIdioma = null; } }
        esborraTot(carpeta(getContext(), idioma));
        call.resolve();
    }

    private void progres(String idioma, long fet, long total, boolean descomprimint) {
        JSObject p = new JSObject();
        p.put("idioma", idioma);
        p.put("fet", fet);
        p.put("total", total);
        p.put("descomprimint", descomprimint);
        new Handler(Looper.getMainLooper()).post(() -> notifyListeners("progres", p));
    }

    private static void esborraTot(File f) {
        if (f == null || !f.exists()) return;
        File[] fills = f.listFiles();
        if (fills != null) for (File x : fills) esborraTot(x);
        f.delete();
    }
}
