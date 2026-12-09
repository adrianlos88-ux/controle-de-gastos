/* Porteiro — configuração inicial pelo menu da planilha (só o mestre, dono da planilha, usa). */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Controle de gastos')
    .addItem('1. Configurar a conta', 'menuConfigurar')
    .addItem('2. Endereços do app e do porteiro', 'menuEnderecos')
    .addItem('3. Conectar meu celular', 'menuConectarCelular')
    .addSeparator()
    .addItem('Lançar o que está em "Entrada de Despesas"', 'menuProcessarEntradas')
    .addItem('Importar planilha antiga…', 'menuImportar')
    .addItem('Fazer backup agora', 'menuBackup')
    .addToUi();
}

var FORMATOS = { t: '@', n: '#,##0.00', i: '0', d: 'dd/mm/yyyy', dh: 'dd/mm/yyyy hh:mm', b: '@' };

function prepararAba(ss, chave) {
  var def = ABAS[chave];
  var cols = chave === 'pessoas' ? colunasPessoas() : def.colunas;
  var sh = ss.getSheetByName(def.nome);
  var nova = false;
  if (!sh) { sh = ss.insertSheet(def.nome); nova = true; }
  var ultCol = Math.max(sh.getLastColumn(), 1);
  var cab = sh.getRange(1, 1, 1, ultCol).getValues()[0].map(function (v) { return String(v).trim(); });
  var faltando = cols.filter(function (c) { return cab.indexOf(c[1]) < 0; });
  if (faltando.length) {
    var ini = (cab.length === 1 && cab[0] === '') ? 1 : cab.length + 1;
    if (ini + faltando.length - 1 > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), ini + faltando.length - 1 - sh.getMaxColumns());
    sh.getRange(1, ini, 1, faltando.length).setValues([faltando.map(function (c) { return c[1]; })]);
    cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (v) { return String(v).trim(); });
  }
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold');
  var linhas = Math.max(sh.getMaxRows() - 1, 1);
  cols.forEach(function (c) {
    var fmt = FORMATOS[c[2]];
    if (c[0] === 'quantidade' && chave === 'itens') fmt = '0.###';
    sh.getRange(2, cab.indexOf(c[1]) + 1, linhas, 1).setNumberFormat(fmt);
  });
  if (def.oculta) {
    sh.hideSheet();
    try { if (!sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) sh.protect().setWarningOnly(true); } catch (e) { /* opcional */ }
  }
  return { aba: sh, nova: nova, cab: cab };
}

function configurarConta() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var email = normalizarEmail(Session.getEffectiveUser().getEmail());
  if (!email) throw new Error('Não foi possível identificar a sua conta Google.');
  return comCadeado(function () {
    props.setProperty('PLANILHA_ID', ss.getId());
    ss.setSpreadsheetTimeZone('America/Sao_Paulo');
    _ss = ss; _fuso = null;
    var criadas = [];
    Object.keys(ABAS).forEach(function (k) { if (prepararAba(ss, k).nova) criadas.push(ABAS[k].nome); });

    var mestreAtual = normalizarEmail(config('mestre_email'));
    if (mestreAtual && mestreAtual !== email) {
      throw new Error('Esta planilha já foi configurada pela conta ' + mestreAtual + '. Só ela pode administrar.');
    }
    if (!mestreAtual) definirConfig('mestre_email', email);
    if (!config('nome_casa')) definirConfig('nome_casa', 'Casa');
    definirConfig('versao_esquema', String(ESQUEMA_VERSAO));

    // taxonomia padrão (só se estiver vazia)
    var tax = new Tabela('taxonomia');
    if (!tax.ler().length) tax.inserir(Comum.taxonomiaPadrao());

    // mestre na aba Pessoas
    var p = obterPessoa(email);
    var agora = agoraISO();
    if (!p) {
      p = { email: email, nome: email.split('@')[0], papel: 'mestre', status: 'ativo', convidadoEm: agora, atualizadoEm: agora, ia: false, restritas: '' };
      aplicarPermissoesNaLinha(p, Comum.permissoesTotais());
      tabelaPessoas().inserir([p]);
    } else if (p.papel !== 'mestre' || p.status !== 'ativo') {
      p.papel = 'mestre'; p.status = 'ativo'; p.atualizadoEm = agora;
      aplicarPermissoesNaLinha(p, Comum.permissoesTotais());
      tabelaPessoas().escreverLinha(p);
    }

    criarPastas(ss);
    validacoesLancamentos(ss);
    if (/^(Planilha sem título|Untitled spreadsheet)$/i.test(ss.getName())) ss.rename('Controle de gastos — Banco de dados');
    garantirGatilhoDiario();
    return { criadas: criadas, mestre: email };
  });
}

