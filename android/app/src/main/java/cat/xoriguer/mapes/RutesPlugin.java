package cat.xoriguer.mapes;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.valhalla.valhalla.Valhalla;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.PriorityQueue;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Rutes i cerca sense connexió.
 *  - Rutes: Valhalla dins el mòbil (valhalla-mobile) amb el paquet de la zona (<id>.tar, les tessel·les de Valhalla, que baixa
 *    MapesPlugin a files/mapes). Les peticions i les respostes són les mateixes que les del servidor (JSON), així la web no canvia.
 *  - Cerca: un índex de llocs, carrers i punts d'interès de la zona (<id>.cerca.tsv: clau, nom, lloc, lon, lat, tipus, pes).
 */
@CapacitorPlugin(name = "Rutes")
public class RutesPlugin extends Plugin {
    private final ExecutorService fil = Executors.newSingleThreadExecutor();
    private Valhalla vh = null;
    private String vhFitxer = null;

    private File dir() { File d = new File(getContext().getFilesDir(), "mapes"); if (!d.exists()) d.mkdirs(); return d; }
    private File fitxer(String nom) throws Exception {
        if (nom == null || !nom.matches("[A-Za-z0-9._-]+")) throw new Exception("Nom de fitxer no vàlid");
        return new File(dir(), nom);
    }

    /** Obre (si cal) el motor amb el paquet «fitxer» (.tar). La configuració es fa aquí: només hi cal el camí del tar. */
    private void obre(String nom) throws Exception {
        if (vh != null && nom.equals(vhFitxer)) return;
        File tar = fitxer(nom);
        if (!tar.exists()) throw new Exception("No hi ha el paquet " + nom);
        if (vh != null) { try { vh.close(); } catch (Exception ignored) {} vh = null; vhFitxer = null; }
        JSONObject cfg = new JSONObject(llegeixAsset("valhalla-base.json"));
        JSONObject mj = cfg.getJSONObject("mjolnir");
        mj.put("tile_extract", tar.getAbsolutePath());
        mj.put("tile_dir", new File(dir(), "vh-buit").getAbsolutePath());
        mj.put("traffic_extract", new File(dir(), "vh-buit-traffic.tar").getAbsolutePath());
        mj.put("admin", new File(dir(), "vh-buit-admins.sqlite").getAbsolutePath());
        mj.put("timezone", new File(dir(), "vh-buit-tz.sqlite").getAbsolutePath());
        File cf = new File(dir(), "valhalla-" + nom + ".json");
        try (FileOutputStream o = new FileOutputStream(cf)) { o.write(cfg.toString().getBytes(StandardCharsets.UTF_8)); }
        vh = new Valhalla(cf.getAbsolutePath());
        vhFitxer = nom;
    }

    private String llegeixAsset(String nom) throws Exception {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(getContext().getAssets().open(nom), StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder(); String l;
            while ((l = r.readLine()) != null) sb.append(l).append('\n');
            return sb.toString();
        }
    }

