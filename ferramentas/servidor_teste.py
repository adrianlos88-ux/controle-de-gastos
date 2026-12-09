"""Servidor local SÓ PARA TESTES: serve a pasta do app (raiz do repositório) em http://127.0.0.1:8790
sem cache, com os tipos MIME corretos. Não use para publicar.

    python ferramentas/servidor_teste.py [porta]
"""
import http.server
import pathlib
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent


class Manipulador(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".gs": "text/plain; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webmanifest": "application/manifest+json",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(RAIZ), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
    with http.server.ThreadingHTTPServer(("127.0.0.1", porta), Manipulador) as srv:
        print("servindo", RAIZ, "em http://127.0.0.1:%d" % porta)
        srv.serve_forever()
