"""Genera el logo i les icones de Xoriguer Mapes: una carretera crema que s'allunya fent corba i, a sobre, la fletxa de
navegació en degradat taronja (la del cotxe al mapa).

Ús:  python -I eines/genera_logo.py   (des de l'arrel del projecte; o npm run icons, que també fa les d'Android)
Mateix esquema que Senderisme (sense falcó, motiu centrat; funcions de dibuix copiades d'allà). Fons: «Blau pissarra» #1E2A3B, mai negre.
"""
import math
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ARREL = Path(__file__).resolve().parent.parent
ICONS = ARREL / 'www' / 'icons'
ASSETS = ARREL / 'assets'
sys.path.insert(0, str(Path('D:/Projectes Xoriguer/LOGOS-XORIGUER/_eines')))
try:
    import marca  # noqa: E402
except Exception:
    marca = None

FONS = (30, 42, 59, 255)
CREMA = (246, 239, 226, 255)
TARONJA = (255, 168, 46, 255)
TARONJA_FOSC = (242, 101, 15, 255)
S = 4


def bezier(p0, p1, p2, p3, n=80):
    out = []
    for i in range(n + 1):
        t = i / n
        a = (1 - t) ** 3; b = 3 * (1 - t) ** 2 * t; c = 3 * (1 - t) * t * t; d = t ** 3
        out.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return out


def linia(d, pts, color, w, k):
    """Traç gruixut i llis: cercles encadenats cada 1 px al llarg del camí."""
    r = w * k / 2
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) * k))
        for i in range(n + 1):
            x = (x0 + (x1 - x0) * i / n) * k
            y = (y0 + (y1 - y0) * i / n) * k
            d.ellipse([x - r, y - r, x + r, y + r], fill=color)


def degradat(N, c1, c2, caixa):
    """Degradat en diagonal dins la caixa (es calcula petit i s'amplia: és llis igualment)."""
    x0, y0, x1, y1 = caixa
    M = 128
    g = Image.new('RGBA', (M, M))
    px = g.load()
    for y in range(M):
        for x in range(M):
            t = (x + y) / (2 * (M - 1))
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(4))
    out = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    out.paste(g.resize((max(1, int(x1 - x0)), max(1, int(y1 - y0))), Image.BILINEAR), (int(x0), int(y0)))
    return out


def dibuixa(mida, escala=1.0, amb_fons=True, rodo=False):
    N = 512 * S
    k = S
    capa = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    # halo càlid darrere la fletxa
    g = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    ImageDraw.Draw(g).ellipse([130 * k, 170 * k, 390 * k, 430 * k], fill=TARONJA[:3] + (60,))
    capa.alpha_composite(g.filter(ImageFilter.GaussianBlur(44 * k)))
    d = ImageDraw.Draw(capa)
    # carretera crema que s'allunya fent una corba cap a l'horitzó
    esq = bezier((96, 470), (150, 330), (330, 260), (300, 70), 90)
    dre = bezier((416, 470), (380, 330), (360, 250), (320, 70), 90)
    d.polygon([(x * k, y * k) for x, y in esq + dre[::-1]], fill=CREMA)
    # línia del mig, a trossos (taronja apagat)
    mig = bezier((256, 470), (265, 330), (345, 255), (310, 70), 120)
    for i in range(0, len(mig) - 8, 16):
        linia(d, mig[i:i + 8], (226, 216, 198, 255), 10 - 6 * i / len(mig), k)
    # fletxa de navegació (com la del cotxe del mapa), en degradat taronja, amb vora del color del fons
    cx, cy = 256, 330
    fl = [(cx, cy - 120), (cx + 92, cy + 110), (cx, cy + 58), (cx - 92, cy + 110)]
    vora = [(cx, cy - 146), (cx + 114, cy + 136), (cx, cy + 82), (cx - 114, cy + 136)]
    d.polygon([(x * k, y * k) for x, y in vora], fill=FONS)
    m = Image.new('L', (N, N), 0)
    ImageDraw.Draw(m).polygon([(x * k, y * k) for x, y in fl], fill=255)
    capa.paste(degradat(N, TARONJA, TARONJA_FOSC, ((cx - 92) * k, (cy - 120) * k, (cx + 92) * k, (cy + 110) * k)), (0, 0), m)

    if escala != 1.0:
        mm = round(N * escala)
        petita = capa.resize((mm, mm), Image.LANCZOS)
        capa = Image.new('RGBA', (N, N), (0, 0, 0, 0))
        capa.alpha_composite(petita, ((N - mm) // 2, (N - mm) // 2))
    im = Image.new('RGBA', (N, N), FONS if amb_fons else (0, 0, 0, 0))
    im.alpha_composite(capa)
    if rodo:
        mk = Image.new('L', (N, N), 0)
        ImageDraw.Draw(mk).rounded_rectangle([0, 0, N - 1, N - 1], radius=N // 5, fill=255)
        im.putalpha(mk)
    return im.resize((mida, mida), Image.LANCZOS)


def logo_complet(mida=1024):
    im = Image.new('RGBA', (mida, mida), FONS)
    im.alpha_composite(dibuixa(700, amb_fons=False), ((mida - 700) // 2, 20))
    if marca:
        marca.enganxa(im, marca.rotul('XORIGUER', 'MAPES', amplada=int(mida * 0.74)), mida / 2, mida * 0.735)
    return im


if __name__ == '__main__':
    ICONS.mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(exist_ok=True)
    dibuixa(1024, escala=0.92).convert('RGB').save(ASSETS / 'icon-only.png')
    dibuixa(512).save(ICONS / 'icon-512.png')
    dibuixa(192).save(ICONS / 'icon-192.png')
    dibuixa(512, escala=0.78).save(ICONS / 'maskable-512.png')
    dibuixa(180, escala=0.92).convert('RGB').save(ICONS / 'apple-touch-icon.png')
    dibuixa(64, rodo=True).save(ICONS / 'favicon.png')
    dibuixa(512, amb_fons=False).save(ICONS / 'simbol.png')
    logo_complet().convert('RGB').save(ICONS / 'logo-complet.png')
    dibuixa(1024, escala=0.6, amb_fons=False).save(ASSETS / 'icon-foreground.png')
    Image.new('RGB', (1024, 1024), FONS[:3]).save(ASSETS / 'icon-background.png')
    sp = Image.new('RGBA', (2732, 2732), FONS)
    sp.alpha_composite(logo_complet(1000), (866, 866))
    sp.convert('RGB').save(ASSETS / 'splash.png')
    sp.convert('RGB').save(ASSETS / 'splash-dark.png')
    print('Icones generades')
