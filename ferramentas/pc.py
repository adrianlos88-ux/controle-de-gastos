#!/usr/bin/env python3
"""Ferramenta do computador (Claude Code) para o app Controle de gastos — só biblioteca padrão.

Serve para duas coisas, sem custo de API (o Claude Code usa a assinatura do Claude):
  1. Transcrever as fotos de notas que ficaram "aguardando transcrição" no app.
  2. Extrair as melhorias anotadas no app (aba "Melhorias") para a próxima atualização.

Uso:
  python ferramentas/pc.py conectar <código CG1...>      # uma vez; código de "Pessoas → Conectar outro aparelho meu"
  python ferramentas/pc.py status
  python ferramentas/pc.py pendentes [--pasta DIR]       # baixa as fotos e grava pendentes.json (taxonomia, lojas, regras)
  python ferramentas/pc.py concluir <transcricao.json> [--forcar] [--simular]
  python ferramentas/pc.py lancar <nota.json> [--forcar] [--simular]   # nota sem foto pendente (ex.: conversa do claude.ai)
  python ferramentas/pc.py lancamentos --de AAAA-MM-DD --ate AAAA-MM-DD      # o que já está lançado (para conciliar extrato/fatura)
  python ferramentas/pc.py marcar-lido <doc_id> --lancados N [--obs TEXTO]   # extrato/fatura/holerite (ou texto do app) já conferido
  python ferramentas/pc.py reclassificar <lanc_id> [--categoria C --subcategoria S --grupo G --descricao D --obs TEXTO] [--simular]
  python ferramentas/pc.py melhorias [--todas] [--json]
  python ferramentas/pc.py marcar-melhoria <id> <nova|em análise|feita|descartada> [--resposta TEXTO]
  python ferramentas/pc.py sair                          # desconecta este computador

Formato de <transcricao.json> (um arquivo por nota; "ref" liga itens ao lançamento):
  {"doc_id": "D…",
   "lancamentos": [{"ref": "a", "data": "2026-12-08", "descricao": "Mercado X", "estabelecimento": "Mercado X",
                    "grupo": "Essencial", "categoria": "Alimentação", "subcategoria": "Mercado", "forma": "Crédito",
                    "valor": 123.45, "observacoes": ""}],
   "itens": [{"lancamento": "a", "produto": "Leite", "descricao": "LEITE UHT INTEGRAL 1L", "quantidade": 2,
              "valorUnitario": 4.99, "valorTotal": 9.98, "unidade": "1 L", "valorPadrao": 4.99, "unidadePadrao": "R$/L",
              "marca": "", "grupo": "Essencial"}]}
  Data/estabelecimento/categoria dos itens são herdados do lançamento quando faltam. Origem padrão: "Recibo/Nota".
  Para "lancar" o formato é o mesmo, sem "doc_id"; um arquivo pode ter uma nota ({...}) ou várias ([{...}, {...}]).

A sessão fica em %USERPROFILE%\\.controle-gastos\\pc.json (fora do git e fora de pastas sincronizadas).
"""
import argparse
import base64
import json
import os
import re
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

VERSAO = '1.1.0'
URL_PORTEIRO = re.compile(r'^https://script\.google\.com/macros/s/[A-Za-z0-9_-]{10,}/exec$')
URL_TESTE = re.compile(r'^http://127\.0\.0\.1:\d+/exec$')  # só com CG_PC_TESTE=1 (testes automáticos)
GRUPOS = ['Essencial', 'Não essencial', 'Reembolsável']
FORMAS = ['Crédito', 'Débito', 'Pix', 'Dinheiro', 'Transferência', 'Boleto', 'Desconto em Folha', 'Outro']
ORIGENS = ['Manual', 'Recibo/Nota', 'Fatura Cartão', 'Extrato Bancário', 'Holerite', 'Planilha']
STATUS_MELHORIA = ['nova', 'em análise', 'feita', 'descartada']
APARELHO = 'Computador (Claude Code)'
ID_OK = re.compile(r'^[A-Za-z0-9_-]{6,64}$')


