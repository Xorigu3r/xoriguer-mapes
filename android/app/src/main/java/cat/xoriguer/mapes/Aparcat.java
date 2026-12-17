package cat.xoriguer.mapes;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;

/**
 * «On he aparcat el cotxe»: quan el mòbil es desconnecta del Bluetooth del cotxe (o s'acaba Android Auto), desa on és.
 * La posició és la més nova entre la que l'app ha anat desant mentre navegava (posicio()) i la darrera del sistema.
 * Es considera cotxe un aparell de la classe «àudio de cotxe» o «mans lliures», o el que l'app ha vist fent Android Auto.
 */
public class Aparcat extends BroadcastReceiver {
    static final String PREFS = "xm_aparcat", CANAL = "aparcat";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** L'app desa la seva posició bona (cada 15 s mentre en té): és la que val si el sistema no en dona cap de nova. */
    static void posicio(Context c, double lat, double lon, float acc, long t) {
        prefs(c).edit().putLong("pLat", Double.doubleToRawLongBits(lat)).putLong("pLon", Double.doubleToRawLongBits(lon))
                .putFloat("pAcc", acc).putLong("pT", t).apply();
    }

    static boolean esCotxe(Context c, BluetoothDevice d) {
        if (d == null) return false;
        try {
            if (d.getAddress() != null && d.getAddress().equals(prefs(c).getString("cotxe", ""))) return true;
            BluetoothClass k = d.getBluetoothClass();
            if (k == null) return false;
            int dc = k.getDeviceClass();
            return dc == BluetoothClass.Device.AUDIO_VIDEO_CAR_AUDIO || dc == BluetoothClass.Device.AUDIO_VIDEO_HANDSFREE;
        } catch (SecurityException e) { return false; }
    }

    @Override
    public void onReceive(Context c, Intent in) {
        BluetoothDevice d = in.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
        if (!esCotxe(c, d)) return;
        SharedPreferences p = prefs(c);
        if (BluetoothDevice.ACTION_ACL_CONNECTED.equals(in.getAction())) p.edit().putBoolean("btCotxe", true).apply();
        if (BluetoothDevice.ACTION_ACL_DISCONNECTED.equals(in.getAction())) p.edit().putBoolean("btCotxe", false).apply();   // per a «Ei Xavi» sense ruta
        if (BluetoothDevice.ACTION_ACL_CONNECTED.equals(in.getAction())) {
            long ara = System.currentTimeMillis();
            boolean rebot = ara - p.getLong("connectat", 0) < 15 * 60000;   // el Bluetooth es torna a connectar sovint: un cop
            p.edit().putLong("connectat", ara).apply();
            if (p.getBoolean("obre", false) && !rebot) obreApp(c);
            return;
        }
        if (BluetoothDevice.ACTION_ACL_DISCONNECTED.equals(in.getAction()) && p.getBoolean("actiu", true)) desa(c, "bt", null);
    }

    static final String CANAL_COTXE = "cotxe";
    static final int NOTI_COTXE = 7321;

    /**
     * En pujar al cotxe: obre Mapes amb el trajecte de cada dia (la web el proposa en rebre «xmcotxe:»).
     * Android no deixa obrir apps des de segon pla: es pot si l'usuari ha donat «Mostra sobre altres apps»; si no
     * (o si el mòbil ho bloqueja igualment, com fa MIUI), queda una notificació que l'obre amb un toc.
     */
    static void obreApp(Context c) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("xmcotxe:"), c, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 7320, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            String titol = prefs(c).getString("tx_cotxeTitol", "Mapes"), text = prefs(c).getString("tx_cotxeText", "Toca per obrir el trajecte.");
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL_COTXE) == null) {
                NotificationChannel ch = new NotificationChannel(CANAL_COTXE, titol, NotificationManager.IMPORTANCE_HIGH);
                ch.setShowBadge(false);
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            }
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL_COTXE) : new Notification.Builder(c);
            b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(titol).setContentText(text).setAutoCancel(true)
                    .setContentIntent(pi).setCategory(Notification.CATEGORY_NAVIGATION).setTimeoutAfter(15 * 60000L);
            nm.notify(NOTI_COTXE, b.build());
        } catch (Exception ignored) {}
        if (Build.VERSION.SDK_INT < 29 || android.provider.Settings.canDrawOverlays(c)) {
            try { c.startActivity(i); } catch (Exception ignored) {}
        }
    }

    /** Desa on és el cotxe ara. «l» és una posició ja coneguda (Android Auto), o null per buscar-la. */
    @SuppressLint("MissingPermission")
    static void desa(Context c, String origen, Location l) {
        SharedPreferences p = prefs(c);
        long ara = System.currentTimeMillis();
        double lat = 0, lon = 0; float acc = 9999; long t = 0;
        if (l != null) { lat = l.getLatitude(); lon = l.getLongitude(); acc = l.getAccuracy(); t = l.getTime(); }
        // la de l'app
        long pt = p.getLong("pT", 0);
        if (pt > t) { lat = Double.longBitsToDouble(p.getLong("pLat", 0)); lon = Double.longBitsToDouble(p.getLong("pLon", 0)); acc = p.getFloat("pAcc", 9999); t = pt; }
        // la del sistema
        if (c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            try {
                LocationManager lm = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE);
                for (String pr : new String[]{"fused", LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
                    Location s = null;
                    try { s = lm.getLastKnownLocation(pr); } catch (Exception ignored) {}
                    if (s != null && s.getTime() > t + 5000 && s.getAccuracy() < 100) { lat = s.getLatitude(); lon = s.getLongitude(); acc = s.getAccuracy(); t = s.getTime(); }
                }
            } catch (Exception ignored) {}
        }
        if (t == 0 || ara - t > 20 * 60000) return;   // massa vella: no se sap on és
        p.edit().putLong("aLat", Double.doubleToRawLongBits(lat)).putLong("aLon", Double.doubleToRawLongBits(lon)).putFloat("aAcc", acc)
                .putLong("aT", ara).putString("aOrigen", origen).apply();
        avisa(c);
    }

    static void avisa(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        String titol = Textos.de(c, "titol"), text = Textos.de(c, "text");
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
            NotificationChannel ch = new NotificationChannel(CANAL, titol, NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent obre = new Intent(Intent.ACTION_VIEW, Uri.parse("xmaparcat:"), c, MainActivity.class);
        obre.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 7311, obre, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL) : new Notification.Builder(c);
        b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(titol).setContentText(text).setAutoCancel(true).setContentIntent(pi).setTimeoutAfter(12 * 3600000L);
        try { nm.notify(7312, b.build()); } catch (SecurityException ignored) {}
    }

    /** Textos de la notificació en l'idioma de l'app (els desa la web amb textos()). */
    static class Textos {
        static String de(Context c, String k) {
            String v = prefs(c).getString("tx_" + k, null);
            if (v != null) return v;
            return "titol".equals(k) ? "Cotxe aparcat" : "Toca per veure on l'has deixat.";
        }
    }
}
