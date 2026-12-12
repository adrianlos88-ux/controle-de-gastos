/* Porteiro — sincronização: concilia edições manuais, aplica operações do app (com permissão)
 * e devolve só o que a pessoa pode ver (RF-07c, PO-03 a PO-05). */

var META_TABELAS = {
  lancamentos: { autor: 'lancadoPor', autorEm: 'lancadoEm', alt: 'alteradoPor', altEm: 'alteradoEm' },
  itens: { autor: 'lancadoPor', autorEm: 'lancadoEm', alt: 'alteradoPor', altEm: 'alteradoEm' },
  estabelecimentos: { autor: 'ensinadoPor', autorEm: 'ensinadoEm', alt: 'ensinadoPor', altEm: 'ensinadoEm' },
  regras: { autor: 'ensinadoPor', autorEm: 'ensinadoEm', alt: 'ensinadoPor', altEm: 'ensinadoEm' },
  metas: { autor: 'alteradoPor', autorEm: 'alteradoEm', alt: 'alteradoPor', altEm: 'alteradoEm' },
  compras: { autor: 'criadoPor', autorEm: 'criadoEm', alt: 'alteradoPor', altEm: 'alteradoEm' },
  ajustes: { autor: 'por', autorEm: 'em', alt: 'por', altEm: 'em' },
  documentos: { autor: 'enviadoPor', autorEm: 'enviadoEm', alt: null, altEm: null },
  holerites: { autor: 'lancadoPor', autorEm: 'lancadoEm', alt: 'alteradoPor', altEm: 'alteradoEm' },
  melhorias: { autor: 'criadoPor', autorEm: 'criadoEm', alt: 'alteradoPor', altEm: 'alteradoEm' }
};

/** Move as linhas válidas da aba "Entrada de Despesas" para Lançamentos; as inválidas ficam com o motivo em "Situação". */
function processarEntradas(tabs, taxIdx) {
  try { return moverEntradas(tabs, taxIdx); }
  catch (e) { registrar('', 'entrada_de_despesas', 'erro', String(e && e.message || e)); return 0; } // nunca derruba a sincronização
}

function moverEntradas(tabs, taxIdx) {
  var sh = planilha().getSheetByName(ABAS.entrada.nome);
  if (!sh || sh.getLastRow() < 2) return 0;
  var ent = new Tabela('entrada');
  var linhas = ent.ler();
  if (!linhas.length) return 0;
  var mestre = emailMestre(), agora = agoraISO(), novos = [], usadas = [], comErro = [];
  linhas.forEach(function (e) {
    if (!e.data && !e.descricao && !e.valor && !e.categoria && !e.estabelecimento) return; // linha sem dados (só a Situação antiga)
    var r = Comum.validarLancamento({
      data: e.data, descricao: e.descricao || e.estabelecimento, grupo: e.grupo || 'Essencial', categoria: e.categoria, subcategoria: e.subcategoria,
      forma: e.forma, origem: 'Planilha', valor: e.valor, observacoes: e.observacoes, estabelecimento: e.estabelecimento
    }, taxIdx);
    if (!r.ok) { e.situacao = 'Não lançado: ' + r.erros.join('; '); comErro.push(e); return; }
    var l = r.l;
    l.id = novoId('L'); l.lancadoPor = mestre; l.lancadoEm = agora; l.alteradoPor = ''; l.alteradoEm = ''; l.versao = 1; l.seq = proximoSeq();
    tabs.lancamentos.normalizar(l); l.hash = tabs.lancamentos.assinatura(l);
    novos.push(l); usadas.push(e);
  });
  // só a coluna "Situação" é escrita: o que a pessoa digitou (mesmo errado) nunca é apagado
  comErro.forEach(function (e) { ent.sheet.getRange(e._linha, ent.idx.situacao + 1).setValues([[celulaTexto(e.situacao)]]); });
  if (novos.length) {
    tabs.lancamentos.inserir(novos);
    usadas.sort(function (a, b) { return b._linha - a._linha; }).forEach(function (e) { ent.excluir(e); });
    registrar(mestre, 'entrada_de_despesas', 'ok', novos.length + ' lançamento(s) movidos para Lançamentos');
  }
  return novos.length;
}

