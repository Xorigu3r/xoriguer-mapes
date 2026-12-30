package cat.xoriguer.mapes;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.util.Locale;

/**
 * Android Auto: mentre Mapes és a la pantalla del cotxe, aquest servei en primer pla (tipus ubicació) fa que el procés
 * sigui «a la vista». Sense ell, MIUI el tractava com una app en segon pla i el tancava per memòria al cap d'uns minuts
 * (el mapa desapareixia del cotxe). L'engega i l'atura Cotxe.java.
 */
public class ServeiCotxe extends Service {
    private static final String CANAL = "cotxe";
    private static final int ID = 4712;
    private PowerManager.WakeLock wl;

    static void engega(Context c) {
        Intent i = new Intent(c, ServeiCotxe.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { android.util.Log.e("XMCotxe", "servei", e); }
    }

    static void atura(Context c) {
        try { c.stopService(new Intent(c, ServeiCotxe.class)); } catch (Exception ignored) {}
    }

    private static String text() {
        switch (Locale.getDefault().getLanguage()) {
            case "es": return "Mapes en la pantalla del coche";
            case "fr": return "Mapes sur l'écran de la voiture";
            case "en": return "Mapes on the car screen";
            case "eu": return "Mapes autoaren pantailan";
            case "gl": return "Mapes na pantalla do coche";
            default: return "Mapes a la pantalla del cotxe";
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
            NotificationChannel ch = new NotificationChannel(CANAL, "Android Auto", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent obre = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, obre, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CANAL) : new Notification.Builder(this);
        Notification n = b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(text()).setOngoing(true).setContentIntent(pi).build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(ID, n);
        } catch (Exception e) {
            android.util.Log.e("XMCotxe", "startForeground", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (wl == null) {
            wl = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "XoriguerMapes:cotxe");
            wl.acquire(12 * 60 * 60 * 1000L);
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        if (wl != null && wl.isHeld()) wl.release();
        wl = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
