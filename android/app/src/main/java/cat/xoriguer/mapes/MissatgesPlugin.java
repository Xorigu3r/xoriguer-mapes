package cat.xoriguer.mapes;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.util.Log;

import androidx.activity.result.ActivityResult;
import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * WhatsApp a la ruta (MissatgesServei): esdeveniment «missatge», respon() i els àudios.
 * Els àudios: WhatsApp els baixa sempre sols a Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Voice Notes/<setmana>/.
 * Android no deixa llegir aquesta carpeta sense que l'usuari la triï un cop (triaCarpeta, selector de fitxers del sistema).
 */
@CapacitorPlugin(name = "Missatges")
public class MissatgesPlugin extends Plugin {
    private static final String TAG = "XMMissatges";
    private static MissatgesPlugin inst;
    private static final String PREFS = "xm_missatges";
    private static final String CARPETA_WA = "primary:Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Voice Notes";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService fil = Executors.newSingleThreadExecutor();
    private MediaPlayer mp;
    private PluginCall callAudio;
    private AudioFocusRequest focus;

    @Override
    public void load() { inst = this; }

    private SharedPreferences prefs() { return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    static void rep(String clau, String xat, String qui, boolean grup, String text, boolean audio, int durada, long t, boolean potRespondre) {
        MissatgesPlugin p = inst;
        if (p == null) return;
        JSObject o = new JSObject();
        o.put("id", clau); o.put("xat", xat); o.put("qui", qui); o.put("grup", grup); o.put("text", text);
        o.put("audio", audio); o.put("durada", durada); o.put("t", t); o.put("potRespondre", potRespondre);
        p.main.post(() -> p.notifyListeners("missatge", o));
    }

    /** estat(): { acces (permís de notificacions), carpeta (la dels àudios triada) } */
    @PluginMethod
    public void estat(PluginCall call) {
        JSObject r = new JSObject();
        boolean hiEs;
        try { getContext().getPackageManager().getServiceInfo(new ComponentName(getContext(), MissatgesServei.class), 0); hiEs = true; }
        catch (Exception e) { hiEs = false; }
        r.put("disponible", hiEs);   // el servei només hi és si l'APK el declara (vegeu el manifest)
        r.put("acces", NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName()));
        r.put("carpeta", prefs().getString("carpeta", null) != null);
        call.resolve(r);
    }

    /** activa({ actiu }): llegeix els missatges que arribin a partir d'ara (només mentre es navega). */
    @PluginMethod
    public void activa(PluginCall call) {
        MissatgesServei.activa(Boolean.TRUE.equals(call.getBoolean("actiu", false)));
        call.resolve();
    }

    /** La pantalla d'Android on es dona l'accés a les notificacions. */
    @PluginMethod
    public void obreAcces(PluginCall call) {
        Context c = getContext();
        Intent i;
        if (Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            i.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(c, MissatgesServei.class).flattenToString());
        } else i = new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS");
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { c.startActivity(i); }
        catch (Exception e) {
            try { c.startActivity(new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {}
        }
        call.resolve();
    }

    /** respon({ id, text }): envia la resposta al xat. */
    @PluginMethod
    public void respon(PluginCall call) {
        String id = call.getString("id", ""), text = call.getString("text", "");
        if (text.trim().isEmpty()) { call.reject("buit"); return; }
        if (MissatgesServei.respon(getContext(), id, text)) call.resolve(); else call.reject("no-es-pot");
    }

    /** triaCarpeta(): el selector del sistema, ja obert a la carpeta de les notes de veu de WhatsApp. */
    @PluginMethod
    public void triaCarpeta(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        if (Build.VERSION.SDK_INT >= 26)
            i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", CARPETA_WA));
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "carpetaTriada");
    }

