package cat.xoriguer.mapes;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.speech.RecognizerIntent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;

/**
 * Coses del sistema per a Mapes:
 *  - ubicacions que arriben d'altres apps (geo:, enllaços de mapes, text compartit): pendent() i l'esdeveniment «obre»;
 *  - cerca per veu (el reconeixement de veu del mòbil): escolta();
 *  - avís a l'hora de sortir: recorda() (AlarmManager + notificació, AvisSortida).
 */
@CapacitorPlugin(name = "Sistema")
public class SistemaPlugin extends Plugin {
    private static String pendent = null;

    /** Text d'una ubicació d'un intent (VIEW amb geo:/https:, SEND amb text, o el de la notificació d'avís). */
    static String textDe(Intent i) {
        if (i == null) return null;
        String a = i.getAction();
        if (Intent.ACTION_SEND.equals(a)) {
            String t = i.getStringExtra(Intent.EXTRA_TEXT);
            String s = i.getStringExtra(Intent.EXTRA_SUBJECT);
            if (t == null) return s;
            return s != null && !t.contains(s) ? s + "\n" + t : t;
        }
        if (Intent.ACTION_VIEW.equals(a) && i.getData() != null) return i.getData().toString();
        return null;
    }

    @Override
    public void load() {
        Activity act = getActivity();
        if (act != null) {
            String t = textDe(act.getIntent());
            if (t != null) { pendent = t; act.setIntent(new Intent(Intent.ACTION_MAIN)); }
        }
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String t = textDe(intent);
        if (t == null) return;
        JSObject r = new JSObject();
        r.put("text", t);
        if (hasListeners("obre")) notifyListeners("obre", r); else pendent = t;
    }

