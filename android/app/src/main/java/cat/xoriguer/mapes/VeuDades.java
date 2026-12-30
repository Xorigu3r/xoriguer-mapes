package cat.xoriguer.mapes;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;

import java.util.ArrayList;

/** El que pregunta Android a un motor de veu: quines veus té a punt (les naturals baixades a Mapes). */
public class VeuDades extends Activity {
    private static final String[][] CODIS = { { "ca", "cat-ESP" }, { "es", "spa-ESP" }, { "fr", "fra-FRA" }, { "en", "eng-GBR" } };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        ArrayList<String> si = new ArrayList<>(), no = new ArrayList<>();
        for (String[] c : CODIS) (VeuNeural.instalada(this, c[0]) ? si : no).add(c[1]);
        Intent r = new Intent();
        r.putStringArrayListExtra(TextToSpeech.Engine.EXTRA_AVAILABLE_VOICES, si);
        r.putStringArrayListExtra(TextToSpeech.Engine.EXTRA_UNAVAILABLE_VOICES, no);
        setResult(si.isEmpty() ? TextToSpeech.Engine.CHECK_VOICE_DATA_FAIL : TextToSpeech.Engine.CHECK_VOICE_DATA_PASS, r);
        finish();
    }
}
