package cat.xoriguer.mapes;

import android.media.AudioFormat;
import android.speech.tts.SynthesisCallback;
import android.speech.tts.SynthesisRequest;
import android.speech.tts.TextToSpeech;
import android.speech.tts.TextToSpeechService;
import android.util.Log;

import com.k2fsa.sherpa.onnx.OfflineTts;

/**
 * Mapes com a motor de veu d'Android: les altres apps (Mapes Missatges, o tot el mòbil si es tria a Accessibilitat → Text a veu)
 * poden parlar amb les veus naturals que s'han baixat a Mapes. Només ofereix els idiomes que tenen la veu baixada.
 */
public class VeuServei extends TextToSpeechService {
    private static final String TAG = "XMVeuServei";
    private volatile boolean atura = false;
    private String[] actual = { "cat", "ESP", "" };

    /** Codi ISO 639-2 (el que fa servir el motor) o de 2 lletres → idioma de Mapes (ca, es, fr, en). */
    static String idioma(String lang) {
        if (lang == null) return null;
        switch (lang.toLowerCase()) {
            case "cat": case "ca": return "ca";
            case "spa": case "es": return "es";
            case "fra": case "fre": case "fr": return "fr";
            case "eng": case "en": return "en";
            default: return null;
        }
    }

    @Override
    protected int onIsLanguageAvailable(String lang, String country, String variant) {
        String i = VeuNeural.perIdioma(this, idioma(lang));
        return i != null ? TextToSpeech.LANG_COUNTRY_AVAILABLE : TextToSpeech.LANG_NOT_SUPPORTED;
    }

    @Override
    protected String[] onGetLanguage() { return actual; }

    @Override
    protected int onLoadLanguage(String lang, String country, String variant) {
        int r = onIsLanguageAvailable(lang, country, variant);
        if (r >= TextToSpeech.LANG_AVAILABLE) {
            actual = new String[] { lang, country == null ? "" : country, "" };
            VeuNeural.prepara(this, VeuNeural.perIdioma(this, idioma(lang)));
        }
        return r;
    }

    @Override
    protected void onStop() { atura = true; }

    @Override
    protected void onSynthesizeText(SynthesisRequest req, SynthesisCallback cb) {
        atura = false;
        String i = VeuNeural.perIdioma(this, idioma(req.getLanguage()));
        if (i == null) { cb.error(TextToSpeech.ERROR_NOT_INSTALLED_YET); return; }
        String text = req.getCharSequenceText() != null ? req.getCharSequenceText().toString() : "";
        if (text.trim().isEmpty()) { cb.done(); return; }
        float ritme = Math.max(0.5f, Math.min(2f, req.getSpeechRate() / 100f));
        try {
            synchronized (VeuNeural.GENERA) {
                OfflineTts m = VeuNeural.motor(this, i);
                int sr = m.sampleRate();
                if (cb.start(sr, AudioFormat.ENCODING_PCM_16BIT, 1) != TextToSpeech.SUCCESS) return;
                final int max = cb.getMaxBufferSize();
                m.generateWithCallback(text, VeuNeural.sid(i), ritme, new VeuNeural.Frase() {
                    @Override public Integer invoke(float[] s) {
                        if (atura) return 0;
                        byte[] b = new byte[s.length * 2];
                        for (int k = 0; k < s.length; k++) {
                            int v = Math.round(Math.max(-1f, Math.min(1f, s[k])) * 32767f);
                            b[2 * k] = (byte) v;
                            b[2 * k + 1] = (byte) (v >> 8);
                        }
                        for (int o = 0; o < b.length && !atura; o += max) cb.audioAvailable(b, o, Math.min(max, b.length - o));
                        return atura ? 0 : 1;
                    }
                });
            }
            cb.done();
        } catch (Throwable e) {
            Log.w(TAG, "no he pogut parlar", e);
            cb.error();
        }
    }
}