class ErroPC(Exception):
    pass


# ───────────────────────── configuração local ─────────────────────────
def pasta_config():
    base = os.environ.get('CG_PC_DIR') or os.path.join(os.path.expanduser('~'), '.controle-gastos')
    return Path(base)


def ler_config():
    f = pasta_config() / 'pc.json'
    if not f.exists():
        raise ErroPC('Computador não conectado. Rode: python ferramentas/pc.py conectar <código CG1…>')
    return json.loads(f.read_text(encoding='utf-8'))


def gravar_config(cfg):
    p = pasta_config()
    p.mkdir(parents=True, exist_ok=True)
    f = p / 'pc.json'
    f.write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding='utf-8')
    try:
        os.chmod(f, 0o600)
    except OSError:
        pass


# ───────────────────────── comunicação com o porteiro ─────────────────────────
def url_valida(url):
    if URL_PORTEIRO.match(url or ''):
        return True
    return os.environ.get('CG_PC_TESTE') == '1' and bool(URL_TESTE.match(url or ''))


def decodificar_codigo(texto):
    t = str(texto or '').strip()
    m1 = re.search(r'#convite=([^\s&]+)', t)
    if m1:
        from urllib.parse import unquote
        t = unquote(m1.group(1))
    t = re.sub(r'\s+', '', t)
    m = re.match(r'^CG1\.([A-Za-z0-9_-]+)\.([a-f0-9]{32})$', t)
    if not m:
        return None
    b = m.group(1).replace('-', '+').replace('_', '/')
    try:
        url = base64.b64decode(b + '=' * (-len(b) % 4)).decode('utf-8')
    except Exception:
        return None
    if not url_valida(url):
        return None
    return {'url': url, 'segredo': m.group(2)}


def chamar(url, acao, dados=None, sessao=None, timeout=90):
    if not url_valida(url):
        raise ErroPC('Endereço do porteiro inválido.')
    corpo = {'v': 1, 'acao': acao, 'dados': dados or {}}
    if sessao:
        corpo['sessao'] = sessao
    req = urllib.request.Request(url, data=json.dumps(corpo).encode('utf-8'), method='POST',
                                 headers={'Content-Type': 'text/plain;charset=utf-8', 'User-Agent': 'controle-gastos-pc/' + VERSAO})
    try:
        # o Apps Script responde 302 para googleusercontent.com; o urllib segue como GET (é o esperado)
        with urllib.request.urlopen(req, timeout=timeout) as r:
            texto = r.read().decode('utf-8')
    except urllib.error.URLError as e:
        raise ErroPC('Não consegui falar com a nuvem: %s' % e)
    try:
        r = json.loads(texto)
    except ValueError:
        raise ErroPC('A nuvem respondeu algo inesperado (o porteiro está implantado como "App da Web"?).')
    if not r.get('ok'):
        e = r.get('erro') or {}
        cod = e.get('codigo', 'erro')
        if cod in ('sessao_invalida', 'acesso_revogado'):
            raise ErroPC('Sessão do computador inválida ou revogada (%s). Gere um código novo no app (Pessoas → '
                         '"Conectar outro aparelho meu") e rode "conectar" de novo.' % cod)
        raise ErroPC('%s: %s' % (cod, e.get('mensagem', '')))
    return r.get('dados')


def sincronizar(cfg, ops=None):
    """Sincronização completa (sem cache local) marcando este aparelho como "IA vinculada" (o Claude Code)."""
    return chamar(cfg['url'], 'sincronizar', {'cursor': -1, 'assinatura': '', 'periodo': 3, 'ops': ops or [], 'ia': True}, cfg['sessao'])


def novo_id(prefixo):
    return prefixo + secrets.token_hex(10)


