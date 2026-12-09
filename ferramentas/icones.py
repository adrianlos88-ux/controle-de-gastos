"""Gera os ícones do app (PNG) em web/icones/. Requer Pillow.  python ferramentas/icones.py"""
import pathlib
from PIL import Image, ImageDraw

RAIZ = pathlib.Path(__file__).resolve().parent.parent
DESTINO = RAIZ / "web" / "icones"
FUNDO = (198, 113, 57)
PAPEL = (249, 244, 237)
LINHA = (198, 113, 57)


def desenhar(tamanho, margem_segura=False, cantos=True):
    escala = 4
    t = tamanho * escala
    img = Image.new("RGBA", (t, t), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    raio = int(t * 0.22) if cantos else 0
    d.rounded_rectangle([0, 0, t - 1, t - 1], radius=raio, fill=FUNDO)
    s = 0.62 if margem_segura else 0.72
    w, hh = t * s * 0.72, t * s
    x0, y0 = (t - w) / 2, (t - hh) / 2
    dente = w / 8
    pts = [(x0, y0), (x0 + w, y0), (x0 + w, y0 + hh)]
    for i in range(8):
        xa = x0 + w - (i + 0.5) * dente
        xb = x0 + w - (i + 1) * dente
        pts += [(xa, y0 + hh - dente * 0.6), (xb, y0 + hh)]
    pts += [(x0, y0)]
    d.polygon(pts, fill=PAPEL)
    lw = max(2, int(t * 0.022))
    for k, frac in enumerate([0.2, 0.34, 0.48]):
        y = y0 + hh * frac
        d.line([(x0 + w * 0.16, y), (x0 + w * (0.84 if k < 2 else 0.6), y)], fill=LINHA, width=lw)
    yt = y0 + hh * 0.68
    d.line([(x0 + w * 0.16, yt), (x0 + w * 0.84, yt)], fill=LINHA, width=lw * 2)
    return img.resize((tamanho, tamanho), Image.LANCZOS)


def main():
    DESTINO.mkdir(parents=True, exist_ok=True)
    desenhar(192).save(DESTINO / "icone-192.png", optimize=True)
    desenhar(512).save(DESTINO / "icone-512.png", optimize=True)
    m = desenhar(512, margem_segura=True, cantos=False)
    m.save(DESTINO / "icone-maskable-512.png", optimize=True)
    apple = Image.new("RGB", (180, 180), FUNDO)
    apple.paste(desenhar(180, cantos=False), (0, 0), desenhar(180, cantos=False))
    apple.save(DESTINO / "apple-touch-icon.png", optimize=True)
    print("ícones gerados em", DESTINO)


if __name__ == "__main__":
    main()