    /** ruta({ fitxer, accio: 'route' | 'trace_attributes', json }) → { text }: la mateixa resposta que el servidor. */
    @PluginMethod
    public void ruta(PluginCall call) {
        final String nom = call.getString("fitxer"), accio = call.getString("accio", "route"), req = call.getString("json", "{}");
        fil.execute(() -> {
            try {
                obre(nom);
                String r = "trace_attributes".equals(accio) ? vh.traceAttributesRaw(req) : vh.routeRaw(req);
                JSObject o = new JSObject(); o.put("text", r); call.resolve(o);
            } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    /** tanca(): allibera el motor (per esborrar el paquet). */
    @PluginMethod
    public void tanca(PluginCall call) {
        fil.execute(() -> {
            if (vh != null) { try { vh.close(); } catch (Exception ignored) {} }
            vh = null; vhFitxer = null;
            call.resolve();
        });
    }

    static String clau(String s) {
        String n = Normalizer.normalize(s == null ? "" : s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.replaceAll("[^a-z0-9ñç ]", " ").replaceAll("\\s+", " ").trim();
    }

    /**
     * cerca({ fitxer, q, lon, lat, n }) → { llocs: [{ nom, lloc, lon, lat, tipus }] }: totes les paraules de la cerca han de sortir.
     * Llegeix el fitxer del disc a cada cerca (el d'Espanya té 2 milions de files: no cap a la memòria). Només descodifica
     * les files on surt la paraula més llarga de la cerca, i es queda les n millors.
     */
    @PluginMethod
    public void cerca(PluginCall call) {
        final String nom = call.getString("fitxer"), q = clau(call.getString("q", ""));
        final double lon0 = call.getDouble("lon", 0.0), lat0 = call.getDouble("lat", 0.0);
        final int n = call.getInt("n", 8);
        fil.execute(() -> {
            try {
                String[] mots = q.isEmpty() ? new String[0] : q.split(" ");
                JSArray llocs = new JSArray();
                if (mots.length == 0) { JSObject r = new JSObject(); r.put("llocs", llocs); call.resolve(r); return; }
                String llarg = mots[0];
                for (String m : mots) if (m.length() > llarg.length()) llarg = m;
                final byte[] w = llarg.getBytes(StandardCharsets.UTF_8);
                final double cl = Math.cos(Math.toRadians(lat0));
                PriorityQueue<Object[]> top = new PriorityQueue<>((x, y) -> Double.compare((double) x[0], (double) y[0]));
                byte[] buf = new byte[4 << 20];
                int len = 0;
                try (FileInputStream in = new FileInputStream(fitxer(nom))) {
                    while (true) {
                        int llegits = in.read(buf, len, buf.length - len);
                        int total = len + Math.max(llegits, 0);
                        int s = 0;
                        for (int i = 0; i < total; i++) {
                            if (buf[i] != '\n') continue;
                            linia(buf, s, i, w, mots, q, lon0, lat0, cl, n * 4, top);
                            s = i + 1;
                        }
                        if (llegits <= 0) { if (s < total) linia(buf, s, total, w, mots, q, lon0, lat0, cl, n * 4, top); break; }
                        len = total - s;
                        System.arraycopy(buf, s, buf, 0, len);
                        if (len == buf.length) { buf = java.util.Arrays.copyOf(buf, buf.length * 2); }
                    }
                }
                List<Object[]> millors = new ArrayList<>(top);
                millors.sort((x, y) -> Double.compare((double) y[0], (double) x[0]));
                Set<String> vistos = new HashSet<>();   // un mateix carrer pot sortir en diversos trams
                for (Object[] m : millors) {
                    String[] c = (String[]) m[1];
                    if (!vistos.add(c[1] + "\t" + c[2]) || vistos.size() > n) continue;
                    JSObject o = new JSObject();
                    o.put("nom", c[1]); o.put("lloc", c[2]); o.put("lon", Double.parseDouble(c[3])); o.put("lat", Double.parseDouble(c[4])); o.put("tipus", c[5]);
                    llocs.put(o);
                }
                JSObject r = new JSObject(); r.put("llocs", llocs); call.resolve(r);
            } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    /** Una fila [s, e) del fitxer de cerca: si la clau (fins al primer tabulador) conté w, la puntua. */
    private static void linia(byte[] b, int s, int e, byte[] w, String[] mots, String q, double lon0, double lat0, double cl,
                              int n, PriorityQueue<Object[]> top) {
        int t = s;
        while (t < e && b[t] != '\t') t++;
        if (!conte(b, s, t, w)) return;
        String[] c = new String(b, s, e - s, StandardCharsets.UTF_8).split("\t", -1);
        if (c.length < 7) return;
        String k = " " + c[0] + " ";
        int ok = 0, inici = 0;
        for (String m : mots) {
            if (k.contains(" " + m + " ")) { ok++; inici += 2; }
            else if (k.contains(" " + m)) { ok++; inici += 1; }
            else if (m.length() >= 4 && k.contains(m)) ok++;
            else break;
        }
        if (ok < mots.length) return;
        double dx = (Double.parseDouble(c[3]) - lon0) * cl, dy = Double.parseDouble(c[4]) - lat0;
        double km = Math.sqrt(dx * dx + dy * dy) * 111.0;
        double p = (c[0].equals(q) ? 100 : 0) + inici * 3 + Double.parseDouble(c[6]) * 10 - Math.log1p(km) * 4;
        if (top.size() < n) top.add(new Object[]{p, c});
        else if (p > (double) top.peek()[0]) { top.poll(); top.add(new Object[]{p, c}); }
    }

    private static boolean conte(byte[] b, int s, int e, byte[] w) {
        int fi = e - w.length;
        outer:
        for (int i = s; i <= fi; i++) {
            if (b[i] != w[0]) continue;
            for (int j = 1; j < w.length; j++) if (b[i + j] != w[j]) continue outer;
            return true;
        }
        return false;
    }
}