# ───────────────────────── comandos ─────────────────────────
def cmd_conectar(a):
    c = decodificar_codigo(a.codigo)
    if not c:
        raise ErroPC('Código inválido. Copie o código inteiro (começa com CG1.).')
    r = chamar(c['url'], 'resgatar_convite', {'codigo': c['segredo'], 'aparelho': APARELHO})
    if not r or not re.match(r'^[a-f0-9]{64}$', r.get('sessao') or ''):
        raise ErroPC('A nuvem não devolveu uma sessão válida.')
    cfg = {'url': c['url'], 'sessao': r['sessao'], 'pessoa': r.get('pessoa'), 'casa': r.get('casa')}
    gravar_config(cfg)
    s = sincronizar(cfg)  # liga a "IA vinculada" deste computador
    print('Conectado como %s (%s). Este computador agora aparece como "IA vinculada" para a casa.' % (
        s['pessoa'].get('nome') or s['pessoa'].get('email'), s['pessoa'].get('papel')))
    print('Sessão guardada em', pasta_config() / 'pc.json')


def docs_pendentes(s):
    docs = s['tabelas']['documentos']['alterados']
    principais = [d for d in docs if d.get('tipo') == 'nota' and d.get('status') == 'aguardando transcrição']
    saida = []
    for d in principais:
        grupo = (d.get('observacoes') or '').split(' · ')[0]
        if not grupo.startswith('nota '):  # só fotos da mesma nota longa ("nota N… · parte i/n") são partes
            grupo = ''
        partes = [x for x in docs if x['id'] != d['id'] and grupo and (x.get('observacoes') or '').split(' · ')[0] == grupo]
        partes.sort(key=lambda x: x.get('observacoes') or '')
        saida.append({'doc': d, 'partes': partes})
    return saida


def nome_pessoa(s, email):
    return (s.get('casa') or {}).get('pessoas', {}).get(str(email or '').lower()) or str(email or '').split('@')[0]


def cmd_status(a):
    cfg = ler_config()
    s = sincronizar(cfg)
    p = s['pessoa']
    print('Conta: %s · %s (%s)' % ((s.get('casa') or {}).get('nome'), p.get('nome') or p.get('email'), p.get('papel')))
    print('IA vinculada neste computador:', 'sim' if p.get('iaNesteAparelho') else 'não')
    print('Pessoas com IA na casa:', ', '.join((s.get('casa') or {}).get('comIa') or []) or 'ninguém')
    print('Notas aguardando transcrição:', len(docs_pendentes(s)))
    abertas = [m for m in s['tabelas'].get('melhorias', {}).get('alterados', []) if (m.get('status') or 'nova') in ('nova', 'em análise')]
    print('Melhorias abertas:', len(abertas))


