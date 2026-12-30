package cat.xoriguer.mapes;

import android.os.Bundle;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Connectors propis; s'han de registrar abans de super.onCreate.
        registerPlugin(VeuRadarPlugin.class);       // veu de la navegació pel Bluetooth del cotxe (copiat de Radars)
        registerPlugin(MapesPlugin.class);          // mapes sense connexió (.pmtiles de Radars), copiat de Radars
        registerPlugin(ComparteixPlugin.class);     // compartir l'hora d'arribada
        registerPlugin(EscoltaPlugin.class);        // «Ei Xavi» (Vosk) i ordres de veu
        registerPlugin(SistemaPlugin.class);        // ubicacions d'altres apps, cerca per veu, avís de sortida
        registerPlugin(MissatgesPlugin.class);      // WhatsApp a la ruta: llegir, respondre i escoltar els àudios
        registerPlugin(RutesPlugin.class);          // rutes i cerca sense connexió (Valhalla dins el mòbil)
        // A la versió de Google Play les actualitzacions les fa Google (la web ho sap perquè el connector no hi és)
        final boolean dePlay = getResources().getBoolean(R.bool.de_play);
        if (!dePlay) registerPlugin(XoriguerActualitza.class);   // actualitzacions sense reinstal·lar
        registerPlugin(VeuNeural.class);            // veus naturals sense connexió (Piper / sherpa-onnx)
        registerPlugin(NavPlugin.class);            // gir a la notificació, finestra flotant i accés directe a casa
        super.onCreate(savedInstanceState);
        // Si Android mata el procés del mapa (poca memòria), es torna a obrir la pantalla en lloc de tancar-se l'app
        getBridge().addWebViewListener(new com.getcapacitor.WebViewListener() {
            @Override
            public boolean onRenderProcessGone(android.webkit.WebView v, android.webkit.RenderProcessGoneDetail d) {
                android.util.Log.w("XMapes", "el mapa s'ha tancat: el torno a obrir");
                recreate();
                return true;
            }
        });
        if (!dePlay) XoriguerObliga.comprova(this, "mapes");
        // Botó enrere: el decideix la web (window.XM_enrere): tanca el panell obert o, al mapa, pregunta si vol sortir.
        // «fons»: amb una ruta en marxa, l'app passa a segon pla i continua guiant.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) { moveTaskToBack(true); return; }
                getBridge().getWebView().evaluateJavascript("(window.XM_enrere ? window.XM_enrere() : 'fons')", (v) -> {
                    if (v == null || v.contains("fons")) moveTaskToBack(true);
                });
            }
        });
    }

    // Finestra flotant (imatge sobre imatge): amb una ruta en marxa, en sortir de Mapes el gir continua a la vista.
    // A Android 12 o més ho fa sol (setAutoEnterEnabled); abans, aquí.
    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (NavPlugin.pip && android.os.Build.VERSION.SDK_INT >= 26 && android.os.Build.VERSION.SDK_INT < 31) {
            try { enterPictureInPictureMode(NavPlugin.params(true)); } catch (Exception ignored) {}
        }
    }

    @Override
    public void onPictureInPictureModeChanged(boolean dins, android.content.res.Configuration cfg) {
        super.onPictureInPictureModeChanged(dins, cfg);
        NavPlugin.avisaWeb(getBridge(), dins);
    }

    @Override
    public void onResume() {
        super.onResume();
        // L'avís «Has pujat al cotxe» ja no cal: l'app és a la vista
        try { ((android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(Aparcat.NOTI_COTXE); } catch (Exception ignored) {}
    }
}
