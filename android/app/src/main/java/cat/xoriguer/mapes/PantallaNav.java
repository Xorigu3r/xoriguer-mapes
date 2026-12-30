package cat.xoriguer.mapes;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.CarToast;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.ActionStrip;
import androidx.car.app.model.CarIcon;
import androidx.car.app.model.DateTimeWithZone;
import androidx.car.app.model.Distance;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.NavigationManager;
import androidx.car.app.navigation.NavigationManagerCallback;
import androidx.car.app.navigation.model.Lane;
import androidx.car.app.navigation.model.LaneDirection;
import androidx.car.app.navigation.model.Maneuver;
import androidx.car.app.navigation.model.MessageInfo;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.navigation.model.RoutingInfo;
import androidx.car.app.navigation.model.Step;
import androidx.car.app.navigation.model.TravelEstimate;
import androidx.car.app.navigation.model.Trip;
import androidx.core.graphics.drawable.IconCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.TimeZone;

/** Plantilla de navegació d'Android Auto: el gir (fletxa, distància, carrer, carrils) i l'arribada, a sobre del mapa. */
public class PantallaNav extends Screen {
    private final Cotxe c;
    private final NavigationManager nm;
    private JSONObject e;
    private boolean navegant = false;
    private final Map<String, CarIcon> icones = new HashMap<>();

    PantallaNav(CarContext cc, Cotxe c) {
        super(cc);
        this.c = c;
        c.pantalla = this;
        nm = cc.getCarService(NavigationManager.class);
        nm.setNavigationManagerCallback(new NavigationManagerCallback() {
            @Override public void onStopNavigation() { c.js("XM_COTXE.acaba()"); }
            @Override public void onAutoDriveEnabled() {}
        });
    }

    void actualitza(JSONObject j) {
        e = j;
        boolean n = j.optBoolean("nav");
        if (n && !navegant) nm.navigationStarted();
        if (!n && navegant) nm.navigationEnded();
        navegant = n;
        invalidate();
    }

    private static final int ID_PROPOSTA = 7;
    /** Avís amb dos botons sobre el mapa (Android Auto amb Car API 5 o més; als més vells només se sent). */
    void proposta(JSONObject o) {
        if (getCarContext().getCarAppApiLevel() < 5) return;
        long ms = Math.max(5000, Math.min(30000, o.optLong("ms", 20000)));
        androidx.car.app.model.Alert.Builder b = new androidx.car.app.model.Alert.Builder(ID_PROPOSTA, androidx.car.app.model.CarText.create(o.optString("titol", " ")), ms)
                .addAction(new Action.Builder().setTitle(o.optString("si", "Sí")).setFlags(Action.FLAG_PRIMARY).setOnClickListener(() -> c.js("XM_COTXE.resposta(true)")).build())
                .addAction(new Action.Builder().setTitle(o.optString("no", "No")).setOnClickListener(() -> c.js("XM_COTXE.resposta(false)")).build());
        String t = o.optString("text");
        if (!t.isEmpty()) b.setSubtitle(androidx.car.app.model.CarText.create(t));
        getCarContext().getCarService(androidx.car.app.AppManager.class).showAlert(b.build());
    }
    void tancaProposta() {
        if (getCarContext().getCarAppApiLevel() >= 5) getCarContext().getCarService(androidx.car.app.AppManager.class).dismissAlert(ID_PROPOSTA);
    }

    void missatge(String t) { CarToast.makeText(getCarContext(), t, CarToast.LENGTH_LONG).show(); }