function abrirTabelasSync() {
  var t = {};
  TABELAS_SYNC.forEach(function (k) { t[k] = new Tabela(k); });
  return t;
}

/** Linhas digitadas/alteradas direto na planilha ganham ID, versão e seq (RF-16, RF-20). */
function conciliarEdicoesManuais(tabs) {
  var mestre = emailMestre() || 'planilha';
  var agora = agoraISO();
  TABELAS_SYNC.forEach(function (k) {
    var tab = tabs[k], meta = META_TABELAS[k];
    var vistos = {}, mudou = false;
    tab.ler().forEach(function (o) {
      var h = tab.assinatura(o);
      if (!idValido(o.id) || vistos[o.id]) {
        o.id = novoId(tab.def.prefixo);
        if (!o[meta.autor]) o[meta.autor] = mestre;
        if (!o[meta.autorEm]) o[meta.autorEm] = agora;
        o.versao = 1; o.seq = proximoSeq(); o.hash = h; mudou = true;
      } else if (o.hash !== h) {
        o.versao = (Number(o.versao) || 0) + 1;
        if (meta.alt) { o[meta.alt] = 'planilha'; o[meta.altEm] = agora; }
        o.seq = proximoSeq(); o.hash = h; mudou = true;
      }
      vistos[o.id] = true;
    });
    if (mudou) {
      tab.invalidarIndice();
      var campos = ['id', 'versao', 'seq', 'hash', meta.autor, meta.autorEm];
      if (meta.alt && campos.indexOf(meta.alt) < 0) campos.push(meta.alt, meta.altEm);
      tab.escreverColunas(campos);
    }
  });
}

function lerTaxonomia() {
  return new Tabela('taxonomia').ler()
    .filter(function (t) { return t.categoria && t.subcategoria; })
    .map(function (t) { return { categoria: t.categoria, subcategoria: t.subcategoria, mostrar: t.mostrar, foraTotais: t.foraTotais, ordem: t.ordem }; })
    .sort(function (a, b) { return (a.ordem || 9999) - (b.ordem || 9999); });
}

// ───────────────────────── Regras por tabela ─────────────────────────
function validarCatSub(taxIdx, cat, sub, ctx) {
  if (!taxIdx[cat + '|' + sub]) throw erro('entrada_invalida', 'categoria/subcategoria inexistente');
  if (ctx && catRestrita(ctx, cat, sub)) throw erro('sem_permissao');
}
function categoriaExiste(taxIdx, cat) {
  for (var k in taxIdx) if (taxIdx[k].categoria === cat) return true;
  return false;
}