/** Porteiro novo numa planilha de versão anterior: cria só as abas e colunas que faltam (nunca apaga nem move nada)
 * e segue atendendo — sem o mestre precisar rodar "Configurar" de novo depois de atualizar o código. */
function atualizarEsquemaSePreciso() {
  if (Number(config('versao_esquema') || 0) >= ESQUEMA_VERSAO) return;
  comCadeado(function () {
    var antes = Number(config('versao_esquema') || 0);
    if (antes >= ESQUEMA_VERSAO) return;
    var ss = planilha();
    var criadas = [];
    Object.keys(ABAS).forEach(function (k) { if (prepararAba(ss, k).nova) criadas.push(ABAS[k].nome); });
    validacoesLancamentos(ss);
    definirConfig('versao_esquema', String(ESQUEMA_VERSAO));
    registrar('', 'atualizar_esquema', 'ok', antes + ' → ' + ESQUEMA_VERSAO + (criadas.length ? ' · abas novas: ' + criadas.join(', ') : ''));
  });
}

function criarPastas(ss) {
  var atuais = pastas();
  var raiz = null;
  try { if (atuais.raiz) raiz = DriveApp.getFolderById(atuais.raiz); } catch (e) { raiz = null; }
  if (!raiz) {
    raiz = DriveApp.createFolder('Controle de gastos');
    try { DriveApp.getFileById(ss.getId()).moveTo(raiz); } catch (e) { /* fica onde está */ }
  }
  function sub(pai, nome, idAtual) {
    try { if (idAtual) return DriveApp.getFolderById(idAtual); } catch (e) { /* recria */ }
    var it = pai.getFoldersByName(nome);
    return it.hasNext() ? it.next() : pai.createFolder(nome);
  }
  var docs = sub(raiz, 'Documentos', atuais.documentos);
  var novo = { raiz: raiz.getId(), documentos: docs.getId() };
  Object.keys(PASTAS_TIPO).forEach(function (t) { novo[t] = sub(docs, PASTAS_TIPO[t], atuais[t]).getId(); });
  novo.processados = sub(raiz, 'Processados', atuais.processados).getId();
  novo.backups = sub(raiz, 'Backups', atuais.backups).getId();
  definirConfig('pastas', JSON.stringify(novo));
}

function validacoesLancamentos(ss) {
  function aplicar(nomeAba, listas) {
    var sh = ss.getSheetByName(nomeAba);
    if (!sh) return;
    var cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    var n = Math.max(sh.getMaxRows() - 1, 1);
    listas.forEach(function (x) {
      var i = cab.indexOf(x[0]);
      if (i < 0 || !x[1].length) return;
      var regra = SpreadsheetApp.newDataValidation().requireValueInList(x[1], true).setAllowInvalid(true).build();
      sh.getRange(2, i + 1, n, 1).setDataValidation(regra);
    });
  }
  var tax = new Tabela('taxonomia').ler();
  var cats = [], subs = [];
  tax.forEach(function (t) {
    if (t.categoria && cats.indexOf(t.categoria) < 0) cats.push(t.categoria);
    if (t.subcategoria && subs.indexOf(t.subcategoria) < 0) subs.push(t.subcategoria);
  });
  aplicar(ABAS.lancamentos.nome, [['Grupo', Comum.GRUPOS], ['Forma de Pagamento', Comum.FORMAS], ['Origem', Comum.ORIGENS]]);
  aplicar(ABAS.melhorias.nome, [['Status', STATUS_MELHORIA]]);
  aplicar(ABAS.entrada.nome, [['Categoria', cats], ['Subcategoria', subs], ['Tipo (Essencial/Não essencial)', Comum.GRUPOS], ['Forma de Pagamento', Comum.FORMAS]]);
}

