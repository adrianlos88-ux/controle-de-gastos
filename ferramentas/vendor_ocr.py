#!/usr/bin/env python3
"""Copia para web/vendor/ocr/ o leitor de notas PaddleOCR (ppu-paddle-ocr) com versões FIXAS — o site passa a servir
os arquivos dele mesmo, sem depender de CDN na hora de usar (decisão de 12/12/2026: troca do Tesseract pelo PaddleOCR).

  python ferramentas/vendor_ocr.py            # baixa (se faltar), confere e grava web/vendor/ocr/MANIFESTO.json
  python ferramentas/vendor_ocr.py --checar   # só confere os arquivos contra o manifesto (sha256)

Só biblioteca padrão. Imports sem caminho ("onnxruntime-web", "ppu-ocv/canvas-web") são reescritos para caminhos
relativos, então não há import map nem código de terceiros carregado de fora do site.
"""
import hashlib
import json
import re
import sys
import urllib.request
from pathlib import Path, PurePosixPath

RAIZ = Path(__file__).resolve().parent.parent
DESTINO = RAIZ / 'web' / 'vendor' / 'ocr'
PPU = ('ppu-paddle-ocr', '6.11.0', 'web/index.js')
OCV = ('ppu-ocv', '3.3.0', 'index.canvas-web.js')
ORT = ('onnxruntime-web', '1.26.0', ['dist/ort.wasm.bundle.min.mjs', 'dist/ort-wasm-simd-threaded.mjs', 'dist/ort-wasm-simd-threaded.wasm'])
MODELOS = 'https://huggingface.co/snowfluke/ppu-paddle-ocr-models/resolve/main/'
ARQ_MODELOS = {'det.ort': 'detection/ort/PP-OCRv6_tiny_det.ort', 'rec.ort': 'recognition/ort/PP-OCRv6_tiny_rec.ort',
               'dict.txt': 'recognition/ppocrv6_tiny_dict.txt'}
RE_IMPORT = re.compile(r'(from\s*"|import\(\s*"|import\s*")([^"]+)(")')


def baixar(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'controle-gastos-vendor'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def fechamento(pacote, versao, entrada, trocas):
    """Baixa o arquivo de entrada e tudo que ele importa por caminho relativo (estático ou dinâmico)."""
    base = f'https://cdn.jsdelivr.net/npm/{pacote}@{versao}/'
    vistos, fila, saida = set(), [entrada], {}
    while fila:
        rel = fila.pop()
        if rel in vistos:
            continue
        vistos.add(rel)
        txt = baixar(base + rel).decode('utf-8')
        pasta = PurePosixPath(rel).parent

        def troca(m):
            alvo = m.group(2)
            if alvo.startswith('.'):
                fila.append(str(PurePosixPath(*_normaliza(pasta / alvo))))
                return m.group(0)
            if alvo in trocas:  # caminho relativo a partir deste arquivo
                destino = PurePosixPath(trocas[alvo])
                prof = len(PurePosixPath(pacote, rel).parent.parts)
                return m.group(1) + '../' * prof + str(destino) + m.group(3)
            raise SystemExit(f'import externo não previsto em {pacote}/{rel}: {alvo}')
        saida[f'{pacote}/{rel}'] = RE_IMPORT.sub(troca, txt).encode('utf-8')
    return saida


def _normaliza(p):
    partes = []
    for x in p.parts:
        if x == '..':
            partes.pop()
        elif x != '.':
            partes.append(x)
    return partes


def montar():
    trocas = {'onnxruntime-web': 'ort/ort.wasm.bundle.min.mjs', 'ppu-ocv/canvas-web': f'{OCV[0]}/{OCV[2]}'}
    arquivos = {}
    arquivos.update(fechamento(PPU[0], PPU[1], PPU[2], trocas))
    arquivos.update(fechamento(OCV[0], OCV[1], OCV[2], trocas))
    for f in ORT[2]:
        arquivos['ort/' + PurePosixPath(f).name] = baixar(f'https://cdn.jsdelivr.net/npm/{ORT[0]}@{ORT[1]}/{f}')
    for nome, caminho in ARQ_MODELOS.items():
        arquivos['modelos/' + nome] = baixar(MODELOS + caminho)
    return arquivos


def sha(b):
    return hashlib.sha256(b).hexdigest()


def main():
    man_path = DESTINO / 'MANIFESTO.json'
    if '--checar' in sys.argv:
        man = json.loads(man_path.read_text(encoding='utf-8'))
        ruins = [n for n, h in man['arquivos'].items() if not (DESTINO / n).exists() or sha((DESTINO / n).read_bytes()) != h]
        print('ok: leitor de notas confere' if not ruins else 'DIFERENTE: ' + ', '.join(ruins))
        return 1 if ruins else 0
    arquivos = montar()
    for nome, dados in arquivos.items():
        p = DESTINO / nome
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(dados)
    man = {'origem': {'ppu-paddle-ocr': PPU[1], 'ppu-ocv': OCV[1], 'onnxruntime-web': ORT[1], 'modelos': 'PP-OCRv6 tiny (' + MODELOS + ')'},
           'arquivos': {n: sha(d) for n, d in sorted(arquivos.items())}}
    man_path.write_text(json.dumps(man, indent=1, ensure_ascii=False), encoding='utf-8')
    total = sum(len(d) for d in arquivos.values())
    print(f'{len(arquivos)} arquivos, {total / 1e6:.1f} MB em {DESTINO}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
