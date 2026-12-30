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
        @Override protected boolean removeEldestEntry(java.util.Map.Entry<String, float[]> e) { return size() > 24; }
    };
    private static String clau(String idioma, float ritme, String text) { return idioma + "|" + Math.round(ritme * 100) + "|" + text.trim(); }
    private static float[] deLaCau(Context c, String k) {
        synchronized (cau) { float[] f = cau.get(k); if (f != null) return f; }
        float[] f = delDisc(c, k);
        if (f != null) synchronized (cau) { cau.put(k, f); }
        return f;
    }
    private static void aLaCau(Context c, String k, java.util.List<float[]> trossos) {
        int n = 0; for (float[] f : trossos) n += f.length;
        if (n == 0) return;
        float[] tot = new float[n]; int o = 0;
        for (float[] f : trossos) { System.arraycopy(f, 0, tot, o, f.length); o += f.length; }
        synchronized (cau) { cau.put(k, tot); }
        filDisc.execute(() -> alDisc(c, k, tot));
    }

    /* Les frases fetes també es desen al mòbil (cacheDir/frases, 16 bits, 40 MB com a molt): «Agafa la segona sortida» o
       «Radar 80» només s'han de fer un cop. El nom del fitxer és un resum: no s'hi llegeix cap carrer. */
    private static final long MAX_DISC = 40L << 20;
    private static final ExecutorService filDisc = Executors.newSingleThreadExecutor();
    private static File fitxer(Context c, String k) throws Exception {
        byte[] h = java.security.MessageDigest.getInstance("SHA-256").digest(k.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 16; i++) b.append(String.format("%02x", h[i] & 0xff));
        return new File(new File(c.getCacheDir(), "frases"), b + ".pcm");
    }
    private static float[] delDisc(Context c, String k) {
        try {
            File f = fitxer(c, k);
            int n = (int) f.length();
            if (n < 200) return null;
            byte[] b = new byte[n];
            try (java.io.DataInputStream in = new java.io.DataInputStream(new java.io.FileInputStream(f))) { in.readFully(b); }
            java.nio.ShortBuffer sb = java.nio.ByteBuffer.wrap(b).order(java.nio.ByteOrder.LITTLE_ENDIAN).asShortBuffer();
            float[] r = new float[sb.remaining()];
            for (int i = 0; i < r.length; i++) r[i] = sb.get(i) / 32768f;
            f.setLastModified(System.currentTimeMillis());
            return r;
        } catch (Throwable e) { return null; }
    }
    private static void alDisc(Context c, String k, float[] a) {
        try {
            File f = fitxer(c, k), d = f.getParentFile();
            if (f.isFile()) return;
            d.mkdirs();
            java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(a.length * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
            for (float x : a) b.putShort((short) Math.max(-32768, Math.min(32767, Math.round(x * 32767f))));
            File tmp = new File(d, f.getName() + ".tmp");
            try (OutputStream o = new FileOutputStream(tmp)) { o.write(b.array()); }
            if (!tmp.renameTo(f)) tmp.delete();
            File[] tots = d.listFiles();
            if (tots == null) return;
            long mida = 0; for (File x : tots) mida += x.length();
            if (mida <= MAX_DISC) return;
            java.util.Arrays.sort(tots, (x, y) -> Long.compare(x.lastModified(), y.lastModified()));
            for (File x : tots) { if (mida <= MAX_DISC * 3 / 4) break; mida -= x.length(); x.delete(); }   // les que fa més que no es diuen
        } catch (Throwable e) { Log.w(TAG, "no he pogut desar la frase", e); }
    }
    /** Una sola frase (cap punt al mig): el motor la dona tota de cop. */
    private static boolean unaFrase(String t) { return !t.trim().matches("(?s).*[.!?…]\\s+\\S.*"); }

    /* Les frases per a més tard es preparen en un fil a part i sempre cedeixen el pas a la que s'ha de dir ara. Abans anaven
       a la mateixa cua: en arribar a un gir, la frase urgent esperava que s'acabessin de preparar les quatre del gir següent
       (de vegades uns segons) i el «Gira a la dreta» arribava tard. */
    private static final ExecutorService filPrep = Executors.newSingleThreadExecutor();
    private static final java.util.concurrent.atomic.AtomicInteger urgents = new java.util.concurrent.atomic.AtomicInteger();

    /** Les que s'han de preparar, per ordre. Cada petició nova substitueix les que encara no s'han fet (ja no interessen). */
    private static final java.util.ArrayDeque<String> pendents = new java.util.ArrayDeque<>();

    /** Prepara les frases que vindran, en segon pla, perquè després sonin sense esperar. */
    static void precarrega(Context c, String idioma, java.util.List<String> textos, float ritme) {
        if (!instalada(c, idioma)) return;
        synchronized (pendents) {
            pendents.clear();
            for (String t : textos) if (t != null && !t.trim().isEmpty()) pendents.add(t);
        }
        filPrep.execute(() -> {
            while (true) {
                try {
                    // si s'està fent una frase per dir-la ara, s'espera que acabi
                    for (int i = 0; i < 300 && urgents.get() > 0; i++) Thread.sleep(50);
                    final String text;
                    synchronized (pendents) { text = pendents.poll(); }
                    if (text == null) return;
                    if (!prepara1(c, idioma, text, ritme)) synchronized (pendents) { if (!pendents.contains(text)) pendents.addFirst(text); }
                } catch (Throwable e) { Log.w(TAG, "no he pogut preparar la frase", e); }
            }
        });
    }
    /** false: s'ha deixat a mitges perquè n'hi ha una d'urgent (s'ha de tornar a fer). */
    private static boolean prepara1(Context c, String idioma, String text, float ritme) {
        final String k = clau(idioma, ritme, text);
        if (deLaCau(c, k) != null) return true;
        final java.util.ArrayList<float[]> trossos = new java.util.ArrayList<>();
        final boolean una = unaFrase(text);
        final boolean[] tallada = {false};
        synchronized (GENERA) {
            motor(c, idioma).generateWithCallback(text, sid(idioma), ritme, new Frase() {
                @Override public Integer invoke(float[] mostres) {
                    trossos.add(mostres.clone());
                    // Amb una sola frase ja és feta: es desa sempre (abans es llençava, i si era la urgent s'havia de tornar a fer)
                    if (!una && urgents.get() > 0) { tallada[0] = true; return 0; }
                    return 1;
                }
            });
            if (!tallada[0]) aLaCau(c, k, trossos);   // abans de deixar el motor: si la urgent és aquesta, ja la troba feta
        }
        return !tallada[0];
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
        synchronized (lock) { if (tts != null && idioma.equals(ttsIdioma)) return tts; }
        // Canviar de model només amb GENERA (sempre primer GENERA i després lock): si no, es podia alliberar el que encara
        // s'estava fent servir i l'app petava. Qui genera ha de demanar el motor a dins de GENERA.
        synchronized (GENERA) {
            synchronized (lock) { if (tts != null && idioma.equals(ttsIdioma)) return tts; }
            allibera(null);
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
            OfflineTts nou = new OfflineTts(null, cfg);
            MOSTREIG.put(idioma, nou.sampleRate());
            synchronized (lock) { tts = nou; ttsIdioma = idioma; }
            return nou;
        }
    }
    /** Mostres per segon de cada veu: una frase ja feta pot sonar sense esperar el motor. */
    private static final java.util.Map<String, Integer> MOSTREIG = new java.util.concurrent.ConcurrentHashMap<>();
    /** Allibera el model (el d'aquest idioma, o el que hi hagi si és null). */
    private static void allibera(String idioma) {
        synchronized (GENERA) { synchronized (lock) {
            if (tts != null && (idioma == null || idioma.equals(ttsIdioma))) { tts.release(); tts = null; ttsIdioma = null; }
        } }
    }

    /**
     * Diu el text amb la veu natural, frase a frase: la primera ja sona mentre es fan les altres.
     * Crida fet quan acaba (ok=false si ha fallat abans de sonar res: llavors es fa servir la veu del mòbil).
     */
    static void parla(Context c, String idioma, String text, float ritme, AudioAttributes atr, Callback fet) {
        final int g = ++gen;
        aturaPista();
        recorda(c, idioma);
        urgents.incrementAndGet();
        fil.execute(() -> {
            boolean sonat = false;
            boolean generada = false;
            AudioTrack t = null;
            try {
                long t0 = System.currentTimeMillis();
                Integer srv = MOSTREIG.get(idioma);
                if (srv == null) { motor(c, idioma); srv = MOSTREIG.get(idioma); }
                if (g != gen) return;
                final int sr = srv;
                int min = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
                t = new AudioTrack.Builder()
                        .setAudioAttributes(atr)
                        .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                                .setSampleRate(sr).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        // Curt (0,25 s): la pista no comença a sonar fins que és plena, i amb 1 s un «Radar 80» no arrencava
                        .setBufferSizeInBytes((Math.max(min, sr) / 4 + 1) * 4)   // múltiple de 4 (una mostra float): si no, Android la rebutja
                        .build();
                final AudioTrack pt = t;
                synchronized (lock) { pista = t; }
                final long[] escrit = {0};
                final boolean[] primer = {true};
                // Veu més forta que la música abaixada (+7 dB)
                try { veuForta = new android.media.audiofx.LoudnessEnhancer(t.getAudioSessionId()); veuForta.setTargetGain(700); veuForta.setEnabled(true); } catch (Throwable ignored) { veuForta = null; }
                final String k = clau(idioma, ritme, text);
                float[] fet0 = deLaCau(c, k);
                if (fet0 != null) Log.i(TAG, "frase ja preparada: sona a l'instant");
                else {
                    final java.util.ArrayList<float[]> trossos = new java.util.ArrayList<>();
                    final boolean una = unaFrase(text);
                    // El codi natiu busca exactament invoke(float[]) → Integer: cal una classe, no una lambda
                    synchronized (GENERA) {
                        fet0 = deLaCau(c, k);   // potser és la que s'estava preparant ara mateix
                        if (fet0 != null) Log.i(TAG, "s'estava preparant: a punt en " + (System.currentTimeMillis() - t0) + " ms");
                        else if (g == gen) {
                            motor(c, idioma).generateWithCallback(text, sid(idioma), ritme, new Frase() {
                                @Override public Integer invoke(float[] mostres) {
                                    trossos.add(mostres.clone());
                                    if (primer[0]) { primer[0] = false; Log.i(TAG, "primera frase en " + (System.currentTimeMillis() - t0) + " ms"); }
                                    if (una) return 1;   // sona quan es deixa el motor: mentrestant ja es preparen les següents
                                    if (g != gen) return 0;
                                    pt.play();
                                    pt.write(mostres, 0, mostres.length, AudioTrack.WRITE_BLOCKING);
                                    escrit[0] += mostres.length;
                                    return 1;
                                }
                            });
                            if (una || g == gen) aLaCau(c, k, trossos);
                            if (una) fet0 = deLaCau(c, k);
                        }
                    }
                }
                generada = true; urgents.decrementAndGet();   // el motor és lliure: les preparacions poden seguir
                if (fet0 != null && g == gen) {
                    pt.play();
                    pt.write(fet0, 0, fet0.length, AudioTrack.WRITE_BLOCKING);
                    escrit[0] = fet0.length;
                }
                if (g != gen || escrit[0] == 0) { if (escrit[0] == 0 && g == gen) fet.acabat(false); return; }
                sonat = true;
                // Espera que s'acabi de sentir (i un bocí de silenci perquè el Bluetooth no talli l'última síl·laba)
                long fi = System.currentTimeMillis() + 3000 + escrit[0] * 1000L / sr;
                while (g == gen && System.currentTimeMillis() < fi && t.getPlaybackHeadPosition() < escrit[0]) Thread.sleep(40);
                Thread.sleep(150);
            } catch (Throwable e) {
                Log.w(TAG, "no he pogut parlar", e);
            } finally {
                if (!generada) urgents.decrementAndGet();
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
            java.util.ArrayList<String> l = new java.util.ArrayList<>();
            if (a != null) for (int j = 0; j < a.length(); j++) l.add(a.getString(j));
            precarrega(getContext(), idioma, l, ritme);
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
                allibera(idioma);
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
        allibera(idioma);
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
