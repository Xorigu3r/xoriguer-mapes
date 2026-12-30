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
            if (t != null && t.trim().startsWith("xm")) return null;   // «xmcasa:» i companyia són ordres de dins de l'app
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

    /**
     * musica({ fes: 'play' | 'pausa' | 'seguent' }) → { sona }: «Ei Xavi, posa / treu la música». Envia la tecla multimèdia,
     * com els botons del volant: la rep l'app de música que s'ha fet servir l'última vegada (Spotify, YouTube Music…).
     */
    /** volum({ fes: 'puja' | 'baixa' }) → { nivell, max }: «Ei Xavi, puja el volum». El de la música (i de la veu de Mapes). */
    @PluginMethod
    public void volum(PluginCall call) {
        android.media.AudioManager am = (android.media.AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        int dir = "baixa".equals(call.getString("fes")) ? android.media.AudioManager.ADJUST_LOWER : android.media.AudioManager.ADJUST_RAISE;
        int max = am.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC);
        for (int i = 0; i < Math.max(1, max / 8); i++) am.adjustStreamVolume(android.media.AudioManager.STREAM_MUSIC, dir, 0);
        JSObject r = new JSObject();
        r.put("nivell", am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC));
        r.put("max", max);
        call.resolve(r);
    }

    @PluginMethod
    public void musica(PluginCall call) {
        String fes = call.getString("fes", "play");
        android.media.AudioManager am = (android.media.AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        int k = "pausa".equals(fes) ? android.view.KeyEvent.KEYCODE_MEDIA_PAUSE
                : "seguent".equals(fes) ? android.view.KeyEvent.KEYCODE_MEDIA_NEXT : android.view.KeyEvent.KEYCODE_MEDIA_PLAY;
        am.dispatchMediaKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_DOWN, k));
        am.dispatchMediaKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_UP, k));
        // Al cap d'una estona, si sona alguna cosa (per dir «no hi ha cap app de música» si no ha funcionat)
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            JSObject r = new JSObject();
            r.put("sona", am.isMusicActive());
            call.resolve(r);
        }, 1500);
    }

    /** Nom «net» per comparar: minúscules, sense accents ni signes. */
    private static String netNom(String t) {
        String n = java.text.Normalizer.normalize(t == null ? "" : t.toLowerCase(java.util.Locale.ROOT), java.text.Normalizer.Form.NFD);
        return n.replaceAll("\\p{M}", "").replaceAll("[^a-z0-9 ]", " ").replaceAll("\\s+", " ").trim();
    }
    private static int distancia(String a, String b) {
        int[] d = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) d[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            int prev = d[0]; d[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int t = d[j];
                d[j] = Math.min(Math.min(d[j] + 1, d[j - 1] + 1), prev + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1));
                prev = t;
            }
        }
        return d[b.length()];
    }
    /** Com s'assembla el que s'ha dit al nom d'un contacte (0 = gens). */
    private static int puntua(String q, String nom) {
        if (nom.isEmpty()) return 0;
        if (nom.equals(q)) return 100;
        if (nom.startsWith(q + " ")) return 85;
        String[] qs = q.split(" "), ns = nom.split(" ");
        int encerts = 0;
        for (String w : qs) {
            for (String x : ns) {
                if (x.equals(w) || (w.length() >= 5 && distancia(w, x) <= 1)) { encerts++; break; }
            }
        }
        if (encerts == qs.length) return 70 + Math.min(10, encerts);
        if (nom.contains(q)) return 50;
        if (q.length() >= 5 && distancia(q, nom) <= 2) return 45;
        return encerts > 0 ? 20 * encerts : 0;
    }

    /**
     * truca({ nom }) → { fet, nom } | { permis: false } | { dubte: [noms] } | { cap: true }:
     * «Ei Xavi, truca a la Maria». Busca el contacte que més s'assembla i hi truca (pel Bluetooth del cotxe, si hi és).
     */
    @PluginMethod
    public void truca(PluginCall call) {
        Context c = getContext();
        boolean contactes = c.checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
        boolean trucar = c.checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED;
        if (!contactes || !trucar) {
            if (getActivity() != null) getActivity().requestPermissions(new String[]{Manifest.permission.READ_CONTACTS, Manifest.permission.CALL_PHONE}, 7315);
            JSObject r = new JSObject(); r.put("permis", false); call.resolve(r); return;
        }
        // Amb el número (després del «sí»): truca directament
        String num = call.getString("num");
        if (num != null && !num.isEmpty()) {
            android.util.Log.i("XMSistema", "truca");
            try {
                android.telecom.TelecomManager tm = (android.telecom.TelecomManager) c.getSystemService(Context.TELECOM_SERVICE);
                tm.placeCall(Uri.fromParts("tel", num, null), new android.os.Bundle());
            } catch (Exception e) { call.reject(String.valueOf(e)); return; }
            JSObject r = new JSObject(); r.put("fet", true); call.resolve(r); return;
        }
        boolean nomes = call.getBoolean("nomes", false);
        String q = netNom(call.getString("nom", ""));
        java.util.Map<String, Integer> punts = new java.util.HashMap<>();
        java.util.Map<String, String> tel = new java.util.HashMap<>(), nomReal = new java.util.HashMap<>();
        try (android.database.Cursor cu = c.getContentResolver().query(android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                new String[]{android.provider.ContactsContract.CommonDataKinds.Phone.CONTACT_ID, android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                        android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER, android.provider.ContactsContract.CommonDataKinds.Phone.IS_SUPER_PRIMARY},
                null, null, null)) {
            while (cu != null && cu.moveToNext()) {
                String id = cu.getString(0), nom = cu.getString(1), tl = cu.getString(2);
                if (tl == null || tl.trim().isEmpty()) continue;
                int p = puntua(q, netNom(nom));
                if (p <= 0) continue;
                if (!punts.containsKey(id) || cu.getInt(3) > 0) { tel.put(id, tl); nomReal.put(id, nom); }
                punts.put(id, Math.max(p, punts.containsKey(id) ? punts.get(id) : 0));
            }
        } catch (Exception e) {
            call.reject(String.valueOf(e)); return;
        }
        int millor = 0;
        for (int v : punts.values()) millor = Math.max(millor, v);
        JSObject r = new JSObject();
        if (millor < 45) { r.put("cap", true); call.resolve(r); return; }
        java.util.List<String> iguals = new java.util.ArrayList<>();
        for (java.util.Map.Entry<String, Integer> e : punts.entrySet()) if (e.getValue() == millor) iguals.add(e.getKey());
        if (iguals.size() > 1 && millor < 100) {
            com.getcapacitor.JSArray noms = new com.getcapacitor.JSArray();
            for (int i = 0; i < Math.min(3, iguals.size()); i++) noms.put(nomReal.get(iguals.get(i)));
            r.put("dubte", noms); call.resolve(r); return;
        }
        String id = iguals.get(0);
        if (nomes) { r.put("nom", nomReal.get(id)); r.put("num", tel.get(id)); call.resolve(r); return; }
        android.util.Log.i("XMSistema", "truca (" + millor + ")");
        try {
            android.telecom.TelecomManager tm = (android.telecom.TelecomManager) c.getSystemService(Context.TELECOM_SERVICE);
            tm.placeCall(Uri.fromParts("tel", tel.get(id), null), new android.os.Bundle());
        } catch (Exception e) {
            call.reject(String.valueOf(e)); return;
        }
        r.put("fet", true); r.put("nom", nomReal.get(id)); call.resolve(r);
    }

    /** alCotxe(): { cotxe } si el mòbil és al cotxe (Android Auto o el Bluetooth del cotxe connectat). Per a «Ei Xavi» sense ruta. */
    @PluginMethod
    public void alCotxe(PluginCall call) {
        Context c = getContext();
        boolean aa = false;
        try {
            android.app.UiModeManager um = (android.app.UiModeManager) c.getSystemService(Context.UI_MODE_SERVICE);
            aa = um != null && um.getCurrentModeType() == android.content.res.Configuration.UI_MODE_TYPE_CAR;
        } catch (RuntimeException ignored) { }
        JSObject r = new JSObject();
        r.put("cotxe", aa || Aparcat.prefs(c).getBoolean("btCotxe", false));
        r.put("aa", aa);
        call.resolve(r);
    }

    /** sms({ num, text }): envia un SMS (després del «sí» de la persona). Sense el permís, el demana i torna { permis: false }. */
    @PluginMethod
    public void sms(PluginCall call) {
        Context c = getContext();
        if (c.getResources().getBoolean(R.bool.de_play)) {   // sense permís d'SMS: s'obre l'app de missatges amb el text posat
            JSObject r = new JSObject(); r.put("permis", true);
            String n = call.getString("num"), t = call.getString("text", "");
            if (n != null && !n.isEmpty() && !t.isEmpty()) {
                try { c.startActivity(new Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", n, null)).putExtra("sms_body", t).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
                catch (Exception e) { call.reject("sense app de missatges"); return; }
                r.put("obert", true);
            }
            call.resolve(r); return;
        }
        if (c.checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
            if (getActivity() != null) getActivity().requestPermissions(new String[]{Manifest.permission.SEND_SMS}, 7316);
            JSObject r = new JSObject(); r.put("permis", false); call.resolve(r); return;
        }
        String num = call.getString("num"), text = call.getString("text", "");
        if (num == null || num.isEmpty() || text.isEmpty()) { JSObject r = new JSObject(); r.put("permis", true); call.resolve(r); return; }   // només mirar el permís
        try {
            android.telephony.SmsManager sm = Build.VERSION.SDK_INT >= 31 ? c.getSystemService(android.telephony.SmsManager.class) : android.telephony.SmsManager.getDefault();
            sm.sendMultipartTextMessage(num, null, sm.divideMessage(text), null, null);
            android.util.Log.i("XMSistema", "SMS enviat (" + text.length() + " lletres)");
        } catch (Exception e) { call.reject(String.valueOf(e)); return; }
        JSObject r = new JSObject(); r.put("fet", true); call.resolve(r);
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

    /** desaFitxer({ nom, text }) → { desat }: la persona tria on es desa (Baixades, Drive...) amb la pantalla d'Android. */
    @PluginMethod
    public void desaFitxer(PluginCall call) {
        if (call.getString("text") == null) { call.reject("buit"); return; }
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, call.getString("nom", "Mapes-copia.json"));
        try { startActivityForResult(call, i, "fitxerDesat"); }
        catch (Exception e) { call.reject("sense gestor de fitxers"); }
    }

    @ActivityCallback
    private void fitxerDesat(PluginCall call, ActivityResult res) {
        if (call == null) return;
        JSObject r = new JSObject();
        Uri u = res.getResultCode() == Activity.RESULT_OK && res.getData() != null ? res.getData().getData() : null;
        if (u == null) { r.put("desat", false); call.resolve(r); return; }
        try (java.io.OutputStream o = getContext().getContentResolver().openOutputStream(u, "wt")) {
            o.write(call.getString("text", "").getBytes(java.nio.charset.StandardCharsets.UTF_8));
        } catch (Exception e) { call.reject("no s'ha pogut escriure"); return; }
        r.put("desat", true);
        call.resolve(r);
    }

    /** obreFitxer() → { text } (o res, si no se'n tria cap): el llegeix Android, no la pàgina. L'<input type=file> del WebView
     *  no podia llegir una còpia acabada de desar (27/12/2026, Xiaomi amb Android 12). Màxim 3 MB. */
    @PluginMethod
    public void obreFitxer(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        try { startActivityForResult(call, i, "fitxerObert"); }
        catch (Exception e) { call.reject("sense gestor de fitxers"); }
    }

    @ActivityCallback
    private void fitxerObert(PluginCall call, ActivityResult res) {
        if (call == null) return;
        JSObject r = new JSObject();
        Uri u = res.getResultCode() == Activity.RESULT_OK && res.getData() != null ? res.getData().getData() : null;
        if (u == null) { call.resolve(r); return; }
        try (java.io.InputStream in = getContext().getContentResolver().openInputStream(u)) {
            java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
            byte[] b = new byte[16384];
            for (int n; (n = in.read(b)) > 0; ) {
                o.write(b, 0, n);
                if (o.size() > 3000000) { r.put("text", ""); call.resolve(r); return; }
            }
            r.put("text", new String(o.toByteArray(), java.nio.charset.StandardCharsets.UTF_8));
            call.resolve(r);
        } catch (Exception e) {
            android.util.Log.w("XMSistema", "obreFitxer: " + e.getClass().getSimpleName());
            call.reject("no s'ha pogut llegir");
        }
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