function menuProcessarEntradas() {
  var ui = SpreadsheetApp.getUi();
  try {
    var n = comCadeado(function () {
      var tabs = abrirTabelasSync();
      conciliarEdicoesManuais(tabs);
      return moverEntradas(tabs, Comum.indiceTaxonomia(lerTaxonomia()));
    });
    gravarRegistro();
    ui.alert(n ? n + ' despesa(s) movida(s) para Lançamentos.' : 'Nada para lançar. Linhas com problema mostram o motivo na coluna "Situação".');
  } catch (e) { ui.alert('Não foi possível', String(e.message || e), ui.ButtonSet.OK); }
}

function garantirGatilhoDiario() {
  var existe = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'rotinaDiaria'; });
  if (!existe) ScriptApp.newTrigger('rotinaDiaria').timeBased().everyDays(1).atHour(3).create();
}

// ───────────────────────── Menus ─────────────────────────
function menuConfigurar() {
  var ui = SpreadsheetApp.getUi();
  try {
    var r = configurarConta();
    ui.alert('Conta configurada', 'Mestre: ' + r.mestre + '\nAbas criadas: ' + (r.criadas.join(', ') || 'nenhuma (já existiam)') +
      '\n\nPróximo passo: implantar o porteiro como "App da Web" (veja o README) e usar o menu "2. Endereços".', ui.ButtonSet.OK);
  } catch (e) { ui.alert('Não foi possível configurar', String(e.message || e), ui.ButtonSet.OK); }
}

function menuEnderecos() {
  var ui = SpreadsheetApp.getUi();
  if (!contaConfigurada()) { ui.alert('Rode primeiro "1. Configurar a conta".'); return; }
  var atual = config('url_app');
  var r = ui.prompt('Endereço do app', 'Cole o endereço onde o app foi publicado (ex.: https://seu-usuario.github.io/controle-de-gastos).\nAtual: ' + (atual || '(vazio)'), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() === ui.Button.OK && r.getResponseText().trim()) {
    var u = r.getResponseText().trim().replace(/\/+$/, '');
    if (!/^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._~\/-]*)?$/.test(u)) { ui.alert('Endereço inválido: precisa começar com https://'); return; }
    comCadeado(function () { definirConfig('url_app', u); });
  }
  var candidatos = [config('url_porteiro')];
  try { candidatos.push(ScriptApp.getService().getUrl()); } catch (e) { /* ainda não implantado */ }
  var porteiro = candidatos.filter(porteiroResponde)[0] || '';
  if (!porteiro) {
    var r2 = ui.prompt('Endereço do porteiro', 'Cole o endereço do App da Web (termina em /exec), mostrado em Implantar → Gerenciar implantações:', ui.ButtonSet.OK_CANCEL);
    if (r2.getSelectedButton() !== ui.Button.OK) return;
    porteiro = r2.getResponseText().trim();
    if (!porteiroResponde(porteiro)) { ui.alert('Esse endereço não respondeu como porteiro. Confira se é o do App da Web (termina em /exec) e se "Quem pode acessar" está como "Qualquer pessoa".'); return; }
  }
  comCadeado(function () { definirConfig('url_porteiro', porteiro); });
  ui.alert('Endereços salvos', 'App: ' + (config('url_app') || '(vazio)') + '\nPorteiro: ' + porteiro, ui.ButtonSet.OK);
}

