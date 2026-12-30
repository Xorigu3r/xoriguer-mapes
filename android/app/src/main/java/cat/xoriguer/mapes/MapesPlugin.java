package cat.xoriguer.mapes;

import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Paquets de mapa (fitxers .pmtiles) desats al mòbil.
 *
 * El WebView no pot baixar-los directament de GitHub (les Releases no envien CORS) i el servidor
 * local de Capacitor no serveix bé trossos de fitxers grans. Per això:
 *  - descarrega({url, fitxer}): baixa el fitxer en natiu, amb progrés (event "progres") i es pot aturar.
 *  - llegeix({fitxer, offset, length}): retorna només els bytes demanats (base64), per a PMTiles.
 *  - llista(), esborra({fitxer}), espai()
 */
@CapacitorPlugin(name = "Mapes")
public class MapesPlugin extends Plugin {

    private final ExecutorService baixades = Executors.newFixedThreadPool(2);
    private final ExecutorService lectures = Executors.newFixedThreadPool(4);
    private final Map<String, Boolean> aturar = new ConcurrentHashMap<>();
    private final Map<String, RandomAccessFile> oberts = new HashMap<>();

    private File dir() {
        File d = new File(getContext().getFilesDir(), "mapes");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    /** Només noms senzills (sense camins) per no sortir de la carpeta. */
    private File fitxer(String nom) throws IOException {
        if (nom == null || !nom.matches("[A-Za-z0-9_-][A-Za-z0-9._-]*\\.(pmtiles|tar|tar\\.\\d+|tsv)")) throw new IOException("Nom de fitxer no vàlid");
        return new File(dir(), nom);
    }

    @PluginMethod
    public void descarrega(PluginCall call) {
        final String url = call.getString("url");
        final String nom = call.getString("fitxer");
        // https, o el servidor de proves de l'ordinador per «adb reverse» (http://127.0.0.1)
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://127.0.0.1:"))) { call.reject("Cal una adreça https"); return; }
        aturar.put(nom, false);
        baixades.execute(() -> {
            File part = null;
            try {
                File desti = fitxer(nom);
                // El tros a mitges porta la data del paquet: si el paquet s'ha actualitzat, no es barregen.
                String versio = call.getString("versio", "x").replaceAll("[^A-Za-z0-9-]", "");
                part = new File(desti.getPath() + "." + versio + ".part");
                File[] vells = dir().listFiles((d, n) -> n.startsWith(nom + ".") && n.endsWith(".part"));
                if (vells != null) for (File v : vells) if (!v.getName().equals(part.getName())) v.delete();
                // Si una descàrrega anterior va quedar a mitges, continua des d'on era (Range).
                long jaTenim = part.exists() ? part.length() : 0;
                HttpURLConnection con = obre(url, jaTenim);
                boolean continua = jaTenim > 0 && con.getResponseCode() == 206;
                if (!continua) jaTenim = 0;
                long resta = con.getContentLengthLong();
                long total = resta >= 0 ? resta + jaTenim : -1;
                long fet = jaTenim, darrerAvis = 0;
                try (InputStream in = con.getInputStream(); FileOutputStream out = new FileOutputStream(part, continua)) {
                    byte[] buf = new byte[256 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        if (Boolean.TRUE.equals(aturar.get(nom))) throw new IOException("aturat");
                        out.write(buf, 0, n);
                        fet += n;
                        if (fet - darrerAvis > 2 * 1024 * 1024) {
                            darrerAvis = fet;
                            JSObject p = new JSObject();
                            p.put("fitxer", nom); p.put("bytes", fet); p.put("total", total);
                            notifyListeners("progres", p);
                        }
                    }
                } finally {
                    con.disconnect();
                }
                if (total > 0 && fet != total) throw new IOException("Descàrrega incompleta");
                tanca(nom);
                if (desti.exists()) desti.delete();
                if (!part.renameTo(desti)) throw new IOException("No s'ha pogut desar");
                JSObject r = new JSObject();
                r.put("fitxer", nom); r.put("bytes", fet);
                call.resolve(r);
            } catch (Exception e) {
                // El tros baixat es conserva (.part) perquè el pròxim intent continuï; si l'usuari l'atura, s'esborra.
                if (part != null && "aturat".equals(e.getMessage())) part.delete();
                call.reject("aturat".equals(e.getMessage()) ? "aturat" : ("Error de descàrrega: " + e.getMessage()));
            } finally {
                aturar.remove(nom);
            }
        });
    }

    /** Segueix redireccions (GitHub → servidor de fitxers) a mà, també entre dominis. */
    private HttpURLConnection obre(String url, long desDe) throws IOException {
        for (int i = 0; i < 6; i++) {
            HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
            con.setInstanceFollowRedirects(false);
            con.setConnectTimeout(20000);
            con.setReadTimeout(60000);
            con.setRequestProperty("User-Agent", "XoriguerRadars");
            if (desDe > 0) con.setRequestProperty("Range", "bytes=" + desDe + "-");
            int code = con.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = con.getHeaderField("Location");
                con.disconnect();
                if (loc == null) throw new IOException("Redirecció sense destí");
                url = new URL(new URL(url), loc).toString();
                continue;
            }
            // 416: el tros desat no encaixa (fitxer canviat al servidor): torna a començar.
            if (code == 416 && desDe > 0) { con.disconnect(); return obre(url, 0); }
            if (code != 200 && code != 206) { con.disconnect(); throw new IOException("HTTP " + code); }
            return con;
        }
        throw new IOException("Massa redireccions");
    }

