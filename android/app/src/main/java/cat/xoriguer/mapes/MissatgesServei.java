package cat.xoriguer.mapes;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.Person;

import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Missatges de WhatsApp durant la ruta: llegeix les notificacions que arriben (com fa Android Auto) i guarda l'acció
 * «Respon» de cada xat per poder contestar dictant. Només fa res mentre la web ho ha activat (navegant) i només de
 * WhatsApp; els missatges no surten del mòbil. Cal que l'usuari doni «Accés a les notificacions» a Mapes.
 */
public class MissatgesServei extends NotificationListenerService {
    private static final String TAG = "XMMissatges";
    static volatile boolean actiu = false;
    static volatile long desDe = 0;                 // només els missatges arribats després d'activar-ho
    static final Map<String, Xat> xats = new HashMap<>();   // clau de la notificació → xat

    static class Xat {
        String clau, nom; boolean grup; long vist; Notification.Action resposta;
    }

    private static final Pattern AUDIO = Pattern.compile("(🎤|mensaje de voz|missatge de veu|voice message|message vocal|mensaxe de voz|ahots[- ]mezu|nota de voz|nota de veu)", Pattern.CASE_INSENSITIVE);
    private static final Pattern DURADA = Pattern.compile("\\((\\d+):(\\d\\d)\\)");

    static boolean esWhatsApp(String p) { return "com.whatsapp".equals(p) || "com.whatsapp.w4b".equals(p); }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (!actiu || sbn == null || !esWhatsApp(sbn.getPackageName())) return;
        try { llegeix(sbn); } catch (Exception e) { Log.e(TAG, "notificació", e); }
    }

    private void llegeix(StatusBarNotification sbn) {
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        NotificationCompat.MessagingStyle st = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(n);
        if (st == null) return;
        String clau = sbn.getKey();
        Xat x;
        synchronized (xats) {
            x = xats.get(clau);
            if (x == null) { x = new Xat(); x.clau = clau; x.vist = desDe; xats.put(clau, x); }
        }
        CharSequence titol = st.getConversationTitle();
        if (titol == null) titol = n.extras.getCharSequence(Notification.EXTRA_TITLE);
        x.nom = titol != null ? titol.toString() : "";
        x.grup = st.isGroupConversation();
        Notification.Action r = accioResposta(n);
        if (r != null) x.resposta = r;
        for (NotificationCompat.MessagingStyle.Message m : st.getMessages()) {
            if (m.getTimestamp() <= x.vist) continue;
            x.vist = m.getTimestamp();
            Person p = m.getPerson();
            if (p == null) continue;                 // el meu
            String text = m.getText() != null ? m.getText().toString() : "";
            String qui = p.getName() != null ? p.getName().toString() : x.nom;
            Matcher a = AUDIO.matcher(text);
            boolean audio = a.find();
            int durada = 0;
            if (audio) { Matcher d = DURADA.matcher(text); if (d.find()) durada = Integer.parseInt(d.group(1)) * 60 + Integer.parseInt(d.group(2)); }
            MissatgesPlugin.rep(clau, x.nom, qui, x.grup, text, audio, durada, m.getTimestamp(), x.resposta != null);
        }
    }

    /** L'acció per contestar (la que porta un camp de text). */
    private static Notification.Action accioResposta(Notification n) {
        if (n.actions == null) return null;
        for (Notification.Action a : n.actions) {
            RemoteInput[] ri = a.getRemoteInputs();
            if (ri != null && ri.length > 0) for (RemoteInput i : ri) if (i.getAllowFreeFormInput()) return a;
        }
        return null;
    }

    /** Envia `text` com a resposta al xat `clau` (l'acció «Respon» de la notificació de WhatsApp). */
    static boolean respon(Context c, String clau, String text) {
        Xat x;
        synchronized (xats) { x = xats.get(clau); }
        if (x == null || x.resposta == null) return false;
        RemoteInput[] ri = x.resposta.getRemoteInputs();
        Intent i = new Intent();
        Bundle b = new Bundle();
        for (RemoteInput r : ri) b.putCharSequence(r.getResultKey(), text);
        RemoteInput.addResultsToIntent(ri, i, b);
        try { x.resposta.actionIntent.send(c, 0, i); return true; }
        catch (PendingIntent.CanceledException e) { Log.e(TAG, "respon", e); return false; }
    }

    static void activa(boolean on) {
        actiu = on;
        if (on) desDe = System.currentTimeMillis();
        else synchronized (xats) { xats.clear(); }
    }
}
