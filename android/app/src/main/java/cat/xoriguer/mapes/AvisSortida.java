package cat.xoriguer.mapes;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

/** Notificació «Hora de sortir cap a ...»: en tocar-la s'obre Mapes amb la ruta cap a la destinació (geo:). */
public class AvisSortida extends BroadcastReceiver {
    static final String CANAL = "sortida";

    @Override
    public void onReceive(Context c, Intent in) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
            NotificationChannel ch = new NotificationChannel(CANAL, "Hora de sortir", NotificationManager.IMPORTANCE_HIGH);
            nm.createNotificationChannel(ch);
        }
        Intent obre = new Intent(Intent.ACTION_VIEW, Uri.parse(in.getStringExtra("uri") == null ? "" : in.getStringExtra("uri")), c, MainActivity.class);
        obre.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 7301, obre, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CANAL) : new Notification.Builder(c);
        b.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(in.getStringExtra("titol")).setContentText(in.getStringExtra("text"))
                .setAutoCancel(true).setContentIntent(pi);
        try { nm.notify(7302, b.build()); } catch (SecurityException ignored) {}
    }
}
