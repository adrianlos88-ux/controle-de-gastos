"""Testes da ferramenta do computador (ferramentas/pc.py) contra um porteiro falso local.
Rodar: python tests/pc_test.py   (só biblioteca padrão; não acessa a internet)"""
import base64
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / 'ferramentas'))
os.environ['CG_PC_TESTE'] = '1'
os.environ['CG_PC_DIR'] = tempfile.mkdtemp(prefix='cg_pc_')
import pc  # noqa: E402

JPEG = base64.b64encode(bytes([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10])).decode()
TAX = [{'categoria': 'Alimentação', 'subcategoria': 'Mercado'}, {'categoria': 'Casa', 'subcategoria': 'Limpeza'}]
SESSAO = 'a' * 64


class Falso:
    pedidos = []
    docs = []
    melhorias = []
    lancs = []
    criados = []

    @classmethod
    def responder(cls, p):
        acao, d = p['acao'], p.get('dados') or {}
        if acao == 'resgatar_convite':
            assert d['codigo'] == 'f' * 32
            return {'sessao': SESSAO, 'pessoa': {'email': 'm@x.com', 'nome': 'Mestre', 'papel': 'mestre'}, 'casa': {'nome': 'Casa'}}
        assert p.get('sessao') == SESSAO, 'sem sessão'
        if acao == 'sincronizar':
            res = []
            for op in d.get('ops') or []:
                if op['tabela'] in ('lancamentos', 'itens'):
                    cls.criados.append(op); res.append({'op_id': op['op_id'], 'status': 'ok'}); continue
                m = next(x for x in cls.melhorias if x['id'] == op['id'])
                if op['versao'] == m['versao']:
                    m.update(op['dados']); m['versao'] += 1; res.append({'op_id': op['op_id'], 'status': 'ok'})
                else:
                    res.append({'op_id': op['op_id'], 'status': 'conflito'})
            vazio = {'alterados': [], 'ids': []}
            return {'pessoa': {'email': 'm@x.com', 'nome': 'Mestre', 'papel': 'mestre', 'ia': d.get('ia'), 'iaNesteAparelho': d.get('ia')},
                    'casa': {'nome': 'Casa', 'pessoas': {'bia@x.com': 'Bia'}, 'comIa': ['Mestre']}, 'taxonomia': TAX, 'agora': '2026-12-08T12:00:00Z',
                    'tabelas': {'documentos': {'alterados': cls.docs, 'ids': []}, 'melhorias': {'alterados': cls.melhorias, 'ids': []},
                                'lancamentos': {'alterados': cls.lancs, 'ids': []}, 'estabelecimentos': vazio, 'regras': vazio},
                    'resultados': res}
        if acao == 'documento_obter':
            return {'id': d['id'], 'nome': 'n.jpg', 'mime': 'image/jpeg', 'base64': JPEG}
        if acao == 'transcricao_concluir':
            return {'lancamentos': len(d['lancamentos']), 'itens': len(d['itens'])}
        if acao == 'sair':
            return {'ok': True}
        raise AssertionError('ação inesperada ' + acao)


