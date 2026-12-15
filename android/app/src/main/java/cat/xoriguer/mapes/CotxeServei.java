package cat.xoriguer.mapes;

import android.content.Intent;

import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.Session;
import androidx.car.app.validation.HostValidator;

/**
 * Android Auto: servei de navegació. La pantalla del cotxe mostra la mateixa app web (index.html?cotxe=1) dins un WebView
 * dibuixat a la superfície del cotxe (Cotxe.java), i la maniobra, els carrils i l'arribada amb la plantilla de navegació.
 * S'instal·la fora de Google Play: a Android Auto cal activar «Fuentes desconocidas» (ajustos de desenvolupador).
 */
public class CotxeServei extends CarAppService {
    @NonNull
    @Override
    public HostValidator createHostValidator() {
        return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR;
    }

    @NonNull
    @Override
    public Session onCreateSession() {
        return new Session() {
            Cotxe cotxe;

            @NonNull
            @Override
            public Screen onCreateScreen(@NonNull Intent intent) {
                cotxe = new Cotxe(getCarContext(), getLifecycle());
                PantallaNav p = new PantallaNav(getCarContext(), cotxe);
                navega(intent);
                return p;
            }

            @Override
            public void onNewIntent(@NonNull Intent intent) {
                navega(intent);
            }

            /** «Navega a ...» de l'Assistent o d'una altra app quan Mapes és el navegador del cotxe. */
            private void navega(Intent i) {
                if (cotxe != null && CarContext.ACTION_NAVIGATE.equals(i.getAction()) && i.getData() != null) cotxe.obre(i.getData().toString());
            }
        };
    }
}