var REGRAS_TABELAS = {
  lancamentos: {
    validar: function (ctx, d, taxIdx, tabs) {
      var r = Comum.validarLancamento(d, taxIdx);
      if (!r.ok) throw erro('entrada_invalida', r.erros.join('; '));
      if (catRestrita(ctx, r.l.categoria, r.l.subcategoria)) throw erro('sem_permissao');
      if (r.l.documento) {
        var doc = tabs.documentos.porId(r.l.documento);
        if (!doc || !podeVerDoc(ctx, doc)) r.l.documento = '';
      }
      return r.l;
    },
    ver: function (ctx, o) { return podeVerLanc(ctx, o); },
    criar: function (ctx) { return ctx.perms.lanc_proprios_editar; },
    alterar: function (ctx, atual) { return podeEditarLanc(ctx, atual); },
    excluir: function (ctx, atual) { return podeEditarLanc(ctx, atual); }
  },
  itens: {
    validar: function (ctx, d, taxIdx, tabs) {
      var r = Comum.validarItem(d);
      if (!r.ok) throw erro('entrada_invalida', r.erros.join('; '));
      if (r.it.categoria && catRestrita(ctx, r.it.categoria, '')) throw erro('sem_permissao');
      if (r.it.lancamento) {
        var l = tabs.lancamentos.porId(r.it.lancamento);
        if (l && catRestrita(ctx, l.categoria, l.subcategoria)) throw erro('sem_permissao');
      }
      return r.it;
    },
    ver: function (ctx, o, tabs) { return podeVerItem(ctx, o, tabs); },
    criar: function (ctx, novo, tabs) {
      if (ctx.perms.precos_editar) return true;
      if (!ctx.perms.lanc_proprios_editar) return false;
      if (!novo.lancamento) return true;
      var l = tabs.lancamentos.porId(novo.lancamento);
      return !l || proprio(ctx, l);
    },
    alterar: function (ctx, atual) { return ctx.perms.precos_editar || (proprio(ctx, atual) && ctx.perms.lanc_proprios_editar); },
    excluir: function (ctx, atual) { return ctx.perms.precos_editar || (proprio(ctx, atual) && ctx.perms.lanc_proprios_editar); }
  },
  estabelecimentos: {
    validar: function (ctx, d, taxIdx) {
      var o = {
        padrao: Comum.normalizarEstab(d && d.padrao), nome: Comum.limitarTexto(d && d.nome, 80),
        cnpj: String(d && d.cnpj || '').replace(/\D/g, ''), categoria: String(d && d.categoria || ''),
        subcategoria: String(d && d.subcategoria || ''), grupo: String(d && d.grupo || '')
      };
      if (o.padrao.length < 2) throw erro('entrada_invalida', 'nome do estabelecimento vazio');
      if (o.cnpj && o.cnpj.length !== 14) throw erro('entrada_invalida', 'CNPJ inválido');
      validarCatSub(taxIdx, o.categoria, o.subcategoria, ctx);
      if (Comum.GRUPOS.indexOf(o.grupo) < 0) throw erro('entrada_invalida', 'grupo inválido');
      if (!o.nome) o.nome = o.padrao;
      return o;
    },
    chave: function (o) { return o.padrao; },
    ver: function (ctx, o) { return ctx.perms.aprender_ver && !catRestrita(ctx, o.categoria, o.subcategoria); },
    criar: function (ctx) { return ctx.perms.aprender_editar; },
    alterar: function (ctx, atual) { return ctx.perms.aprender_editar && !catRestrita(ctx, atual.categoria, atual.subcategoria); },
    excluir: function (ctx, atual) { return ctx.perms.aprender_editar && !catRestrita(ctx, atual.categoria, atual.subcategoria); }
  },
  regras: {
    validar: function (ctx, d, taxIdx) {
      var o = { padrao: Comum.normalizar(d && d.padrao).slice(0, 80), grupo: String(d && d.grupo || ''),
        categoria: String(d && d.categoria || ''), subcategoria: String(d && d.subcategoria || '') };
      if (o.padrao.length < 3) throw erro('entrada_invalida', 'padrão muito curto');
      if (Comum.GRUPOS.indexOf(o.grupo) < 0) throw erro('entrada_invalida', 'grupo inválido');
      if (o.categoria || o.subcategoria) validarCatSub(taxIdx, o.categoria, o.subcategoria, ctx);
      return o;
    },
    chave: function (o) { return o.padrao; },
    ver: function (ctx, o) { return ctx.perms.aprender_ver && !(o.categoria && catRestrita(ctx, o.categoria, o.subcategoria)); },
    criar: function (ctx) { return ctx.perms.aprender_editar; },
    alterar: function (ctx, atual) { return ctx.perms.aprender_editar && !(atual.categoria && catRestrita(ctx, atual.categoria, atual.subcategoria)); },
    excluir: function (ctx, atual) { return ctx.perms.aprender_editar && !(atual.categoria && catRestrita(ctx, atual.categoria, atual.subcategoria)); }
  },
  metas: {
    validar: function (ctx, d, taxIdx) {
      var o = { categoria: String(d && d.categoria || ''), subcategoria: String(d && d.subcategoria || ''), valor: Comum.parseValor(d && d.valor),
        desde: String(d && d.desde || '') };
      if (o.desde && !/^\d{4}-(0[1-9]|1[0-2])$/.test(o.desde)) throw erro('entrada_invalida', 'mês inválido');
      if (!categoriaExiste(taxIdx, o.categoria)) throw erro('entrada_invalida', 'categoria inexistente');
      if (o.subcategoria) validarCatSub(taxIdx, o.categoria, o.subcategoria, ctx);
      if (catRestrita(ctx, o.categoria, o.subcategoria)) throw erro('sem_permissao');
      if (!isFinite(o.valor) || o.valor < 0 || o.valor > Comum.MAX_VALOR) throw erro('entrada_invalida', 'valor inválido');
      o.valor = Comum.arred(o.valor);
      return o;
    },
    chave: function (o) { return o.categoria + '|' + o.subcategoria + '|' + (o.desde || ''); },
    ver: function (ctx, o) { return ctx.perms.metas_ver && !catRestrita(ctx, o.categoria, o.subcategoria); },
    criar: function (ctx) { return ctx.perms.metas_editar; },
    alterar: function (ctx, atual) { return ctx.perms.metas_editar && !catRestrita(ctx, atual.categoria, atual.subcategoria); },
    excluir: function (ctx, atual) { return ctx.perms.metas_editar && !catRestrita(ctx, atual.categoria, atual.subcategoria); }
  },
  melhorias: {
    // qualquer pessoa sugere; vê e corrige as próprias enquanto "nova"; o mestre vê todas, muda o status e responde
    validar: function (ctx, d) {
      var o = { texto: Comum.limitarTexto(d && d.texto, 2000), tela: Comum.limitarTexto(d && d.tela, 60) };
      if (!o.texto) throw erro('entrada_invalida', 'texto vazio');
      if (ctx.mestre) {
        o.status = STATUS_MELHORIA.indexOf(d && d.status) >= 0 ? d.status : 'nova';
        o.resposta = Comum.limitarTexto(d && d.resposta, 2000);
      }
      return o;
    },
    ver: function (ctx, o) { return ctx.mestre || normalizarEmail(o.criadoPor) === ctx.email; },
    criar: function (ctx, novo) { if (!novo.status) novo.status = 'nova'; return true; },
    alterar: function (ctx, o) { return ctx.mestre || (normalizarEmail(o.criadoPor) === ctx.email && (!o.status || o.status === 'nova')); },
    excluir: function (ctx, o) { return ctx.mestre || (normalizarEmail(o.criadoPor) === ctx.email && (!o.status || o.status === 'nova')); }
  },
  compras: {
    validar: function (ctx, d) {
      var o = { item: Comum.limitarTexto(d && d.item, 80), marca: Comum.limitarTexto(d && d.marca, 60),
        quantidade: Comum.limitarTexto(d && d.quantidade, 20), marcado: !!(d && d.marcado === true),
        observacoes: Comum.limitarTexto(d && d.observacoes, 200) };
      if (!o.item) throw erro('entrada_invalida', 'item vazio');
      return o;
    },
    ver: function (ctx) { return ctx.perms.compras_ver; },
    criar: function (ctx) { return ctx.perms.compras_editar; },
    alterar: function (ctx) { return ctx.perms.compras_editar; },
    excluir: function (ctx) { return ctx.perms.compras_editar; }
  },
  holerites: {
    validar: function (ctx, d) {
      var o = {
        dataCredito: String(d && d.dataCredito || ''), competencia: Comum.limitarTexto(d && d.competencia, 20), tipo: Comum.limitarTexto(d && d.tipo, 40),
        proventos: Comum.parseValor(d && d.proventos), descontos: Comum.parseValor(d && d.descontos), irrf: Comum.parseValor(d && d.irrf),
        inss: Comum.parseValor(d && d.inss), liquido: Comum.parseValor(d && d.liquido),
        detalhe: Comum.limitarTexto(d && d.detalhe, 2000), observacoes: Comum.limitarTexto(d && d.observacoes, 500)
      };
      if (!Comum.dataValida(o.dataCredito)) throw erro('entrada_invalida', 'data do crédito inválida');
      ['proventos', 'descontos', 'irrf', 'inss', 'liquido'].forEach(function (k) {
        if (!isFinite(o[k])) o[k] = null; else if (Math.abs(o[k]) > Comum.MAX_VALOR) throw erro('entrada_invalida', k + ' inválido');
        else o[k] = Comum.arred(o[k]);
      });
      if (o.proventos === null && o.liquido === null) throw erro('entrada_invalida', 'informe proventos ou líquido');
      return o;
    },
    ver: function (ctx) { return ctx.perms.holerites_ver; },
    criar: function (ctx) { return ctx.perms.holerites_editar; },
    alterar: function (ctx) { return ctx.perms.holerites_editar; },
    excluir: function (ctx) { return ctx.perms.holerites_editar; }
  },
  ajustes: {
    validar: function (ctx, d) {
      var o = { mes: String(d && d.mes || ''), chave: Comum.limitarTexto(d && d.chave, 120), acao: 'ignorar' };
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(o.mes)) throw erro('entrada_invalida', 'mês inválido');
      if (!/^(fixa|variavel|anual|parcela):[^\n]{1,110}$/.test(o.chave)) throw erro('entrada_invalida', 'previsão inválida');
      var cs = ajusteCatSub(o.chave);
      if (cs && catRestrita(ctx, cs[0], cs[1])) throw erro('sem_permissao');
      return o;
    },
    chave: function (o) { return o.mes + '|' + o.chave; },
    ver: function (ctx, o) { var cs = ajusteCatSub(o.chave); return ctx.perms.totais_ver && !(cs && catRestrita(ctx, cs[0], cs[1])); },
    criar: function (ctx) { return ctx.perms.totais_ver && ctx.perms.lanc_proprios_editar; },
    alterar: function (ctx) { return ctx.perms.totais_ver && ctx.perms.lanc_proprios_editar; },
    excluir: function (ctx) { return ctx.perms.totais_ver && ctx.perms.lanc_proprios_editar; }
  }
};

