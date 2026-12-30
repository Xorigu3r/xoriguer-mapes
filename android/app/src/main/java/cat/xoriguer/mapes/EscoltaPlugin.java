package cat.xoriguer.mapes;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothHeadset;
import android.bluetooth.BluetoothProfile;
import android.content.pm.PackageManager;
import android.media.AudioDeviceInfo;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.regex.Pattern;

/**
 * «Ei Xavi»: mentre es navega, el micròfon és obert (fil propi, 16 kHz) i Vosk (sense internet, model català petit
 * limitat a unes poques frases) busca la paraula.
 *
 * Com es fa perquè reaccioni de seguida i no perdi l'ordre (revisat el 16/12/2026 amb mesures a l'ordinador):
 *  - Es mira el resultat parcial mentre parles: reacciona ~0,2 s després de «Xavi». Abans s'esperava el silenci final
 *    (1 s o més) i amb ràdio de fons sovint no arribava mai.
 *  - Cal la salutació («ei/hey/hola/ep/oye xavi») o «xavi» dit tot sol. Paraules esquer («javier», «xavier»...) a la
 *    gramàtica perquè els noms semblants no el despertin. Mentre parla la veu de l'app (o una nota de veu) no escolta.
 *  - Es guarden els últims 6 s d'àudio: l'ordre comença just després de «Xavi», també si es diu tot seguit
 *    («Ei Xavi, porta'm a casa»). Google rep aquest àudio per un tub (Android 13+, EXTRA_AUDIO_SOURCE); si no ho admet,
 *    obre el micròfon com abans. En català i sense connexió (o si Google no té el català), l'ordre la fa Vosk amb tot
 *    el vocabulari, amb el mateix àudio guardat.
 * Esdeveniments: «paraula» (l'ha sentit), «ordre» {text} (el que s'ha dit; buit si res), «estat» {escoltant}.
 */
@CapacitorPlugin(name = "Escolta", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "micro") })
public class EscoltaPlugin extends Plugin {
    private static final String TAG = "XMEscolta";
    private static final int SR = 16000, TROS = SR / 10;          // 0,1 s per tros
    private static final int MEMORIA = SR * 6;                    // 6 s guardats
    private static final String GRAMATICA;
    static {
        StringBuilder g = new StringBuilder("[");
        for (String s : new String[] { "ei", "hey", "hola", "ep", "oye" })
            g.append("\"").append(s).append(" xavi\", \"").append(s).append(" xoriguer\", ");
        g.append("\"xavi\", \"xoriguer\", ");
        // Esquers: paraules semblants perquè el reconeixedor no les converteixi en «xavi»
        for (String e : new String[] { "javier", "xavier", "javi", "savi", "saber", "havia", "avui", "salvi", "jaume", "navarro",
                "arribat", "sortida", "carrer", "missatge", "a la dreta", "metres", "gira", "agafa" })
            g.append("\"").append(e).append("\", ");
        GRAMATICA = g.append("\"[unk]\"]").toString();
    }
    private static final Pattern DESPERTA = Pattern.compile("\\b(ei|hey|hola|ep|oye) (xavi|xoriguer)\\b");
    private static final Pattern TREU_PARAULA = Pattern.compile("^\\s*((ei|hey|hola|ep|oye|hei)[\\s,.]+)?(xavi|xabi|chavi|xoriguer)\\b[\\s,.!]*", Pattern.CASE_INSENSITIVE);

    /** Mentre parla la veu de l'app (o sona una nota de veu) no s'escolta «Xavi»: la veu no l'ha de despertar. */
    private static volatile long veuFins = 0;
    static void veuParla(boolean on) { veuFins = SystemClock.elapsedRealtime() + (on ? 30000 : 500); }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService fil = Executors.newSingleThreadExecutor();
    private Model model;
    private SpeechRecognizer google;
    private boolean googleCaKo = false;       // Google no té el català (sense connexió): ordre amb Vosk
    private boolean actiu = false;            // la web vol que escolti
    private boolean enPausa = false;          // l'app no és a la vista (i no hi ha servei de micròfon)
    private boolean ordre = false;            // escoltant una ordre
    private String idioma = "ca";
    private String titol = "Ei Xavi";
    private boolean pantallaApagada = true;   // seguir escoltant amb la pantalla apagada (servei de micròfon)
    private AudioManager am;
    private Object focus;
    private long tSentit;                     // per mesurar (ms, elapsedRealtime)

    // ---- captura: el fil de captura és l'únic que toca l'anell i els reconeixedors de Vosk
    private static final int M_PARAULA = 0, M_VOSK = 1, M_TUB = 2, M_RES = 3;
    private Thread captura;
    private volatile boolean capturant = false;
    private volatile int mode = M_PARAULA;
    private final ConcurrentLinkedQueue<Runnable> perCaptura = new ConcurrentLinkedQueue<>();
    private final short[] anell = new short[MEMORIA];
    private long mostres = 0;                 // mostres llegides des que s'ha obert el micròfon
    private Recognizer rParaula, rOrdre;
    private boolean veuAbans = false;
    // tub cap a Google (Android 13+)
    private volatile LinkedBlockingQueue<byte[]> tubCua;
    private boolean googleParla = false;