    /** Surt de l'app: tanca l'activitat i la treu de les recents (la navegació ja s'ha aturat des de la web). */
    @PluginMethod
    public void surt(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> {
            getActivity().finishAndRemoveTask();
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> { if (!Cotxe.enMarxa) System.exit(0); }, 600);
        });
    }

    @PluginMethod
    public void pendent(PluginCall call) {
        JSObject r = new JSObject();
        r.put("text", pendent);
        pendent = null;
        call.resolve(r);
    }

    @PluginMethod
    public void escolta(PluginCall call) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        String idioma = call.getString("idioma", "ca-ES");
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, idioma);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, idioma);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        if (i.resolveActivity(getContext().getPackageManager()) == null) { call.reject("sense"); return; }
        startActivityForResult(call, i, "escoltat");
    }

    @ActivityCallback
    private void escoltat(PluginCall call, ActivityResult res) {
        if (call == null) return;
        JSObject r = new JSObject();
        String text = "";
        if (res.getResultCode() == Activity.RESULT_OK && res.getData() != null) {
            ArrayList<String> l = res.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (l != null && !l.isEmpty()) text = l.get(0);
        }
        r.put("text", text);
        call.resolve(r);
    }

    /* ------------------------------ On he aparcat (Aparcat.java) ------------------------------ */

    /** posicio({ lat, lon, acc, t }): la darrera posició bona de l'app, per quan el mòbil es desconnecti del cotxe. */
    @PluginMethod
    public void posicio(PluginCall call) {
        Aparcat.posicio(getContext(), call.getDouble("lat", 0.0), call.getDouble("lon", 0.0), call.getFloat("acc", 50f), call.getLong("t", System.currentTimeMillis()));
        call.resolve();
    }

    /** aparcat(): on s'ha desat el cotxe ({ lat, lon, acc, t, origen }) o res. */
    @PluginMethod
    public void aparcat(PluginCall call) {
        android.content.SharedPreferences p = Aparcat.prefs(getContext());
        JSObject r = new JSObject();
        long t = p.getLong("aT", 0);
        if (t > 0) {
            r.put("lat", Double.longBitsToDouble(p.getLong("aLat", 0)));
            r.put("lon", Double.longBitsToDouble(p.getLong("aLon", 0)));
            r.put("acc", p.getFloat("aAcc", 0));
            r.put("t", t);
            r.put("origen", p.getString("aOrigen", ""));
        }
        call.resolve(r);
    }

    /** oblidaAparcat(): ja s'ha trobat el cotxe (o s'ha desat a mà des de la web). */
    @PluginMethod
    public void oblidaAparcat(PluginCall call) {
        Aparcat.prefs(getContext()).edit().remove("aT").apply();
        ((android.app.NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE)).cancel(7312);
        call.resolve();
    }

    /** configAparcat({ actiu, titol, text }): si s'ha de recordar i els textos de la notificació; demana el permís de Bluetooth. */
    @PluginMethod
    public void configAparcat(PluginCall call) {
        Context c = getContext();
        boolean actiu = Boolean.TRUE.equals(call.getBoolean("actiu", true));
        Aparcat.prefs(c).edit().putBoolean("actiu", actiu).putString("tx_titol", call.getString("titol", null))
                .putString("tx_text", call.getString("text", null)).apply();
        JSObject r = new JSObject();
        boolean te = Build.VERSION.SDK_INT < 31 || c.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        if (actiu && !te && Boolean.TRUE.equals(call.getBoolean("demana", false)) && getActivity() != null) {
            getActivity().requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, 7313);
        }
        r.put("permis", te);
        call.resolve(r);
    }

    /** configCotxe({ obre, titol, text }): obrir Mapes en connectar el Bluetooth del cotxe. Torna { pot }: si Android la deixa obrir sola. */
    @PluginMethod
    public void configCotxe(PluginCall call) {
        Context c = getContext();
        Aparcat.prefs(c).edit().putBoolean("obre", Boolean.TRUE.equals(call.getBoolean("obre", false)))
                .putString("tx_cotxeTitol", call.getString("titol", null)).putString("tx_cotxeText", call.getString("text", null)).apply();
        JSObject r = new JSObject();
        r.put("pot", Build.VERSION.SDK_INT < 29 || android.provider.Settings.canDrawOverlays(c));
        r.put("xiaomi", "xiaomi".equalsIgnoreCase(Build.MANUFACTURER));
        boolean te = Build.VERSION.SDK_INT < 31 || c.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        if (!te && Boolean.TRUE.equals(call.getBoolean("obre", false)) && getActivity() != null)
            getActivity().requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT}, 7314);
        call.resolve(r);
    }

    /** permisObrir(): la pantalla on es dona «Mostra sobre altres apps» (i, als Xiaomi, «finestres emergents en segon pla»). */
    @PluginMethod
    public void permisObrir(PluginCall call) {
        Context c = getContext();
        Intent i;
        boolean pot = Build.VERSION.SDK_INT < 29 || android.provider.Settings.canDrawOverlays(c);
        if (!pot) i = new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + c.getPackageName()));
        else if ("xiaomi".equalsIgnoreCase(Build.MANUFACTURER)) {
            i = new Intent("miui.intent.action.APP_PERM_EDITOR");
            i.setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity");
            i.putExtra("extra_pkgname", c.getPackageName());
        } else i = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { c.startActivity(i); }
        catch (Exception e) {
            try { c.startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Exception ignored) {}
        }
        call.resolve();
    }

    /** recorda({ quan (ms), titol, text, uri }): notificació a l'hora de sortir; en tocar-la obre la ruta. */
    @PluginMethod
    public void recorda(PluginCall call) {
        Context c = getContext();
        long quan = call.getLong("quan", 0L);
        if (quan <= System.currentTimeMillis()) { call.reject("passat"); return; }
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                && getActivity() != null) {
            getActivity().requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7301);
        }
        Intent i = new Intent(c, AvisSortida.class);
        i.putExtra("titol", call.getString("titol", ""));
        i.putExtra("text", call.getString("text", ""));
        i.putExtra("uri", call.getString("uri", ""));
        PendingIntent pi = PendingIntent.getBroadcast(c, 7300, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        // Sense el permís d'alarmes exactes: setAndAllowWhileIdle (pot arribar uns minuts tard amb el mòbil adormit)
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quan, pi);
        else am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, quan, pi);
        call.resolve();
    }
}