function ajusteCatSub(chave) {
  var m = String(chave).match(/^(?:fixa|variavel|anual):([^|]+)\|(.+)$/);
  return m ? [m[1], m[2]] : null;
}

function podeVerDoc(ctx, d) {
  if (d.status === 'apagado' && !ctx.mestre) return false;
  return !!ctx.perms['doc_' + d.tipo + '_ver'];
}

function podeVerItem(ctx, it, tabs) {
  if (!ctx.perms.precos_ver) return false;
  if (it.categoria && catRestrita(ctx, it.categoria, '')) return false;
  if (it.lancamento) {
    var l = tabs.lancamentos.porId(it.lancamento);
    if (l && catRestrita(ctx, l.categoria, l.subcategoria)) return false;
  }
  return true;
}

// ───────────────────────── Aplicação de operações ─────────────────────────
function mesmoConteudo(tab, a, b) {
  var c = {}; Object.keys(b).forEach(function (k) { c[k] = b[k]; });
  return tab.assinatura(a) === tab.assinatura(c);
}

function aplicarOp(ctx, tabs, taxIdx, op) {
  var opId = op && typeof op.op_id === 'string' ? op.op_id.slice(0, 64) : '';
  try {
    exigir(op && typeof op === 'object', 'entrada_invalida');
    var regras = REGRAS_TABELAS[op.tabela];
    exigir(regras, 'entrada_invalida', 'tabela inválida');
    exigir(['criar', 'alterar', 'excluir'].indexOf(op.acao) >= 0, 'entrada_invalida', 'ação inválida');
    exigir(idValido(op.id), 'entrada_invalida', 'id inválido');
    var tab = tabs[op.tabela], meta = META_TABELAS[op.tabela];
    var atual = tab.porId(op.id);
    var agora = agoraISO();

    if (op.acao === 'excluir') {
      if (!atual) return { op_id: opId, status: 'ok' };
      if (!regras.ver(ctx, atual, tabs) || !regras.excluir(ctx, atual, tabs)) return recusa(opId, 'sem_permissao');
      if (op.versao !== undefined && op.versao !== null && Number(op.versao) !== Number(atual.versao)) {
        return { op_id: opId, status: 'conflito', atual: copiaSemInternos(atual) };
      }
      registrar(ctx.email, 'excluir ' + op.tabela, 'ok', JSON.stringify(copiaSemInternos(atual)));
      tab.excluir(atual);
      return { op_id: opId, status: 'ok' };
    }

    var novo = regras.validar(ctx, op.dados, taxIdx, tabs);

    if (op.acao === 'criar') {
      if (atual) {
        if (normalizarEmail(atual[meta.autor]) === ctx.email && mesmoConteudo(tab, atual, novo)) return { op_id: opId, status: 'ok' };
        return recusa(opId, 'entrada_invalida', 'id já existe');
      }
      if (!regras.criar(ctx, novo, tabs)) return recusa(opId, 'sem_permissao');
      if (regras.chave) { // valores únicos (estabelecimento, regra, meta, ajuste): vira alteração do existente
        var ch = regras.chave(novo);
        var existente = null;
        tab.ler().forEach(function (x) { if (regras.chave(x) === ch) existente = x; });
        if (existente) {
          if (!regras.ver(ctx, existente, tabs) || !regras.alterar(ctx, existente, tabs)) return recusa(opId, 'sem_permissao');
          gravarAlteracao(tab, existente, novo, meta, ctx, agora);
          return { op_id: opId, status: 'ok', id_final: existente.id };
        }
      }
      novo.id = op.id;
      novo[meta.autor] = ctx.email; novo[meta.autorEm] = agora;
      if (meta.alt && meta.alt !== meta.autor) { novo[meta.alt] = ''; novo[meta.altEm] = ''; }
      novo.versao = 1; novo.seq = proximoSeq();
      tab.normalizar(novo);
      novo.hash = tab.assinatura(novo);
      tab.inserir([novo]);
      return { op_id: opId, status: 'ok' };
    }

    // alterar
    if (!atual) return recusa(opId, 'nao_encontrado');
    if (!regras.ver(ctx, atual, tabs) || !regras.alterar(ctx, atual, tabs)) return recusa(opId, 'sem_permissao');
    if (Number(op.versao) !== Number(atual.versao)) {
      if (mesmoConteudo(tab, atual, novo)) return { op_id: opId, status: 'ok' };
      return { op_id: opId, status: 'conflito', atual: copiaSemInternos(atual) };
    }
    gravarAlteracao(tab, atual, novo, meta, ctx, agora);
    return { op_id: opId, status: 'ok' };
  } catch (e) {
    if (e instanceof ErroPorteiro) return recusa(opId, e.codigo, e.message);
    registrar(ctx.email, 'op ' + (op && op.tabela), 'erro', String(e && e.message || e));
    return { op_id: opId, status: 'erro' };
  }
}