    @Override
    public void load() {
        am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        // Mapes s'ha obert amb el botó de veu del volant
        Intent i = getActivity() != null ? getActivity().getIntent() : null;
        if (esVolant(i)) { i.setAction(Intent.ACTION_MAIN); main.postDelayed(this::botoVolant, 400); }
    }

    @Override
    protected void handleOnNewIntent(Intent i) {
        super.handleOnNewIntent(i);
        if (esVolant(i)) { i.setAction(Intent.ACTION_MAIN); main.post(this::botoVolant); }
    }

    // ---- Botó de veu del volant. Mantenir-lo premut envia al mòbil (Bluetooth, perfil de mans lliures) «vull parlar»,
    // i Android obre l'app triada per a les ordres de veu (VOICE_COMMAND). Llavors demanem al cotxe que obri el seu
    // micròfon (startVoiceRecognition) i escoltem l'ordre per allà, sense «Ei Xavi» i sense haver d'acostar el mòbil.
    // Mentre dura (uns segons) el cotxe ho tracta com una ordre de veu: la música para i torna en acabar.
    private boolean volant = false;
    private BluetoothHeadset auricular;
    private BluetoothDevice cotxe;

    static boolean esVolant(Intent i) {
        return i != null && (Intent.ACTION_VOICE_COMMAND.equals(i.getAction()) || "android.speech.action.VOICE_SEARCH_HANDS_FREE".equals(i.getAction()));
    }

    private void desaIdioma() {
        try { getContext().getSharedPreferences("escolta", Context.MODE_PRIVATE).edit().putString("idioma", idioma).apply(); } catch (Exception ignored) {}
    }

    @SuppressWarnings("MissingPermission")
    private void botoVolant() {
        if (ordre || VeuRadarPlugin.enTrucada(am)) return;   // en una trucada, el botó és del cotxe
        idioma = getContext().getSharedPreferences("escolta", Context.MODE_PRIVATE).getString("idioma", idioma);
        if (getPermissionState("micro") != PermissionState.GRANTED) { Log.i(TAG, "volant: sense permís del micròfon"); return; }
        volant = true;
        tSentit = SystemClock.elapsedRealtime();
        boolean permBt = Build.VERSION.SDK_INT < 31 || getContext().checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
        if (!permBt || a == null || !a.isEnabled()) { Log.i(TAG, "volant: sense Bluetooth, micròfon del mòbil"); escoltaVolant(); return; }
        boolean ok = a.getProfileProxy(getContext(), new BluetoothProfile.ServiceListener() {
            @Override public void onServiceConnected(int perfil, BluetoothProfile prox) {
                main.post(() -> {
                    auricular = (BluetoothHeadset) prox;
                    java.util.List<BluetoothDevice> d = auricular.getConnectedDevices();
                    if (d.isEmpty()) { Log.i(TAG, "volant: cap mans lliures connectat"); escoltaVolant(); return; }
                    cotxe = d.get(0);
                    boolean vr = false;
                    try { vr = auricular.startVoiceRecognition(cotxe); } catch (Exception e) { Log.e(TAG, "volant", e); }
                    Log.i(TAG, "volant: demano el micròfon del cotxe (" + vr + ")");
                    esperaMicroCotxe(vr);
                });
            }
            @Override public void onServiceDisconnected(int perfil) { auricular = null; }
        }, BluetoothProfile.HEADSET);
        if (!ok) escoltaVolant();
    }

    @SuppressWarnings("MissingPermission")
    private void esperaMicroCotxe(boolean vr) {
        boolean on = false;
        try { on = vr && auricular != null && auricular.isAudioConnected(cotxe); } catch (Exception ignored) {}
        long t = SystemClock.elapsedRealtime() - tSentit;
        if (on || !vr || t > 3000) {
            if (on) microCotxe(true);
            Log.i(TAG, on ? "volant: micròfon del cotxe obert en " + t + " ms" : "volant: el cotxe no obre el micròfon; faig servir el del mòbil");
            main.postDelayed(this::escoltaVolant, on ? 250 : 0);
            return;
        }
        main.postDelayed(() -> esperaMicroCotxe(vr), 100);
    }

