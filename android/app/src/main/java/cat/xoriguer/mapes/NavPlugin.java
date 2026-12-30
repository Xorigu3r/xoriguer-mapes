package cat.xoriguer.mapes;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import android.util.Rational;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Collections;

/**
 * Navegació fora de l'app, com Google Maps:
 *  - el gir (fletxa, distància, carrer i arribada) a la notificació i a la pantalla de bloqueig;
 *  - la finestra flotant (imatge sobre imatge) quan se surt de Mapes amb una ruta en marxa;
 *  - l'accés directe «Porta'm a casa» en mantenir premuda la icona.
 */
@CapacitorPlugin(name = "Nav")
public class NavPlugin extends Plugin {
    // La notificació del GPS en segon pla (@capacitor-community/background-geolocation): es reescriu amb el gir,
    // així no surten dues notificacions. Si el servei la torna a posar, la propera actualització la recupera.
    static final int ID_GPS = 28351;
    static final String CANAL_GPS = "com.equimaps.capacitor_background_geolocation";

    static volatile boolean pip = false;   // la finestra flotant està permesa (hi ha una ruta en marxa)

    @PluginMethod
    public void gir(PluginCall call) {
        Context c = getContext();
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Intent obre = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 7, obre, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL_GPS) : new Notification.Builder(c);
        b.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(call.getString("titol", ""))
                .setContentText(call.getString("text", ""))
                .setSubText(call.getString("sub", null))
                .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
                .setCategory(Notification.CATEGORY_NAVIGATION)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(pi);
        Bitmap bm = png(call.getString("icona"));
        if (bm != null) b.setLargeIcon(bm);
        try { nm.notify(ID_GPS, b.build()); } catch (Exception e) { android.util.Log.w("XMNav", "gir: " + e); }
        call.resolve();
    }

    /** Treu la notificació del gir (en acabar; sobretot a la simulació, que no té el servei del GPS). */
    @PluginMethod
    public void tanca(PluginCall call) {
        try { ((NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE)).cancel(ID_GPS); } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void pip(PluginCall call) {
        pip = Boolean.TRUE.equals(call.getBoolean("actiu", false));
        Activity a = getActivity();
        if (a != null && Build.VERSION.SDK_INT >= 26) a.runOnUiThread(() -> {
            try { a.setPictureInPictureParams(params(pip)); } catch (Exception e) { android.util.Log.w("XMNav", "pip: " + e); }
        });
        call.resolve();
    }

    /** Accés directe «Porta'm a casa» (mantenir premuda la icona de Mapes). Sense casa desada, el treu. */
    @PluginMethod
    public void accesCasa(PluginCall call) {
        if (Build.VERSION.SDK_INT < 25) { call.resolve(); return; }
        ShortcutManager sm = getContext().getSystemService(ShortcutManager.class);
        Double lat = call.getDouble("lat"), lon = call.getDouble("lon");
        try {
            if (lat == null || lon == null) { sm.removeDynamicShortcuts(Collections.singletonList("casa")); call.resolve(); return; }
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("xmcasa:" + lat + "," + lon), getContext(), MainActivity.class);
            ShortcutInfo s = new ShortcutInfo.Builder(getContext(), "casa")
                    .setShortLabel(call.getString("curt", "Casa"))
                    .setLongLabel(call.getString("llarg", "Porta'm a casa"))
                    .setIcon(Icon.createWithResource(getContext(), R.drawable.drecera_casa))
                    .setIntent(i).build();
            sm.setDynamicShortcuts(Collections.singletonList(s));
        } catch (Exception e) { android.util.Log.w("XMNav", "accés: " + e); }
        call.resolve();
    }

    static PictureInPictureParams params(boolean auto) {
        PictureInPictureParams.Builder p = new PictureInPictureParams.Builder().setAspectRatio(new Rational(3, 4));
        if (Build.VERSION.SDK_INT >= 31) p.setAutoEnterEnabled(auto).setSeamlessResizeEnabled(false);
        return p.build();
    }

    /** Avisa la web que entra o surt de la finestra flotant (amaga tot menys el gir). */
    static void avisaWeb(com.getcapacitor.Bridge br, boolean dins) {
        if (br == null || br.getWebView() == null) return;
        br.getWebView().post(() -> br.getWebView().evaluateJavascript("window.XM_pip && window.XM_pip(" + dins + ")", null));
    }

    private static Bitmap png(String dataUrl) {
        if (dataUrl == null || !dataUrl.startsWith("data:image/png;base64,")) return null;
        try { byte[] b = Base64.decode(dataUrl.substring(22), Base64.DEFAULT); return BitmapFactory.decodeByteArray(b, 0, b.length); }
        catch (Exception e) { return null; }
    }
}