def cmd_pendentes(a):
    cfg = ler_config()
    # arquivos colocados direto nas pastas do Drive entram em Documentos antes de listar (só o mestre pode)
    try:
        v = chamar(cfg['url'], 'documentos_varrer', {}, cfg['sessao'], timeout=180)
        if v.get('novos') or v.get('renomeados'):
            print('Drive: %d arquivo(s) novo(s) registrado(s), %d renomeado(s).' % (v.get('novos', 0), v.get('renomeados', 0)))
    except ErroPC as e:
        if 'sem_permissao' not in str(e) and 'acao' not in str(e):
            print('aviso: não deu para varrer as pastas do Drive (%s)' % e)
    s = sincronizar(cfg)
    pend = docs_pendentes(s)
    pasta = Path(a.pasta) if a.pasta else pasta_config() / 'pendentes'
    pasta.mkdir(parents=True, exist_ok=True)
    manifesto = {'gerado': s.get('agora'), 'notas': [], 'taxonomia': s.get('taxonomia') or [],
                 'grupos': GRUPOS, 'formas': FORMAS,
                 'estabelecimentos': s['tabelas']['estabelecimentos']['alterados'],
                 'regras_produto': s['tabelas']['regras']['alterados']}
    # extratos, faturas e holerites enviados pelo app (inclusive prints da prévia) aguardando leitura
    manifesto['documentos'] = []
    for d in s['tabelas']['documentos']['alterados']:
        if d.get('tipo') in ('extrato', 'fatura', 'holerite') and d.get('status') == 'aguardando leitura':
            r = chamar(cfg['url'], 'documento_obter', {'id': d['id']}, cfg['sessao'], timeout=120)
            mime = r.get('mime') or ''
            ext = '.pdf' if 'pdf' in mime else ('.png' if 'png' in mime else '.jpg')
            nome = '%s_%s%s' % (d['tipo'], d['id'], ext)
            (pasta / nome).write_bytes(base64.b64decode(r['base64']))
            manifesto['documentos'].append({'doc_id': d['id'], 'tipo': d['tipo'], 'competencia': d.get('competencia') or '', 'nome': d.get('nome'),
                                            'enviadoPor': d.get('enviadoPor'), 'quem': nome_pessoa(s, d.get('enviadoPor')), 'enviadoEm': d.get('enviadoEm'), 'arquivo': str(pasta / nome)})
            print('• documento %s (%s %s) de %s: %s' % (d['id'], d['tipo'], d.get('competencia') or '', nome_pessoa(s, d.get('enviadoPor')), nome))
    if not pend and not manifesto['documentos']:
        print('Nenhuma nota aguardando transcrição.')
    elif not pend:
        print('Nenhuma nota aguardando transcrição (mas há documentos para conferir).')
    for item in pend:
        d = item['doc']
        arquivos = []
        for i, doc in enumerate([d] + item['partes']):
            r = chamar(cfg['url'], 'documento_obter', {'id': doc['id']}, cfg['sessao'], timeout=120)
            m_ = r.get('mime') or ''
            ext = '.pdf' if 'pdf' in m_ else ('.png' if 'png' in m_ else ('.txt' if m_.startswith('text/') else '.jpg'))
            nome = '%s_parte%d%s' % (d['id'], i + 1, ext)
            (pasta / nome).write_bytes(base64.b64decode(r['base64']))
            arquivos.append(str(pasta / nome))
        info = {'doc_id': d['id'], 'enviadoPor': d.get('enviadoPor'), 'quem': nome_pessoa(s, d.get('enviadoPor')),
                'enviadoEm': d.get('enviadoEm'), 'observacoes': d.get('observacoes') or '', 'arquivos': arquivos}
        m_c = re.search(r'(?:^| · )Comentário: (.*)$', info['observacoes'])
        if m_c:  # comentário escrito junto com a foto no app (reembolsável, presente, de quem é…): seguir na transcrição
            info['comentario'] = m_c.group(1)
        textos = [Path(x).read_text(encoding='utf-8', errors='replace') for x in arquivos if x.endswith('.txt')]
        if textos:  # gasto escrito no app ("Escrever o gasto"): interpretar o texto, não há foto
            info['texto'] = '\n'.join(textos)
        manifesto['notas'].append(info)
        print('• %s — nota de %s, enviada em %s, %d foto(s): %s' % (d['id'], info['quem'], str(d.get('enviadoEm'))[:16],
                                                                    len(arquivos), ', '.join(Path(x).name for x in arquivos)))
        if info.get('comentario'):
            print('    comentário: %s' % info['comentario'])
    (pasta / 'pendentes.json').write_text(json.dumps(manifesto, ensure_ascii=False, indent=1), encoding='utf-8')
    print('Manifesto (taxonomia, lojas e regras aprendidas):', pasta / 'pendentes.json')