function gravarAlteracao(tab, atual, novo, meta, ctx, agora) {
  tab.colunas.forEach(function (c) { if (c[3] && novo.hasOwnProperty(c[0])) atual[c[0]] = novo[c[0]]; });
  atual.versao = (Number(atual.versao) || 0) + 1;
  if (meta.alt) { atual[meta.alt] = ctx.email; atual[meta.altEm] = agora; }
  atual.seq = proximoSeq();
  tab.normalizar(atual);
  atual.hash = tab.assinatura(atual);
  tab.escreverLinha(atual);
}

function recusa(opId, codigo, msg) {
  return { op_id: opId, status: 'recusado', motivo: codigo, mensagem: msg || MENSAGENS[codigo] || codigo };
}

// ───────────────────────── Resposta ─────────────────────────
var PERIODOS = [0, 3, 6, 13, 24, 36];

function acaoSincronizar(ctx, dados) {
  exigir(dados && typeof dados === 'object', 'entrada_invalida');
  var ops = dados.ops === undefined ? [] : dados.ops;
  exigir(Array.isArray(ops) && ops.length <= LIMITES.opsMax, 'entrada_invalida', 'operações inválidas');
  var periodo = PERIODOS.indexOf(Number(dados.periodo)) >= 0 ? Number(dados.periodo) : 13;
  return comCadeado(function () {
    var tabs = abrirTabelasSync();
    conciliarEdicoesManuais(tabs);
    var tax = lerTaxonomia();
    var taxIdx = Comum.indiceTaxonomia(tax);
    processarEntradas(tabs, taxIdx);
    var resultados = ops.map(function (op) { return aplicarOp(ctx, tabs, taxIdx, op); });
    if (typeof dados.ia === 'boolean') atualizarIaDoAparelho(ctx, dados.ia);
    var gravou = resultados.filter(function (r) { return r.status === 'ok'; }).length;
    if (ops.length) registrar(ctx.email, 'sincronizar', 'ok', ops.length + ' operações, ' + gravou + ' gravadas');
    var resp = montarResposta(ctx, tabs, tax, taxIdx, dados.cursor, dados.assinatura, periodo);
    resp.resultados = resultados;
    return resp;
  });
}

