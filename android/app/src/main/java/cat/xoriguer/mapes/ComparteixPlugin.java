package cat.xoriguer.mapes;

import android.content.Intent;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Compartir un text amb el menú d'Android (WhatsApp, Missatges...): l'hora d'arribada i l'enllaç per veure on ets. */
@CapacitorPlugin(name = "Comparteix")
public class ComparteixPlugin extends Plugin {
    @PluginMethod
    public void text(PluginCall call) {
        String text = call.getString("text", "");
        String titol = call.getString("titol", "");
        if (text == null || text.isEmpty()) { call.reject("Cal un text"); return; }
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType("text/plain");
        i.putExtra(Intent.EXTRA_TEXT, text);
        Intent tria = Intent.createChooser(i, titol);
        tria.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(tria);
        call.resolve();
    }
}