    private CarIcon icona(int res) {
        return new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), res)).build();
    }

    private CarIcon png(String dataUrl) {
        if (dataUrl == null || !dataUrl.startsWith("data:image/png;base64,")) return null;
        CarIcon ci = icones.get(dataUrl);
        if (ci != null) return ci;
        byte[] b = Base64.decode(dataUrl.substring(22), Base64.DEFAULT);
        Bitmap bm = BitmapFactory.decodeByteArray(b, 0, b.length);
        if (bm == null) return null;
        ci = new CarIcon.Builder(IconCompat.createWithBitmap(bm)).build();
        if (icones.size() > 40) icones.clear();
        icones.put(dataUrl, ci);
        return ci;
    }

    static Distance distancia(double m) {
        if (m >= 10000) return Distance.create(Math.round(m / 1000), Distance.UNIT_KILOMETERS);
        if (m >= 1000) return Distance.create(Math.round(m / 100) / 10.0, Distance.UNIT_KILOMETERS_P1);
        return Distance.create(m >= 300 ? Math.round(m / 50) * 50 : Math.round(m / 10) * 10, Distance.UNIT_METERS);
    }

    /** Tipus de maniobra d'Android Auto a partir del pas de Valhalla (tipus + modificador). */
    static int tipus(String t, String m) {
        boolean esq = m.contains("left"), dre = m.contains("right");
        switch (t) {
            case "depart": return Maneuver.TYPE_DEPART;
            case "arrive": return esq ? Maneuver.TYPE_DESTINATION_LEFT : dre ? Maneuver.TYPE_DESTINATION_RIGHT : Maneuver.TYPE_DESTINATION;
            case "roundabout": case "rotary": case "roundabout turn": return Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW;
            case "exit roundabout": case "exit rotary": return Maneuver.TYPE_ROUNDABOUT_EXIT_CCW;
            case "off ramp": return m.contains("slight") ? (esq ? Maneuver.TYPE_OFF_RAMP_SLIGHT_LEFT : Maneuver.TYPE_OFF_RAMP_SLIGHT_RIGHT)
                    : (esq ? Maneuver.TYPE_OFF_RAMP_NORMAL_LEFT : Maneuver.TYPE_OFF_RAMP_NORMAL_RIGHT);
            case "on ramp": return m.contains("slight") ? (esq ? Maneuver.TYPE_ON_RAMP_SLIGHT_LEFT : Maneuver.TYPE_ON_RAMP_SLIGHT_RIGHT)
                    : esq ? Maneuver.TYPE_ON_RAMP_NORMAL_LEFT : dre ? Maneuver.TYPE_ON_RAMP_NORMAL_RIGHT : Maneuver.TYPE_STRAIGHT;
            case "fork": return esq ? Maneuver.TYPE_FORK_LEFT : Maneuver.TYPE_FORK_RIGHT;
            case "merge": return esq ? Maneuver.TYPE_MERGE_LEFT : dre ? Maneuver.TYPE_MERGE_RIGHT : Maneuver.TYPE_MERGE_SIDE_UNSPECIFIED;
            default:
                if (m.equals("uturn")) return Maneuver.TYPE_U_TURN_LEFT;
                if (m.equals("sharp left")) return Maneuver.TYPE_TURN_SHARP_LEFT;
                if (m.equals("sharp right")) return Maneuver.TYPE_TURN_SHARP_RIGHT;
                if (m.equals("slight left")) return Maneuver.TYPE_TURN_SLIGHT_LEFT;
                if (m.equals("slight right")) return Maneuver.TYPE_TURN_SLIGHT_RIGHT;
                if (m.equals("left")) return Maneuver.TYPE_TURN_NORMAL_LEFT;
                if (m.equals("right")) return Maneuver.TYPE_TURN_NORMAL_RIGHT;
                return Maneuver.TYPE_STRAIGHT;
        }
    }

    static int forma(String d) {
        switch (d) {
            case "left": return LaneDirection.SHAPE_NORMAL_LEFT;
            case "right": return LaneDirection.SHAPE_NORMAL_RIGHT;
            case "slight left": return LaneDirection.SHAPE_SLIGHT_LEFT;
            case "slight right": return LaneDirection.SHAPE_SLIGHT_RIGHT;
            case "sharp left": return LaneDirection.SHAPE_SHARP_LEFT;
            case "sharp right": return LaneDirection.SHAPE_SHARP_RIGHT;
            case "uturn": return LaneDirection.SHAPE_U_TURN_LEFT;
            default: return LaneDirection.SHAPE_STRAIGHT;
        }
    }

    @NonNull
    @Override
    public Template onGetTemplate() {
        NavigationTemplate.Builder b = new NavigationTemplate.Builder();
        boolean silenci = e != null && e.optBoolean("silenci");
        ActionStrip.Builder as = new ActionStrip.Builder();
        if (navegant) {
            as.addAction(new Action.Builder().setIcon(icona(silenci ? R.drawable.cotxe_mut : R.drawable.cotxe_veu))
                    .setOnClickListener(() -> c.js("XM_COTXE.veu()")).build());
            as.addAction(new Action.Builder().setIcon(icona(R.drawable.cotxe_avis))
                    .setOnClickListener(() -> getScreenManager().push(new PantallaInforma(getCarContext(), c))).build());
            as.addAction(new Action.Builder().setIcon(icona(R.drawable.cotxe_tanca)).setTitle(c.t("acaba", "Acaba")).setOnClickListener(() -> c.js("XM_COTXE.acaba()")).build());
        } else {
            as.addAction(new Action.Builder().setIcon(icona(R.drawable.cotxe_cerca))
                    .setOnClickListener(() -> getScreenManager().push(new PantallaCerca(getCarContext(), c))).build());
        }
        b.setActionStrip(as.build());
        b.setMapActionStrip(new ActionStrip.Builder()
                .addAction(Action.PAN)
                .addAction(new Action.Builder().setIcon(icona(R.drawable.cotxe_mes)).setOnClickListener(() -> c.js("XM_COTXE.zoom(2)")).build())
                .addAction(new Action.Builder().setIcon(icona(R.drawable.cotxe_menys)).setOnClickListener(() -> c.js("XM_COTXE.zoom(0.5)")).build())
                .addAction(new Action.Builder().setIcon(icona(R.drawable.cotxe_centra)).setOnClickListener(() -> c.js("XM_COTXE.centra()")).build())
                .build());
        if (!c.teGps()) {
            b.setNavigationInfo(new MessageInfo.Builder(c.t("gps", "Cal el permís d'ubicació per navegar.")).build());
        } else if (navegant && e != null) {
            try {
                String t = e.optString("tipus"), m = e.optString("mod");
                int tp = tipus(t, m);
                Maneuver.Builder mb = new Maneuver.Builder(tp);
                if (tp == Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW) mb.setRoundaboutExitNumber(Math.max(1, e.optInt("rotonda", 1)));
                CarIcon ic = png(e.optString("icona"));
                mb.setIcon(ic != null ? ic : icona(R.drawable.cotxe_centra));
                String cap = e.optString("cap", e.optString("accio"));
                String sortida = e.optString("sortida");
                if (!sortida.isEmpty()) cap = c.t("sortida", "Sortida #").replace("#", sortida) + " · " + cap;
                Step.Builder sb = new Step.Builder(cap.isEmpty() ? " " : cap).setManeuver(mb.build());
                JSONArray dirs = e.optJSONArray("dirs");
                CarIcon carrils = png(e.optString("carrils"));
                if (dirs != null && dirs.length() > 1 && carrils != null) {
                    for (int i = 0; i < dirs.length(); i++) {
                        JSONObject l = dirs.getJSONObject(i);
                        JSONArray d = l.optJSONArray("dir");
                        String usa = l.optString("usa");
                        Lane.Builder lb = new Lane.Builder();
                        if (d == null || d.length() == 0) lb.addDirection(LaneDirection.create(LaneDirection.SHAPE_STRAIGHT, l.optBoolean("bo")));
                        else for (int k = 0; k < d.length(); k++) {
                            String dd = d.getString(k);
                            lb.addDirection(LaneDirection.create(forma(dd), l.optBoolean("bo") && (usa.isEmpty() || usa.equals(dd))));
                        }
                        sb.addLane(lb.build());
                    }
                    sb.setLanesImage(carrils);
                }
                Step pas = sb.build();
                Distance fins = distancia(e.optDouble("m", 0));
                TravelEstimate arribada = new TravelEstimate.Builder(distancia(e.optDouble("resta", 0)),
                        DateTimeWithZone.create(e.optLong("hora", System.currentTimeMillis()), TimeZone.getDefault()))
                        .setRemainingTimeSeconds(Math.max(0, e.optLong("s", 0))).build();
                RoutingInfo.Builder ri = new RoutingInfo.Builder().setCurrentStep(pas, fins);
                JSONObject s2 = e.optJSONObject("seg");
                CarIcon ic2 = s2 == null ? null : png(s2.optString("icona"));
                if (ic2 != null) {   // el gir de després, si ve de seguida
                    int t2 = tipus(s2.optString("tipus"), s2.optString("mod"));
                    Maneuver.Builder m2 = new Maneuver.Builder(t2).setIcon(ic2);
                    if (t2 == Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW) m2.setRoundaboutExitNumber(Math.max(1, s2.optInt("rotonda", 1)));
                    ri.setNextStep(new Step.Builder(s2.optString("accio", " ")).setManeuver(m2.build()).build());
                }
                b.setNavigationInfo(ri.build());
                b.setDestinationTravelEstimate(arribada);
                // El gir i l'arribada també al quadre de comandament (només als cotxes que ho admeten)
                try {
                    TravelEstimate finsGir = new TravelEstimate.Builder(fins,
                            DateTimeWithZone.create(System.currentTimeMillis(), TimeZone.getDefault())).build();
                    nm.updateTrip(new Trip.Builder().addStep(pas, finsGir).addDestination(
                            new androidx.car.app.navigation.model.Destination.Builder().setName(e.optString("desti", " ")).build(), arribada)
                            .setCurrentRoad(e.optString("via", "")).build());
                } catch (Exception ex) { android.util.Log.w("XMCotxe", "quadre: " + ex); }
            } catch (Exception ex) {
                android.util.Log.e("XMCotxe", "plantilla", ex);
            }
        }
        return b.build();
    }
}
