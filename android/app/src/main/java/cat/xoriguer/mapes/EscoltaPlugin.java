package cat.xoriguer.mapes;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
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
import org.vosk.android.SpeechService;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * «Ei Xavi»: mentre es navega, Vosk (sense internet, model català petit limitat a la frase) escolta la paraula.
 * Quan la sent, fa un bip, abaixa la música i el reconeixement de veu del mòbil (Google, 6 idiomes) escolta l'ordre.
 * Esdeveniments: «paraula» (l'ha sentit), «ordre» {text} (el que s'ha dit; buit si res), «estat» {escoltant}.
 * Només amb l'app a la vista (Android no deixa el micròfon obert en segon pla sense un servei de micròfon).
 */
@CapacitorPlugin(name = "Escolta", permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "micro") })
public class EscoltaPlugin extends Plugin {
    private static final String TAG = "XMEscolta";
    // «Ei Xavi» (i, per als qui ja s'hi havien acostumat, «Ei Xoriguer»)
    private static final String GRAMATICA = "[\"ei xavi\", \"hey xavi\", \"oye xavi\", \"hola xavi\", \"ep xavi\", \"xavi\", "
        + "\"ei xoriguer\", \"hey xoriguer\", \"oye xoriguer\", \"hola xoriguer\", \"ep xoriguer\", \"xoriguer\", \"[unk]\"]";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService fil = Executors.newSingleThreadExecutor();
    private Model model;
    private SpeechService vosk;
    private SpeechRecognizer google;
    private SpeechService voskOrdre;          // l'ordre en català sense internet
    private boolean googleCaKo = false;       // Google no té el català (sense connexió): ordre amb Vosk
    private boolean actiu = false;       // la web vol que escolti
    private boolean enPausa = false;     // l'app no és a la vista
    private boolean ordre = false;       // escoltant una ordre (Google)
    private String idioma = "ca";
    private String titol = "Ei Xavi";
    private boolean pantallaApagada = true;   // seguir escoltant amb la pantalla apagada (servei de micròfon)
    private AudioManager am;
    private Object focus;