def montar_transcricao(t, taxonomia, lancs_existentes, forcar=False):
    """Valida o JSON da transcrição e gera IDs. Devolve (payload, avisos). Levanta ErroPC se algo estiver errado."""
    erros, avisos = [], []
    doc_id = t.get('doc_id')
    if doc_id is not None and not ID_OK.match(str(doc_id)):
        raise ErroPC('doc_id inválido.')
    tax = {(x.get('categoria'), x.get('subcategoria')) for x in taxonomia}
    lancs, refs = [], {}
    if not t.get('lancamentos'):
        raise ErroPC('A transcrição precisa de pelo menos um lançamento.')
    for i, l in enumerate(t['lancamentos']):
        rot = 'lançamento %d' % (i + 1)
        d = {k: l.get(k, '') for k in ('data', 'descricao', 'grupo', 'categoria', 'subcategoria', 'forma', 'valor', 'observacoes', 'estabelecimento')}
        d['origem'] = l.get('origem') or 'Recibo/Nota'
        d['documento'] = doc_id or ''
        if not d['descricao']:
            d['descricao'] = d['estabelecimento']
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', str(d['data'])):
            erros.append(rot + ': data deve ser AAAA-MM-DD')
        if d['grupo'] not in GRUPOS:
            erros.append(rot + ': grupo inválido (%s)' % d['grupo'])
        if d['forma'] not in FORMAS:
            erros.append(rot + ': forma inválida (%s)' % d['forma'])
        if d['origem'] not in ORIGENS:
            erros.append(rot + ': origem inválida (%s)' % d['origem'])
        if (d['categoria'], d['subcategoria']) not in tax:
            erros.append(rot + ': categoria/subcategoria inexistente (%s / %s)' % (d['categoria'], d['subcategoria']))
        try:
            d['valor'] = round(float(d['valor']), 2)
            if d['valor'] == 0:
                raise ValueError
        except (TypeError, ValueError):
            erros.append(rot + ': valor inválido')
        if not d['descricao']:
            erros.append(rot + ': descrição vazia')
        lid = novo_id('L')
        refs[str(l.get('ref') or i)] = (lid, d)
        lancs.append({'id': lid, 'dados': d})
        # mesma data + valor (+ loja) já lançado? (evita duplicar entre os canais)
        for x in lancs_existentes:
            if x.get('data') == d['data'] and isinstance(x.get('valor'), (int, float)) and abs(x['valor'] - (d['valor'] if isinstance(d['valor'], float) else 0)) < 0.005:
                msg = '%s: já existe %s em %s de R$ %.2f (%s)' % (rot, x.get('id'), x.get('data'), x['valor'], x.get('descricao'))
                (avisos if forcar else erros).append(msg + ('' if forcar else ' — use --forcar se não for duplicata'))
    itens = []
    for j, it in enumerate(t.get('itens') or []):
        rot = 'item %d' % (j + 1)
        ref = str(it.get('lancamento', '0' if len(lancs) == 1 else ''))
        if ref not in refs:
            if len(lancs) == 1:
                ref = next(iter(refs))
            else:
                erros.append(rot + ': "lancamento" deve ser a ref de um dos lançamentos')
                continue
        lid, ld = refs[ref]
        q = it.get('quantidade', 1)
        try:
            q = float(q)
            vt = round(float(it.get('valorTotal')), 2)
            vu = round(float(it['valorUnitario']), 2) if it.get('valorUnitario') not in (None, '') else round(vt / (q or 1), 2)
        except (TypeError, ValueError):
            erros.append(rot + ': quantidade/valores inválidos')
            continue
        if q <= 0:
            erros.append(rot + ': quantidade inválida')
        if not it.get('produto'):
            erros.append(rot + ': produto vazio')
        grupo = it.get('grupo') or ''
        if grupo and grupo not in GRUPOS:
            erros.append(rot + ': grupo inválido')
        itens.append({'id': novo_id('I'), 'dados': {
            'data': it.get('data') or ld['data'], 'produto': it.get('produto', ''), 'descricao': it.get('descricao', ''),
            'categoria': it.get('categoria') or ld['categoria'], 'estabelecimento': it.get('estabelecimento') or ld['estabelecimento'],
            'quantidade': q, 'valorUnitario': vu, 'valorTotal': vt, 'lancamento': lid, 'observacoes': it.get('observacoes', ''),
            'marca': it.get('marca', ''), 'unidade': it.get('unidade', ''), 'valorPadrao': it.get('valorPadrao', ''),
            'unidadePadrao': it.get('unidadePadrao', ''), 'grupo': grupo}})
    if itens:
        for ref, (lid, ld) in refs.items():
            soma = round(sum(x['dados']['valorTotal'] for x in itens if x['dados']['lancamento'] == lid), 2)
            if soma and isinstance(ld['valor'], float) and abs(soma - ld['valor']) > 0.05:
                avisos.append('soma dos itens (R$ %.2f) ≠ valor do lançamento "%s" (R$ %.2f) — ok se houve desconto/rateio' % (soma, ld['descricao'], ld['valor']))
    if erros:
        raise ErroPC('Transcrição com problemas:\n  - ' + '\n  - '.join(erros))
    return {'doc_id': doc_id, 'lancamentos': lancs, 'itens': itens}, avisos