function montarResposta(ctx, tabs, tax, taxIdx, cursor, assinaturaCliente, periodo) {
  var assinatura = Comum.hash53(JSON.stringify([ctx.email, ctx.papel, ctx.perms, ctx.restritas, periodo, ESQUEMA_VERSAO, PORTEIRO_VERSAO]));
  var reset = !(typeof cursor === 'number' && cursor >= 0) || assinaturaCliente !== assinatura;
  var desde = reset ? -1 : cursor;
  var hoje = hojeISO();
  var mesAtual = Comum.mesDe(hoje);
  var inicio = periodo ? Comum.somarMeses(mesAtual, -(periodo - 1)) + '-01' : '0000-00-00';
  var naJanela = function (d) { return !Comum.dataValida(d) || d >= inicio; };

  var lanc = tabs.lancamentos.ler();
  var saida = {};
  function montar(chave, filtro, transformar) {
    var vis = tabs[chave].ler().filter(filtro);
    saida[chave] = {
      alterados: vis.filter(function (r) { return Number(r.seq) > desde; }).map(transformar || copiaSemInternos),
      ids: vis.map(function (r) { return r.id; })
    };
  }
  // Impostos e Investimentos ("fora dos totais") ficam só na planilha: nunca vão para nenhum aparelho (RF-23, RF-44)
  var foraDasTelas = function (l) { var t = taxIdx[l.categoria + '|' + l.subcategoria]; return !!(t && t.foraTotais); };
  montar('lancamentos', function (l) { return podeVerLanc(ctx, l) && naJanela(l.data) && !foraDasTelas(l); }, function (l) {
    var o = copiaSemInternos(l);
    if (!taxIdx[l.categoria + '|' + l.subcategoria] || !Comum.dataValida(l.data) || typeof l.valor !== 'number' || !isFinite(l.valor)) o.conferir = true;
    if (typeof o.valor !== 'number' || !isFinite(o.valor)) o.valor = null;
    return o;
  });
  montar('itens', function (it) { return podeVerItem(ctx, it, tabs) && naJanela(it.data); });
  montar('estabelecimentos', function (o) { return REGRAS_TABELAS.estabelecimentos.ver(ctx, o); });
  montar('regras', function (o) { return REGRAS_TABELAS.regras.ver(ctx, o); });
  montar('metas', function (o) { return REGRAS_TABELAS.metas.ver(ctx, o); });
  montar('compras', function (o) { return REGRAS_TABELAS.compras.ver(ctx, o); });
  montar('ajustes', function (o) { return REGRAS_TABELAS.ajustes.ver(ctx, o); });
  montar('documentos', function (d) { return podeVerDoc(ctx, d); }, function (d) {
    var o = copiaSemInternos(d); delete o.arquivo; return o;
  });
  montar('holerites', function (o) { return REGRAS_TABELAS.holerites.ver(ctx, o); });
  montar('melhorias', function (o) { return REGRAS_TABELAS.melhorias.ver(ctx, o); });

  var nosTotais = lanc.filter(function (l) { return entraNosTotais(ctx, l, taxIdx); });
  var pessoas = tabelaPessoas().ler().filter(function (p) { return p.status === 'ativo'; });
  var nomes = {}, comIa = [];
  pessoas.forEach(function (p) { nomes[normalizarEmail(p.email)] = p.nome || p.email; if (p.ia) comIa.push(p.nome || p.email); });

  return {
    reset: reset,
    cursor: seqAtual(),
    assinatura: assinatura,
    agora: agoraISO(),
    hoje: hoje,
    periodo: periodo,
    pessoa: { email: ctx.email, nome: ctx.nome, papel: ctx.papel, ia: ctx.pessoa.ia === true, iaNesteAparelho: !!(ctx.sessao && ctx.sessao.ia === true) },
    permissoes: ctx.perms,
    taxonomia: tax.filter(function (t) { return !catRestrita(ctx, t.categoria, t.subcategoria); }),
    tabelas: saida,
    agregados: calcularAgregados(nosTotais, mesAtual),
    padroes: Comum.calcularPadroes(nosTotais.map(function (l) {
      return { data: l.data, categoria: l.categoria, subcategoria: l.subcategoria, valor: l.valor, descricao: l.descricao, origem: l.origem };
    }), hoje),
    casa: { nome: config('nome_casa') || 'Casa', pessoas: nomes, comIa: comIa, mestre: nomes[emailMestre()] || '' }
  };
}

