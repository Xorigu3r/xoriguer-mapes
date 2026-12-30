package cat.xoriguer.mapes;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.getcapacitor.JSArray;

import android.speech.tts.Voice;

import java.util.Locale;

/**
 * Veu dels avisos amb control de per on surt el so.
 *
 * El connector text-to-speech no posa AudioAttributes: el so surt com a "multimèdia" i, amb el
 * Bluetooth del cotxe connectat, Android l'envia al cotxe i silencia el mòbil. Si el cotxe no
 * és a la font Bluetooth (ràdio, USB…), no se sent enlloc.
 *
 * Sortides:
 *  - "trucada":    Bluetooth com una trucada (HFP/SCO). El cotxe talla la ràdio, com fa Google Maps.
 *  - "altaveu":    canal d'alarma: sona per l'altaveu del mòbil encara que hi hagi Bluetooth.
 *  - "multimedia": com la música, però demanant el focus d'àudio (abaixa la música que soni).
 *  - "auto":       "trucada" si hi ha un dispositiu Bluetooth de veu connectat; si no, "altaveu".
 */
@CapacitorPlugin(name = "VeuRadar")
public class VeuRadarPlugin extends Plugin {

    private static final int SCO_TIMEOUT_MS = 3500;

    private TextToSpeech tts;
    private boolean ttsReady = false;
    private String idioma = "";
    private String idiomaTriat = null;       // idioma de l'app demanat (avisa({idioma}))
    private AudioManager am;
    private final Handler main = new Handler(Looper.getMainLooper());

    private String rutaActiva = null;        // ruta de l'avís en curs
    private Object focusRequest = null;      // AudioFocusRequest (API 26+)
    private final AudioManager.OnAudioFocusChangeListener focusListener = change -> { };
    private BroadcastReceiver scoReceiver = null;
    private int generacio = 0;               // per descartar callbacks d'avisos antics
    // Volum pujat durant l'avís (es torna a deixar com era en acabar)
    private int volStream = -1;
    private int volAnterior = -1;

    /** Android Auto connectat (per cable o sense fils), encara que Mapes no surti a la pantalla del cotxe. El mode «cotxe»
     *  del sistema (UI_MODE_TYPE_CAR) no s'activa amb les versions noves d'Android Auto: a la prova del 18/12/2026, amb
     *  l'Audi, deia cotxe=false i cada avís anava com una trucada (la música es parava i el cotxe mostrava la trucada). */
    static volatile boolean androidAuto = false;

