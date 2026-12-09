/* Testes do módulo comum (regras compartilhadas app ↔ porteiro). */
(function () {
  const C = window.Comum;

  teste('comum: parseValor aceita formatos brasileiros e rejeita lixo', () => {
    igual(C.parseValor('1.234,56'), 1234.56);
    igual(C.parseValor('R$ 12,50'), 12.5);
    igual(C.parseValor('12.50'), 12.5);
    igual(C.parseValor('-3.060,00'), -3060);
    igual(C.parseValor('8.599,41-'), -8599.41);
    igual(C.parseValor(7), 7);
    ok(isNaN(C.parseValor('abc')), 'abc');
    ok(isNaN(C.parseValor('')), 'vazio');
    ok(isNaN(C.parseValor('1,2,3')), '1,2,3');
    ok(isNaN(C.parseValor(Infinity)), 'infinito');
  });

  teste('comum: datas e meses', () => {
    ok(C.dataValida('2026-02-28'));
    ok(!C.dataValida('2026-02-30'));
    ok(!C.dataValida('2026-13-01'));
    ok(!C.dataValida('07/12/2026'));
    igual(C.somarMeses('2026-01', -1), '2025-12');
    igual(C.somarMeses('2026-11', 3), '2027-02');
    igual(C.diffDias('2026-12-01', '2026-12-31'), 30);
    igual(C.somarDias('2026-12-31', 1), '2027-01-01');
  });

  teste('comum: normalização de estabelecimento tira prefixos de maquininha', () => {
    igual(C.normalizarEstab('MP*SHELLBOX OSASCO'), 'SHELLBOX OSASCO');
    igual(C.normalizarEstab('DL *UberRides Sao Paulo'), 'UBERRIDES SAO PAULO');
    igual(C.normalizarEstab('PIX ENVIADO DES: ACADEMIA EXEMPLO'), 'ACADEMIA EXEMPLO');
    igual(C.normalizarEstab('  Café   São José '), 'CAFE SAO JOSE');
  });

  teste('comum: casar estabelecimento por padrão aprendido e por CNPJ', () => {
    const estabs = [{ padrao: 'FULANO COMERCIO', nome: 'Loja Exemplo' }, { padrao: 'MERCADO SOL', nome: 'Mercado Sol' },
      { padrao: 'X', cnpj: '12345678000190', nome: 'Loja CNPJ' }];
    igual(C.casarEstabelecimento('FULANO COMERCIO CIDADE', estabs).nome, 'Loja Exemplo');
    igual(C.casarEstabelecimento('MERCADO SOL FILIAL CIDADE', estabs).nome, 'Mercado Sol');
    igual(C.casarEstabelecimento('qualquer', estabs, '12.345.678/0001-90').nome, 'Loja CNPJ');
    igual(C.casarEstabelecimento('LOJA DESCONHECIDA', estabs), null);
  });

  teste('comum: classificação automática essencial/não essencial', () => {
    igual(C.classificarGrupo('REFRIGERANTE COCA COLA 2L').grupo, 'Não essencial');
    igual(C.classificarGrupo('Sorvete Kimyto 2L').grupo, 'Não essencial');
    igual(C.classificarGrupo('ARROZ TIO JOAO 5KG').grupo, 'Essencial');
    igual(C.classificarGrupo('Batata Inglesa kg').grupo, 'Essencial');
    const r = C.classificarGrupo('ARROZ TIO JOAO 5KG', [{ padrao: 'TIO JOAO', grupo: 'Não essencial' }]);
    igual([r.grupo, r.fonte], ['Não essencial', 'aprendido'], 'regra aprendida tem prioridade');
  });

  teste('comum: permissões — editar liga ver; chaves desconhecidas ignoradas', () => {
    const p = C.normalizarPermissoes({ lanc_outros_editar: true, hackear: true, metas_ver: 'sim' });
    ok(p.lanc_outros_ver === true, 'editar ⇒ ver');
    ok(!('hackear' in p), 'sem chave estranha');
    ok(p.metas_ver === false, 'só true booleano liga');
    igual(Object.keys(C.permissoesTotais()).length, C.PERMISSOES.length);
  });

  teste('comum: categorias restritas', () => {
    ok(C.restrita('Saúde', 'Farmácia', ['Saúde']));
    ok(C.restrita('Lazer', 'Viagens', ['Lazer/Viagens']));
    ok(!C.restrita('Lazer', 'Cervejaria', ['Lazer/Viagens']));
    igual(C.parseRestritas('Saúde; Lazer/Viagens\n'), ['Saúde', 'Lazer/Viagens']);
  });

  teste('comum: validação de lançamento', () => {
    const tax = C.indiceTaxonomia(C.taxonomiaPadrao());
    const base = { data: '2026-12-05', descricao: 'Teste', grupo: 'Essencial', categoria: 'Alimentação', subcategoria: 'Mercado', forma: 'Pix', origem: 'Manual', valor: '10,50' };
    const r = C.validarLancamento(base, tax);
    ok(r.ok, JSON.stringify(r.erros)); igual(r.l.valor, 10.5);
    ok(!C.validarLancamento(Object.assign({}, base, { valor: 0 }), tax).ok, 'valor zero');
    ok(!C.validarLancamento(Object.assign({}, base, { categoria: 'Inventada' }), tax).ok, 'categoria inventada');
    ok(!C.validarLancamento(Object.assign({}, base, { forma: 'Cheque' }), tax).ok, 'forma inválida');
    ok(!C.validarLancamento(Object.assign({}, base, { data: '2026-02-31' }), tax).ok, 'data inválida');
    ok(!C.validarLancamento(Object.assign({}, base, { documento: '../x' }), tax).ok, 'documento inválido');
    ok(!C.validarLancamento(Object.assign({}, base, { valor: 1e9 }), tax).ok, 'valor absurdo');
    igual(C.validarLancamento(Object.assign({}, base, { descricao: 'x'.repeat(500) }), tax).l.descricao.length, 200);
  });

  teste('comum: parcelas reconhecidas só com a palavra parcela', () => {
    igual(C.parcela('Academia Modelo - matrícula (parcela 3/12)').n, 3);
    igual(C.parcela('Vivo Easy Anual - parcela 05/12 (plano celular)').total, 12);
    igual(C.parcela('Compra 12/10 no mercado'), null);
    igual(C.parcela('parcela 13/12'), null);
    igual(C.parcela('Academia Modelo (parcela 3/12)').base, C.parcela('Academia Modelo (parcela 4/12)').base);
  });

  function dvChave(c43) {
    const pesos = [2, 3, 4, 5, 6, 7, 8, 9]; let s = 0;
    for (let i = 42, k = 0; i >= 0; i--, k++) s += Number(c43[i]) * pesos[k % 8];
    const r = s % 11; return r < 2 ? 0 : 11 - r;
  }
  teste('comum: chave da NFC-e (44 dígitos, dígito verificador)', () => {
    const c43 = '4226121234567800019065001000012345100000001';
    const chave = c43 + dvChave(c43);
    const r = C.validarChave(chave);
    ok(r.ok, r.motivo); igual([r.uf, r.ano, r.mes, r.cnpj, r.modelo], ['SC', 2026, 12, '12345678000190', '65']);
    const errada = c43 + ((dvChave(c43) + 1) % 10);
    ok(!C.validarChave(errada).ok, 'DV errado');
    ok(!C.validarChave('123').ok, 'curta');
  });

  teste('comum: marca e unidade a partir da descrição', () => {
    igual(C.marcaDe('Leite Prot. 10g Molico Zero Lactose 1L'), 'Molico');
    const t = C.tamanhoDe('Leite Prot. 10g Molico Zero Lactose 1L', 1);
    igual([t.tamanho, t.unidadePadrao], [1, 'L'], 'usa o último tamanho citado');
    igual(C.tamanhoDe('Doritos 160g', 1).tamanho, 0.16);
    igual(C.tamanhoDe('Papel Hig. Mili c/18', 1).unidadePadrao, 'un');
    igual(C.tamanhoDe('Banana prata', 1.234).unidadePadrao, 'kg');
    igual(C.tamanhoDe('Calça jeans', 1), null);
    igual(C.produtoGenerico('PEITO FRANGO EXCELSIOR KG'), 'Peito frango');
    igual(C.produtoGenerico('CEBOLA KG PROMOCAO'), 'Cebola');
  });

  teste('comum: previsão — conta fixa, variável, anual e parcela', () => {
    const linhas = [];
    const hoje = '2026-12-07';
    for (let k = 1; k <= 12; k++) {
      const mes = C.somarMeses('2026-12', -k);
      linhas.push({ data: mes + '-10', categoria: 'Moradia', subcategoria: 'Condomínio', valor: 520 + (k % 3), descricao: 'Condomínio' });
      linhas.push({ data: mes + '-05', categoria: 'Alimentação', subcategoria: 'Mercado', valor: 300, descricao: 'Mercado' });
      linhas.push({ data: mes + '-15', categoria: 'Alimentação', subcategoria: 'Mercado', valor: 350 + k * 10, descricao: 'Mercado' });
      linhas.push({ data: mes + '-25', categoria: 'Alimentação', subcategoria: 'Mercado', valor: 200, descricao: 'Mercado' });
    }
    linhas.push({ data: '2025-12-15', categoria: 'Moradia', subcategoria: 'IPTU', valor: 800, descricao: 'IPTU' });
    linhas.push({ data: '2026-11-01', categoria: 'Saúde', subcategoria: 'Academia', valor: 255, descricao: 'Academia Modelo (parcela 3/12)' });
    const pad = C.calcularPadroes(linhas, hoje);
    const porChave = {}; pad.forEach((p) => { porChave[p.chave] = p; });
    ok(porChave['fixa:Moradia|Condomínio'], 'condomínio é conta fixa');
    ok(porChave['variavel:Alimentação|Mercado'], 'mercado é variável');
    ok(porChave['anual:Moradia|IPTU'], 'IPTU anual');
    const parc = pad.find((p) => p.tipo === 'parcela');
    ok(parc && parc.parcela === '4/12', 'parcela 4/12 prevista');
    ok(!porChave['fixa:Saúde|Academia'], 'parcela não vira conta fixa');
    const pend = C.calcularPendentes(pad, { 'Alimentação|Mercado': 400 }, {}, hoje);
    const condo = pend.find((p) => p.subcategoria === 'Condomínio');
    ok(condo && condo.valor > 500, 'condomínio pendente');
    const pend2 = C.calcularPendentes(pad, { 'Moradia|Condomínio': 521 }, { 'anual:Moradia|IPTU': true }, hoje);
    ok(!pend2.find((p) => p.subcategoria === 'Condomínio'), 'condomínio pago some');
    ok(!pend2.find((p) => p.subcategoria === 'IPTU'), '"não vem este mês" some');
    const atrasada = C.calcularPendentes(pad, {}, {}, '2026-12-20').find((p) => p.subcategoria === 'Condomínio');
    ok(atrasada.atrasada, 'dia 10 passou → costuma vir e não veio');
    const cartao = [];
    for (let k = 1; k <= 12; k++) cartao.push({ data: C.somarMeses('2026-12', -k) + '-03', categoria: 'Carro', subcategoria: 'Seguro', valor: 251.64, descricao: 'Allianz', origem: 'Fatura Cartão' });
    const pc = C.calcularPendentes(C.calcularPadroes(cartao, '2026-12-20'), {}, {}, '2026-12-20')[0];
    ok(pc && !pc.atrasada && /fatura/.test(pc.base), 'conta paga no cartão não é dada como atrasada');
  });

  teste('comum: previsão com pouco histórico não inventa', () => {
    const pad = C.calcularPadroes([{ data: '2026-11-10', categoria: 'Moradia', subcategoria: 'Luz', valor: 300, descricao: 'Luz' }], '2026-12-07');
    igual(pad.filter((p) => p.tipo !== 'anual').length, 0);
  });

  teste('comum: bloqueio de escopo do assistente', () => {
    ok(C.foraDoEscopo('Quanto a empresa pagou este mês?'));
    ok(C.foraDoEscopo('qual meu saldo'));
    ok(C.foraDoEscopo('quanto deu de rendimento o apê?'));
    ok(!C.foraDoEscopo('Quanto gastei com Pix este mês?'));
    ok(!C.foraDoEscopo('confira se paguei a conta de luz de agosto'));
  });
})();
