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
    }

    private static OfflineTts tts;
    private static String ttsIdioma;
    private static AudioTrack pista;
    private static final Object lock = new Object();
    private static final ExecutorService fil = Executors.newSingleThreadExecutor();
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
    private static OfflineTts motor(Context c, String idioma) {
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
                // El codi natiu busca exactament invoke(float[]) → Integer: cal una classe, no una lambda
                m.generateWithCallback(text, 0, ritme, new Frase() {
                    @Override public Integer invoke(float[] mostres) {
                        if (g != gen) return 0;
                        if (primer[0]) { primer[0] = false; Log.i(TAG, "primera frase en " + (System.currentTimeMillis() - t0) + " ms"); pt.play(); }
                        pt.write(mostres, 0, mostres.length, AudioTrack.WRITE_BLOCKING);
                        escrit[0] += mostres.length;
                        return 1;
                    }
                });
                if (g != gen || escrit[0] == 0) { if (escrit[0] == 0 && g == gen) fet.acabat(false); return; }
                sonat = true;
                // Espera que s'acabi de sentir (i un bocí de silenci perquè el Bluetooth no talli l'última síl·laba)
                long fi = System.currentTimeMillis() + 3000 + escrit[0] * 1000L / sr;
                while (g == gen && System.currentTimeMillis() < fi && t.getPlaybackHeadPosition() < escrit[0]) Thread.sleep(40);
                Thread.sleep(150);
            } catch (Throwable e) {
                Log.w(TAG, "no he pogut parlar", e);
            } finally {
                if (t != null) {
                    synchronized (lock) { if (pista == t) pista = null; }
                    try { t.stop(); } catch (IllegalStateException ignored) {}
                    t.release();
                }
            }
            if (g == gen) fet.acabat(sonat);
        });
    }

    /** Carrega el model abans de fer-lo servir (en començar la ruta), perquè el primer avís no s'esperi. */
    static void prepara(Context c, String idioma) {
        if (!instalada(c, idioma)) return;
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