def cmd_concluir(a):
    cfg = ler_config()
    t = json.loads(Path(a.arquivo).read_text(encoding='utf-8'))
    s = sincronizar(cfg)
    if t.get('doc_id') not in {p['doc']['id'] for p in docs_pendentes(s)}:
        raise ErroPC('A nota %s não está aguardando transcrição (já transcrita ou sem acesso).' % t.get('doc_id'))
    payload, avisos = montar_transcricao(t, s.get('taxonomia') or [], s['tabelas']['lancamentos']['alterados'], a.forcar)
    for x in avisos:
        print('aviso:', x)
    if a.simular:
        print(json.dumps(payload, ensure_ascii=False, indent=1))
        print('(simulação: nada foi gravado)')
        return
    r = chamar(cfg['url'], 'transcricao_concluir', payload, cfg['sessao'], timeout=120)
    print('Transcrição gravada: %d lançamento(s), %d item(ns), no nome de quem enviou a foto.' % (r.get('lancamentos', 0), r.get('itens', 0)))


def cmd_lancamentos(a):
    cfg = ler_config()
    s = chamar(cfg['url'], 'sincronizar', {'cursor': -1, 'assinatura': '', 'periodo': 0, 'ops': [], 'ia': True}, cfg['sessao'], timeout=180)
    lista = [{k: l.get(k) for k in ('id', 'data', 'valor', 'descricao', 'estabelecimento', 'forma', 'origem', 'categoria', 'subcategoria', 'grupo', 'observacoes')}
             for l in s['tabelas']['lancamentos']['alterados'] if (not a.de or l['data'] >= a.de) and (not a.ate or l['data'] <= a.ate)]
    lista.sort(key=lambda l: (l['data'], l['valor']))
    print(json.dumps(lista, ensure_ascii=False, indent=1))


def cmd_marcar_lido(a):
    cfg = ler_config()
    r = chamar(cfg['url'], 'documento_status', {'id': a.doc_id, 'status': 'lido', 'lancamentos': a.lancados,
                                                'observacoes': a.obs if a.obs is not None else 'Conferido pelo computador.'}, cfg['sessao'])
    print('Documento %s marcado como lido (%d lançamento(s)).' % (r['documento']['id'], a.lancados))


CAMPOS_INTERNOS = {'id', 'versao', 'seq', 'hash', 'lancadoPor', 'lancadoEm', 'alteradoPor', 'alteradoEm', '_local'}


def cmd_reclassificar(a):
    """Corrige um lançamento existente (ex.: o Adrian explicou por texto um Pix que já veio do extrato)."""
    cfg = ler_config()
    s = sincronizar(cfg)
    l = next((x for x in s['tabelas']['lancamentos']['alterados'] if x['id'] == a.lanc_id), None)
    if not l:
        raise ErroPC('lançamento não encontrado: ' + a.lanc_id)
    d = {k: v for k, v in l.items() if k not in CAMPOS_INTERNOS}
    for campo in ('categoria', 'subcategoria', 'grupo', 'descricao'):
        if getattr(a, campo):
            d[campo] = getattr(a, campo)
    if a.obs:
        d['observacoes'] = ((d.get('observacoes') or '') + ' ' + a.obs).strip()[:500]
    if d.get('grupo') not in GRUPOS:
        raise ErroPC('grupo inválido: %s' % d.get('grupo'))
    print('%s %s R$ %.2f: %s | %s/%s %s' % (l['id'], l['data'], l['valor'], d['descricao'], d['categoria'], d['subcategoria'], d['grupo']))
    if a.simular:
        print('(simulação: nada foi gravado)')
        return
    r = sincronizar(cfg, [{'op_id': novo_id('o'), 'tabela': 'lancamentos', 'acao': 'alterar', 'id': l['id'], 'versao': l['versao'], 'dados': d}])
    st = r['resultados'][0]
    if st.get('status') != 'ok':
        raise ErroPC('não gravou: %s' % st)
    print('Lançamento atualizado.')


