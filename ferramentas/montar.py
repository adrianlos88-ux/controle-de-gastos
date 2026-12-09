"""Monta os artefatos a partir das fontes:
  - porteiro/Porteiro.gs  = comum/comum.js + porteiro/src/*.js  (arquivo único para colar no Apps Script)
  - web/js/comum.js       = cópia de comum/comum.js (o app carrega como script clássico)
  - web/sw.js             = atualiza a versão do cache (CACHE_VERSAO) com o hash do conteúdo do app

Uso:  python ferramentas/montar.py          (monta)
      python ferramentas/montar.py --checar (falha se algo estiver desatualizado; usado nos testes)
"""
import hashlib
import pathlib
import re
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
CABECALHO = ("/* Controle de gastos — PORTEIRO (Google Apps Script). ARQUIVO GERADO por ferramentas/montar.py.\n"
             " * Não edite aqui: edite comum/comum.js e porteiro/src/*.js e rode o montador. */\n\n")


def ler(p):
    return p.read_text(encoding="utf-8")


def montar():
    comum = ler(RAIZ / "comum" / "comum.js")
    partes = [CABECALHO, comum.rstrip() + "\n"]
    for f in sorted((RAIZ / "porteiro" / "src").glob("*.js")):
        partes.append("\n/* ===== " + f.name + " ===== */\n" + ler(f).rstrip() + "\n")
    porteiro = "".join(partes)

    web_comum = "/* ARQUIVO GERADO por ferramentas/montar.py a partir de comum/comum.js — não edite aqui. */\n" + comum

    # versão do cache do service worker = hash dos arquivos do app
    h = hashlib.sha256()
    web = RAIZ / "web"
    for f in sorted(web.rglob("*")):
        if f.is_file() and f.name != "sw.js":
            h.update(f.relative_to(web).as_posix().encode())
            conteudo = web_comum.encode() if f.relative_to(web).as_posix() == "js/comum.js" else f.read_bytes()
            h.update(conteudo)
    versao = h.hexdigest()[:12]
    saidas = {
        RAIZ / "porteiro" / "Porteiro.gs": porteiro,
        web / "js" / "comum.js": web_comum,
    }
    sw_path = web / "sw.js"
    if sw_path.exists():
        saidas[sw_path] = re.sub(r"const CACHE_VERSAO = '[^']*';", "const CACHE_VERSAO = 'cg-" + versao + "';", ler(sw_path))
    return saidas


def main():
    checar = "--checar" in sys.argv
    saidas = montar()
    desatualizados = []
    for caminho, conteudo in saidas.items():
        atual = caminho.read_text(encoding="utf-8") if caminho.exists() else None
        if atual != conteudo:
            desatualizados.append(caminho.relative_to(RAIZ).as_posix())
            if not checar:
                caminho.write_text(conteudo, encoding="utf-8", newline="\n")
    if checar:
        if desatualizados:
            print("DESATUALIZADO:", ", ".join(desatualizados))
            sys.exit(1)
        print("ok: artefatos em dia")
    else:
        print("montado:", ", ".join(desatualizados) if desatualizados else "nada mudou")


if __name__ == "__main__":
    main()