function menuConectarCelular() {
  var ui = SpreadsheetApp.getUi();
  try {
    if (!contaConfigurada()) throw new Error('Rode primeiro "1. Configurar a conta".');
    var email = normalizarEmail(Session.getEffectiveUser().getEmail());
    if (email !== emailMestre()) throw new Error('Só o mestre (' + emailMestre() + ') pode fazer isso.');
    var codigo = comCadeado(function () { return criarConvite(email, email); });
    var link = urlApp() ? urlApp() + '#convite=' + encodeURIComponent(codigo) : '';
    var html = HtmlService.createHtmlOutput(
      '<div style="font-family:sans-serif;font-size:14px">' +
      '<p>1. No celular, abra o app' + (link ? ' (<a target="_blank" href="' + escaparHtml(link) + '">link</a>)' : '') + ' e instale na tela de início.</p>' +
      '<p>2. No app instalado, toque em <b>Tenho um código</b> e cole:</p>' +
      '<textarea readonly style="width:100%;height:90px;font-family:monospace">' + escaparHtml(codigo) + '</textarea>' +
      '<p>Vale por ' + LIMITES.conviteDias + ' dias e uma única vez. Não compartilhe.</p></div>'
    ).setWidth(460).setHeight(300);
    ui.showModalDialog(html, 'Conectar meu celular');
  } catch (e) { ui.alert('Não foi possível', String(e.message || e), ui.ButtonSet.OK); }
}

function menuBackup() {
  var ui = SpreadsheetApp.getUi();
  try { comCadeado(function () { fazerBackup('manual'); }); ui.alert('Backup feito na pasta Backups.'); }
  catch (e) { ui.alert('Não foi possível', String(e.message || e), ui.ButtonSet.OK); }
}