def cmd_lancar(a):
    """Grava notas que não vieram de foto do app (ex.: transcritas na conversa do claude.ai) como lançamentos + itens."""
    cfg = ler_config()
    bruto = json.loads(Path(a.arquivo).read_text(encoding='utf-8'))
    notas = bruto if isinstance(bruto, list) else [bruto]
    s = sincronizar(cfg)
    existentes = list(s['tabelas']['lancamentos']['alterados'])
    ops, resumo = [], []
    for n, t in enumerate(notas, 1):
        t = dict(t)
        t.pop('doc_id', None)
        if t.get('documento'):  # lançamentos vindos de um extrato/fatura enviado pelo app ficam ligados a ele
            t['doc_id'] = t.pop('documento')
        try:
            payload, avisos = montar_transcricao(t, s.get('taxonomia') or [], existentes, a.forcar)
        except ErroPC as e:
            raise ErroPC('nota %d (%s): %s' % (n, t.get('nota') or '', e))
        for x in avisos:
            print('aviso (nota %d):' % n, x)
        for l in payload['lancamentos']:
            ops.append({'op_id': novo_id('o'), 'tabela': 'lancamentos', 'acao': 'criar', 'id': l['id'], 'dados': l['dados']})
            existentes.append(dict(l['dados'], id=l['id']))  # evita duplicar dentro do próprio arquivo
        for it in payload['itens']:
            ops.append({'op_id': novo_id('o'), 'tabela': 'itens', 'acao': 'criar', 'id': it['id'], 'dados': it['dados']})
        resumo.append('%s: %d lançamento(s), R$ %.2f, %d item(ns)' % (t.get('nota') or 'nota %d' % n, len(payload['lancamentos']),
                                                                    sum(l['dados']['valor'] for l in payload['lancamentos']), len(payload['itens'])))
    if a.simular:
        print(json.dumps(ops, ensure_ascii=False, indent=1))
        print('(simulação: nada foi gravado)')
        return
    r = sincronizar(cfg, ops)
    ruins = [x for x in (r.get('resultados') or []) if x.get('status') != 'ok']
    for linha in resumo:
        print('•', linha)
    if ruins:
        raise ErroPC('%d de %d operações não gravaram: %s' % (len(ruins), len(ops), '; '.join('%s %s' % (x.get('status'), x.get('mensagem') or '') for x in ruins[:5])))
    print('Gravado: %d operação(ões) na planilha do app.' % len(ops))


def cmd_melhorias(a):
    cfg = ler_config()
    s = sincronizar(cfg)
    lista = s['tabelas'].get('melhorias', {}).get('alterados', [])
    eu = str((s.get('pessoa') or {}).get('email') or '').lower()
    # crivo do mestre (melhoria de 12/12/2026): sugestão de outra pessoa ainda "nova" = aguardando aprovação; não executar
    aguardando = [m for m in lista if (m.get('status') or 'nova') == 'nova' and str(m.get('criadoPor') or '').lower() != eu]
    if not a.todas:
        lista = [m for m in lista if (m.get('status') or 'nova') in ('nova', 'em análise') and m not in aguardando]
    lista.sort(key=lambda m: str(m.get('criadoEm') or ''))
    if aguardando and not a.json:
        print('Aguardando aprovação do mestre no app (NÃO executar antes de aprovar): %d' % len(aguardando))
        for m in aguardando:
            print('   - %s — %s [id %s]' % (m.get('texto'), nome_pessoa(s, m.get('criadoPor')), m['id']))
        print()
    if a.json:
        print(json.dumps(lista, ensure_ascii=False, indent=1))
        return
    if not lista:
        print('Nenhuma melhoria %s.' % ('anotada' if a.todas else 'aberta'))
        return
    print('Melhorias do app (%d)%s' % (len(lista), '' if a.todas else ' — abertas'))
    for i, m in enumerate(lista, 1):
        print('%d. [%s] %s%s — %s, %s [id %s]' % (i, m.get('status') or 'nova', '(%s) ' % m['tela'] if m.get('tela') else '', m.get('texto'),
                                                   nome_pessoa(s, m.get('criadoPor')), str(m.get('criadoEm') or '')[:10], m['id']))
        if m.get('resposta'):
            print('   resposta: ' + m['resposta'])


