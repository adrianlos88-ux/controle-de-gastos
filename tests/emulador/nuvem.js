/* Nuvem de teste: cria contas emuladas e faz pedidos ao porteiro como o app faria. */
(function (global) {
  'use strict';
  const E = global.EmuladorGAS;
  let fonte = null;

  async function carregarFonte() {
    if (!fonte) fonte = await (await fetch('/porteiro/Porteiro.gs', { cache: 'no-store' })).text();
    return fonte;
  }

  function rodar(estado, expressao, extras) { return E.executar(fonte, estado, expressao, extras); }

  /** Pedido HTTP emulado: corpo (string) → texto da resposta (como o fetch receberia). */
  function pedidoBruto(estado, corpo) {
    const saida = rodar(estado, 'doPost(__e)', { __e: { postData: { contents: corpo } } });
    return saida.getContent();
  }

  function pedido(estado, acao, dados, sessao) {
    return JSON.parse(pedidoBruto(estado, JSON.stringify({ v: 1, acao, sessao, dados })));
  }

  function segredoDoCodigo(codigo) { return String(codigo).split('.')[2]; }

  /** Cria a conta completa (planilha configurada + celular do mestre conectado). */
  async function novaConta(opcoes) {
    await carregarFonte();
    opcoes = opcoes || {};
    const estado = E.novoEstado(opcoes);
    estado.planilhaAtiva = E.criarPlanilha(estado, 'Planilha sem título');
    rodar(estado, 'configurarConta()');
    rodar(estado, "comCadeado(function(){ definirConfig('url_app', 'https://app.exemplo.com'); definirConfig('nome_casa', 'Casa Teste'); })");
    const codigo = rodar(estado, 'comCadeado(function(){ return criarConvite(emailMestre(), emailMestre()); })');
    const r = pedido(estado, 'resgatar_convite', { codigo: segredoDoCodigo(codigo), aparelho: 'iPhone mestre' });
    if (!r.ok) throw new Error('falha ao conectar mestre: ' + JSON.stringify(r));
    return { estado, sessaoMestre: r.dados.sessao, codigoMestre: codigo };
  }

  /** Mestre convida e o convidado conecta um aparelho. */
  function conectarConvidado(conta, email, permissoes, restritas) {
    const c = pedido(conta.estado, 'pessoa_convidar', { email, nome: email.split('@')[0], permissoes, restritas, enviarEmail: true }, conta.sessaoMestre);
    if (!c.ok) throw new Error('convite falhou: ' + JSON.stringify(c));
    const r = pedido(conta.estado, 'resgatar_convite', { codigo: segredoDoCodigo(c.dados.codigo), aparelho: 'Android ' + email }, undefined);
    if (!r.ok) throw new Error('resgate falhou: ' + JSON.stringify(r));
    return r.dados.sessao;
  }

  /** Lê a aba como o mestre veria no Google Planilhas (valores brutos). */
  function aba(estado, nome) {
    const p = estado.planilhas[estado.planilhaAtiva];
    const a = p.abas.find((x) => x.nome === nome);
    return a ? a.valores : null;
  }

  /** Simula o mestre editando uma célula na planilha (pelo nome da coluna). */
  function editarCelula(estado, nomeAba, linha, coluna, valor) {
    const p = estado.planilhas[estado.planilhaAtiva];
    const a = p.abas.find((x) => x.nome === nomeAba);
    const j = a.valores[0].indexOf(coluna);
    if (j < 0) throw new Error('coluna ' + coluna);
    a.valores[linha - 1][j] = valor;
  }

  // ───── Persistência para testes ponta a ponta (vários "aparelhos" = várias abas do navegador) ─────
  const CHAVE = 'emulador-nuvem';
  function carregarPersistido() { const s = localStorage.getItem(CHAVE); return s ? E.desserializar(s) : null; }
  function salvarPersistido(estado) { localStorage.setItem(CHAVE, E.serializar(estado)); }

  global.NuvemTeste = { carregarFonte, rodar, pedido, pedidoBruto, novaConta, conectarConvidado, aba, editarCelula, segredoDoCodigo,
    carregarPersistido, salvarPersistido, CHAVE };
})(typeof window !== 'undefined' ? window : globalThis);