class Manipulador(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        corpo = json.loads(self.rfile.read(int(self.headers['Content-Length'])).decode('utf-8'))
        Falso.pedidos.append(corpo)
        try:
            saida = {'ok': True, 'dados': Falso.responder(corpo)}
        except AssertionError as e:
            saida = {'ok': False, 'erro': {'codigo': 'teste', 'mensagem': str(e)}}
        b = json.dumps(saida).encode('utf-8')
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(b)


def rodar(*args):
    out = io.StringIO()
    with redirect_stdout(out):
        cod = pc.main(list(args))
    return cod, out.getvalue()


class TestePC(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(('127.0.0.1', 0), Manipulador)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = 'http://127.0.0.1:%d/exec' % cls.srv.server_port
        cls.codigo = 'CG1.' + base64.urlsafe_b64encode(cls.url.encode()).decode().rstrip('=') + '.' + 'f' * 32

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def setUp(self):
        Falso.pedidos.clear()
        Falso.criados = []
        Falso.docs = [
            {'id': 'Dnota1abc', 'tipo': 'nota', 'status': 'aguardando transcrição', 'enviadoPor': 'bia@x.com', 'enviadoEm': '2026-12-08T10:00:00Z', 'observacoes': 'nota Nx · parte 1/2'},
            {'id': 'Dnota1def', 'tipo': 'nota', 'status': 'anexo', 'enviadoPor': 'bia@x.com', 'observacoes': 'nota Nx · parte 2/2'},
            {'id': 'Doutra999', 'tipo': 'nota', 'status': 'lido', 'enviadoPor': 'bia@x.com', 'observacoes': ''}]
        Falso.melhorias = [{'id': 'Smel0001', 'texto': 'Preço por kg', 'tela': 'Compras', 'status': 'nova', 'resposta': '', 'criadoPor': 'bia@x.com', 'criadoEm': '2026-12-08', 'versao': 1},
                           {'id': 'Smel0002', 'texto': 'Antiga', 'tela': '', 'status': 'feita', 'resposta': 'ok', 'criadoPor': 'm@x.com', 'criadoEm': '2026-12-01', 'versao': 3}]
        Falso.lancs = [{'id': 'Lvelho01', 'data': '2026-12-05', 'valor': 50.0, 'descricao': 'Farmácia'}]
        cod, _ = rodar('conectar', self.codigo)
        self.assertEqual(cod, 0)

    def test_codigo_e_url(self):
        self.assertIsNone(pc.decodificar_codigo('CG1.xxx.123'))
        self.assertIsNone(pc.decodificar_codigo('CG1.' + base64.urlsafe_b64encode(b'https://evil.com/exec').decode() + '.' + 'f' * 32), 'só o Google')
        self.assertEqual(pc.decodificar_codigo(self.codigo)['url'], self.url)

    def test_conectar_guarda_sessao_fora_do_repo_e_liga_ia(self):
        cfg = json.loads((Path(os.environ['CG_PC_DIR']) / 'pc.json').read_text(encoding='utf-8'))
        self.assertEqual(cfg['sessao'], SESSAO)
        sync = [p for p in Falso.pedidos if p['acao'] == 'sincronizar']
        self.assertTrue(sync and sync[0]['dados']['ia'] is True, 'computador se declara "IA vinculada"')
        self.assertEqual(Falso.pedidos[0]['dados']['aparelho'], 'Computador (Claude Code)')

    def test_pendentes_baixa_partes_e_manifesto(self):
        pasta = tempfile.mkdtemp(prefix='cg_pend_')
        cod, out = rodar('pendentes', '--pasta', pasta)
        self.assertEqual(cod, 0)
        self.assertEqual(sorted(os.listdir(pasta)), ['Dnota1abc_parte1.jpg', 'Dnota1abc_parte2.jpg', 'pendentes.json'])
        man = json.loads(Path(pasta, 'pendentes.json').read_text(encoding='utf-8'))
        self.assertEqual([n['doc_id'] for n in man['notas']], ['Dnota1abc'])
        self.assertEqual(man['notas'][0]['quem'], 'Bia')
        self.assertEqual(man['taxonomia'], TAX)

    def transcricao(self, **extra):
        t = {'doc_id': 'Dnota1abc', 'lancamentos': [
            {'ref': 'a', 'data': '2026-12-08', 'descricao': 'Mercado X', 'estabelecimento': 'Mercado X', 'grupo': 'Essencial',
             'categoria': 'Alimentação', 'subcategoria': 'Mercado', 'forma': 'Crédito', 'valor': 14.97},
            {'ref': 'b', 'data': '2026-12-08', 'descricao': 'Mercado X - limpeza', 'estabelecimento': 'Mercado X', 'grupo': 'Essencial',
             'categoria': 'Casa', 'subcategoria': 'Limpeza', 'forma': 'Crédito', 'valor': 8.5}],
            'itens': [{'lancamento': 'a', 'produto': 'Leite', 'descricao': 'LEITE UHT 1L', 'quantidade': 3, 'valorTotal': 14.97, 'unidade': '1 L', 'valorPadrao': 4.99, 'unidadePadrao': 'R$/L'},
                      {'lancamento': 'b', 'produto': 'Detergente', 'quantidade': 1, 'valorUnitario': 8.5, 'valorTotal': 8.5}]}
        t.update(extra)
        f = Path(tempfile.mkdtemp(prefix='cg_tr_'), 't.json')
        f.write_text(json.dumps(t, ensure_ascii=False), encoding='utf-8')
        return str(f)

    def test_concluir_gera_ids_liga_itens_e_documento(self):
        cod, out = rodar('concluir', self.transcricao())
        self.assertEqual(cod, 0, out)
        env = [p for p in Falso.pedidos if p['acao'] == 'transcricao_concluir'][0]['dados']
        self.assertEqual(env['doc_id'], 'Dnota1abc')
        ids = [l['id'] for l in env['lancamentos']]
        self.assertTrue(all(pc.ID_OK.match(i) and i.startswith('L') and len(i) == 21 for i in ids))
        self.assertTrue(all(l['dados']['documento'] == 'Dnota1abc' and l['dados']['origem'] == 'Recibo/Nota' for l in env['lancamentos']))
        self.assertEqual([it['dados']['lancamento'] for it in env['itens']], ids, 'cada item no seu lançamento')
        self.assertEqual(env['itens'][0]['dados']['valorUnitario'], 4.99, 'unitário calculado do total')
        self.assertEqual(env['itens'][1]['dados']['categoria'], 'Casa', 'categoria herdada do lançamento')
        self.assertEqual(env['itens'][0]['dados']['data'], '2026-12-08')

    def test_concluir_recusa_categoria_inexistente_e_duplicata(self):
        ruim = self.transcricao(lancamentos=[{'data': '2026-12-08', 'descricao': 'X', 'grupo': 'Essencial', 'categoria': 'Inventada',
                                              'subcategoria': 'Nada', 'forma': 'Crédito', 'valor': 10}], itens=[])
        cod, _ = rodar('concluir', ruim)
        self.assertEqual(cod, 1)
        dup = self.transcricao(lancamentos=[{'data': '2026-12-05', 'descricao': 'Farmácia', 'grupo': 'Essencial', 'categoria': 'Alimentação',
                                             'subcategoria': 'Mercado', 'forma': 'Pix', 'valor': 50}], itens=[])
        cod, _ = rodar('concluir', dup)
        self.assertEqual(cod, 1, 'mesma data e valor já lançados: pede --forcar')
        self.assertFalse([p for p in Falso.pedidos if p['acao'] == 'transcricao_concluir'], 'nada gravado')
        cod, _ = rodar('concluir', dup, '--forcar')
        self.assertEqual(cod, 0)

    def test_concluir_nota_ja_transcrita(self):
        cod, _ = rodar('concluir', self.transcricao(doc_id='Doutra999'))
        self.assertEqual(cod, 1)

    def test_lancar_varias_notas_sem_foto(self):
        notas = [{'nota': 'Nota 110', 'lancamentos': [{'data': '2026-11-20', 'descricao': 'Padaria', 'estabelecimento': 'Padaria', 'grupo': 'Essencial',
                                                       'categoria': 'Alimentação', 'subcategoria': 'Mercado', 'forma': 'Pix', 'valor': 12.5}],
                  'itens': [{'produto': 'Pão', 'quantidade': 1, 'valorTotal': 12.5}]},
                 {'nota': 'Nota 111', 'lancamentos': [{'data': '2026-11-21', 'descricao': 'Limpeza', 'estabelecimento': 'Loja', 'grupo': 'Essencial',
                                                       'categoria': 'Casa', 'subcategoria': 'Limpeza', 'forma': 'Débito', 'valor': 30}]},
                 {'nota': 'Nota 112 (repetida)', 'lancamentos': [{'data': '2026-11-21', 'descricao': 'Limpeza', 'estabelecimento': 'Loja', 'grupo': 'Essencial',
                                                                  'categoria': 'Casa', 'subcategoria': 'Limpeza', 'forma': 'Débito', 'valor': 30}]}]
        f = Path(tempfile.mkdtemp(prefix='cg_ln_'), 'n.json')
        f.write_text(json.dumps(notas, ensure_ascii=False), encoding='utf-8')
        cod, _ = rodar('lancar', str(f))
        self.assertEqual(cod, 1, 'a repetida dentro do próprio arquivo é barrada')
        self.assertEqual(Falso.criados, [], 'nada gravado quando uma nota falha')
        f.write_text(json.dumps(notas[:2], ensure_ascii=False), encoding='utf-8')
        cod, out = rodar('lancar', str(f))
        self.assertEqual(cod, 0, out)
        self.assertEqual([o['tabela'] for o in Falso.criados], ['lancamentos', 'itens', 'lancamentos'])
        self.assertEqual(Falso.criados[1]['dados']['lancamento'], Falso.criados[0]['id'])
        self.assertTrue(all(o['dados'].get('documento', '') == '' for o in Falso.criados if o['tabela'] == 'lancamentos'))
        self.assertEqual(Falso.criados[0]['dados']['origem'], 'Recibo/Nota')

    def test_melhorias_lista_abertas_e_marca(self):
        cod, out = rodar('melhorias')
        self.assertIn('Preço por kg', out)
        self.assertNotIn('Antiga', out, 'feitas ficam de fora por padrão')
        cod, out = rodar('melhorias', '--todas')
        self.assertIn('Antiga', out)
        cod, out = rodar('marcar-melhoria', 'Smel0001', 'feita', '--resposta', 'Saiu na v1.2')
        self.assertEqual(cod, 0, out)
        self.assertEqual(Falso.melhorias[0]['status'], 'feita')
        self.assertEqual(Falso.melhorias[0]['resposta'], 'Saiu na v1.2')
        cod, _ = rodar('marcar-melhoria', 'Smel0001', 'inventado')
        self.assertEqual(cod, 1)


if __name__ == '__main__':
    unittest.main(verbosity=1)