    private void microCotxe(boolean on) {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                if (!on) { am.clearCommunicationDevice(); return; }
                for (AudioDeviceInfo d : am.getAvailableCommunicationDevices())
                    if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) { am.setCommunicationDevice(d); break; }
            } else am.setBluetoothScoOn(on);
        } catch (Exception e) { Log.e(TAG, "micròfon del cotxe", e); }
    }

    /** Escolta l'ordre (Google obre el micròfon, que ara és el del cotxe). */
    private void escoltaVolant() {
        if (!volant) return;
        if (captura != null) tancaMicro();
        sentit(-1);
    }

    @SuppressWarnings("MissingPermission")
    private void acabaVolant() {
        if (!volant) return;
        volant = false;
        microCotxe(false);
        try { if (auricular != null && cotxe != null) auricular.stopVoiceRecognition(cotxe); } catch (Exception ignored) {}
        try { if (auricular != null) BluetoothAdapter.getDefaultAdapter().closeProfileProxy(BluetoothProfile.HEADSET, auricular); } catch (Exception ignored) {}
        auricular = null; cotxe = null;
        Log.i(TAG, "volant: micròfon del cotxe tancat");
    }

    /** comenca({ idioma }): demana el micròfon si cal i comença a escoltar «Ei Xavi». */
    @PluginMethod
    public void comenca(PluginCall call) {
        idioma = call.getString("idioma", "ca");
        desaIdioma();
        titol = call.getString("titol", titol);
        pantallaApagada = !Boolean.FALSE.equals(call.getBoolean("pantallaApagada", true));
        if (getPermissionState("micro") != PermissionState.GRANTED) { requestPermissionForAlias("micro", call, "permisMicro"); return; }
        engega(call);
    }

    @PermissionCallback
    private void permisMicro(PluginCall call) {
        if (getPermissionState("micro") != PermissionState.GRANTED) { call.reject("sense-permis"); return; }
        engega(call);
    }

    private void engega(PluginCall call) {
        actiu = true;
        main.removeCallbacks(vigilaTrucada);
        main.postDelayed(vigilaTrucada, 1000);
        // Amb l'app a la vista: el servei de micròfon deixa continuar amb la pantalla apagada
        if (pantallaApagada) ServeiEscolta.engega(getContext(), titol);
        fil.execute(() -> {
            try {
                if (model == null) model = new Model(preparaModel());
                main.post(() -> { obreMicro(); call.resolve(); });
            } catch (Exception e) {
                Log.e(TAG, "model", e);
                actiu = false;
                call.reject("model: " + e.getMessage());
            }
        });
    }

    // ---- Trucades: mentre sona o dura una trucada, el micròfon és només per a la trucada. Mapes deixa d'escoltar
    // «Ei Xavi» (tanca el micròfon) i hi torna en penjar.
    private boolean pausaTrucada = false;
    private final Runnable vigilaTrucada = new Runnable() {
        @Override public void run() {
            if (!actiu) { pausaTrucada = false; return; }
            boolean ara = VeuRadarPlugin.enTrucada(am);
            if (ara && !pausaTrucada) {
                pausaTrucada = true;
                Log.i(TAG, "trucada: deixo el micròfon lliure");
                if (ordre) acabaOrdre("", "trucada");
                tancaMicro();
            } else if (!ara && pausaTrucada) {
                pausaTrucada = false;
                Log.i(TAG, "trucada acabada: torno a escoltar «Ei Xavi»");
                if (!ordre) obreMicro();
            }
            main.postDelayed(this, 1000);
        }
    };

    @PluginMethod
    public void atura(PluginCall call) {
        actiu = false;
        main.removeCallbacks(vigilaTrucada);
        pausaTrucada = false;
        ServeiEscolta.atura(getContext());
        main.post(() -> { ordre = false; tancaMicro(); paraGoogle(); deixaFocus(); estat(); call.resolve(); });
    }

    /** escoltaOrdre(): com si s'hagués dit «Ei Xavi» (per provar-ho, des d'un botó o per respondre un missatge). */
    @PluginMethod
    public void escoltaOrdre(PluginCall call) {
        idioma = call.getString("idioma", idioma);
        desaIdioma();
        if (getPermissionState("micro") != PermissionState.GRANTED) { requestPermissionForAlias("micro", call, "permisOrdre"); return; }
        main.post(() -> sentit(-1));
        call.resolve();
    }

    @PermissionCallback
    private void permisOrdre(PluginCall call) {
        if (getPermissionState("micro") != PermissionState.GRANTED) { call.reject("sense-permis"); return; }
        main.post(() -> sentit(-1));
        call.resolve();
    }

    /** Obre la pantalla de Google per baixar idiomes de reconeixement sense connexió (Offline Speech Recognition). */
    @PluginMethod
    public void idiomesSenseConnexio(PluginCall call) {
        String[] prova = { "com.google.android.apps.gsa.languagepack.DownloadActivity", "com.google.android.voicesearch.greco3.languagepack.InstallActivity" };
        for (String c : prova) {
            try {
                Intent i = new Intent();
                i.setClassName("com.google.android.googlequicksearchbox", c);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
                call.resolve();
                return;
            } catch (Exception ignored) {}
        }
        call.reject("no");
    }

    @Override
    protected void handleOnPause() {
        if (volant || (pantallaApagada && actiu)) return;   // ordre del volant en marxa, o el servei de micròfon ho permet: continua escoltant
        enPausa = true;
        main.post(() -> { ordre = false; tancaMicro(); paraGoogle(); deixaFocus(); estat(); });
    }

    @Override
    protected void handleOnResume() {
        enPausa = false;
        main.post(() -> { if (actiu && !ordre) obreMicro(); });
    }

    @Override
    protected void handleOnDestroy() {
        actiu = false;
        ServeiEscolta.atura(getContext());
        tancaMicro();
        paraGoogle();
        fil.shutdownNow();
    }

    // ------------------------------------------------------------------ model

    /** Copia el model d'assets/vosk-ca a la memòria interna (un sol cop per versió). */
    private String preparaModel() throws IOException {
        Context c = getContext();
        File dir = new File(c.getFilesDir(), "vosk-ca");
        String versio = llegeix(c.getAssets().open("vosk-ca/versio"));
        File marca = new File(dir, "versio");
        if (marca.exists() && versio.equals(llegeix(new java.io.FileInputStream(marca)))) return dir.getAbsolutePath();
        esborra(dir);
        copia(c, "vosk-ca", dir);
        return dir.getAbsolutePath();
    }

    private static String llegeix(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        byte[] b = new byte[256];
        int n;
        while ((n = in.read(b)) > 0) sb.append(new String(b, 0, n, "UTF-8"));
        in.close();
        return sb.toString().trim();
    }

    private static void esborra(File f) {
        File[] fs = f.listFiles();
        if (fs != null) for (File x : fs) esborra(x);
        f.delete();
    }

    private static void copia(Context c, String asset, File desti) throws IOException {
        String[] fills = c.getAssets().list(asset);
        if (fills != null && fills.length > 0) {
            desti.mkdirs();
            for (String f : fills) copia(c, asset + "/" + f, new File(desti, f));
            return;
        }
        try (InputStream in = c.getAssets().open(asset); OutputStream out = new FileOutputStream(desti)) {
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
        }
    }

    // ------------------------------------------------------------------ micròfon

    private void obreMicro() {
        if (pausaTrucada || VeuRadarPlugin.enTrucada(am)) { estat(); return; }
        if (!actiu || enPausa || model == null || captura != null) { estat(); return; }
        capturant = true;
        if (!ordre) mode = M_PARAULA;
        captura = new Thread(this::bucle, "XMEscolta");
        captura.setPriority(Thread.MAX_PRIORITY);
        captura.start();
        estat();
    }

    private void tancaMicro() {
        capturant = false;
        Thread t = captura;
        captura = null;
        if (t != null && t != Thread.currentThread()) { try { t.join(1500); } catch (InterruptedException ignored) {} }
        estat();
    }

    @SuppressWarnings("MissingPermission")
    private void bucle() {
        AudioRecord rec = null;
        try {
            boolean ambMusica = am.isMusicActive();
            rec = obreRec(ambMusica);
            int lectures = 0, canvis = 0;
            mostres = 0;
            rParaula = new Recognizer(model, SR, GRAMATICA);
            rParaula.setWords(true);   // confiança de cada paraula, per confirmar «Xavi»
            confirma = -1;
            short[] b = new short[TROS];
            Log.i(TAG, "escoltant «Ei Xavi»");
            while (capturant) {
                Runnable r;
                while ((r = perCaptura.poll()) != null) r.run();
                // Cada 2 s: si ara sona música (o ja no), canvia de micròfon (amb o sense cancel·lació d'eco)
                // (canvia només si fa 6 s seguits que és així: la veu de Mapes també compta com a «música»)
                if (++lectures % (SR * 2 / TROS) == 0 && mode == M_PARAULA) {
                    canvis = (am.isMusicActive() != ambMusica && SystemClock.elapsedRealtime() > veuFins + 1500) ? canvis + 1 : 0;
                }
                if (canvis >= 3) {
                    canvis = 0;
                    ambMusica = !ambMusica;
                    try { rec.stop(); } catch (Exception ignored) {}
                    rec.release(); rec = null;
                    rec = obreRec(ambMusica);
                    rParaula.reset(); confirma = -1;
                }
                int n = rec.read(b, 0, TROS);
                if (n <= 0) { if (n < 0) throw new IllegalStateException("lectura " + n); continue; }
                guarda(b, n);
                switch (mode) {
                    case M_PARAULA: busca(b, n); break;
                    case M_VOSK: ordreVosk(b, n); break;
                    case M_TUB: tub(b, n); break;
                    default: break;
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "micròfon", e);
            main.post(() -> { captura = null; if (actiu && !ordre) main.postDelayed(this::obreMicro, 2000); estat(); });
        } finally {
            if (rec != null) { try { rec.stop(); } catch (Exception ignored) {} rec.release(); }
            if (aec != null) { try { ((android.media.audiofx.AcousticEchoCanceler) aec).release(); } catch (Exception ignored) {} aec = null; }
            if (rParaula != null) { rParaula.close(); rParaula = null; }
            if (rOrdre != null) { rOrdre.close(); rOrdre = null; }
            perCaptura.clear();
            tancaTub();
        }
    }

    private Object aec;   // AcousticEchoCanceler (si el mòbil en té)

    /**
     * El micròfon per a «Ei Xavi». Amb música sonant, la font de «comunicació» porta la cancel·lació d'eco del mòbil:
     * resta del micròfon el que surt pels altaveus i «Xavi» se sent per sobre de la música. Sense música, la de reconeixement
     * de veu, que no retoca el so.
     */
    @SuppressWarnings("MissingPermission")
    private AudioRecord obreRec(boolean ambMusica) {
        int min = AudioRecord.getMinBufferSize(SR, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int font = ambMusica ? MediaRecorder.AudioSource.VOICE_COMMUNICATION : MediaRecorder.AudioSource.VOICE_RECOGNITION;
        AudioRecord rec = new AudioRecord(font, SR, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, SR * 2));
        if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("micròfon");
        if (aec != null) { try { ((android.media.audiofx.AcousticEchoCanceler) aec).release(); } catch (Exception ignored) {} aec = null; }
        boolean eco = false;
        if (ambMusica && android.media.audiofx.AcousticEchoCanceler.isAvailable()) {
            try {
                android.media.audiofx.AcousticEchoCanceler c = android.media.audiofx.AcousticEchoCanceler.create(rec.getAudioSessionId());
                if (c != null) { c.setEnabled(true); aec = c; eco = c.getEnabled(); }
            } catch (Exception ignored) {}
        }
        rec.startRecording();
        Log.i(TAG, "micròfon: " + (ambMusica ? "amb música, font de comunicació" + (eco ? " i cancel·lació d'eco" : " (sense cancel·lació d'eco)") : "normal"));
        return rec;
    }

    private void guarda(short[] b, int n) {
        for (int i = 0; i < n; i++) anell[(int) ((mostres + i) % MEMORIA)] = b[i];
        mostres += n;
    }

    /** L'àudio guardat des de la mostra «des» fins ara (com a molt 6 s; res si des és més endavant). */
    private short[] desDe(long des) {
        des = Math.max(des, mostres - MEMORIA + TROS);
        int n = (int) Math.max(0, mostres - des);
        short[] r = new short[n];
        for (int i = 0; i < n; i++) r[i] = anell[(int) ((des + i) % MEMORIA)];
        return r;
    }

    // ------------------------------------------------------------------ la paraula

    /* Confirmació: el resultat parcial («ei xavi») arriba de seguida però, amb música, es dispara sovint sol (a les proves,
       18 vegades en 26 minuts de cançons). Quan apareix, s'escolta mig segon més i es demana el resultat final, que porta la
       confiança de cada paraula: només val si «Xavi» té 0,7 o més. Amb música: 0 falsos en 26 minuts. */
    private static final float CONF_MIN = 0.7f;        // amb música sonant (sense, n'hi ha prou amb CONF_SENSE)
    private static final float CONF_SENSE = 0.5f;   // era 0,3: la ràdio del cotxe el mòbil no la sent com a música i s'activava sola (3 cops en 10 min, 29/12/2026)
    private float confMin() { return am != null && am.isMusicActive() ? CONF_MIN : CONF_SENSE; }
    private static final int ESPERA_CONF = SR / 2;   // 0,5 s
    private long confirma = -1;                      // mostra on toca decidir (-1: cap candidat)
    private long desCandidat = 0;
    private String textCandidat = "";

    private void busca(short[] b, int n) {
        if (SystemClock.elapsedRealtime() < veuFins) { veuAbans = true; confirma = -1; return; }   // parla l'app: no escolta
        if (veuAbans) { veuAbans = false; rParaula.reset(); }                      // comença net
        boolean fi = rParaula.acceptWaveForm(b, n);
        if (confirma >= 0) {
            if (!fi && mostres < confirma) return;
            String res = fi ? rParaula.getResult() : rParaula.getFinalResult();
            float c = confianca(res);
            confirma = -1;
            if (c < confMin()) { Log.i(TAG, "descartat (" + textCandidat.length() + " lletres, confiança " + c + ")"); rParaula.reset(); return; }
            if (!segonaOpinio(desCandidat, c)) { rParaula.reset(); return; }
            dispara(textCandidat + " · " + c, desCandidat);
            return;
        }
        String json = fi ? rParaula.getResult() : rParaula.getPartialResult();
        String text = camp(json, fi ? "text" : "partial").replace("[unk]", " ").replaceAll("\\s+", " ").trim();
        boolean ara = DESPERTA.matcher(text).find() || (fi && (text.equals("xavi") || text.equals("xoriguer")));
        if (!ara) return;
        if (fi) {   // ja és un resultat final: porta la confiança
            float c = confianca(json);
            if (c < confMin()) { Log.i(TAG, "descartat (" + text.length() + " lletres, confiança " + c + ")"); return; }
            if (!segonaOpinio(mostres - TROS, c)) { rParaula.reset(); return; }
            dispara(text + " · " + c, mostres - TROS);
            return;
        }
        textCandidat = text;
        desCandidat = mostres - TROS;   // l'ordre comença just després de «Xavi» (un tros enrere, per si de cas)
        confirma = mostres + ESPERA_CONF;
    }

    /* Segona opinió (29/12/2026: dues activacions falses amb confiança 0,86 i 0,73). La gramàtica curta fa que qualsevol so semblant
       acabi sent «xavi»; si no n'està molt segur, el mateix tros d'àudio s'escolta amb tot el vocabulari català i hi ha de tornar a ser. */
    private static final float CONF_SEGUR = 0.93f;
    private static final Pattern SEMBLA = Pattern.compile("(xav|xab|chav|txav)|\\b(javi|savi)\\b|xorigu");
    private boolean segonaOpinio(long des, float c) {
        if (c >= CONF_SEGUR) return true;
        long t0 = SystemClock.elapsedRealtime();
        try (Recognizer r = new Recognizer(model, SR)) {
            short[] a = desDe(Math.max(0, des - SR * 3 / 2));
            if (a.length == 0) return true;
            String t = r.acceptWaveForm(a, a.length) ? camp(r.getResult(), "text") + " " + camp(r.getFinalResult(), "text") : camp(r.getFinalResult(), "text");
            boolean si = SEMBLA.matcher(t).find();
            Log.i(TAG, "segona opinió: " + (si ? "sí" : "no") + " (confiança " + c + ", " + (SystemClock.elapsedRealtime() - t0) + " ms)");
            return si;
        } catch (Exception e) { Log.w(TAG, "segona opinió", e); return true; }
    }

    private void dispara(String text, long des) {
        Log.i(TAG, "paraula sentida (confiança " + text.substring(text.lastIndexOf(' ') + 1) + ")");
        rParaula.reset();
        mode = M_RES;
        main.post(() -> sentit(des));
    }

    /** La confiança més alta de «xavi» o «xoriguer» en un resultat final de Vosk (0 si no hi és). */
    private static float confianca(String json) {
        float c = 0;
        try {
            org.json.JSONArray a = new JSONObject(json).optJSONArray("result");
            if (a != null) for (int i = 0; i < a.length(); i++) {
                JSONObject w = a.getJSONObject(i);
                String p = w.optString("word");
                if (p.equals("xavi") || p.equals("xoriguer")) c = Math.max(c, (float) w.optDouble("conf", 0));
            }
        } catch (Exception ignored) { }
        return c;
    }

    private static String camp(String json, String k) {
        try { return new JSONObject(json).optString(k).trim(); } catch (Exception e) { return ""; }
    }

    // ------------------------------------------------------------------ l'ordre

    /** Ha sentit «Ei Xavi» (des = mostra on comença l'ordre; -1 si ve d'un botó): bip, abaixa la música i escolta. */
    private void sentit(long des) {
        if (VeuRadarPlugin.enTrucada(am)) return;
        boolean micro = captura != null;
        if (ordre || (!volant && enPausa && !(pantallaApagada && actiu))) {
            if (micro) perCaptura.add(() -> { if (mode == M_RES) mode = M_PARAULA; });
            return;
        }
        ordre = true;
        tSentit = SystemClock.elapsedRealtime();
        notifyListeners("paraula", new JSObject());
        estat();
        demanaFocus();
        long d = des >= 0 ? des : Long.MAX_VALUE;   // des d'un botó: a partir d'ara
        if (micro && usaVosk()) { bip(); comencaVosk(d); return; }
        // Amb el tub (Android 13+) Google rep l'àudio guardat: el bip pot sonar ja. Si Google ha d'obrir el micròfon
        // (Android 12 o menys), tarda ~0,5 s a estar a punt: el bip sona quan ja escolta, perquè no es perdi el principi.
        if (micro && Build.VERSION.SDK_INT >= 33) bip(); else bipQuanLlest = true;
        escoltaGoogle(micro ? d : -1);
    }

    /** L'ordre en català la fa Vosk (sense internet) si no hi ha connexió o Google ha dit que no té el català. */
    private boolean usaVosk() {
        if (!"ca".equals(idioma) || model == null) return false;
        return googleCaKo || !hiHaXarxa();
    }

    private boolean hiHaXarxa() {
        try {
            android.net.ConnectivityManager cm = (android.net.ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            android.net.NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (Exception e) { return true; }
    }

    // ---- Vosk (català sense connexió)

    private boolean bipQuanLlest = false;   // el bip espera que Google escolti
    private long voskFi;              // quan plega si no diu res (elapsedRealtime)
    private boolean voskParla = false;

    private void comencaVosk(long des) {
        Log.i(TAG, "ordre amb Vosk");
        perCaptura.add(() -> {
            if (rOrdre != null) rOrdre.close();
            try { rOrdre = new Recognizer(model, SR); }   // sense gramàtica: tot el vocabulari català
            catch (IOException e) { Log.e(TAG, "vosk ordre", e); rOrdre = null; mode = M_RES; acabaOrdre("", "vosk"); return; }
            voskFi = SystemClock.elapsedRealtime() + 7000;
            voskParla = false;
            mode = M_VOSK;
            short[] abans = desDe(des);
            if (abans.length > 0) ordreVosk(abans, abans.length);
        });
    }

    private void ordreVosk(short[] b, int n) {
        if (rOrdre == null) return;
        boolean fi = rOrdre.acceptWaveForm(b, n);
        if (fi) {
            String t = camp(rOrdre.getResult(), "text").replace("[unk]", "").trim();
            if (!t.isEmpty()) { acabaVosk(t, null); return; }
        } else if (!voskParla && !camp(rOrdre.getPartialResult(), "partial").replace("[unk]", "").trim().isEmpty()) {
            voskParla = true;
            voskFi = SystemClock.elapsedRealtime() + 8000;   // ja parla: deixa-li acabar la frase
        }
        if (SystemClock.elapsedRealtime() > voskFi) {
            String t = camp(rOrdre.getFinalResult(), "text").replace("[unk]", "").trim();
            acabaVosk(t, t.isEmpty() ? "silenci" : null);
        }
    }

    private void acabaVosk(String t, String error) {
        mode = M_RES;
        if (rOrdre != null) { rOrdre.close(); rOrdre = null; }
        acabaOrdre(t, error);
    }

    // ---- Google

    private static String etiqueta(String i) {
        switch (i) {
            case "es": return "es-ES";
            case "fr": return "fr-FR";
            case "en": return "en-GB";
            case "eu": return "eu-ES";
            case "gl": return "gl-ES";
            default: return "ca-ES";
        }
    }

    /** des >= 0: Google rep l'àudio guardat i el que va entrant per un tub (Android 13+); -1: obre el micròfon ell. */
    private void escoltaGoogle(long des) {
        if (!ordre) return;
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { acabaOrdre("", "sense-reconeixement"); return; }
        paraGoogle();
        boolean ambTub = des >= 0 && captura != null && Build.VERSION.SDK_INT >= 33;
        ParcelFileDescriptor llegir = null;
        if (ambTub) {
            try {
                ParcelFileDescriptor[] p = ParcelFileDescriptor.createPipe();
                llegir = p[0];
                obreTub(p[1], des);
            } catch (IOException e) { Log.e(TAG, "tub", e); ambTub = false; }
        }
        if (!ambTub && captura != null) tancaMicro();   // Google obrirà el micròfon: deixa'l lliure
        final boolean tub = ambTub;
        final ParcelFileDescriptor llegirF = llegir;
        googleParla = false;
        altres = null; darrerParcial = "";
        google = SpeechRecognizer.createSpeechRecognizer(getContext());
        google.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { if (bipQuanLlest) { bipQuanLlest = false; bip(); } Log.i(TAG, "Google a punt en " + (SystemClock.elapsedRealtime() - tSentit) + " ms" + (tub ? " (tub)" : " (micròfon)")); }
            @Override public void onBeginningOfSpeech() { googleParla = true; }
            @Override public void onRmsChanged(float v) {}
            @Override public void onBufferReceived(byte[] b) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onPartialResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty() && r.get(0) != null && !r.get(0).trim().isEmpty() && !r.get(0).equals(darrerParcial)) {
                    darrerParcial = r.get(0); tParcial = SystemClock.elapsedRealtime();
                }
            }
            @Override public void onEvent(int t, Bundle b) {}
            @Override public void onError(int e) {
                Log.i(TAG, "Google error " + e + (tub ? " (tub)" : ""));
                tancaTubDesDeMain(llegirF);
                // 12/13: idioma no disponible; 1/2: sense xarxa. En català, ho fa Vosk amb el mateix àudio guardat.
                if ("ca".equals(idioma) && model != null && (e == 12 || e == 13 || e == 1 || e == 2)) {
                    if (e == 12 || e == 13) googleCaKo = true;
                    paraGoogle();
                    if (captura != null) { comencaVosk(des >= 0 ? des : Long.MAX_VALUE); return; }
                    if (actiu && !enPausa) {   // el micròfon era de Google: torna'l a obrir i escolta amb Vosk
                        obreMicro();
                        if (captura != null) { bipQuanLlest = false; bip(); comencaVosk(Long.MAX_VALUE); return; }
                    }
                }
                // El tub no ha funcionat (aquest mòbil no l'admet): torna-ho a provar amb el micròfon
                if (tub && !googleParla && (e == 5 || e == 3 || e == 11)) { paraGoogle(); tancaMicro(); escoltaGoogle(-1); return; }
                acabaOrdre("", "error-" + e);
            }
            @Override public void onResults(Bundle b) {
                tancaTubDesDeMain(llegirF);
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                altres = r != null && r.size() > 1 ? new ArrayList<>(r.subList(1, r.size())) : null;   // les altres versions del que ha sentit
                acabaOrdre(r != null && !r.isEmpty() ? r.get(0) : "", null);
            }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, etiqueta(idioma));
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, etiqueta(idioma));
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        i.putExtra("android.speech.extra.SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS", 1200);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        if (tub) {
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, llegir);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, SR);
        }
        try { google.startListening(i); } catch (Exception e) { Log.e(TAG, "google", e); acabaOrdre("", "error"); return; }
        // Amb el soroll del cotxe, Google tarda a veure que has acabat (a la prova del 18/12/2026, 8 s): si el text que entén
        // no canvia en 1,3 s, ja està.
        tParcial = 0;
        final Runnable[] estable = new Runnable[1];
        estable[0] = () -> {
            if (!ordre || google != aquestG[0]) return;
            if (tParcial > 0 && !darrerParcial.isEmpty() && SystemClock.elapsedRealtime() - tParcial > 1300) {
                Log.i(TAG, "ordre acabada (el text ja no canvia)");
                try { aquestG[0].stopListening(); } catch (Exception ignored) {}
                main.postDelayed(() -> { if (ordre && google == aquestG[0]) acabaOrdre(darrerParcial, null); }, 600);
                return;
            }
            main.postDelayed(estable[0], 250);
        };
        aquestG[0] = google;
        main.postDelayed(estable[0], 600);
        // Amb música, Google pot no trobar mai el final de la frase (a la prova del 17/12/2026 va esperar 43 s). Com a molt 8 s:
        // llavors li diem que pari i, si encara no respon, fem servir el que ja havia entès.
        final SpeechRecognizer aquest = google;
        main.postDelayed(() -> {
            if (!ordre || google != aquest) return;
            Log.i(TAG, "ordre massa llarga: paro d'escoltar");
            try { aquest.stopListening(); } catch (Exception ignored) {}
            main.postDelayed(() -> { if (ordre && google == aquest) acabaOrdre(darrerParcial, darrerParcial.isEmpty() ? "temps" : null); }, 1500);
        }, 8000);
        // Si al cap de 3 s el tub no el llegeix ningú (s'acumula), aquest mòbil no l'admet: micròfon
        if (tub) main.postDelayed(() -> {
            LinkedBlockingQueue<byte[]> c = tubCua;
            if (ordre && google != null && mode == M_TUB && !googleParla && c != null && c.size() > 5) {
                Log.i(TAG, "Google no llegeix el tub: faig servir el micròfon");
                tancaTubDesDeMain(llegirF);
                paraGoogle();
                tancaMicro();
                escoltaGoogle(-1);
            }
        }, 3000);
    }

    private void obreTub(ParcelFileDescriptor escriu, long des) {
        final LinkedBlockingQueue<byte[]> cua = new LinkedBlockingQueue<>();
        tubCua = cua;
        new Thread(() -> {
            try (OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(escriu)) {
                while (true) {
                    byte[] b = cua.take();
                    if (b.length == 0) break;
                    out.write(b);
                }
            } catch (Exception ignored) {}
        }, "XMEscoltaTub").start();
        perCaptura.add(() -> {
            short[] abans = desDe(des);
            if (abans.length > 0) cua.add(bytes(abans, abans.length));
            mode = M_TUB;
        });
    }

    private void tub(short[] b, int n) {
        LinkedBlockingQueue<byte[]> c = tubCua;
        if (c != null) c.add(bytes(b, n));
    }

    private static byte[] bytes(short[] s, int n) {
        byte[] b = new byte[n * 2];
        for (int i = 0; i < n; i++) { b[2 * i] = (byte) s[i]; b[2 * i + 1] = (byte) (s[i] >> 8); }
        return b;
    }

    private void tancaTub() {
        LinkedBlockingQueue<byte[]> c = tubCua;
        tubCua = null;
        if (c != null) { c.clear(); c.add(new byte[0]); }
    }

    private void tancaTubDesDeMain(ParcelFileDescriptor llegir) {
        if (mode == M_TUB) mode = M_RES;
        tancaTub();
        if (llegir != null) { try { llegir.close(); } catch (IOException ignored) {} }
    }

    private volatile ArrayList<String> altres = null;

    private void acabaOrdre(String text, String error) {
        main.post(() -> {
            if (!ordre) return;
            ordre = false;
            bipQuanLlest = false;
            paraGoogle();
            deixaFocus();
            boolean delVolant = volant;
            acabaVolant();
            String t = text == null ? "" : TREU_PARAULA.matcher(text).replaceFirst("").trim();
            Log.i(TAG, "ordre: " + (t == null ? 0 : t.length()) + " lletres" + (error != null ? " (" + error + ")" : "") + " en " + (SystemClock.elapsedRealtime() - tSentit) + " ms");
            JSObject r = new JSObject();
            r.put("text", t);
            if (altres != null) { com.getcapacitor.JSArray v = new com.getcapacitor.JSArray(); for (String x : altres) if (x != null) v.put(TREU_PARAULA.matcher(x).replaceFirst("").trim()); r.put("altres", v); altres = null; }
            if (error != null) r.put("error", error);
            if (delVolant) r.put("volant", true);
            // Si Mapes s'acaba d'obrir amb el botó, la web potser encara no escolta: es guarda fins que hi sigui
            notifyListeners("ordre", r, delVolant);
            // Torna a escoltar la paraula (la resposta de veu de l'app no el desperta)
            if (captura != null) perCaptura.add(() -> { if (rParaula != null) rParaula.reset(); confirma = -1; mode = M_PARAULA; });
            else main.postDelayed(this::obreMicro, 300);
            estat();
        });
    }

    private volatile String darrerParcial = "";
    private volatile long tParcial = 0;
    private final SpeechRecognizer[] aquestG = new SpeechRecognizer[1];

    private void paraGoogle() {
        if (google != null) { try { google.cancel(); google.destroy(); } catch (Exception ignored) {} google = null; }
    }

    private void bip() {
        try {
            ToneGenerator tg = new ToneGenerator(AudioManager.STREAM_MUSIC, 90);
            tg.startTone(ToneGenerator.TONE_PROP_ACK, 150);
            main.postDelayed(tg::release, 400);
        } catch (RuntimeException ignored) {}
    }

    private void estat() {
        JSObject r = new JSObject();
        r.put("escoltant", captura != null && !ordre);
        r.put("ordre", ordre);
        notifyListeners("estat", r);
    }

    private void demanaFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
            // Abaixa la música, no la para (ho va demanar el 18/12/2026: «baixar el so de la música», com fa la veu dels girs)
            AudioFocusRequest r = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()).build();
            am.requestAudioFocus(r);
            focus = r;
        }
    }

    private void deixaFocus() {
        if (Build.VERSION.SDK_INT >= 26 && focus != null) { am.abandonAudioFocusRequest((AudioFocusRequest) focus); focus = null; }
    }
}
