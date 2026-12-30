package cat.xoriguer.mapes;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.CarIcon;
import androidx.car.app.model.GridItem;
import androidx.car.app.model.GridTemplate;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.Template;
import androidx.core.graphics.drawable.IconCompat;

/** «Què hi ha?» al cotxe: avisar la resta de conductors amb un toc. */
public class PantallaInforma extends Screen {
    private static final String[][] TIPUS = {{"control", "👮"}, {"accident", "💥"}, {"aturat", "🚗"}, {"objecte", "📦"}, {"embus", "🚦"}, {"obra", "🚧"}};
    private final Cotxe c;

    PantallaInforma(CarContext cc, Cotxe c) { super(cc); this.c = c; }

    private static CarIcon emoji(String s) {
        Bitmap b = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(96); p.setTextAlign(Paint.Align.CENTER);
        new Canvas(b).drawText(s, 64, 98, p);
        return new CarIcon.Builder(IconCompat.createWithBitmap(b)).build();
    }

    @NonNull
    @Override
    public Template onGetTemplate() {
        ItemList.Builder l = new ItemList.Builder();
        for (String[] t : TIPUS) l.addItem(new GridItem.Builder().setTitle(c.t(t[0], t[0])).setImage(emoji(t[1]), GridItem.IMAGE_TYPE_LARGE)
                .setOnClickListener(() -> { c.js("XM_COTXE.informa('" + t[0] + "')"); getScreenManager().pop(); }).build());
        return new GridTemplate.Builder().setTitle(c.t("informa", "Què hi ha?")).setHeaderAction(Action.BACK).setSingleList(l.build()).build();
    }
}