/** Somas por mês × categoria|subcategoria: [essencial, não essencial, quantidade] e por origem. */
function calcularAgregados(linhas, mesAtual) {
  var ini = Comum.somarMeses(mesAtual, -24), fim = Comum.somarMeses(mesAtual, 2);
  var meses = {}, origens = {};
  linhas.forEach(function (l) {
    var m = Comum.mesDe(l.data);
    if (m < ini || m > fim) return;
    var k = l.categoria + '|' + l.subcategoria;
    var mm = meses[m] || (meses[m] = {});
    var a = mm[k] || (mm[k] = [0, 0, 0]);
    if (l.grupo === 'Não essencial') a[1] += l.valor; else a[0] += l.valor;
    a[2]++;
    var om = origens[m] || (origens[m] = {});
    var org = l.origem || 'Manual';
    om[org] = (om[org] || 0) + l.valor;
  });
  Object.keys(meses).forEach(function (m) {
    Object.keys(meses[m]).forEach(function (k) { var a = meses[m][k]; a[0] = Comum.arred(a[0]); a[1] = Comum.arred(a[1]); });
  });
  Object.keys(origens).forEach(function (m) {
    Object.keys(origens[m]).forEach(function (k) { origens[m][k] = Comum.arred(origens[m][k]); });
  });
  return { inicio: ini, fim: fim, meses: meses, origens: origens };
}