    @Override
    public void load() { am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE); }

    /** comenca({ idioma }): demana el micròfon si cal i comença a escoltar «Ei Xavi». */
    @PluginMethod
    public void comenca(PluginCall call) {
        idioma = call.getString("idioma", "ca");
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
        // Amb l'app a la vista: el servei de micròfon deixa continuar amb la pantalla apagada
        if (pantallaApagada) ServeiEscolta.engega(getContext(), titol);
        fil.execute(() -> {
            try {
                if (model == null) model = new Model(preparaModel());
                main.post(() -> { escoltaParaula(); call.resolve(); });
            } catch (Exception e) {
                Log.e(TAG, "model", e);
                actiu = false;
                call.reject("model: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void atura(PluginCall call) {
        actiu = false;
        ServeiEscolta.atura(getContext());
        main.post(() -> { paraVosk(); paraGoogle(); paraVoskOrdre(); deixaFocus(); estat(); call.resolve(); });
    }

    /** escoltaOrdre(): com si s'hagués dit «Ei Xavi» (per provar-ho o des d'un botó). */
    @PluginMethod
    public void escoltaOrdre(PluginCall call) {
        idioma = call.getString("idioma", idioma);
        if (getPermissionState("micro") != PermissionState.GRANTED) { requestPermissionForAlias("micro", call, "permisOrdre"); return; }
        main.post(this::sentit);
        call.resolve();
    }

    @PermissionCallback
    private void permisOrdre(PluginCall call) {
        if (getPermissionState("micro") != PermissionState.GRANTED) { call.reject("sense-permis"); return; }
        main.post(this::sentit);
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
        if (pantallaApagada && actiu) return;   // el servei de micròfon ho permet: continua escoltant
        enPausa = true;
        main.post(() -> { paraVosk(); if (ordre) { paraGoogle(); paraVoskOrdre(); ordre = false; } deixaFocus(); });
    }

    @Override
    protected void handleOnResume() {
        enPausa = false;
        main.post(() -> { if (actiu && !ordre) escoltaParaula(); });
    }

    @Override
    protected void handleOnDestroy() {
        actiu = false;
        ServeiEscolta.atura(getContext());
        paraVosk();
        paraGoogle();
        if (model != null) { model.close(); model = null; }
        fil.shutdownNow();
    }

    // ------------------------------------------------------------------ Vosk: la paraula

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

    private void escoltaParaula() {
        if (!actiu || enPausa || ordre || model == null || vosk != null) { estat(); return; }
        try {
            Recognizer r = new Recognizer(model, 16000.0f, GRAMATICA);
            vosk = new SpeechService(r, 16000.0f);
            vosk.startListening(new org.vosk.android.RecognitionListener() {
                @Override public void onPartialResult(String h) {}
                @Override public void onResult(String h) { if (diuXoriguer(h)) main.post(EscoltaPlugin.this::sentit); }
                @Override public void onFinalResult(String h) { if (diuXoriguer(h)) main.post(EscoltaPlugin.this::sentit); }
                @Override public void onError(Exception e) { Log.e(TAG, "vosk", e); main.post(() -> { paraVosk(); main.postDelayed(EscoltaPlugin.this::escoltaParaula, 2000); }); }
                @Override public void onTimeout() {}
            });
        } catch (Exception e) {
            Log.e(TAG, "vosk", e);
            vosk = null;
        }
        estat();
    }

    /** «Xavi» és curt i surt dins altres paraules («Javier»): cal la salutació davant, o «Xavi» dit tot sol. */
    private static boolean diuXoriguer(String json) {
        try {
            String t = new JSONObject(json).optString("text").trim();
            if (t.contains("xoriguer")) return true;
            if (t.equals("xavi")) return true;
            for (String s : new String[] { "ei xavi", "hey xavi", "oye xavi", "hola xavi", "ep xavi" }) if (t.contains(s)) return true;
            return false;
        } catch (Exception e) { return false; }
    }

    private void paraVosk() {
        if (vosk != null) { try { vosk.stop(); vosk.shutdown(); } catch (Exception ignored) {} vosk = null; }
    }

    // ------------------------------------------------------------------ Google: l'ordre

    /** Ha sentit «Ei Xavi»: atura Vosk (deixa el micròfon), bip, abaixa la música i escolta l'ordre. */
    private void sentit() {
        if (ordre || enPausa) return;
        paraVosk();
        ordre = true;
        notifyListeners("paraula", new JSObject());
        estat();
        demanaFocus();
        bip();
        main.postDelayed(() -> { if (usaVosk()) escoltaOrdreVosk(); else escoltaGoogle(); }, 350);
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

    private Runnable tempsOrdre;
    private void escoltaOrdreVosk() {
        if (!ordre) return;
        paraVoskOrdre();
        try {
            Recognizer r = new Recognizer(model, 16000.0f);   // sense gramàtica: tot el vocabulari català
            voskOrdre = new SpeechService(r, 16000.0f);
            voskOrdre.startListening(new org.vosk.android.RecognitionListener() {
                @Override public void onPartialResult(String h) {}
                @Override public void onResult(String h) { String t = text(h); if (!t.isEmpty()) main.post(() -> { paraVoskOrdre(); acabaOrdre(t, null); }); }
                @Override public void onFinalResult(String h) { String t = text(h); if (!t.isEmpty()) main.post(() -> { paraVoskOrdre(); acabaOrdre(t, null); }); }
                @Override public void onError(Exception e) { main.post(() -> { paraVoskOrdre(); acabaOrdre("", "vosk"); }); }
                @Override public void onTimeout() {}
            });
            // Si en 7 s no ha dit res, plega
            tempsOrdre = () -> { if (voskOrdre != null) { paraVoskOrdre(); acabaOrdre("", "silenci"); } };
            main.postDelayed(tempsOrdre, 7000);
        } catch (Exception e) {
            Log.e(TAG, "vosk ordre", e);
            acabaOrdre("", "vosk");
        }
    }

    private static String text(String json) {
        try { return new JSONObject(json).optString("text").trim(); } catch (Exception e) { return ""; }
    }

    private void paraVoskOrdre() {
        if (tempsOrdre != null) { main.removeCallbacks(tempsOrdre); tempsOrdre = null; }
        if (voskOrdre != null) { try { voskOrdre.stop(); voskOrdre.shutdown(); } catch (Exception ignored) {} voskOrdre = null; }
    }

    private void bip() {
        try {
            ToneGenerator tg = new ToneGenerator(AudioManager.STREAM_MUSIC, 90);
            tg.startTone(ToneGenerator.TONE_PROP_ACK, 180);
            main.postDelayed(tg::release, 400);
        } catch (RuntimeException ignored) {}
    }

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

    private void escoltaGoogle() {
        if (!ordre) return;
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { acabaOrdre("", "sense-reconeixement"); return; }
        paraGoogle();
        google = SpeechRecognizer.createSpeechRecognizer(getContext());
        google.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) {}
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float v) {}
            @Override public void onBufferReceived(byte[] b) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onPartialResults(Bundle b) {}
            @Override public void onEvent(int t, Bundle b) {}
            @Override public void onError(int e) {
                // 12/13: idioma no disponible; 1/2: sense xarxa. En català, ho torna a escoltar Vosk (amb un altre bip).
                if ("ca".equals(idioma) && model != null && (e == 12 || e == 13 || e == 1 || e == 2)) {
                    if (e == 12 || e == 13) googleCaKo = true;
                    main.post(() -> { paraGoogle(); bip(); main.postDelayed(EscoltaPlugin.this::escoltaOrdreVosk, 300); });
                    return;
                }
                acabaOrdre("", "error-" + e);
            }
            @Override public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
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
        try { google.startListening(i); } catch (Exception e) { acabaOrdre("", "error"); }
    }

    private void acabaOrdre(String text, String error) {
        main.post(() -> {
            if (!ordre) return;
            ordre = false;
            paraGoogle();
            paraVoskOrdre();
            deixaFocus();
            JSObject r = new JSObject();
            r.put("text", text == null ? "" : text);
            if (error != null) r.put("error", error);
            notifyListeners("ordre", r);
            // Torna a escoltar la paraula (una mica després, que la resposta de veu no la desperti)
            main.postDelayed(this::escoltaParaula, 1500);
        });
    }

    private void paraGoogle() {
        if (google != null) { try { google.cancel(); google.destroy(); } catch (Exception ignored) {} google = null; }
    }

    private void estat() {
        JSObject r = new JSObject();
        r.put("escoltant", vosk != null);
        r.put("ordre", ordre);
        notifyListeners("estat", r);
    }

    private void demanaFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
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