    @ActivityCallback
    private void carpetaTriada(PluginCall call, ActivityResult res) {
        if (call == null) return;
        Uri u = res.getData() != null ? res.getData().getData() : null;
        if (u == null) { call.reject("cancel·lat"); return; }
        try { getContext().getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); }
        catch (Exception e) { call.reject("permis"); return; }
        String doc = DocumentsContract.getTreeDocumentId(u);
        prefs().edit().putString("carpeta", u.toString()).apply();
        JSObject r = new JSObject();
        r.put("ok", doc != null && doc.contains("Voice Notes"));
        r.put("nom", doc);
        call.resolve(r);
    }

    /**
     * audio({ t, durada }): busca la nota de veu que ha arribat a l'hora `t` (la més nova de les dues últimes setmanes,
     * modificada després de t - 1 min) i la fa sonar. Si encara s'està baixant, l'espera fins a 12 s. Acaba quan s'ha escoltat.
     */
    @PluginMethod
    public void audio(PluginCall call) {
        String c = prefs().getString("carpeta", null);
        if (c == null) { call.reject("sense-carpeta"); return; }
        long t = call.getLong("t", System.currentTimeMillis());
        call.setKeepAlive(true);
        fil.execute(() -> {
            Uri f = null;
            for (int i = 0; i < 12 && f == null; i++) {
                f = busca(Uri.parse(c), t);
                if (f == null) try { Thread.sleep(1000); } catch (InterruptedException ignored) {}
            }
            final Uri fi = f;
            main.post(() -> { if (fi == null) { call.setKeepAlive(false); call.reject("no-trobat"); } else sona(call, fi); });
        });
    }

    @PluginMethod
    public void paraAudio(PluginCall call) {
        main.post(() -> { acabaAudio(); call.resolve(); });
    }

    private Uri busca(Uri arbre, long t) {
        try {
            String arrel = DocumentsContract.getTreeDocumentId(arbre);
            // Les setmanes («202651»…): les dues més noves
            String[] setmanes = new String[2];
            try (Cursor k = getContext().getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(arbre, arrel),
                    new String[]{ DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE }, null, null, null)) {
                String a = null, b = null;
                while (k != null && k.moveToNext()) {
                    if (!DocumentsContract.Document.MIME_TYPE_DIR.equals(k.getString(2))) continue;
                    String nom = k.getString(1), id = k.getString(0);
                    if (a == null || nom.compareTo(nomDe(a)) > 0) { b = a; a = id; }
                    else if (b == null || nom.compareTo(nomDe(b)) > 0) b = id;
                }
                setmanes[0] = a; setmanes[1] = b;
            }
            Uri millor = null; long mT = 0;
            for (String s : setmanes) {
                if (s == null) continue;
                try (Cursor k = getContext().getContentResolver().query(DocumentsContract.buildChildDocumentsUriUsingTree(arbre, s),
                        new String[]{ DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_LAST_MODIFIED }, null, null, null)) {
                    while (k != null && k.moveToNext()) {
                        String nom = k.getString(1);
                        long lm = k.getLong(2);
                        if (nom == null || !nom.endsWith(".opus") || lm < t - 60000 || lm <= mT) continue;
                        mT = lm; millor = DocumentsContract.buildDocumentUriUsingTree(arbre, k.getString(0));
                    }
                }
            }
            return millor;
        } catch (Exception e) { Log.e(TAG, "busca", e); return null; }
    }

    private static String nomDe(String docId) { int i = docId.lastIndexOf('/'); return i >= 0 ? docId.substring(i + 1) : docId; }

    private void sona(PluginCall call, Uri f) {
        acabaAudio();
        callAudio = call;
        AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        if (Build.VERSION.SDK_INT >= 26) {
            focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(aa).build();
            am.requestAudioFocus(focus);
        }
        try {
            mp = new MediaPlayer();
            mp.setAudioAttributes(aa);
            mp.setDataSource(getContext(), f);
            mp.setOnCompletionListener((m) -> fiAudio(null));
            mp.setOnErrorListener((m, w, e) -> { fiAudio("error"); return true; });
            mp.prepare();
            mp.start();
            EscoltaPlugin.veuParla(true);   // la nota de veu no ha de despertar «Ei Xavi»
        } catch (Exception e) { Log.e(TAG, "sona", e); fiAudio("error"); }
    }

    private void fiAudio(String error) {
        PluginCall c = callAudio;
        callAudio = null;
        acabaAudio();
        if (c == null) return;
        c.setKeepAlive(false);
        if (error == null) c.resolve(); else c.reject(error);
    }

    private void acabaAudio() {
        if (mp != null) EscoltaPlugin.veuParla(false);
        if (mp != null) { try { mp.stop(); } catch (Exception ignored) {} try { mp.release(); } catch (Exception ignored) {} mp = null; }
        if (focus != null && Build.VERSION.SDK_INT >= 26) {
            ((AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE)).abandonAudioFocusRequest(focus);
            focus = null;
        }
        if (callAudio != null) { PluginCall c = callAudio; callAudio = null; c.setKeepAlive(false); c.reject("aturat"); }
    }
}