function menuImportar() {
  var ui = SpreadsheetApp.getUi();
  if (!contaConfigurada()) { ui.alert('Rode primeiro "1. Configurar a conta".'); return; }
  var r = ui.prompt('Importar planilha antiga',
    'Abra a planilha antiga no Google Planilhas (Arquivo → Abrir → enviar o .xlsx) e cole o endereço dela aqui.\nSerão importadas as abas "Lançamentos" e "Historico_Precos_Produto".', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  try {
    var res = importarPlanilhaAntiga(r.getResponseText().trim());
    ui.alert('Importação concluída', res.lancamentos + ' lançamentos e ' + res.itens + ' itens importados.\n' +
      (res.taxonomiaNova.length ? 'Subcategorias acrescentadas à Taxonomia: ' + res.taxonomiaNova.join(', ') : ''), ui.ButtonSet.OK);
  } catch (e) { ui.alert('Não foi possível importar', String(e.message || e), ui.ButtonSet.OK); }
}

// ───────────────────────── Importação da planilha antiga ─────────────────────────
var REMAPEAR = {
  'Diversos|Telefone/Celular': ['Moradia', 'Telefone/Celular'], 'Diversos|Academia': ['Saúde', 'Academia'],
  'Vestuário|Vestuário': ['Diversos', 'Vestuário'], 'Reembolsável|Reembolsável': ['Diversos', 'Diversos'] // o grupo "Reembolsável" é mantido
};

function lerAbaPorCabecalho(sh) {
  var v = sh.getDataRange().getValues();
  var cab = v[0].map(function (x) { return String(x).trim(); });
  return v.slice(1).filter(function (l) { return l.some(function (x) { return x !== '' && x !== null; }); }).map(function (l) {
    var o = {}; cab.forEach(function (c, i) { o[c] = l[i]; }); return o;
  });
}

function importarPlanilhaAntiga(url) {
  var id = (String(url).match(/\/d\/([A-Za-z0-9_-]{20,})/) || [])[1];
  if (!id) throw new Error('Endereço de planilha inválido.');
  if (config('importado_de').split(',').indexOf(id) >= 0) throw new Error('Esta planilha já foi importada antes.');
  var origem = SpreadsheetApp.openById(id);
  return comCadeado(function () {
    backupAntesDeLote('antes da importação');
    var tz = fusoHorario();
    var mestre = emailMestre(), agora = agoraISO();
    var taxTab = new Tabela('taxonomia');
    var taxIdx = Comum.indiceTaxonomia(taxTab.ler());
    var novasTax = [], ordem = taxTab.ler().length + 1;
    function catSub(cat, sub) {
      cat = String(cat || '').trim(); sub = String(sub || '').trim();
      var r = REMAPEAR[cat + '|' + sub];
      if (r) { cat = r[0]; sub = r[1]; }
      if (cat && sub && !taxIdx[cat + '|' + sub]) {
        var t = { categoria: cat, subcategoria: sub, mostrar: true, foraTotais: false, ordem: ordem++ };
        novasTax.push(t); taxIdx[cat + '|' + sub] = t;
      }
      return [cat, sub];
    }
    var tabL = new Tabela('lancamentos'), tabI = new Tabela('itens');
    var shL = origem.getSheetByName('Lançamentos');
    var lancs = [];
    if (shL) lerAbaPorCabecalho(shL).forEach(function (r) {
      var cs = catSub(r['Categoria'], r['Subcategoria']);
      var data = lerCelula(r['Data'], 'd', tz);
      var valor = typeof r['Valor (R$)'] === 'number' ? r['Valor (R$)'] : Comum.parseValor(r['Valor (R$)']);
      var grupo = Comum.GRUPOS.indexOf(r['Grupo']) >= 0 ? r['Grupo'] : 'Essencial';
      var forma = Comum.FORMAS.indexOf(r['Forma de Pagamento']) >= 0 ? r['Forma de Pagamento'] : 'Outro';
      var org = Comum.ORIGENS.indexOf(r['Origem']) >= 0 ? r['Origem'] : 'Planilha';
      var o = { data: data, descricao: Comum.limitarTexto(r['Descrição'], 200), grupo: grupo, categoria: cs[0], subcategoria: cs[1],
        forma: forma, origem: org, valor: isFinite(valor) ? Comum.arred(valor) : null, observacoes: Comum.limitarTexto(r['Observações'], 1000),
        estabelecimento: '', id: novoId('L'), lancadoPor: mestre, lancadoEm: agora, alteradoPor: '', alteradoEm: '', versao: 1,
        documento: '', conferir: !Comum.dataValida(data) || !isFinite(valor) || grupo !== r['Grupo'], seq: proximoSeq() };
      tabL.normalizar(o); o.hash = tabL.assinatura(o);
      lancs.push(o);
    });
    var shI = origem.getSheetByName('Historico_Precos_Produto');
    var itens = [];
    if (shI) lerAbaPorCabecalho(shI).forEach(function (r) {
      var o = { data: lerCelula(r['Data'], 'd', tz), produto: Comum.limitarTexto(r['Produto'], 80),
        descricao: Comum.limitarTexto(r['Descrição Específica'], 160), categoria: Comum.limitarTexto(r['Categoria'], 60),
        estabelecimento: Comum.limitarTexto(r['Estabelecimento'], 120), quantidade: Comum.parseValor(r['Quantidade']),
        valorUnitario: Comum.parseValor(r['Valor Unitário (R$)']), valorTotal: Comum.parseValor(r['Valor Total (R$)']), lancamento: '',
        observacoes: Comum.limitarTexto([r['Origem/Ref'], r['Observações']].filter(Boolean).join(' | '), 500),
        marca: Comum.limitarTexto(r['Marca'], 60), unidade: Comum.limitarTexto(r['Unidade/Volume'], 30),
        valorPadrao: Comum.parseValor(r['Valor por Unidade Padrão (R$)']), unidadePadrao: Comum.limitarTexto(r['Unidade Padrão'], 10),
        grupo: '', id: novoId('I'), lancadoPor: mestre, lancadoEm: agora, alteradoPor: '', alteradoEm: '', versao: 1, seq: proximoSeq() };
      if (!o.produto) return;
      tabI.normalizar(o); o.hash = tabI.assinatura(o);
      itens.push(o);
    });
    if (novasTax.length) taxTab.inserir(novasTax);
    tabL.inserir(lancs);
    tabI.inserir(itens);
    definirConfig('importado_de', (config('importado_de') ? config('importado_de') + ',' : '') + id);
    registrar(mestre, 'importar_planilha', 'ok', lancs.length + ' lançamentos, ' + itens.length + ' itens');
    gravarRegistro();
    return { lancamentos: lancs.length, itens: itens.length, taxonomiaNova: novasTax.map(function (t) { return t.categoria + '/' + t.subcategoria; }) };
  });
}