    @Override
    public void load() {
        am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> {   // observeForever només des del fil principal
            try {
                new androidx.car.app.connection.CarConnection(getContext()).getType().observeForever((t) -> {
                    androidAuto = t != null && t == androidx.car.app.connection.CarConnection.CONNECTION_TYPE_PROJECTION;
                    android.util.Log.i("XMVeu", "Android Auto: " + (androidAuto ? "connectat" : "no"));
                });
            } catch (Throwable e) { android.util.Log.w("XMVeu", "CarConnection", e); }
        });
        tts = new TextToSpeech(getContext(), status -> {
            if (status != TextToSpeech.SUCCESS) return;
            triaIdioma("ca");
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { finalitza(id); }
                @Override public void onError(String id) { finalitza(id); }
            });
            ttsReady = true;
        });
    }

    @Override
    protected void handleOnDestroy() {
        allibera();
        if (tts != null) tts.shutdown();
    }

    /**
     * Idioma de la veu segons el de l'app ('ca', 'es', 'fr', 'en'). Català: si el mòbil no en té, castellà.
     * Si no hi ha veu en aquell idioma, es queda la del motor i `idioma` diu la que sona (l'app ho avisa).
     */
    private String veuTriada = "";

    private static String codiIdioma(String codi) { return codi == null || !codi.matches("ca|es|fr|en|eu|gl") ? "ca" : codi; }

    /** Idioma i, si l'usuari n'ha triat una als Ajustos, la veu concreta (pel nom de tts.getVoices()). */
    private void triaIdioma(String codi, String veu) {
        codi = codiIdioma(codi);
        if (veu == null) veu = "";
        if (codi.equals(idiomaTriat) && veu.equals(veuTriada)) return;
        idiomaTriat = codi;
        veuTriada = veu;
        triaIdioma(codi);
        if (veu.isEmpty()) return;
        try {
            for (Voice v : tts.getVoices()) {
                if (v.getName().equals(veu)) { tts.setVoice(v); idioma = v.getLocale().getLanguage(); return; }
            }
        } catch (Exception ignored) {}
    }

    private void triaIdioma(String codi) {
        Locale[] prova;
        switch (codi) {
            case "es": prova = new Locale[] { new Locale("es", "ES") }; break;
            case "fr": prova = new Locale[] { new Locale("fr", "FR") }; break;
            case "en": prova = new Locale[] { new Locale("en", "GB"), new Locale("en", "US") }; break;
            case "eu": prova = new Locale[] { new Locale("eu", "ES"), new Locale("es", "ES") }; break;
            case "gl": prova = new Locale[] { new Locale("gl", "ES"), new Locale("es", "ES") }; break;
            default:   prova = new Locale[] { new Locale("ca", "ES"), new Locale("es", "ES") };
        }
        for (Locale l : prova) {
            if (tts.isLanguageAvailable(l) >= TextToSpeech.LANG_AVAILABLE) {
                tts.setLanguage(l);
                idioma = l.getLanguage();
                return;
            }
        }
        idioma = "";
    }

    /**
     * Veus del mòbil per a un idioma: { disponible, veus: [{ nom, local, qualitat }] }. disponible = false vol dir que el
     * motor de veu no té aquest idioma (cal instal·lar-lo: instalaVeu()).
     */
    @PluginMethod
    public void veus(PluginCall call) {
        final String codi = codiIdioma(call.getString("idioma", "ca"));
        main.post(() -> {
            JSObject r = new JSObject();
            JSArray llista = new JSArray();
            boolean disp = false;
            if (ttsReady) {
                try {
                    String pais = codi.equals("fr") ? "FR" : codi.equals("en") ? "GB" : "ES";
                    disp = tts.isLanguageAvailable(new Locale(codi, pais)) >= TextToSpeech.LANG_AVAILABLE;
                    for (Voice v : tts.getVoices()) {
                        if (!codi.equals(v.getLocale().getLanguage())) continue;
                        if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                        JSObject o = new JSObject();
                        o.put("nom", v.getName());
                        o.put("pais", v.getLocale().getCountry());
                        o.put("local", !v.isNetworkConnectionRequired());
                        o.put("qualitat", v.getQuality());
                        llista.put(o);
                    }
                } catch (Exception ignored) {}
            }
            r.put("preparat", ttsReady);
            r.put("disponible", disp);
            r.put("veus", llista);
            call.resolve(r);
        });
    }

    /** Obre l'instal·lador de veus del motor (Google): per baixar el català si el mòbil no el té. */
    @PluginMethod
    public void instalaVeu(PluginCall call) {
        try {
            Intent i = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) {
            try {
                Intent i = new Intent("com.android.settings.TTS_SETTINGS");
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    /** Estat per als ajustos: si la veu és a punt, en quin idioma, i si hi ha Bluetooth de veu. */
    @PluginMethod
    public void estat(PluginCall call) {
        JSObject r = new JSObject();
        r.put("preparat", ttsReady);
        r.put("idioma", idioma);
        r.put("bluetooth", hiHaBluetoothVeu());
        call.resolve(r);
    }

    /** Mapes: calla ara mateix (botó de l'altaveu). Talla la frase, torna el volum i tanca el Bluetooth de trucada. */
    @PluginMethod
    public void calla(PluginCall call) {
        main.post(() -> {
            generacio++;
            if (tts != null) tts.stop();
            VeuNeural.calla();
            allibera();
            EscoltaPlugin.veuParla(false);
            call.resolve();
        });
    }

    /** Mapes ha posat el mòbil en mode «comunicació» per parlar pel Bluetooth com una trucada (no és una trucada de debò). */
    static volatile boolean modeNostre = false;

    /** Hi ha una trucada (sonant o en curs): de telèfon o d'una app (WhatsApp, Meet...), que no sigui la «trucada» de Mapes. */
    static boolean enTrucada(AudioManager am) {
        if (am == null) return false;
        int m = am.getMode();
        return m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_RINGTONE
                || (Build.VERSION.SDK_INT >= 30 && m == AudioManager.MODE_CALL_SCREENING)
                || (m == AudioManager.MODE_IN_COMMUNICATION && !modeNostre);
    }

    /** avisa({ text, sortida, xiulets, vibra, volumMax }) */
    @PluginMethod
    public void avisa(PluginCall call) {
        // Sense cap motor de veu al mòbil, la veu natural de Mapes ha de parlar igualment
        if (!ttsReady && !VeuNeural.instalada(getContext(), call.getString("neural", ""))) { call.reject("La veu encara no és a punt"); return; }
        final String text = call.getString("text", "");
        // Durant una trucada (de telèfon, WhatsApp...) Mapes no parla: no es fica a la trucada ni li pren l'àudio.
        // Els girs continuen a la pantalla.
        if (enTrucada(am)) { android.util.Log.i("XMVeu", "en trucada, no parlo"); call.resolve(); return; }
        final String idiomaApp = call.getString("idioma", "ca");
        final String veuApp = call.getString("veu", "");
        // Mapes: veu natural sense connexió (Piper) si n'hi ha una de baixada per a aquest idioma
        final String neural = call.getString("neural", "");
        String sortida = call.getString("sortida", "auto");
        final int xiulets = Math.max(0, Math.min(4, call.getInt("xiulets", 0)));
        final boolean vibra = Boolean.TRUE.equals(call.getBoolean("vibra", false));
        // Mapes: velocitat de la veu dels ajustos (0.7 - 1.4; 1 = normal)
        final float ritme = Math.max(0.5f, Math.min(2f, call.getFloat("ritme", 1f)));
        // Per defecte, volum al màxim mentre avisa: pel Bluetooth com a trucada sona al volum de
        // trucada del mòbil, que sol estar baix (i és independent del de la música).
        final boolean volumMax = !Boolean.FALSE.equals(call.getBoolean("volumMax", true));

        // Automàtic: si el mòbil fa sonar música pel Bluetooth del cotxe, la veu va com la música i la música s'abaixa
        // (no es talla ni cal obrir la «trucada», que tarda). Si no sona res del mòbil (ràdio del cotxe), com una trucada.
        if ("auto".equals(sortida)) sortida = triaAuto();
        // «Com una trucada» no val amb Android Auto ni amb música del mòbil sonant: talla la música, el cotxe mostra la pantalla
        // de trucada i la veu arriba ~2 s tard (prova del 17/12/2026). Que el cotxe tingui Bluetooth de música (A2DP) no compta:
        // gairebé tots en tenen, i amb la ràdio del cotxe posada la trucada és l'única manera de fer-la callar (0.9.2).
        // Sense cap Bluetooth de veu, sonaria per l'auricular del mòbil (gairebé no se sent): llavors, l'altaveu.
        if ("trucada".equals(sortida)) {
            if (modeCotxe() || am.isMusicActive() || hiHaSortidaExterna()) sortida = "multimedia";
            else if (!hiHaBluetoothVeu()) sortida = "altaveu";
        }
        final String ruta = sortida;
        android.util.Log.i("XMVeu", "avís (" + ruta + "): " + (text.length() > 28 ? text.substring(0, 28) + "…" : text));   // per poder revisar després què ha dit i quan

        main.post(() -> {
            // Un avís nou talla l'anterior.
            tts.stop();
            VeuNeural.calla();
            allibera();
            triaIdioma(idiomaApp, veuApp);
            final int gen = ++generacio;
            rutaActiva = ruta;
            EscoltaPlugin.veuParla(true);   // «Ei Xavi» no escolta la veu de l'app
            tts.setSpeechRate(ritme);
            if (vibra) vibra(xiulets >= 3);
            demanaFocus(ruta);

            Runnable parla = () -> {
                if (gen != generacio) return;
                // Amb el Bluetooth com a trucada, el volum es puja quan l'enllaç ja és obert
                // (llavors el volum de trucada és el del cotxe).
                if (volumMax && !"multimedia".equals(ruta)) pujaVolum(ruta);   // amb la música, no: s'apujaria també la música
                int espera = fesXiulets(ruta, xiulets);
                main.postDelayed(() -> { if (gen == generacio) parla(text, ruta, gen, neural, ritme); }, espera);
            };
            if ("trucada".equals(ruta)) obreSco(gen, parla);
            else parla.run();

            JSObject r = new JSObject();
            r.put("id", "avis-" + gen);
            r.put("sortida", ruta);
            r.put("idioma", idioma);
            call.resolve(r);
        });
    }

    // ---------------------------------------------------------------- àudio

    private AudioAttributes atributs(String ruta) {
        int usage;
        switch (ruta) {
            case "trucada": usage = AudioAttributes.USAGE_VOICE_COMMUNICATION; break;
            case "altaveu": usage = AudioAttributes.USAGE_ALARM; break;
            default: usage = AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE;
        }
        return new AudioAttributes.Builder()
                .setUsage(usage)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();
    }

    private int stream(String ruta) {
        switch (ruta) {
            case "trucada": return AudioManager.STREAM_VOICE_CALL;
            case "altaveu": return AudioManager.STREAM_ALARM;
            default: return AudioManager.STREAM_MUSIC;
        }
    }

    private void parla(String text, String ruta, int gen, String neural, float ritme) {
        if (!neural.isEmpty() && !text.isEmpty() && VeuNeural.instalada(getContext(), neural)) {
            VeuNeural.parla(getContext(), neural, text, ritme, atributs(ruta), (ok) -> main.post(() -> {
                if (gen != generacio) return;
                if (ok) finalitza("avis-" + gen); else parla(text, ruta, gen, "", ritme);   // si falla, la veu del mòbil
            }));
            return;
        }
        tts.setAudioAttributes(atributs(ruta));
        Bundle p = new Bundle();
        p.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, stream(ruta)); // per a motors antics
        p.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1f);
        int res = tts.speak(text, TextToSpeech.QUEUE_FLUSH, p, "avis-" + gen);
        if (res != TextToSpeech.SUCCESS) finalitza("avis-" + gen);
    }

    /** Fa sonar els xiulets pel mateix camí que la veu. Retorna quant cal esperar abans de parlar. */
    private int fesXiulets(String ruta, int n) {
        if (n <= 0) return 0;
        try {
            final ToneGenerator tg = new ToneGenerator(stream(ruta), ToneGenerator.MAX_VOLUME);
            for (int i = 0; i < n; i++) {
                main.postDelayed(() -> tg.startTone(ToneGenerator.TONE_PROP_BEEP, 160), i * 260L);
            }
            main.postDelayed(tg::release, n * 260L + 400);
        } catch (RuntimeException e) {
            return 0; // si el ToneGenerator falla, parlem igualment
        }
        return n * 260 + 200;
    }

    private void demanaFocus(String ruta) {
        if (Build.VERSION.SDK_INT >= 26) {
            AudioFocusRequest req = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(atributs(ruta))
                    .setOnAudioFocusChangeListener(focusListener)
                    .build();
            am.requestAudioFocus(req);
            focusRequest = req;
        } else {
            am.requestAudioFocus(focusListener, stream(ruta), AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
        }
    }

    private void deixaFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
            if (focusRequest != null) am.abandonAudioFocusRequest((AudioFocusRequest) focusRequest);
            focusRequest = null;
        } else {
            am.abandonAudioFocus(focusListener);
        }
    }

    // ---------------------------------------------------------------- Bluetooth com a trucada

    /**
     * Sortida automàtica. Abans, si no hi havia àudio Bluetooth «de música» (A2DP), anava com una trucada: amb Android Auto
     * per cable no hi ha A2DP (la música va pel cable), i cada avís obria una trucada: la pantalla del cotxe mostrava la
     * trucada i la música es parava. Ara:
     *  - si el mòbil fa sonar alguna cosa (música, ràdio per internet, podcast) o està en mode cotxe (Android Auto):
     *    la veu va pel mateix camí que la música, que només s'abaixa mentre parla (com Google Maps);
     *  - si no sona res i hi ha Bluetooth de música: també com la música (el cotxe l'agafa per la font Bluetooth);
     *  - només si el cotxe té Bluetooth de trucades i res més: com una trucada (si no, no se sentiria);
     *  - sense res connectat: l'altaveu del mòbil.
     */
    private String triaAuto() {
        boolean musica = am.isMusicActive(), cotxe = modeCotxe(), a2dp = hiHaA2dp(), veu = hiHaBluetoothVeu();
        String r = musica || cotxe || a2dp || hiHaSortidaExterna() ? "multimedia" : veu ? "trucada" : "altaveu";
        android.util.Log.i("XMVeu", "sortida " + r + " (música=" + musica + ", cotxe=" + cotxe + ", a2dp=" + a2dp + ", bt veu=" + veu + ")");
        return r;
    }

    /** Android Auto (i altres pantalles de cotxe) posen el mòbil en mode cotxe. */
    private boolean modeCotxe() {
        if (androidAuto) return true;
        try {
            android.app.UiModeManager um = (android.app.UiModeManager) getContext().getSystemService(Context.UI_MODE_SERVICE);
            return um != null && um.getCurrentModeType() == android.content.res.Configuration.UI_MODE_TYPE_CAR;
        } catch (RuntimeException e) { return false; }
    }

    /** Sortides de so que no són el mòbil ni una trucada: USB (Android Auto per cable, adaptadors), auriculars, Bluetooth LE. */
    private boolean hiHaSortidaExterna() {
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int t = d.getType();
            if (t == AudioDeviceInfo.TYPE_USB_ACCESSORY || t == AudioDeviceInfo.TYPE_USB_DEVICE || t == AudioDeviceInfo.TYPE_USB_HEADSET
                    || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == AudioDeviceInfo.TYPE_WIRED_HEADSET || t == AudioDeviceInfo.TYPE_BUS
                    || (Build.VERSION.SDK_INT >= 31 && (t == AudioDeviceInfo.TYPE_BLE_HEADSET || t == AudioDeviceInfo.TYPE_BLE_SPEAKER))) return true;
        }
        return false;
    }

    private boolean hiHaA2dp() {
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) return true;
        return false;
    }

    private boolean hiHaBluetoothVeu() {
        if (Build.VERSION.SDK_INT >= 31) {
            for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) return true;
            }
            return false;
        }
        if (!am.isBluetoothScoAvailableOffCall()) return false;
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
            int t = d.getType();
            if (t == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) return true;
        }
        return false;
    }

    /** Obre l'enllaç de veu Bluetooth (com una trucada) i crida `despres` quan és a punt o en esgotar el temps. */
    private void obreSco(int gen, Runnable despres) {
        final boolean[] fet = { false };
        final Runnable unCop = () -> {
            if (fet[0] || gen != generacio) return;
            fet[0] = true;
            despres.run();
        };
        try {
            if (enTrucada(am)) { unCop.run(); return; }
            modeNostre = true;
            am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            if (Build.VERSION.SDK_INT >= 31) {
                AudioDeviceInfo sco = null;
                for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                    if (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) { sco = d; break; }
                }
                if (sco == null || !am.setCommunicationDevice(sco)) { unCop.run(); return; }
                // Esperem que l'enllaç estigui obert (sol trigar 0,5–2 s).
                final long inici = System.currentTimeMillis();
                Runnable comprova = new Runnable() {
                    @Override public void run() {
                        if (fet[0] || gen != generacio) return;
                        AudioDeviceInfo actual = am.getCommunicationDevice();
                        boolean llest = actual != null && actual.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO;
                        if (llest) main.postDelayed(unCop, 600);   // marge perquè el cotxe obri l'àudio
                        else if (System.currentTimeMillis() - inici > SCO_TIMEOUT_MS) unCop.run();
                        else main.postDelayed(this, 200);
                    }
                };
                main.postDelayed(comprova, 200);
            } else {
                scoReceiver = new BroadcastReceiver() {
                    @Override public void onReceive(Context c, Intent i) {
                        int st = i.getIntExtra(AudioManager.EXTRA_SCO_AUDIO_STATE, -1);
                        if (st == AudioManager.SCO_AUDIO_STATE_CONNECTED) main.postDelayed(unCop, 600);
                    }
                };
                getContext().registerReceiver(scoReceiver, new IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED));
                am.startBluetoothSco();
                am.setBluetoothScoOn(true);
                main.postDelayed(unCop, SCO_TIMEOUT_MS);
            }
        } catch (RuntimeException e) {
            unCop.run();
        }
    }

    private void tancaSco() {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                am.clearCommunicationDevice();
            } else {
                if (scoReceiver != null) {
                    try { getContext().unregisterReceiver(scoReceiver); } catch (IllegalArgumentException ignored) { }
                    scoReceiver = null;
                }
                am.setBluetoothScoOn(false);
                am.stopBluetoothSco();
            }
            if (modeNostre) am.setMode(AudioManager.MODE_NORMAL);
            modeNostre = false;
        } catch (RuntimeException ignored) { }
    }

    // ---------------------------------------------------------------- final

    private void finalitza(String id) {
        // Petit marge perquè no es talli l'última síl·laba en tancar l'enllaç Bluetooth.
        main.postDelayed(() -> {
            if (id != null && !id.equals("avis-" + generacio)) return;
            allibera();
            EscoltaPlugin.veuParla(false);
            // Mapes: la web sap quan ha acabat de parlar (per escoltar la resposta just després)
            JSObject r = new JSObject();
            r.put("id", id);
            notifyListeners("acabat", r);
        }, 500);
    }

    private void allibera() {
        if (rutaActiva == null) return;
        // Primer el volum (amb l'enllaç Bluetooth encara obert, perquè torni al cotxe com era).
        restauraVolum();
        if ("trucada".equals(rutaActiva)) tancaSco();
        deixaFocus();
        rutaActiva = null;
    }

    /** Puja al màxim el volum del canal de l'avís i en recorda el valor per tornar-l'hi en acabar. */
    private void pujaVolum(String ruta) {
        try {
            int s = stream(ruta);
            int max = am.getStreamMaxVolume(s);
            int ara = am.getStreamVolume(s);
            if (volStream < 0) { volStream = s; volAnterior = ara; }   // només el primer cop (no sobreescriure l'original)
            if (ara < max) am.setStreamVolume(s, max, 0);
        } catch (RuntimeException ignored) { /* «No molestar» o fabricant que no ho permet: es queda com estava */ }
    }

    private void restauraVolum() {
        if (volStream < 0) return;
        try { am.setStreamVolume(volStream, volAnterior, 0); } catch (RuntimeException ignored) { }
        volStream = -1; volAnterior = -1;
    }

    private void vibra(boolean fort) {
        Vibrator v = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        long[] patro = fort ? new long[] { 0, 300, 120, 300, 120, 300 } : new long[] { 0, 250, 120, 250 };
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(patro, -1));
        else v.vibrate(patro, -1);
    }
}
