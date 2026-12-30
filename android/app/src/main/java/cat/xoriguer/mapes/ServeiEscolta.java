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

/**
 * Servei de micròfon de «Ei Xavi»: Android només deixa fer servir el micròfon amb la pantalla apagada o l'app en segon
 * pla si hi ha un servei en primer pla de tipus micròfon (engegat amb l'app a la vista). Mostra la notificació
 * «Escoltant "Ei Xavi"» i manté la CPU desperta mentre dura la ruta. L'escolta de debò la fa EscoltaPlugin.
 */
public class ServeiEscolta extends Service {
    private static final String CANAL = "escolta";
    private static final int ID = 4711;
    private PowerManager.WakeLock wl;

    static void engega(Context c, String titol) {
        Intent i = new Intent(c, ServeiEscolta.class).putExtra("titol", titol);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { android.util.Log.e("XMEscolta", "servei", e); }
    }

    static void atura(Context c) { c.stopService(new Intent(c, ServeiEscolta.class)); }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String titol = intent != null && intent.getStringExtra("titol") != null ? intent.getStringExtra("titol") : "Ei Xavi";
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
            NotificationChannel ch = new NotificationChannel(CANAL, "Ei Xavi", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent obre = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, obre, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CANAL) : new Notification.Builder(this);
        Notification n = b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(titol).setOngoing(true).setContentIntent(pi).build();
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(ID, n);
        } catch (Exception e) {
            android.util.Log.e("XMEscolta", "startForeground", e);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (wl == null) {
            wl = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "XoriguerMapes:escolta");
            wl.acquire(6 * 60 * 60 * 1000L);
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
