package cat.xoriguer.mapes;

import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.Row;
import androidx.car.app.model.SearchTemplate;
import androidx.car.app.model.Template;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Cerca al cotxe: amb la cerca buida, Casa, Feina, preferits i recents; si no, els llocs trobats. En triar-ne un, s'hi va. */
public class PantallaCerca extends Screen implements SearchTemplate.SearchCallback {
    private final Cotxe c;
    private ItemList llista;
    private final Handler h = new Handler(Looper.getMainLooper());
    private Runnable pendent;
    private int n = 0;

    PantallaCerca(CarContext cc, Cotxe c) {
        super(cc);
        this.c = c;
        desats();
    }

    private void ves(JSONObject l) {
        c.js("XM_COTXE.ves(" + JSONObject.quote(l.toString()) + ")");
        getScreenManager().pop();
    }

    private Row fila(String titol, String text, JSONObject l) {
        Row.Builder r = new Row.Builder().setTitle(titol.isEmpty() ? " " : titol).setOnClickListener(() -> ves(l));
        if (text != null && !text.isEmpty()) r.addText(text);
        return r.build();
    }

    private void desats() {
        c.jsValor("XM_COTXE.llocs()", (v) -> {
            ItemList.Builder b = new ItemList.Builder();
            int k = 0;
            try {
                Object o = v == null ? null : new JSONTokener(v).nextValue();
                JSONObject j = o instanceof String ? new JSONObject((String) o) : new JSONObject();
                if (j.optJSONObject("casa") != null) { b.addItem(fila(c.t("casa", "Casa"), j.getJSONObject("casa").optString("nom"), j.getJSONObject("casa"))); k++; }
                if (j.optJSONObject("feina") != null) { b.addItem(fila(c.t("feina", "Feina"), j.getJSONObject("feina").optString("nom"), j.getJSONObject("feina"))); k++; }
                for (String grup : new String[]{"pref", "rec"}) {
                    JSONArray a = j.optJSONArray(grup);
                    for (int i = 0; a != null && i < a.length() && k < 6; i++, k++) {
                        JSONObject l = a.getJSONObject(i);
                        b.addItem(fila(l.optString("nom"), l.optString("lloc"), l));
                    }
                }
            } catch (Exception ignored) {}
            if (k == 0) b.setNoItemsMessage(c.t("cerca", "On vols anar?"));
            llista = b.build();
            invalidate();
        });
    }

    private void cerca(String q) {
        if (pendent != null) h.removeCallbacks(pendent);
        if (q == null || q.trim().length() < 2) { desats(); return; }
        final int meu = ++n;
        final String id = "c" + meu;
        c.cerques.put(id, (json) -> {
            if (meu != n) return;
            ItemList.Builder b = new ItemList.Builder();
            int k = 0;
            try {
                JSONArray a = new JSONArray(json);
                for (int i = 0; i < a.length() && k < 6; i++, k++) {
                    JSONObject l = a.getJSONObject(i);
                    b.addItem(fila(l.optString("nom"), l.optString("lloc"), l));
                }
            } catch (Exception ignored) {}
            if (k == 0) b.setNoItemsMessage(c.t("res", "No he trobat res."));
            llista = b.build();
            invalidate();
        });
        c.js("XM_COTXE.cerca(" + JSONObject.quote(q.trim()) + "," + JSONObject.quote(id) + ")");
    }

    @Override
    public void onSearchTextChanged(@NonNull String t) {
        if (pendent != null) h.removeCallbacks(pendent);
        pendent = () -> cerca(t);
        h.postDelayed(pendent, 700);
    }

    @Override
    public void onSearchSubmitted(@NonNull String t) { cerca(t); }

    @NonNull
    @Override
    public Template onGetTemplate() {
        SearchTemplate.Builder b = new SearchTemplate.Builder(this).setHeaderAction(Action.BACK).setSearchHint(c.t("cerca", "On vols anar?"))
                .setShowKeyboardByDefault(false);
        if (llista == null) b.setLoading(true); else b.setItemList(llista);
        return b.build();
    }
}
