/* Painel de testes ponta a ponta: cria a "nuvem" emulada com dados de exemplo (fictícios) e abre dois aparelhos. */
(function () {
  'use strict';
  const N = window.NuvemTeste, C = window.Comum;
  const log = (t) => { const el = document.getElementById('log'); el.textContent = new Date().toLocaleTimeString() + ' ' + t + '\n' + el.textContent; };
  const HOJE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const MES = HOJE.slice(0, 7);

  let semente = 42;
  const rnd = () => { semente = (semente * 1103515245 + 12345) % 2147483648; return semente / 2147483648; };
  const entre = (a, b) => Math.round((a + rnd() * (b - a)) * 100) / 100;
  const dia = (mes, d) => mes + '-' + String(Math.min(d, C.diasNoMes(mes))).padStart(2, '0');
  let n = 0;
  const id = (p) => p + 'demo' + (++n).toString(36).padStart(6, '0') + 'x';

  function dadosExemplo() {
    const ops = [];
    const lanc = (o) => { const i = id('L'); ops.push({ op_id: 'o' + i, tabela: 'lancamentos', acao: 'criar', id: i, dados: Object.assign({ grupo: 'Essencial', forma: 'Crédito', origem: 'Manual', observacoes: '', estabelecimento: '' }, o) }); return i; };
    const item = (o) => { const i = id('I'); ops.push({ op_id: 'o' + i, tabela: 'itens', acao: 'criar', id: i, dados: o }); };
    const PRODUTOS = [['Leite', 'LEITE MOLICO ZERO 1L', 9.2, 'Molico', 4], ['Arroz', 'ARROZ TIO JOAO 5KG', 27.9, 'Tio João', 1], ['Café', 'CAFE PILAO 500G', 21.9, 'Pilão', 1],
      ['Banana', 'BANANA PRATA KG', 5.4, '', 1.2], ['Ovos', 'OVOS VERMELHOS C/10', 9.5, '', 2], ['Detergente', 'DETERGENTE LIMPOL 500ML', 2.9, 'Limpol', 3], ['Refrigerante', 'REFRIGERANTE COCA COLA 2L', 10.9, 'Coca-Cola', 1]];
    const LOJAS = [['Mercado Sol', 1.0], ['Mercado Lua', 0.95], ['Mercado Mar', 1.07]];
    for (let k = 14; k >= 0; k--) {
      const mes = C.somarMeses(MES, -k);
      const corrente = k === 0;
      const ate = corrente ? Number(HOJE.slice(8, 10)) : 31;
      const se = (d, fn) => { if (d <= ate) fn(); };
      se(10, () => lanc({ data: dia(mes, 10), descricao: 'Condomínio Residencial', categoria: 'Moradia', subcategoria: 'Condomínio', forma: 'Boleto', valor: entre(520, 540), origem: 'Extrato Bancário' }));
      if (!corrente) lanc({ data: dia(mes, 12), descricao: 'Conta de luz', categoria: 'Moradia', subcategoria: 'Luz', forma: 'Débito', valor: entre(290, 410), origem: 'Extrato Bancário', estabelecimento: 'COMPANHIA DE LUZ' });
      se(7, () => lanc({ data: dia(mes, 7), descricao: 'Operadora de telefone', categoria: 'Moradia', subcategoria: 'Telefone/Celular', forma: 'Débito', valor: 60, origem: 'Extrato Bancário' }));
      se(5, () => lanc({ data: dia(mes, 5), descricao: 'Plano de saúde (holerite)', categoria: 'Saúde', subcategoria: 'Plano de Saúde', forma: 'Desconto em Folha', valor: 400, origem: 'Holerite' }));
      se(15, () => lanc({ data: dia(mes, 15), descricao: 'Academia Exemplo', categoria: 'Saúde', subcategoria: 'Academia', forma: 'Pix', valor: 100, origem: 'Extrato Bancário', estabelecimento: 'ACADEMIA EXEMPLO' }));
      se(6, () => lanc({ data: dia(mes, 6), descricao: 'IRRF (holerite)', categoria: 'Impostos', subcategoria: 'IRRF', forma: 'Desconto em Folha', valor: 1000, origem: 'Holerite' }));
      [3, 9, 16, 23, 28].forEach((d, j) => se(d, () => {
        const loja = LOJAS[(k + j) % 3];
        const valor = entre(120, 420);
        const l = lanc({ data: dia(mes, d), descricao: loja[0] + ' - mercado', categoria: 'Alimentação', subcategoria: 'Mercado', valor, origem: 'Recibo/Nota', estabelecimento: loja[0] });
        if (j < 3) PRODUTOS.forEach((p, i) => {
          if ((i + j) % 2) return;
          const vu = Math.round(p[2] * loja[1] * (1 + 0.006 * (14 - k)) * 100) / 100;
          const t = C.tamanhoDe(p[1], p[4]);
          item({ data: dia(mes, d), produto: p[0], descricao: p[1], categoria: 'Alimentação', estabelecimento: loja[0], quantidade: p[4], valorUnitario: vu,
            valorTotal: Math.round(vu * p[4] * 100) / 100, lancamento: l, observacoes: '', marca: p[3], unidade: t ? t.texto : '', valorPadrao: t ? Math.round(vu / t.tamanho * 100) / 100 : '',
            unidadePadrao: t ? 'R$/' + t.unidadePadrao : '', grupo: p[0] === 'Refrigerante' ? 'Não essencial' : 'Essencial' });
        });
      }));
      [4, 18].forEach((d) => se(d, () => lanc({ data: dia(mes, d), descricao: 'Posto Azul - gasolina', categoria: 'Carro', subcategoria: 'Combustível', valor: entre(250, 340), origem: 'Recibo/Nota', estabelecimento: 'POSTO AZUL' })));
      [8, 21].forEach((d) => se(d, () => lanc({ data: dia(mes, d), descricao: 'Restaurante Exemplo', categoria: 'Alimentação', subcategoria: 'Restaurante', valor: entre(55, 160), estabelecimento: 'RESTAURANTE EXEMPLO' })));
      [11, 25].forEach((d) => se(d, () => lanc({ data: dia(mes, d), descricao: 'Padaria Exemplo', categoria: 'Alimentação', subcategoria: 'Padaria', grupo: 'Não essencial', valor: entre(20, 80) })));
      se(13, () => lanc({ data: dia(mes, 13), descricao: 'Drogaria', categoria: 'Saúde', subcategoria: 'Farmácia', valor: entre(40, 140) }));
      se(19, () => lanc({ data: dia(mes, 19), descricao: 'Netflix', categoria: 'Lazer', subcategoria: 'Hobbies/Entretenimento', grupo: 'Não essencial', valor: 44.9 }));
      if (k % 4 === 1) lanc({ data: dia(mes, 22), descricao: 'Dentista', categoria: 'Saúde', subcategoria: 'Consultas/Tratamentos', forma: 'Pix', valor: 200 });
      if (k === 12) lanc({ data: dia(mes, 15), descricao: 'IPTU anual', categoria: 'Moradia', subcategoria: 'IPTU', forma: 'Boleto', valor: 600 });
      if (k <= 3 && k >= 1) lanc({ data: dia(mes, 1), descricao: 'Academia Modelo - matrícula (parcela ' + (4 - k) + '/12)', categoria: 'Saúde', subcategoria: 'Academia', valor: 90, origem: 'Fatura Cartão' });
      if (k === 2) lanc({ data: dia(mes, 20), descricao: 'Almoço com cliente (empresa reembolsa)', categoria: 'Alimentação', subcategoria: 'Restaurante', grupo: 'Reembolsável', valor: 98 });
    }
    [['Alimentação', 2000], ['Moradia', 1000], ['Saúde', 900], ['Carro', 700], ['Lazer', 200]].forEach(([c, val]) =>
      ops.push({ op_id: 'om' + c, tabela: 'metas', acao: 'criar', id: id('M'), dados: { categoria: c, subcategoria: '', valor: val } }));
    [['MERCADO SOL', 'Mercado Sol', 'Alimentação', 'Mercado'], ['POSTO AZUL', 'Posto Azul', 'Carro', 'Combustível'], ['ACADEMIA EXEMPLO', 'Academia Exemplo', 'Saúde', 'Academia']].forEach(([p, nome, c, s]) =>
      ops.push({ op_id: 'oe' + p, tabela: 'estabelecimentos', acao: 'criar', id: id('E'), dados: { padrao: p, nome, categoria: c, subcategoria: s, grupo: 'Essencial' } }));
    ['Leite', 'Café', 'Pão'].forEach((it) => ops.push({ op_id: 'oc' + it, tabela: 'compras', acao: 'criar', id: id('C'), dados: { item: it, marca: '', quantidade: '', marcado: false, observacoes: '' } }));
    return ops;
  }

  async function criar() {
    semente = 42; n = 0;
    await N.carregarFonte();
    const conta = await N.novaConta({ dono: 'mestre@exemplo.com' });
    const ops = dadosExemplo();
    for (let i = 0; i < ops.length; i += 250) {
      const r = N.pedido(conta.estado, 'sincronizar', { cursor: -1, ops: ops.slice(i, i + 250), periodo: 13 }, conta.sessaoMestre);
      if (!r.ok) throw new Error(JSON.stringify(r));
      const rec = r.dados.resultados.filter((x) => x.status !== 'ok');
      if (rec.length) log('recusados no seed: ' + JSON.stringify(rec.slice(0, 3)));
    }
    N.rodar(conta.estado, "(function(){ var p = obterPessoa('mestre@exemplo.com'); p.nome = 'Mestre'; tabelaPessoas().escreverLinha(p); })()");
    const cm = N.rodar(conta.estado, 'comCadeado(function(){ return criarConvite(emailMestre(), emailMestre()); })');
    const perms = C.permissoesPadrao();
    const cf = N.pedido(conta.estado, 'pessoa_convidar', { email: 'bia@exemplo.com', nome: 'Bia', permissoes: perms, restritas: ['Saúde/Consultas/Tratamentos'], enviarEmail: true }, conta.sessaoMestre);
    N.salvarPersistido(conta.estado);
    document.getElementById('codigo-mestre').value = cm;
    document.getElementById('codigo-bia').value = cf.dados.codigo;
    log('nuvem criada: ' + ops.length + ' operações de exemplo; convites gerados');
  }

  async function apagarTudo() {
    localStorage.removeItem(N.CHAVE);
    for (const nome of ['cg-teste-mestre', 'cg-teste-bia', 'cg-teste-a']) await new Promise((ok) => { const r = indexedDB.deleteDatabase(nome); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
    log('tudo apagado');
  }

  function abrir(quem) {
    const codigo = document.getElementById('codigo-' + quem).value.trim();
    const fr = document.getElementById('fr-' + quem);
    fr.src = '/tests/e2e.html?aparelho=' + quem + (codigo ? '#convite=' + encodeURIComponent(codigo) : '');
  }

  function editarPlanilha() {
    const est = N.carregarPersistido();
    const aba = N.aba(est, 'Lançamentos');
    const j = aba[0].indexOf('Valor (R$)');
    aba[aba.length - 1][j] = Number(aba[aba.length - 1][j]) + 1000;
    N.salvarPersistido(est);
    log('mestre editou na planilha: último lançamento +R$ 1.000 (' + aba[aba.length - 1][aba[0].indexOf('Descrição')] + ')');
  }

  function verPlanilha() {
    const est = N.carregarPersistido();
    const out = document.getElementById('planilha');
    out.textContent = '';
    ['Pessoas', 'Lançamentos', 'Registro'].forEach((nome) => {
      const a = N.aba(est, nome) || [];
      out.textContent += '== ' + nome + ' (' + (a.length - 1) + ' linhas)\n' + a.slice(0, 1).concat(a.slice(-6)).map((l) => l.map((x) => x instanceof Date ? x.toISOString().slice(0, 16) : String(x)).join(' | ')).join('\n') + '\n\n';
    });
  }

  document.getElementById('criar').addEventListener('click', () => criar().catch((e) => log('ERRO ' + e.message)));
  document.getElementById('apagar').addEventListener('click', apagarTudo);
  document.getElementById('abrir-mestre').addEventListener('click', () => abrir('mestre'));
  document.getElementById('abrir-bia').addEventListener('click', () => abrir('bia'));
  document.getElementById('offline').addEventListener('change', (e) => { localStorage.setItem('emulador-offline', e.target.checked ? '1' : '0'); log(e.target.checked ? 'nuvem fora do ar (sem internet)' : 'nuvem de volta'); });
  document.getElementById('editar').addEventListener('click', editarPlanilha);
  document.getElementById('ver').addEventListener('click', verPlanilha);
  document.getElementById('offline').checked = localStorage.getItem('emulador-offline') === '1';
  window.PainelTeste = { criar, apagarTudo, abrir, editarPlanilha, verPlanilha };
})();