def cmd_marcar(a):
    if a.status not in STATUS_MELHORIA:
        raise ErroPC('Status deve ser um de: ' + ', '.join(STATUS_MELHORIA))
    cfg = ler_config()
    s = sincronizar(cfg)
    m = next((x for x in s['tabelas'].get('melhorias', {}).get('alterados', []) if x['id'] == a.id), None)
    if not m:
        raise ErroPC('Melhoria %s não encontrada.' % a.id)
    dados = {'texto': m.get('texto'), 'tela': m.get('tela') or '', 'status': a.status,
             'resposta': a.resposta if a.resposta is not None else (m.get('resposta') or '')}
    op = {'op_id': novo_id('o'), 'tabela': 'melhorias', 'acao': 'alterar', 'id': m['id'], 'versao': m.get('versao'), 'dados': dados}
    r = sincronizar(cfg, [op])
    res = (r.get('resultados') or [{}])[0]
    if res.get('status') != 'ok':
        raise ErroPC('Não gravou: %s %s' % (res.get('status'), res.get('mensagem') or ''))
    print('Melhoria %s marcada como "%s".' % (m['id'], a.status))


def cmd_sair(a):
    cfg = ler_config()
    try:
        chamar(cfg['url'], 'sair', {}, cfg['sessao'])
    finally:
        (pasta_config() / 'pc.json').unlink(missing_ok=True)
    print('Computador desconectado.')


def main(argv=None):
    ap = argparse.ArgumentParser(description='Controle de gastos — ferramenta do computador (Claude Code).')
    sp = ap.add_subparsers(dest='cmd', required=True)
    p = sp.add_parser('conectar'); p.add_argument('codigo'); p.set_defaults(f=cmd_conectar)
    p = sp.add_parser('status'); p.set_defaults(f=cmd_status)
    p = sp.add_parser('pendentes'); p.add_argument('--pasta'); p.set_defaults(f=cmd_pendentes)
    p = sp.add_parser('concluir'); p.add_argument('arquivo'); p.add_argument('--forcar', action='store_true')
    p.add_argument('--simular', action='store_true'); p.set_defaults(f=cmd_concluir)
    p = sp.add_parser('lancamentos'); p.add_argument('--de'); p.add_argument('--ate'); p.set_defaults(f=cmd_lancamentos)
    p = sp.add_parser('marcar-lido'); p.add_argument('doc_id'); p.add_argument('--lancados', type=int, default=0); p.add_argument('--obs')
    p.set_defaults(f=cmd_marcar_lido)
    p = sp.add_parser('reclassificar'); p.add_argument('lanc_id')
    for c in ('--categoria', '--subcategoria', '--grupo', '--descricao', '--obs'):
        p.add_argument(c)
    p.add_argument('--simular', action='store_true'); p.set_defaults(f=cmd_reclassificar)
    p = sp.add_parser('lancar'); p.add_argument('arquivo'); p.add_argument('--forcar', action='store_true')
    p.add_argument('--simular', action='store_true'); p.set_defaults(f=cmd_lancar)
    p = sp.add_parser('melhorias'); p.add_argument('--todas', action='store_true'); p.add_argument('--json', action='store_true')
    p.set_defaults(f=cmd_melhorias)
    p = sp.add_parser('marcar-melhoria'); p.add_argument('id'); p.add_argument('status'); p.add_argument('--resposta')
    p.set_defaults(f=cmd_marcar)
    p = sp.add_parser('sair'); p.set_defaults(f=cmd_sair)
    a = ap.parse_args(argv)
    try:
        a.f(a)
    except ErroPC as e:
        print('ERRO:', e, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass
    sys.exit(main())