    @PluginMethod
    public void atura(PluginCall call) {
        aturar.put(call.getString("fitxer", ""), true);
        call.resolve();
    }

    @PluginMethod
    public void llegeix(PluginCall call) {
        final String nom = call.getString("fitxer");
        // optLong/optInt: des de JS els números arriben com a Integer, i call.getLong("offset") hi tornava 0
        // (sempre es llegia l'inici del fitxer i els paquets de mapa no funcionaven).
        final long offset = call.getData().optLong("offset", 0L);
        final int length = call.getData().optInt("length", 0);
        lectures.execute(() -> {
            try {
                byte[] buf = new byte[length];
                RandomAccessFile raf = obert(nom);
                int llegits;
                synchronized (raf) {
                    raf.seek(offset);
                    llegits = raf.read(buf, 0, length);
                }
                if (llegits < 0) llegits = 0;
                JSObject r = new JSObject();
                r.put("data", Base64.encodeToString(buf, 0, llegits, Base64.NO_WRAP));
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Lectura: " + e.getMessage());
            }
        });
    }

    private synchronized RandomAccessFile obert(String nom) throws IOException {
        RandomAccessFile raf = oberts.get(nom);
        if (raf == null) {
            raf = new RandomAccessFile(fitxer(nom), "r");
            oberts.put(nom, raf);
        }
        return raf;
    }

    private synchronized void tanca(String nom) {
        RandomAccessFile raf = oberts.remove(nom);
        if (raf != null) try { raf.close(); } catch (IOException ignored) { }
    }

    @PluginMethod
    public void llista(PluginCall call) {
        JSArray arr = new JSArray();
        File[] fs = dir().listFiles();
        if (fs != null) for (File f : fs) {
            if (f.getName().endsWith(".part")) continue;
            JSObject o = new JSObject();
            o.put("fitxer", f.getName()); o.put("bytes", f.length());
            arr.put(o);
        }
        JSObject r = new JSObject();
        r.put("fitxers", arr);
        call.resolve(r);
    }

    @PluginMethod
    public void esborra(PluginCall call) {
        try {
            String nom = call.getString("fitxer");
            tanca(nom);
            File f = fitxer(nom);
            JSObject r = new JSObject();
            r.put("esborrat", !f.exists() || f.delete());
            call.resolve(r);
        } catch (IOException e) {
            call.reject(e.getMessage());
        }
    }

    /** Uneix trossos baixats (paquets de més de 2 GB) en un sol fitxer; cada tros s'esborra en acabar d'afegir-lo. */
    @PluginMethod
    public void uneix(PluginCall call) {
        final JSArray noms = call.getArray("fitxers");
        final String desti = call.getString("desti");
        baixades.execute(() -> {
            try {
                File d = fitxer(desti);
                tanca(desti);
                File tmp = new File(d.getPath() + ".unint");
                try (FileOutputStream out = new FileOutputStream(tmp, false)) {
                    byte[] buf = new byte[1024 * 1024];
                    for (int i = 0; i < noms.length(); i++) {
                        File f = fitxer(noms.getString(i));
                        try (InputStream in = new java.io.FileInputStream(f)) {
                            int n;
                            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        }
                        f.delete();
                    }
                }
                if (d.exists()) d.delete();
                if (!tmp.renameTo(d)) throw new IOException("No s'ha pogut desar");
                JSObject r = new JSObject();
                r.put("bytes", d.length());
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No s'ha pogut unir: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void espai(PluginCall call) {
        JSObject r = new JSObject();
        r.put("lliure", dir().getUsableSpace());
        call.resolve(r);
    }
}
