/* Controle de gastos — PORTEIRO (Google Apps Script). ARQUIVO GERADO por ferramentas/montar.py.
 * Não edite aqui: edite comum/comum.js e porteiro/src/*.js e rode o montador. */

/* Controle de gastos — código comum ao porteiro (Google Apps Script) e ao app (navegador).
 * Script clássico, sem dependências. Define o objeto global `Comum`.
 * NÃO usar APIs de navegador nem de Apps Script aqui: só JavaScript puro. */
var Comum = (function () {
  'use strict';

  var VERSAO = '1.0.0';

  // ───────────────────────── Listas fixas ─────────────────────────
  var GRUPOS = ['Essencial', 'Não essencial', 'Reembolsável'];
  var FORMAS = ['Crédito', 'Débito', 'Pix', 'Dinheiro', 'Transferência', 'Boleto', 'Desconto em Folha', 'Outro'];
  var ORIGENS = ['Manual', 'Recibo/Nota', 'Fatura Cartão', 'Extrato Bancário', 'Holerite', 'Planilha'];
  var TIPOS_DOC = ['nota', 'extrato', 'fatura', 'holerite', 'outros'];
  var STATUS_DOC = ['aguardando leitura', 'aguardando transcrição', 'lido', 'anexo', 'apagado'];

  // Taxonomia padrão (RF-43/RF-44). foraTotais = fica na planilha, fora dos totais e das telas.
  var TAXONOMIA_PADRAO = [
    ['Alimentação', ['Mercado', 'Padaria', 'Restaurante']],
    ['Moradia', ['Água', 'Condomínio', 'Gás', 'IPTU', 'Internet', 'Luz', 'Manutenção/Material', 'Telefone/Celular']],
    ['Saúde', ['Consultas/Tratamentos', 'Farmácia', 'Plano de Saúde', 'Plano Odonto', 'Seguro de Vida', 'Academia']],
    ['Carro', ['Combustível', 'Estacionamento/App', 'IPVA/Licenciamento', 'Manutenção carro', 'Pedágios', 'Seguro', 'Via Fácil']],
    ['Lazer', ['Hobbies/Entretenimento', 'Viagens', 'Cervejaria']],
    ['Diversos', ['Beleza/Estética', 'Diversos', 'Vestuário']],
    ['Estudos', ['Estudos']],
    ['Impostos', ['INSS', 'IRRF', 'Taxa de lixo'], true],
    ['Investimentos', ['Aplicação Financeira', 'Imóvel', 'Previdência Privada'], true]
  ];

  function taxonomiaPadrao() {
    var out = [], ordem = 1;
    TAXONOMIA_PADRAO.forEach(function (c) {
      c[1].forEach(function (s) {
        out.push({ categoria: c[0], subcategoria: s, mostrar: !c[2], foraTotais: !!c[2], ordem: ordem++ });
      });
    });
    return out;
  }

  // ───────────────────────── Permissões (RF-07) ─────────────────────────
  // chave, rótulo da coluna na aba Pessoas, padrão do convidado
  var PERMISSOES = [
    ['lanc_proprios_ver', 'Lançamentos próprios: ver', true],
    ['lanc_proprios_editar', 'Lançamentos próprios: editar', true],
    ['lanc_outros_ver', 'Lançamentos dos outros: ver', false],
    ['lanc_outros_editar', 'Lançamentos dos outros: editar', false],
    ['totais_ver', 'Totais da casa: ver', true],
    ['metas_ver', 'Metas: ver', true],
    ['metas_editar', 'Metas: editar', false],
    ['compras_ver', 'Lista de compras: ver', true],
    ['compras_editar', 'Lista de compras: editar', true],
    ['precos_ver', 'Histórico de preços: ver', true],
    ['precos_editar', 'Histórico de preços: editar', false],
    ['aprender_ver', 'Aprendizado: ver', true],
    ['aprender_editar', 'Aprendizado: editar', true],
    ['doc_nota_ver', 'Notas fiscais: ver', true],
    ['doc_nota_enviar', 'Notas fiscais: enviar', true],
    ['doc_extrato_ver', 'Extratos: ver', false],
    ['doc_extrato_enviar', 'Extratos: enviar', false],
    ['doc_fatura_ver', 'Faturas: ver', false],
    ['doc_fatura_enviar', 'Faturas: enviar', false],
    ['doc_holerite_ver', 'Holerites: ver', false],
    ['doc_holerite_enviar', 'Holerites: enviar', false],
    ['doc_outros_ver', 'Outros documentos: ver', false],
    ['doc_outros_enviar', 'Outros documentos: enviar', false],
    ['assistente_usar', 'Assistente: usar', true],
    ['holerites_ver', 'Holerites completos: ver', false],
    ['holerites_editar', 'Holerites completos: editar', false]
  ];
  // pares ver/editar: ligar o segundo liga o primeiro
  var PARES_PERM = [
    ['lanc_proprios_ver', 'lanc_proprios_editar'], ['lanc_outros_ver', 'lanc_outros_editar'],
    ['metas_ver', 'metas_editar'], ['compras_ver', 'compras_editar'], ['precos_ver', 'precos_editar'],
    ['aprender_ver', 'aprender_editar'], ['doc_nota_ver', 'doc_nota_enviar'], ['doc_extrato_ver', 'doc_extrato_enviar'],
    ['doc_fatura_ver', 'doc_fatura_enviar'], ['doc_holerite_ver', 'doc_holerite_enviar'], ['doc_outros_ver', 'doc_outros_enviar'],
    ['holerites_ver', 'holerites_editar']
  ];

  function permissoesPadrao() {
    var p = {};
    PERMISSOES.forEach(function (x) { p[x[0]] = x[2]; });
    return p;
  }

  function permissoesTotais() {
    var p = {};
    PERMISSOES.forEach(function (x) { p[x[0]] = true; });
    return p;
  }

  /** Normaliza um conjunto de permissões: só chaves conhecidas, booleanas, editar ⇒ ver. */
  function normalizarPermissoes(entrada) {
    var p = {};
    PERMISSOES.forEach(function (x) { p[x[0]] = !!(entrada && entrada[x[0]] === true); });
    PARES_PERM.forEach(function (par) { if (p[par[1]]) p[par[0]] = true; });
    return p;
  }

  // ───────────────────────── Texto ─────────────────────────
  function semAcentos(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function normalizar(s) {
    return semAcentos(s).toUpperCase().replace(/\s+/g, ' ').trim();
  }

  var PREFIXOS_MAQUININHA = /^(PIX (ENVIADO|QR CODE (ESTATICO|DINAMICO))( DES:)?|DES:|PAG \*|PAG\*|MP \*|MP\*|DL \*|DL\*|CAPPTA \*|CAPPTA\*|PICPAY \*|PICPAY\*|IFD\*|IFOOD \*|EC \*|SUMUP \*|STONE \*|PG \*|PGTO \*)\s*/;

  /** Normaliza nome de estabelecimento para aprender/casar (RF-55, RF-59). */
  function normalizarEstab(s) {
    var t = normalizar(s), anterior;
    do { anterior = t; t = t.replace(PREFIXOS_MAQUININHA, '').trim(); } while (t !== anterior);
    t = t.replace(/[^A-Z0-9*&' ]+/g, ' ').replace(/\s+/g, ' ').trim();
    do { anterior = t; t = t.replace(PREFIXOS_MAQUININHA, '').trim(); } while (t !== anterior);
    return t.slice(0, 80);
  }

  function limitarTexto(s, max) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    return s.length > max ? s.slice(0, max) : s;
  }

  /** "1.234,56" | "1234.56" | 1234.56 → número; inválido → NaN */
  function parseValor(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    var s = String(v == null ? '' : v).replace(/R\$|\s/g, '').trim();
    if (!s) return NaN;
    var neg = false;
    if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
    if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
    if (/^\d{1,3}(\.\d{3})*(,\d+)?$/.test(s) || /^\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    var n = Number(s);
    return isFinite(n) ? (neg ? -n : n) : NaN;
  }

  function arred(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  /** 1347.756 → "1.347,76" (sem depender de Intl, que varia entre ambientes) */
  function numeroBR(n) {
    var v = arred(n), neg = v < 0, s = Math.abs(v).toFixed(2).split('.');
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + s[0] + ',' + s[1];
  }

  // ───────────────────────── Datas (strings AAAA-MM-DD) ─────────────────────────
  function dataValida(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2] && p[0] >= 2000 && p[0] <= 2100;
  }
  function mesDe(dataISO) { return String(dataISO).slice(0, 7); }
  function somarMeses(mes, n) {
    var a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7)) - 1 + n;
    a += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return a + '-' + (m < 9 ? '0' : '') + (m + 1);
  }
  function diasNoMes(mes) {
    var a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
    return new Date(Date.UTC(a, m, 0)).getUTCDate();
  }
  function diaDe(dataISO) { return Number(String(dataISO).slice(8, 10)); }
  function diffDias(a, b) { // b - a em dias
    var pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  }
  function somarDias(dataISO, n) {
    var p = dataISO.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
    return d.toISOString().slice(0, 10);
  }

  // ───────────────────────── Hash rápido (detecção de edição manual) ─────────────────────────
  function hash53(str) {
    str = String(str);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  // ───────────────────────── Taxonomia ─────────────────────────
  function indiceTaxonomia(tax) {
    var idx = {};
    (tax || []).forEach(function (t) { idx[t.categoria + '|' + t.subcategoria] = t; });
    return idx;
  }

  /** Categoria/subcategoria restrita para a pessoa? restritas = ["Saúde", "Lazer/Viagens"] */
  function restrita(cat, sub, restritas) {
    if (!restritas || !restritas.length) return false;
    for (var i = 0; i < restritas.length; i++) {
      var r = restritas[i];
      if (r === cat || r === cat + '/' + sub) return true;
    }
    return false;
  }

  function parseRestritas(texto) {
    return String(texto || '').split(/[;\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // ───────────────────────── Validação de lançamento ─────────────────────────
  var MAX_VALOR = 10000000;
  /**
   * Valida e normaliza um lançamento vindo do app. Retorna {ok, erros, l}.
   * taxIdx = indiceTaxonomia(taxonomia).
   */
  function validarLancamento(d, taxIdx) {
    var erros = [];
    if (!d || typeof d !== 'object') return { ok: false, erros: ['dados ausentes'] };
    var l = {
      data: String(d.data || ''),
      descricao: limitarTexto(d.descricao, 200),
      grupo: String(d.grupo || ''),
      categoria: String(d.categoria || ''),
      subcategoria: String(d.subcategoria || ''),
      forma: String(d.forma || ''),
      origem: String(d.origem || 'Manual'),
      valor: parseValor(d.valor),
      observacoes: limitarTexto(d.observacoes, 1000),
      estabelecimento: limitarTexto(d.estabelecimento, 120),
      documento: limitarTexto(d.documento, 64),
      conferir: d.conferir === true
    };
    if (!dataValida(l.data)) erros.push('data inválida');
    if (!l.descricao) erros.push('descrição vazia');
    if (GRUPOS.indexOf(l.grupo) < 0) erros.push('grupo inválido');
    if (!taxIdx[l.categoria + '|' + l.subcategoria]) erros.push('categoria/subcategoria inexistente');
    if (FORMAS.indexOf(l.forma) < 0) erros.push('forma de pagamento inválida');
    if (ORIGENS.indexOf(l.origem) < 0) erros.push('origem inválida');
    if (!isFinite(l.valor) || l.valor === 0 || Math.abs(l.valor) > MAX_VALOR) erros.push('valor inválido');
    l.valor = arred(l.valor);
    if (l.documento && !/^[A-Za-z0-9_-]+$/.test(l.documento)) erros.push('documento inválido');
    return { ok: erros.length === 0, erros: erros, l: l };
  }

  function validarItem(d) {
    var erros = [];
    var it = {
      data: String(d && d.data || ''),
      produto: limitarTexto(d && d.produto, 80),
      descricao: limitarTexto(d && d.descricao, 160),
      categoria: limitarTexto(d && d.categoria, 60),
      estabelecimento: limitarTexto(d && d.estabelecimento, 120),
      quantidade: parseValor(d && d.quantidade),
      valorUnitario: parseValor(d && d.valorUnitario),
      valorTotal: parseValor(d && d.valorTotal),
      lancamento: limitarTexto(d && d.lancamento, 64),
      observacoes: limitarTexto(d && d.observacoes, 500),
      marca: limitarTexto(d && d.marca, 60),
      unidade: limitarTexto(d && d.unidade, 30),
      valorPadrao: parseValor(d && d.valorPadrao),
      unidadePadrao: limitarTexto(d && d.unidadePadrao, 10),
      grupo: String(d && d.grupo || '')
    };
    if (!dataValida(it.data)) erros.push('data inválida');
    if (!it.produto) erros.push('produto vazio');
    if (!isFinite(it.quantidade) || it.quantidade <= 0 || it.quantidade > 100000) erros.push('quantidade inválida');
    if (!isFinite(it.valorUnitario) || Math.abs(it.valorUnitario) > MAX_VALOR) erros.push('valor unitário inválido');
    if (!isFinite(it.valorTotal) || Math.abs(it.valorTotal) > MAX_VALOR) erros.push('valor total inválido');
    if (!isFinite(it.valorPadrao)) it.valorPadrao = '';
    if (it.grupo && GRUPOS.indexOf(it.grupo) < 0) erros.push('grupo inválido');
    if (it.lancamento && !/^[A-Za-z0-9_-]+$/.test(it.lancamento)) erros.push('lançamento inválido');
    return { ok: erros.length === 0, erros: erros, it: it };
  }

  // ───────────────────────── Classificação automática (RF-45, RF-55) ─────────────────────────
  // Padrões conservadores de itens Não essenciais (guloseimas, bebidas, cosméticos).
  var NAO_ESSENCIAL = [
    'REFRIGERANTE', 'REFRIG ', 'REFRI ', 'COCA COLA', 'COCA-COLA', 'GUARANA', 'FANTA', 'SPRITE', 'PEPSI', 'SCHWEPPES',
    'CHOCOLATE', 'CHOC ', 'BOMBOM', 'BOMBONS', 'BALA ', 'BALAS', 'PIRULITO', 'CHICLETE', 'GOMA DE MASCAR',
    'SORVETE', 'PICOLE', 'SALGADINHO', 'SALG ', 'DORITOS', 'CHEETOS', 'RUFFLES', 'PRINGLES', 'BATATA CHIPS',
    'CERVEJA', 'CHOPP', 'CHOPE', 'VINHO', 'ESPUMANTE', 'VODKA', 'WHISKY', 'CACHACA', 'GIN ', 'LICOR', 'ENERGETICO',
    'BISCOITO RECHEADO', 'BISC RECH', 'WAFER', 'PACOCA', 'TORRONE', 'BROWNIE', 'CUPCAKE',
    'PERFUME', 'MAQUIAGEM', 'BATOM', 'ESMALTE'
  ];

  /** Grupo sugerido para um item/descrição. regras = [{padrao, grupo}] aprendidas (têm prioridade). */
  function classificarGrupo(descricao, regras) {
    var n = ' ' + normalizar(descricao) + ' ';
    var melhor = null;
    (regras || []).forEach(function (r) {
      var p = normalizar(r.padrao);
      if (p && n.indexOf(p) >= 0 && GRUPOS.indexOf(r.grupo) >= 0) {
        if (!melhor || p.length > melhor.p.length) melhor = { p: p, r: r };
      }
    });
    if (melhor) return { grupo: melhor.r.grupo, fonte: 'aprendido', regra: melhor.r };
    for (var i = 0; i < NAO_ESSENCIAL.length; i++) {
      if (n.indexOf(' ' + NAO_ESSENCIAL[i].trim() + ' ') >= 0 || n.indexOf(' ' + NAO_ESSENCIAL[i]) >= 0) {
        return { grupo: 'Não essencial', fonte: 'padrao' };
      }
    }
    return { grupo: 'Essencial', fonte: 'padrao' };
  }

  /** Casa um texto (nome de loja, linha de fatura) com estabelecimentos aprendidos. */
  function casarEstabelecimento(texto, estabs, cnpj) {
    var lista = estabs || [];
    var c = String(cnpj || '').replace(/\D/g, '');
    if (c.length === 14) {
      for (var i = 0; i < lista.length; i++) {
        if (String(lista[i].cnpj || '').replace(/\D/g, '') === c) return lista[i];
      }
    }
    var n = normalizarEstab(texto);
    if (!n) return null;
    var melhor = null;
    lista.forEach(function (e) {
      var p = normalizarEstab(e.padrao);
      if (!p) return;
      if (n === p || (p.length >= 4 && n.indexOf(p) >= 0)) {
        if (!melhor || p.length > normalizarEstab(melhor.padrao).length) melhor = e;
      }
    });
    return melhor;
  }

  // ───────────────────────── Parcelas (RF-39) ─────────────────────────
  /** "Academia - parcela 3/12", "ACADEMIA X 03/12", "PARC 02/10" → {n, total, base} */
  function parcela(descricao) {
    var s = normalizar(descricao);
    if (!/PARC|PARCELA/.test(s)) return null;
    var m = s.match(/(\d{1,2})\s*\/\s*(\d{1,2})(?!\d)/);
    if (!m) return null;
    var n = Number(m[1]), t = Number(m[2]);
    if (n < 1 || t < 2 || n > t || t > 48) return null;
    var base = s.replace(m[0], ' ').replace(/\(?PARCELA\)?|PARC\b/g, ' ').replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
    return { n: n, total: t, base: base };
  }

  // ───────────────────────── Chave da NFC-e/NF-e ─────────────────────────
  var UF_CODIGOS = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };

  function validarChave(chave) {
    var c = String(chave || '').replace(/\D/g, '');
    if (c.length !== 44) return { ok: false, motivo: 'A chave tem 44 dígitos' };
    var pesos = [2, 3, 4, 5, 6, 7, 8, 9], soma = 0;
    for (var i = 42, k = 0; i >= 0; i--, k++) soma += Number(c[i]) * pesos[k % 8];
    var resto = soma % 11, dv = resto < 2 ? 0 : 11 - resto;
    if (dv !== Number(c[43])) return { ok: false, motivo: 'Dígito verificador não confere — confira a digitação' };
    var uf = UF_CODIGOS[Number(c.slice(0, 2))];
    if (!uf) return { ok: false, motivo: 'Código de estado inválido' };
    return {
      ok: true, chave: c, uf: uf, ano: 2000 + Number(c.slice(2, 4)), mes: Number(c.slice(4, 6)),
      cnpj: c.slice(6, 20), modelo: c.slice(20, 22), serie: Number(c.slice(22, 25)), numero: Number(c.slice(25, 34))
    };
  }

  // ───────────────────────── Marca / unidade (histórico de preços) ─────────────────────────
  var MARCAS = ['Coca-Cola', 'Fanta', 'Italac', 'Piracanjuba', 'Sadia', 'Danone', 'Batavo', 'Molico', 'Nestlé', 'Ninho', 'Lac Lelo',
    'Excelsior', 'President', 'Polenghi', 'Pilão', 'Melitta', 'Bauducco', 'Marilan', 'Cheetos', 'Doritos', 'Ruffles', 'Heinz',
    'Hemmer', 'Ypê', 'Limpol', 'Veja', 'Qboa', 'Omo', 'Downy', 'Comfort', 'Francis', 'Pantene', 'Dove', 'Colgate', 'Marutani',
    'Friboi', 'Seara', 'Aurora', 'Perdigão', 'Tirolez', 'Verde Campo', 'Garoto', 'Lacta', 'Nissin', 'Camil', 'Tio João',
    'Kicaldo', 'Dona Benta', 'Renata', 'Barilla', 'Quero', 'Elefante', 'Fugini', 'Hellmann\'s', 'Sazón', 'Knorr', 'Maggi'];
  var MARCAS_NORM = MARCAS.map(function (m) { return [normalizar(m), m]; });

  function marcaDe(descricao) {
    var d = ' ' + normalizar(descricao).replace(/[^A-Z0-9 ]/g, ' ') + ' ';
    for (var i = 0; i < MARCAS_NORM.length; i++) {
      var m = MARCAS_NORM[i][0].replace(/[^A-Z0-9 ]/g, ' ');
      if (d.indexOf(' ' + m + ' ') >= 0) return MARCAS_NORM[i][1];
    }
    return '';
  }

  /** Tamanho da embalagem a partir da descrição → {texto, tamanho, unidadePadrao} ou null */
  function tamanhoDe(descricao, quantidade, unidadeNota) {
    var d = String(descricao || '').toLowerCase();
    var u = String(unidadeNota || '').toLowerCase();
    if (u === 'kg' || u === 'kgs') return { texto: 'a granel (kg)', tamanho: 1, unidadePadrao: 'kg' };
    if (u === 'l' || u === 'lt' || u === 'litro') return { texto: 'litro', tamanho: 1, unidadePadrao: 'L' };
    var mm = d.match(/(?:c\/|cx\s*|pct\s*|pack\s*)(\d{1,3})\s*(?:un)?\b/) || d.match(/\b(\d{1,3})\s*un\b/);
    if (mm && Number(mm[1]) > 1) return { texto: mm[1] + ' un', tamanho: Number(mm[1]), unidadePadrao: 'un' };
    var re = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/g, m, ult = null;
    while ((m = re.exec(d)) !== null) ult = m;
    if (ult) {
      var v = Number(ult[1].replace(',', '.')), un = ult[2];
      if (!(v > 0)) return null;
      if (un === 'kg') return { texto: ult[1] + ' kg', tamanho: v, unidadePadrao: 'kg' };
      if (un === 'g') return { texto: ult[1] + ' g', tamanho: v / 1000, unidadePadrao: 'kg' };
      if (un === 'ml') return { texto: ult[1] + ' ml', tamanho: v / 1000, unidadePadrao: 'L' };
      return { texto: ult[1] + ' L', tamanho: v, unidadePadrao: 'L' };
    }
    var q = Number(quantidade);
    if (isFinite(q) && Math.abs(q - Math.round(q)) > 1e-9) return { texto: 'a granel (kg)', tamanho: 1, unidadePadrao: 'kg' };
    return null;
  }

  /** Nome genérico curto de produto a partir da descrição da nota. */
  function produtoGenerico(descricao) {
    var t = normalizar(descricao).replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
    var palavras = t.split(' ').filter(function (p) { return p.length > 1 && !/^(KG|UN|UND|LT|ML|PCT|CX|C|G|L|PROMOCAO|PROMO|OFERTA|LEVE|PAGUE|UNID|BDJ|BANDEJA|GRANEL|KIT)$/.test(p); });
    var nome = palavras.slice(0, 2).join(' ');
    if (!nome) return '';
    return nome.charAt(0) + nome.slice(1).toLowerCase();
  }

  // ───────────────────────── Previsão (RF-38 a RF-41) ─────────────────────────
  function mediana(arr) {
    if (!arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; }), m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  /**
   * Calcula padrões de gasto a partir do histórico.
   * linhas: [{data, categoria, subcategoria, valor, descricao}] — já filtradas (sem foraTotais/Reembolsável/restritas)
   * hoje: 'AAAA-MM-DD'
   */
  function calcularPadroes(linhas, hoje) {
    var mesAtual = mesDe(hoje);
    var primeiroMes = null;
    linhas.forEach(function (l) { var m = mesDe(l.data); if (m < mesAtual && (!primeiroMes || m < primeiroMes)) primeiroMes = m; });
    var padroes = [];
    if (!primeiroMes) return padroes;
    var meses = [];
    for (var k = 12; k >= 1; k--) { var mm = somarMeses(mesAtual, -k); if (mm >= primeiroMes) meses.push(mm); }
    var porSub = {};
    linhas.forEach(function (l) {
      if (parcela(l.descricao)) return; // parcelas são previstas só pela série (abaixo), nunca como fixa/variável
      var chave = l.categoria + '|' + l.subcategoria;
      var s = porSub[chave] || (porSub[chave] = { cat: l.categoria, sub: l.subcategoria, mes: {}, dias: {}, entradas: [], viaFatura: 0, total: 0 });
      var m = mesDe(l.data);
      s.mes[m] = (s.mes[m] || 0) + Number(l.valor);
      s.total++; if (l.origem === 'Fatura Cartão') s.viaFatura++;
      if (Number(l.valor) > 0) {
        (s.dias[m] = s.dias[m] || []).push({ dia: diaDe(l.data), v: Number(l.valor) });
        s.entradas.push(l);
      }
    });
    var n = meses.length;
    Object.keys(porSub).forEach(function (chave) {
      var s = porSub[chave];
      if (n >= 3) {
        var tot = meses.map(function (m) { return Math.max(0, s.mes[m] || 0); });
        var presentes = meses.filter(function (m) { return (s.mes[m] || 0) > 0.009; });
        var presenca = presentes.length / n;
        var contagens = presentes.map(function (m) { return (s.dias[m] || []).length; });
        if (presenca >= 0.75) {
          var totPres = presentes.map(function (m) { return s.mes[m]; });
          var med = mediana(totPres);
          var desvio = med > 0 ? mediana(totPres.map(function (t) { return Math.abs(t - med) / med; })) : 1;
          if (mediana(contagens) <= 1 && desvio <= 0.35) {
            var ult3 = presentes.slice(-3).map(function (m) { return s.mes[m]; });
            var dias = presentes.map(function (m) {
              var maior = (s.dias[m] || []).reduce(function (a, b) { return b.v > a.v ? b : a; }, { dia: 0, v: -1 });
              return maior.dia;
            }).filter(function (x) { return x > 0; });
            padroes.push({ tipo: 'fixa', chave: 'fixa:' + chave, categoria: s.cat, subcategoria: s.sub,
              valor: arred(mediana(ult3)), dia: Math.round(mediana(dias)) || 1, presenca: presentes.length + '/' + n,
              viaFatura: s.viaFatura * 2 >= s.total });
          } else {
            var ult6 = tot.slice(-Math.min(6, n));
            var media = ult6.reduce(function (a, b) { return a + b; }, 0) / ult6.length;
            var ent = s.entradas.filter(function (e) { return mesDe(e.data) >= meses[0] && mesDe(e.data) < mesAtual; });
            var cad = 0;
            if (ent.length > 1) {
              var ds = ent.map(function (e) { return e.data; }).sort();
              cad = Math.round(diffDias(ds[0], ds[ds.length - 1]) / (ds.length - 1));
            }
            var ticket = ent.length ? ent.reduce(function (a, e) { return a + Number(e.valor); }, 0) / ent.length : 0;
            if (media >= 5) padroes.push({ tipo: 'variavel', chave: 'variavel:' + chave, categoria: s.cat, subcategoria: s.sub,
              media: arred(media), cadencia: cad, ticket: arred(ticket), presenca: presentes.length + '/' + n });
          }
        }
      }
      // anual/sazonal: apareceu no mesmo mês do ano passado e no máximo 2 vezes nos últimos 12 meses
      var mesAnoPassado = somarMeses(mesAtual, -12);
      var ocorrencias = meses.filter(function (m) { return (s.mes[m] || 0) > 0.009; }).length;
      if ((s.mes[mesAnoPassado] || 0) > 0.009 && ocorrencias <= 1 && primeiroMes <= mesAnoPassado) {
        padroes.push({ tipo: 'anual', chave: 'anual:' + chave, categoria: s.cat, subcategoria: s.sub,
          valor: arred(s.mes[mesAnoPassado]), mesReferencia: mesAnoPassado });
      }
    });
    // parcelas conhecidas: última parcela vista k/N, k<N, no mês anterior → espera k+1 no mês atual
    var series = {};
    linhas.forEach(function (l) {
      var p = parcela(l.descricao);
      if (!p || Number(l.valor) <= 0) return;
      var ch = l.categoria + '|' + l.subcategoria + '|' + p.base + '|' + p.total;
      var s = series[ch];
      var m = mesDe(l.data);
      if (!s || m > s.mes || (m === s.mes && p.n > s.n)) series[ch] = { n: p.n, total: p.total, mes: m, valor: Number(l.valor), cat: l.categoria, sub: l.subcategoria, base: p.base, desc: l.descricao };
    });
    Object.keys(series).forEach(function (ch) {
      var s = series[ch];
      if (s.mes === somarMeses(mesAtual, -1) && s.n < s.total) {
        padroes.push({ tipo: 'parcela', chave: 'parcela:' + hash53(ch), categoria: s.cat, subcategoria: s.sub,
          valor: arred(s.valor), parcela: (s.n + 1) + '/' + s.total, base: s.base, descricao: s.desc });
      }
      if (s.mes === mesAtual) {
        // já veio neste mês: marca para não prever e para descontar do realizado da subcategoria
        padroes.push({ tipo: 'parcela_vista', chave: 'parcela:' + hash53(ch), categoria: s.cat, subcategoria: s.sub, valor: arred(s.valor) });
      }
    });
    return padroes;
  }

  /**
   * O que "ainda deve entrar" no mês corrente (RF-28/RF-41).
   * realizado: { 'Cat|Sub': valor no mês atual }  ignorados: { chave: true }
   */
  function calcularPendentes(padroes, realizado, ignorados, hoje) {
    var out = [];
    var dia = diaDe(hoje);
    var vistas = {}, parcelasNoMes = {};
    (padroes || []).forEach(function (p) {
      if (p.tipo !== 'parcela_vista') return;
      vistas[p.chave] = true;
      var cs = p.categoria + '|' + p.subcategoria;
      parcelasNoMes[cs] = (parcelasNoMes[cs] || 0) + (Number(p.valor) || 0);
    });
    (padroes || []).forEach(function (p) {
      if (p.tipo === 'parcela_vista' || (ignorados && ignorados[p.chave])) return;
      var chaveSub = p.categoria + '|' + p.subcategoria;
      // realizado da subcategoria sem as parcelas que já vieram (elas têm previsão própria)
      var real = Math.max(0, (Number(realizado && realizado[chaveSub]) || 0) - (parcelasNoMes[chaveSub] || 0));
      var item = null;
      if (p.tipo === 'parcela') {
        if (vistas[p.chave]) return;
        var nomeParcela = String(p.descricao || '').replace(/[(\-–\s]*parcela\s*\d{1,2}\s*\/\s*\d{1,2}\s*\)?/i, '').replace(/[\s\-–]+$/, '').trim();
        item = { valor: p.valor, base: 'parcela ' + p.parcela + (nomeParcela ? ' · ' + nomeParcela : ''), atrasada: false, certeza: 'alta' };
      } else if (p.tipo === 'fixa') {
        if (real >= p.valor * 0.5) return;
        // cobrança no cartão só aparece quando a fatura é lançada: não dá para dizer que "não veio"
        item = { valor: arred(p.valor - real), base: 'conta fixa · ' + p.presenca + ' meses · ' + (p.viaFatura ? 'vem na fatura do cartão' : 'dia ' + p.dia),
          dia: p.viaFatura ? 0 : p.dia, atrasada: !p.viaFatura && dia > p.dia + 3, certeza: 'alta' };
      } else if (p.tipo === 'variavel') {
        var falta = arred(p.media - real);
        if (falta < 5) return;
        item = { valor: falta, base: 'média R$ ' + numeroBR(p.media) + '/mês' + (p.cadencia ? ' · a cada ' + p.cadencia + ' dias' : ''), atrasada: false, certeza: 'media' };
      } else if (p.tipo === 'anual') {
        if (real >= p.valor * 0.5) return;
        item = { valor: arred(p.valor - real), base: 'anual · mesmo mês do ano passado', atrasada: false, certeza: 'media' };
      }
      if (item) {
        item.chave = p.chave; item.tipo = p.tipo; item.categoria = p.categoria; item.subcategoria = p.subcategoria;
        out.push(item);
      }
    });
    out.sort(function (a, b) { return (b.atrasada - a.atrasada) || (b.valor - a.valor); });
    return out;
  }

  // ───────────────────────── Assistente: bloqueio de escopo (RF-34) ─────────────────────────
  var RE_RENDA = /\b(salario|holerite|contracheque|empresa pagou|firma pagou|me pagou|renda|receita|quanto (eu )?(recebi|entrou|ganhei)|rendimento|dividendo|juros recebidos|patrimonio|investimento|aplicacao|poupanca|previdencia|reserva|saldo|quanto (eu )?tenho|aluguel recebido|repasse)\b/;
  var RE_SAIDA = /\b(pix|transferencia|ted|doc|pagamento|paguei|gastei|gasto|despesa|saida|comprei|conta de)\b/;
  function foraDoEscopo(pergunta) {
    var p = semAcentos(pergunta).toLowerCase();
    return RE_RENDA.test(p) && !RE_SAIDA.test(p);
  }

  return {
    VERSAO: VERSAO, GRUPOS: GRUPOS, FORMAS: FORMAS, ORIGENS: ORIGENS, TIPOS_DOC: TIPOS_DOC, STATUS_DOC: STATUS_DOC,
    PERMISSOES: PERMISSOES, PARES_PERM: PARES_PERM, MAX_VALOR: MAX_VALOR,
    taxonomiaPadrao: taxonomiaPadrao, permissoesPadrao: permissoesPadrao, permissoesTotais: permissoesTotais,
    normalizarPermissoes: normalizarPermissoes,
    semAcentos: semAcentos, normalizar: normalizar, normalizarEstab: normalizarEstab, limitarTexto: limitarTexto,
    parseValor: parseValor, arred: arred, numeroBR: numeroBR,
    dataValida: dataValida, mesDe: mesDe, somarMeses: somarMeses, diasNoMes: diasNoMes, diaDe: diaDe, diffDias: diffDias, somarDias: somarDias,
    hash53: hash53, indiceTaxonomia: indiceTaxonomia, restrita: restrita, parseRestritas: parseRestritas,
    validarLancamento: validarLancamento, validarItem: validarItem,
    classificarGrupo: classificarGrupo, casarEstabelecimento: casarEstabelecimento, parcela: parcela,
    validarChave: validarChave, marcaDe: marcaDe, tamanhoDe: tamanhoDe, produtoGenerico: produtoGenerico,
    mediana: mediana, calcularPadroes: calcularPadroes, calcularPendentes: calcularPendentes, foraDoEscopo: foraDoEscopo
  };
})();

/* ===== 01_constantes.js ===== */
/* Porteiro — definições das abas da planilha (banco de dados).
 * Cada coluna: [campo, rótulo no cabeçalho, tipo, nuclear?]
 * tipo: t=texto, n=número, i=inteiro, d=data (AAAA-MM-DD), dh=data e hora (ISO), b=sim/não
 * nuclear = entra na assinatura que detecta edição manual feita na planilha. */
var PORTEIRO_VERSAO = '1.2.1';
var ESQUEMA_VERSAO = 3; // 2 (08/12/2026): abas Holerites, Entrada de Despesas e Melhorias; "IA vinculada" por aparelho · 3 (12/12/2026): metas com histórico (coluna "Vale desde")

var ABAS = {
  lancamentos: { nome: 'Lançamentos', prefixo: 'L', colunas: [
    ['data', 'Data', 'd', 1], ['descricao', 'Descrição', 't', 1], ['grupo', 'Grupo', 't', 1],
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['forma', 'Forma de Pagamento', 't', 1],
    ['origem', 'Origem', 't', 1], ['valor', 'Valor (R$)', 'n', 1], ['observacoes', 'Observações', 't', 1],
    ['estabelecimento', 'Estabelecimento', 't', 1], ['id', 'ID', 't', 0], ['lancadoPor', 'Lançado por', 't', 0],
    ['lancadoEm', 'Lançado em', 'dh', 0], ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0],
    ['versao', 'Versão', 'i', 0], ['documento', 'Documento', 't', 1], ['conferir', 'Conferir', 'b', 1],
    ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  itens: { nome: 'Itens', prefixo: 'I', colunas: [
    ['data', 'Data', 'd', 1], ['produto', 'Produto', 't', 1], ['descricao', 'Descrição Específica', 't', 1],
    ['categoria', 'Categoria', 't', 1], ['estabelecimento', 'Estabelecimento', 't', 1], ['quantidade', 'Quantidade', 'n', 1],
    ['valorUnitario', 'Valor Unitário (R$)', 'n', 1], ['valorTotal', 'Valor Total (R$)', 'n', 1], ['lancamento', 'Lançamento', 't', 1],
    ['observacoes', 'Observações', 't', 1], ['marca', 'Marca', 't', 1], ['unidade', 'Unidade/Volume', 't', 1],
    ['valorPadrao', 'Valor por Unidade Padrão (R$)', 'n', 1], ['unidadePadrao', 'Unidade Padrão', 't', 1], ['grupo', 'Grupo', 't', 1],
    ['id', 'ID', 't', 0], ['lancadoPor', 'Lançado por', 't', 0], ['lancadoEm', 'Lançado em', 'dh', 0],
    ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0], ['versao', 'Versão', 'i', 0],
    ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  estabelecimentos: { nome: 'Estabelecimentos', prefixo: 'E', colunas: [
    ['padrao', 'Nome no documento', 't', 1], ['nome', 'Nome amigável', 't', 1], ['cnpj', 'CNPJ', 't', 1],
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['grupo', 'Grupo', 't', 1],
    ['ensinadoPor', 'Ensinado por', 't', 0], ['ensinadoEm', 'Ensinado em', 'dh', 0], ['id', 'ID', 't', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  regras: { nome: 'Regras_Produto', prefixo: 'R', colunas: [
    ['padrao', 'Padrão do produto', 't', 1], ['grupo', 'Grupo', 't', 1], ['categoria', 'Categoria', 't', 1],
    ['subcategoria', 'Subcategoria', 't', 1], ['ensinadoPor', 'Ensinado por', 't', 0], ['ensinadoEm', 'Ensinado em', 'dh', 0],
    ['id', 'ID', 't', 0], ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  metas: { nome: 'Metas', prefixo: 'M', colunas: [
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['valor', 'Meta mensal (R$)', 'n', 1],
    ['desde', 'Vale desde (mês)', 't', 1], // AAAA-MM; vazio = desde sempre. A meta de um mês é a de "desde" mais recente até ele
    ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0], ['id', 'ID', 't', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  compras: { nome: 'Compras', prefixo: 'C', colunas: [
    ['item', 'Item', 't', 1], ['marca', 'Marca', 't', 1], ['quantidade', 'Quantidade', 't', 1], ['marcado', 'Marcado', 'b', 1],
    ['observacoes', 'Observações', 't', 1], ['criadoPor', 'Criado por', 't', 0], ['criadoEm', 'Criado em', 'dh', 0],
    ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0], ['id', 'ID', 't', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  ajustes: { nome: 'Previsão_Ajustes', prefixo: 'A', colunas: [
    ['mes', 'Mês', 't', 1], ['chave', 'Previsão', 't', 1], ['acao', 'Ação', 't', 1], ['por', 'Por', 't', 0],
    ['em', 'Em', 'dh', 0], ['id', 'ID', 't', 0], ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  documentos: { nome: 'Documentos', prefixo: 'D', colunas: [
    ['id', 'ID', 't', 0], ['tipo', 'Tipo', 't', 1], ['nome', 'Nome', 't', 1], ['arquivo', 'Arquivo (Drive)', 't', 0],
    ['enviadoPor', 'Enviado por', 't', 0], ['enviadoEm', 'Enviado em', 'dh', 0], ['status', 'Status', 't', 1],
    ['lancamentos', 'Lançamentos gerados', 'i', 1], ['observacoes', 'Observações', 't', 1], ['apagadoEm', 'Apagado em', 'dh', 0],
    ['competencia', 'Mês de referência', 't', 1], // AAAA-MM: extrato = mês do período, fatura = mês do vencimento, holerite = competência
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  // Holerites completos (renda): só vão ao aparelho de quem tem "Holerites completos: ver" (padrão: só o mestre)
  holerites: { nome: 'Holerites', prefixo: 'H', colunas: [
    ['dataCredito', 'Data do crédito', 'd', 1], ['competencia', 'Competência', 't', 1], ['tipo', 'Tipo', 't', 1],
    ['proventos', 'Proventos (R$)', 'n', 1], ['descontos', 'Descontos (R$)', 'n', 1], ['irrf', 'IRRF (R$)', 'n', 1],
    ['inss', 'INSS (R$)', 'n', 1], ['liquido', 'Líquido recebido (R$)', 'n', 1], ['detalhe', 'Detalhe', 't', 1],
    ['observacoes', 'Observações', 't', 1], ['id', 'ID', 't', 0], ['lancadoPor', 'Lançado por', 't', 0],
    ['lancadoEm', 'Lançado em', 'dh', 0], ['alteradoPor', 'Alterado por', 't', 0], ['alteradoEm', 'Alterado em', 'dh', 0],
    ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  // Aba simples para o mestre digitar despesas no PC; o porteiro move cada linha válida para Lançamentos
  entrada: { nome: 'Entrada de Despesas', colunas: [
    ['data', 'Data', 'd', 0], ['descricao', 'Descrição', 't', 0], ['valor', 'Valor (R$)', 'n', 0],
    ['categoria', 'Categoria', 't', 0], ['subcategoria', 'Subcategoria', 't', 0], ['grupo', 'Tipo (Essencial/Não essencial)', 't', 0],
    ['forma', 'Forma de Pagamento', 't', 0], ['estabelecimento', 'Estabelecimento', 't', 0], ['observacoes', 'Observações', 't', 0],
    ['situacao', 'Situação (preenchida pelo app)', 't', 0]] },
  // Ideias de melhoria do app digitadas por qualquer pessoa da casa (o mestre vê todas e responde)
  melhorias: { nome: 'Melhorias', prefixo: 'S', colunas: [
    ['texto', 'Melhoria', 't', 1], ['tela', 'Onde no app', 't', 1], ['status', 'Status', 't', 1], ['resposta', 'Resposta', 't', 1],
    ['criadoPor', 'Sugerido por', 't', 0], ['criadoEm', 'Sugerido em', 'dh', 0], ['alteradoPor', 'Alterado por', 't', 0],
    ['alteradoEm', 'Alterado em', 'dh', 0], ['id', 'ID', 't', 0], ['versao', 'Versão', 'i', 0], ['seq', 'Seq', 'i', 0], ['hash', 'Assinatura', 't', 0]] },
  taxonomia: { nome: 'Taxonomia', colunas: [
    ['categoria', 'Categoria', 't', 1], ['subcategoria', 'Subcategoria', 't', 1], ['mostrar', 'Mostrar no app', 'b', 1],
    ['foraTotais', 'Fora dos totais', 'b', 1], ['ordem', 'Ordem', 'i', 1]] },
  pessoas: { nome: 'Pessoas', colunas: null }, // montada em colunasPessoas()
  sessoes: { nome: '_Sessões', oculta: true, colunas: [
    ['hash', 'Hash', 't', 0], ['email', 'E-mail', 't', 0], ['aparelho', 'Aparelho', 't', 0], ['criadaEm', 'Criada em', 'dh', 0],
    ['ultimoUso', 'Último uso', 'dh', 0], ['expiraEm', 'Expira em', 'dh', 0], ['revogadaEm', 'Revogada em', 'dh', 0],
    ['ia', 'IA vinculada', 'b', 0]] }, // por aparelho: o celular sem chave não desliga a IA do computador
  convites: { nome: '_Convites', oculta: true, colunas: [
    ['hash', 'Hash', 't', 0], ['email', 'E-mail', 't', 0], ['criadoEm', 'Criado em', 'dh', 0], ['expiraEm', 'Expira em', 'dh', 0],
    ['usadoEm', 'Usado em', 'dh', 0], ['criadoPor', 'Criado por', 't', 0]] },
  registro: { nome: 'Registro', colunas: [
    ['dataHora', 'Data/hora', 'dh', 0], ['email', 'E-mail', 't', 0], ['acao', 'Ação', 't', 0],
    ['resultado', 'Resultado', 't', 0], ['detalhe', 'Detalhe', 't', 0]] },
  config: { nome: '_Config', oculta: true, colunas: [['chave', 'Chave', 't', 0], ['valor', 'Valor', 't', 0]] }
};

function colunasPessoas() {
  var c = [
    ['email', 'E-mail', 't', 0], ['nome', 'Nome', 't', 0], ['papel', 'Papel', 't', 0], ['status', 'Status', 't', 0],
    ['convidadoEm', 'Convidado em', 'dh', 0], ['atualizadoEm', 'Atualizado em', 'dh', 0], ['ia', 'IA vinculada', 'b', 0]
  ];
  Comum.PERMISSOES.forEach(function (p) { c.push(['perm_' + p[0], p[1], 'b', 0]); });
  c.push(['restritas', 'Categorias restritas', 't', 0]);
  return c;
}

/* Tabelas sincronizadas com o app (têm id/versão/seq). */
var TABELAS_SYNC = ['lancamentos', 'itens', 'estabelecimentos', 'regras', 'metas', 'compras', 'ajustes', 'documentos', 'holerites', 'melhorias'];
var STATUS_MELHORIA = ['nova', 'em análise', 'feita', 'descartada'];

var LIMITES = {
  corpoMax: 16 * 1024 * 1024,      // bytes do corpo da requisição
  arquivoMax: 10 * 1024 * 1024,    // bytes de um documento
  opsMax: 300,
  conviteDias: 7,
  sessaoDias: 90,                  // validade renovada a cada uso
  falhasMax: 30,                   // tentativas de convite erradas em 10 min (toda a casa)
  registroMax: 5000,
  backupsMax: 14
};

var MIMES_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'];

var ACOES_SEM_SESSAO = ['ping', 'resgatar_convite'];

/* ===== 02_util.js ===== */
/* Porteiro — utilitários gerais. */

function ErroPorteiro(codigo, mensagem) {
  this.codigo = codigo;
  this.message = mensagem || codigo;
}
ErroPorteiro.prototype = Object.create(Error.prototype);
ErroPorteiro.prototype.name = 'ErroPorteiro';

function erro(codigo, mensagem) { return new ErroPorteiro(codigo, mensagem); }

var MENSAGENS = {
  entrada_invalida: 'Pedido inválido.',
  sessao_invalida: 'Este aparelho não está conectado. Use um código de convite.',
  acesso_revogado: 'Seu acesso foi removido pelo mestre da conta.',
  sem_permissao: 'Você não tem permissão para isso.',
  convite_invalido: 'Código de convite inválido, expirado ou já usado.',
  muitas_tentativas: 'Muitas tentativas. Aguarde 10 minutos.',
  planilha_invalida: 'A planilha da conta foi alterada de um jeito que o app não reconhece.',
  ocupado: 'A conta está ocupada. Tente de novo em instantes.',
  nao_suportado: 'Não suportado.',
  nao_encontrado: 'Não encontrado.',
  nao_configurado: 'A conta ainda não foi configurada pelo mestre.',
  erro_interno: 'Erro interno do porteiro.'
};

function respostaJson(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function agoraISO() { return new Date().toISOString(); }

function hojeISO() {
  return Utilities.formatDate(new Date(), fusoHorario(), 'yyyy-MM-dd');
}

var _fuso = null;
function fusoHorario() {
  if (_fuso) return _fuso;
  try { _fuso = planilha().getSpreadsheetTimeZone() || 'America/Sao_Paulo'; } catch (e) { _fuso = 'America/Sao_Paulo'; }
  return _fuso;
}

/** ID aleatório curto e seguro para registros: prefixo + 20 caracteres hex. */
function novoId(prefixo) {
  return (prefixo || 'X') + Utilities.getUuid().replace(/-/g, '').slice(0, 20);
}

/** Segredo forte (sessão: 64 hex ≈ 244 bits; convite: 32 hex ≈ 122 bits). */
function novoSegredo(tamanho) {
  var s = '';
  while (s.length < tamanho) s += Utilities.getUuid().replace(/-/g, '');
  return s.slice(0, tamanho);
}

function hashSegredo(segredo) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(segredo), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

/** Protege a planilha contra injeção de fórmula: texto que começa com = + - @ vira texto literal. */
function celulaTexto(s) {
  s = s == null ? '' : String(s);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function emailValido(e) {
  return typeof e === 'string' && e.length <= 120 && /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/.test(e);
}

function normalizarEmail(e) { return String(e || '').trim().toLowerCase(); }

function idValido(id) { return typeof id === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(id); }

function exigir(cond, codigo, msg) { if (!cond) throw erro(codigo || 'entrada_invalida', msg); }

function copiaSemInternos(obj) {
  var o = {};
  Object.keys(obj).forEach(function (k) { if (k.charAt(0) !== '_' && k !== 'hash' && k !== 'seq') o[k] = obj[k]; });
  return o;
}

function escaparHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** Executa fn com o cadeado do script (gravações nunca concorrentes). */
function comCadeado(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw erro('ocupado');
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ===== 03_planilha.js ===== */
/* Porteiro — acesso à planilha (abas mapeadas pelo NOME do cabeçalho, não pela posição:
 * o mestre pode reordenar colunas ou acrescentar colunas próprias sem quebrar o app). */

var _ss = null;
function planilha() {
  if (_ss) return _ss;
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) {
    var id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID');
    if (id) ss = SpreadsheetApp.openById(id);
  }
  if (!ss) throw erro('nao_configurado');
  _ss = ss;
  return ss;
}

function lerCelula(v, tipo, tz) {
  if (tipo === 't') {
    if (v instanceof Date) return Utilities.formatDate(v, tz, 'dd/MM/yyyy');
    var s = v === null || v === undefined ? '' : String(v);
    return s.replace(/^'(?=[=+\-@])/, '');
  }
  if (tipo === 'n') {
    if (v === '' || v === null || v === undefined) return null;
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    return Comum.parseValor(v);
  }
  if (tipo === 'i') {
    if (v === '' || v === null || v === undefined) return 0;
    var n = typeof v === 'number' ? v : parseInt(String(v), 10);
    return isFinite(n) ? Math.round(n) : 0;
  }
  if (tipo === 'd') {
    if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    var t = String(v == null ? '' : v).trim();
    var m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) t = m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    return Comum.dataValida(t) ? t : (t ? 'invalida' : '');
  }
  if (tipo === 'dh') {
    if (v instanceof Date) return v.toISOString();
    return String(v == null ? '' : v);
  }
  if (tipo === 'b') {
    if (v === true) return true;
    return /^(sim|s|true|verdadeiro|x|1)$/i.test(String(v == null ? '' : v).trim());
  }
  return v;
}

function escreverCelula(v, tipo) {
  if (tipo === 't') return celulaTexto(v);
  if (tipo === 'n') return (v === '' || v === null || v === undefined || !isFinite(v)) ? '' : Number(v);
  if (tipo === 'i') return (v === '' || v === null || v === undefined || !isFinite(v)) ? '' : Math.round(Number(v));
  if (tipo === 'd') {
    if (!Comum.dataValida(v)) return '';
    var p = v.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], 12, 0, 0); // meio-dia: imune a diferença de fuso
  }
  if (tipo === 'dh') { if (!v) return ''; var d = new Date(v); return isNaN(d.getTime()) ? '' : d; }
  if (tipo === 'b') return v ? 'sim' : '';
  return v;
}

/** Valor normalizado para comparar/assinar (mesma forma da leitura). */
function normalizarValor(v, tipo) {
  if (tipo === 't') return v === null || v === undefined ? '' : String(v);
  if (tipo === 'n') return (v === '' || v === null || v === undefined || !isFinite(v)) ? null : Number(v);
  if (tipo === 'i') return (v === '' || v === null || v === undefined || !isFinite(v)) ? 0 : Math.round(Number(v));
  if (tipo === 'd') return Comum.dataValida(v) ? v : (v ? 'invalida' : '');
  if (tipo === 'b') return !!v;
  return v === undefined ? null : v;
}

function Tabela(chave) {
  var def = ABAS[chave];
  if (!def) throw erro('erro_interno', 'aba desconhecida ' + chave);
  this.chave = chave;
  this.def = def;
  this.colunas = chave === 'pessoas' ? colunasPessoas() : def.colunas;
  this.tipos = {};
  var self = this;
  this.colunas.forEach(function (c) { self.tipos[c[0]] = c[2]; });
  this.sheet = planilha().getSheetByName(def.nome);
  if (!this.sheet) throw erro('planilha_invalida', 'Aba "' + def.nome + '" não encontrada. Rode "Configurar" no menu da planilha.');
  this._linhas = null;
}

Tabela.prototype.ler = function () {
  if (this._linhas) return this._linhas;
  var sh = this.sheet;
  var ultLinha = sh.getLastRow(), ultCol = sh.getLastColumn();
  if (ultLinha < 1 || ultCol < 1) throw erro('planilha_invalida', 'A aba "' + this.def.nome + '" está sem cabeçalho.');
  var valores = sh.getRange(1, 1, ultLinha, ultCol).getValues();
  var cab = valores[0].map(function (v) { return String(v).trim(); });
  var idx = {}, self = this;
  this.colunas.forEach(function (c) {
    var i = cab.indexOf(c[1]);
    if (i < 0) throw erro('planilha_invalida', 'Coluna "' + c[1] + '" não encontrada na aba "' + self.def.nome + '".');
    idx[c[0]] = i;
  });
  this.idx = idx;
  this.largura = ultCol;
  this.ultimaLinha = ultLinha;
  var tz = fusoHorario();
  var linhas = [];
  for (var r = 1; r < valores.length; r++) {
    var bruto = valores[r];
    var vazia = true;
    for (var k = 0; k < bruto.length; k++) { if (bruto[k] !== '' && bruto[k] !== null) { vazia = false; break; } }
    if (vazia) continue;
    var o = { _linha: r + 1 };
    for (var j = 0; j < this.colunas.length; j++) {
      var c = this.colunas[j];
      o[c[0]] = lerCelula(bruto[idx[c[0]]], c[2], tz);
    }
    linhas.push(o);
  }
  this._linhas = linhas;
  return linhas;
};

Tabela.prototype.porId = function (id) {
  if (!this._indice) {
    var idx = {}, l = this.ler();
    for (var i = 0; i < l.length; i++) if (l[i].id && !idx.hasOwnProperty(l[i].id)) idx[l[i].id] = l[i];
    this._indice = idx;
  }
  return this._indice.hasOwnProperty(id) ? this._indice[id] : null;
};
Tabela.prototype.invalidarIndice = function () { this._indice = null; };

Tabela.prototype.assinatura = function (o) {
  var self = this, vals = [];
  this.colunas.forEach(function (c) { if (c[3]) vals.push(normalizarValor(o[c[0]], c[2])); });
  return Comum.hash53(JSON.stringify(vals));
};

/** Normaliza um objeto para a forma de leitura (para que a assinatura bata depois de gravar). */
Tabela.prototype.normalizar = function (o) {
  var self = this;
  this.colunas.forEach(function (c) { o[c[0]] = normalizarValor(o[c[0]], c[2]); });
  return o;
};

/** Faixas contíguas de colunas do esquema (para não sobrescrever colunas extras do mestre). */
Tabela.prototype._faixas = function () {
  if (this._fx) return this._fx;
  var self = this;
  var cols = this.colunas.map(function (c) { return { campo: c[0], tipo: c[2], i: self.idx[c[0]] }; })
    .sort(function (a, b) { return a.i - b.i; });
  var faixas = [];
  cols.forEach(function (c) {
    var f = faixas[faixas.length - 1];
    if (f && c.i === f.ini + f.cols.length) f.cols.push(c); else faixas.push({ ini: c.i, cols: [c] });
  });
  this._fx = faixas;
  return faixas;
};

Tabela.prototype.inserir = function (objs) {
  if (!objs.length) return;
  this.ler();
  var self = this, largura = this.largura;
  var linhas = objs.map(function (o) {
    var arr = [];
    for (var k = 0; k < largura; k++) arr.push('');
    self.colunas.forEach(function (c) { arr[self.idx[c[0]]] = escreverCelula(o[c[0]], c[2]); });
    return arr;
  });
  var ini = this.ultimaLinha + 1;
  var max = this.sheet.getMaxRows();
  if (ini + linhas.length - 1 > max) this.sheet.insertRowsAfter(max, ini + linhas.length - 1 - max + 200);
  this.sheet.getRange(ini, 1, linhas.length, largura).setValues(linhas);
  objs.forEach(function (o, n) { self.normalizar(o); o._linha = ini + n; self._linhas.push(o); });
  this.ultimaLinha += linhas.length;
  this._indice = null;
};

Tabela.prototype.escreverLinha = function (o) {
  this.ler();
  var self = this;
  this._faixas().forEach(function (f) {
    var linha = f.cols.map(function (c) { return escreverCelula(o[c.campo], c.tipo); });
    self.sheet.getRange(o._linha, f.ini + 1, 1, linha.length).setValues([linha]);
  });
  this.normalizar(o);
};

/** Regrava colunas inteiras (só campos de controle) — usado na conciliação de edições manuais. */
Tabela.prototype.escreverColunas = function (campos) {
  this.ler();
  var self = this, n = this.ultimaLinha - 1;
  if (n < 1) return;
  campos.forEach(function (campo) {
    var tipo = self.tipos[campo];
    var col = [];
    for (var k = 0; k < n; k++) col.push(['']);
    self._linhas.forEach(function (o) { col[o._linha - 2] = [escreverCelula(o[campo], tipo)]; });
    self.sheet.getRange(2, self.idx[campo] + 1, n, 1).setValues(col);
  });
};

Tabela.prototype.excluir = function (o) {
  this.ler();
  this.sheet.deleteRow(o._linha);
  var l = o._linha;
  this._linhas = this._linhas.filter(function (x) { return x !== o; });
  this._linhas.forEach(function (x) { if (x._linha > l) x._linha--; });
  this.ultimaLinha--;
  this._indice = null;
};

// ───────────────────────── Configuração (aba _Config) ─────────────────────────
var _config = null;
function lerConfig() {
  if (_config) return _config;
  var t = new Tabela('config');
  _config = { _tab: t, vals: {} };
  t.ler().forEach(function (r) { _config.vals[r.chave] = r; });
  return _config;
}
function config(chave) {
  var c = lerConfig().vals[chave];
  return c ? c.valor : '';
}
function definirConfig(chave, valor) {
  var c = lerConfig();
  var r = c.vals[chave];
  if (r) { r.valor = String(valor); c._tab.escreverLinha(r); }
  else { r = { chave: chave, valor: String(valor) }; c._tab.inserir([r]); c.vals[chave] = r; }
}

// ───────────────────────── Sequência global (sincronização incremental) ─────────────────────────
var _seq = null, _seqReservado = 0;
function proximoSeq() {
  var props = PropertiesService.getScriptProperties();
  if (_seq === null) { _seq = Number(props.getProperty('SEQ') || 0); _seqReservado = _seq; }
  _seq++;
  if (_seq > _seqReservado) { // reserva em blocos: se a execução cair no meio, nunca reaproveita números
    _seqReservado = _seq + 500;
    props.setProperty('SEQ', String(_seqReservado));
  }
  return _seq;
}
function seqAtual() {
  if (_seq === null) return Number(PropertiesService.getScriptProperties().getProperty('SEQ') || 0);
  return _seqReservado;
}

// ───────────────────────── Registro (aba Registro) ─────────────────────────
var _registroBuffer = [];
function registrar(email, acao, resultado, detalhe) {
  _registroBuffer.push([new Date(), celulaTexto(email || ''), celulaTexto(acao || ''), celulaTexto(resultado || ''),
    celulaTexto(Comum.limitarTexto(detalhe || '', 2000))]);
}
function gravarRegistro() {
  if (!_registroBuffer.length) return;
  try {
    var sh = planilha().getSheetByName(ABAS.registro.nome);
    if (sh) _registroBuffer.forEach(function (linha) { sh.appendRow(linha); });
  } catch (e) { /* registro nunca derruba o pedido */ }
  _registroBuffer = [];
}

/* ===== 04_acesso.js ===== */
/* Porteiro — identidade (convites e sessões) e permissões. */

// ───────────────────────── Pessoas ─────────────────────────
var _pessoas = null;
function tabelaPessoas() {
  if (!_pessoas) _pessoas = new Tabela('pessoas');
  return _pessoas;
}
function obterPessoa(email) {
  var e = normalizarEmail(email);
  var l = tabelaPessoas().ler();
  for (var i = 0; i < l.length; i++) if (normalizarEmail(l[i].email) === e) return l[i];
  return null;
}
function emailMestre() { return normalizarEmail(config('mestre_email')); }

function ehMestre(p) {
  return !!p && p.papel === 'mestre' && normalizarEmail(p.email) === emailMestre() && emailMestre() !== '';
}

function permissoesDaLinha(p) {
  var bruto = {};
  Comum.PERMISSOES.forEach(function (x) { bruto[x[0]] = p['perm_' + x[0]] === true; });
  return Comum.normalizarPermissoes(bruto);
}

function contexto(p, sessao) {
  var mestre = ehMestre(p);
  return {
    email: normalizarEmail(p.email),
    nome: p.nome || p.email,
    papel: mestre ? 'mestre' : 'convidado',
    mestre: mestre,
    perms: mestre ? Comum.permissoesTotais() : permissoesDaLinha(p),
    restritas: mestre ? [] : Comum.parseRestritas(p.restritas),
    sessao: sessao || null,
    pessoa: p
  };
}

function exigirPerm(ctx, chave) { if (!ctx.perms[chave]) throw erro('sem_permissao'); }
function exigirMestre(ctx) { if (!ctx.mestre) throw erro('sem_permissao'); }

// ───────────────────────── Sessões ─────────────────────────
function autenticar(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw erro('sessao_invalida');
  var h = hashSegredo(token);
  var tab = new Tabela('sessoes');
  var s = null, l = tab.ler();
  for (var i = 0; i < l.length; i++) if (l[i].hash === h) { s = l[i]; break; }
  if (!s) throw erro('sessao_invalida');
  var p = obterPessoa(s.email);
  if (!p || p.status === 'removido') throw erro('acesso_revogado');
  if (s.revogadaEm) throw erro('sessao_invalida');
  if (s.expiraEm && new Date(s.expiraEm).getTime() < Date.now()) throw erro('sessao_invalida');
  if (p.status !== 'ativo') throw erro('sessao_invalida');
  // renova validade no máximo uma vez por hora (evita gravar a cada pedido)
  var ultimo = s.ultimoUso ? new Date(s.ultimoUso).getTime() : 0;
  if (Date.now() - ultimo > 3600 * 1000) {
    s.ultimoUso = agoraISO();
    s.expiraEm = new Date(Date.now() + LIMITES.sessaoDias * 86400000).toISOString();
    try { tab.escreverLinha(s); } catch (e) { /* não impede o pedido */ }
  }
  return contexto(p, s);
}

function criarSessao(email, aparelho) {
  var token = novoSegredo(64);
  var tab = new Tabela('sessoes');
  var agora = agoraISO();
  tab.inserir([{ hash: hashSegredo(token), email: normalizarEmail(email), aparelho: Comum.limitarTexto(aparelho || 'aparelho', 60),
    criadaEm: agora, ultimoUso: agora, expiraEm: new Date(Date.now() + LIMITES.sessaoDias * 86400000).toISOString(), revogadaEm: '' }]);
  return token;
}

function revogarSessoesDe(email) {
  var tab = new Tabela('sessoes'), e = normalizarEmail(email), agora = agoraISO();
  tab.ler().forEach(function (s) {
    if (normalizarEmail(s.email) === e && !s.revogadaEm) { s.revogadaEm = agora; tab.escreverLinha(s); }
  });
  var p = obterPessoa(e);
  if (p && p.ia === true) { p.ia = false; tabelaPessoas().escreverLinha(p); }
}

// ───────────────────────── Convites ─────────────────────────
var RE_PORTEIRO = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

/** Endereço que vai nos convites. Vale o salvo no menu "2. Endereços" (testado na hora de salvar): fora do App da Web,
 * ScriptApp.getService().getUrl() pode devolver o endereço de outra implantação, que não responde (visto em 09/12/2026). */
function urlPorteiro() {
  var u = String(config('url_porteiro') || '');
  if (!RE_PORTEIRO.test(u)) { try { u = ScriptApp.getService().getUrl() || ''; } catch (e) { u = ''; } }
  if (!RE_PORTEIRO.test(u)) throw erro('nao_configurado', 'O porteiro ainda não foi implantado como app da Web (veja o README).');
  return u;
}

/** O endereço é mesmo este porteiro e está no ar? (doGet público só diz nome e versão) */
function porteiroResponde(u) {
  if (!RE_PORTEIRO.test(u || '')) return false;
  try {
    var r = UrlFetchApp.fetch(u, { muteHttpExceptions: true, followRedirects: true });
    if (r.getResponseCode() !== 200) return false;
    var j = JSON.parse(r.getContentText());
    return !!(j && j.ok && j.dados && j.dados.porteiro === 'Controle de gastos');
  } catch (e) { return false; }
}

function base64Url(s) {
  return Utilities.base64EncodeWebSafe(Utilities.newBlob(s).getBytes()).replace(/=+$/, '');
}

/** Cria um convite de uso único para o e-mail. Invalida convites anteriores ainda não usados. */
function criarConvite(email, criadoPor) {
  var e = normalizarEmail(email);
  var tab = new Tabela('convites');
  var agora = agoraISO();
  tab.ler().forEach(function (c) {
    if (normalizarEmail(c.email) === e && !c.usadoEm) { c.usadoEm = agora; tab.escreverLinha(c); }
  });
  var segredo = novoSegredo(32);
  tab.inserir([{ hash: hashSegredo(segredo), email: e, criadoEm: agora,
    expiraEm: new Date(Date.now() + LIMITES.conviteDias * 86400000).toISOString(), usadoEm: '', criadoPor: criadoPor }]);
  return 'CG1.' + base64Url(urlPorteiro()) + '.' + segredo;
}

function cancelarConvitesDe(email) {
  var tab = new Tabela('convites'), e = normalizarEmail(email), agora = agoraISO();
  tab.ler().forEach(function (c) { if (normalizarEmail(c.email) === e && !c.usadoEm) { c.usadoEm = agora; tab.escreverLinha(c); } });
}

function verificarLimiteTentativas() {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('falhas_convite') || 0);
  if (n >= LIMITES.falhasMax) throw erro('muitas_tentativas');
}
function registrarFalhaConvite() {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('falhas_convite') || 0) + 1;
  cache.put('falhas_convite', String(n), 600);
}

function acaoResgatarConvite(dados) {
  verificarLimiteTentativas();
  var segredo = dados && dados.codigo;
  if (typeof segredo !== 'string' || !/^[a-f0-9]{32}$/.test(segredo)) { registrarFalhaConvite(); throw erro('convite_invalido'); }
  var h = hashSegredo(segredo);
  return comCadeado(function () {
    var tab = new Tabela('convites');
    var c = null;
    tab.ler().forEach(function (x) { if (x.hash === h) c = x; });
    if (!c || c.usadoEm || !c.expiraEm || new Date(c.expiraEm).getTime() < Date.now()) {
      registrarFalhaConvite();
      registrar('', 'resgatar_convite', 'recusado', 'código inválido/expirado');
      throw erro('convite_invalido');
    }
    var p = obterPessoa(c.email);
    if (!p || p.status === 'removido') { registrarFalhaConvite(); throw erro('convite_invalido'); }
    c.usadoEm = agoraISO();
    tab.escreverLinha(c);
    if (p.status !== 'ativo') { p.status = 'ativo'; p.atualizadoEm = agoraISO(); tabelaPessoas().escreverLinha(p); }
    var token = criarSessao(p.email, dados.aparelho);
    registrar(p.email, 'resgatar_convite', 'ok', Comum.limitarTexto(dados.aparelho, 60));
    var ctx = contexto(p, null);
    return { sessao: token, pessoa: { email: ctx.email, nome: ctx.nome, papel: ctx.papel }, casa: { nome: config('nome_casa') || 'Casa' } };
  });
}

// ───────────────────────── Visibilidade e edição (RF-07) ─────────────────────────
function catRestrita(ctx, cat, sub) { return Comum.restrita(cat, sub, ctx.restritas); }
function proprio(ctx, r, campo) { return normalizarEmail(r[campo || 'lancadoPor']) === ctx.email; }

function podeVerLanc(ctx, l) {
  if (catRestrita(ctx, l.categoria, l.subcategoria)) return false;
  return proprio(ctx, l) ? ctx.perms.lanc_proprios_ver : ctx.perms.lanc_outros_ver;
}
function podeEditarLanc(ctx, l) {
  if (catRestrita(ctx, l.categoria, l.subcategoria)) return false;
  return proprio(ctx, l) ? ctx.perms.lanc_proprios_editar : ctx.perms.lanc_outros_editar;
}
/** Entra nos totais exibidos para esta pessoa (RF-07c, RF-44). */
function entraNosTotais(ctx, l, taxIdx) {
  if (!Comum.dataValida(l.data) || typeof l.valor !== 'number' || !isFinite(l.valor)) return false;
  var t = taxIdx[l.categoria + '|' + l.subcategoria];
  if (!t || t.foraTotais) return false;
  if (l.grupo === 'Reembolsável') return false;
  if (catRestrita(ctx, l.categoria, l.subcategoria)) return false;
  if (!ctx.perms.totais_ver) return proprio(ctx, l) && ctx.perms.lanc_proprios_ver;
  return true;
}

/** "IA vinculada" é por aparelho (sessão). A pessoa "tem IA" se algum aparelho ativo dela tem — assim o celular sem chave
 * não desliga a IA do computador (Claude Code com a assinatura) e vice-versa. */
function atualizarIaDoAparelho(ctx, valor) {
  if (!ctx.sessao) return;
  var tab = new Tabela('sessoes');
  var linhas = tab.ler();
  for (var i = 0; i < linhas.length; i++) {
    if (linhas[i].hash === ctx.sessao.hash) {
      if ((linhas[i].ia === true) !== valor) { linhas[i].ia = valor; tab.escreverLinha(linhas[i]); }
      ctx.sessao.ia = valor;
      break;
    }
  }
  recalcularIaDaPessoa(ctx.pessoa, linhas);
}

function recalcularIaDaPessoa(p, linhasSessoes) {
  if (!p) return;
  var e = normalizarEmail(p.email), agora = Date.now();
  var linhas = linhasSessoes || new Tabela('sessoes').ler();
  var tem = linhas.some(function (s) {
    return normalizarEmail(s.email) === e && s.ia === true && !s.revogadaEm && (!s.expiraEm || new Date(s.expiraEm).getTime() > agora);
  });
  if ((p.ia === true) !== tem) { p.ia = tem; tabelaPessoas().escreverLinha(p); }
}

/* ===== 05_sincronizar.js ===== */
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

/* ===== 06_documentos.js ===== */
/* Porteiro — documentos originais (fotos de nota, extratos, faturas, holerites) e backups. */

var PASTAS_TIPO = { nota: 'Notas_Fiscais', extrato: 'Extratos_Bancarios', fatura: 'Faturas_Cartao', holerite: 'Holerites', outros: 'Outros' };

function pastas() {
  var p = {};
  try { p = JSON.parse(config('pastas') || '{}'); } catch (e) { p = {}; }
  return p;
}

function pastaDoTipo(tipo) {
  var id = pastas()[tipo];
  if (!id) throw erro('nao_configurado', 'Pastas da conta não configuradas. Rode "Configurar" no menu da planilha.');
  return DriveApp.getFolderById(id);
}

/** Padrão de nome do Adrian nas pastas (12/12/2026): "AA,MM" + complemento opcional ("26,03 plr", "26,06 - ferias").
 * Vale para extrato, fatura e holerite com mês de referência, mesmo que o arquivo tenha vindo com outro nome. */
function nomePadrao(tipo, competencia, complemento, mime) {
  if (['extrato', 'fatura', 'holerite'].indexOf(tipo) < 0 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia || '')) return '';
  var c = Comum.limitarTexto(complemento, 30).replace(/[\\/:*?"<>|,\u0000-\u001F]+/g, ' ').trim();
  return competencia.slice(2, 4) + ',' + competencia.slice(5, 7) + (c ? ' - ' + c : '') + ({ 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic' }[mime] || '');
}

function nomeArquivoSeguro(nome, mime) {
  var ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'application/pdf': '.pdf' }[mime] || '';
  var base = Comum.limitarTexto(nome, 80).replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '_').replace(/\.[A-Za-z0-9]{1,5}$/, '');
  if (!base) base = 'documento';
  return base + ext;
}

/** Confere a "assinatura" binária do arquivo (impede, por ex., HTML disfarçado de imagem). */
function conteudoConfere(bytes, mime) {
  function b(i) { return (bytes[i] + 256) % 256; }
  if (bytes.length < 12) return false;
  if (mime === 'image/jpeg') return b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF;
  if (mime === 'image/png') return b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47;
  if (mime === 'application/pdf') return b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46;
  if (mime === 'image/webp') return b(0) === 0x52 && b(1) === 0x49 && b(8) === 0x57 && b(9) === 0x45;
  if (mime === 'image/heic') return b(4) === 0x66 && b(5) === 0x74 && b(6) === 0x79 && b(7) === 0x70;
  return false;
}

var STATUS_ENVIO = {
  nota: ['anexo', 'aguardando transcrição', 'lido'],
  extrato: ['aguardando leitura', 'lido'], fatura: ['aguardando leitura', 'lido'],
  holerite: ['aguardando leitura', 'lido'], outros: ['anexo', 'lido']
};

function saidaDoc(d) { var o = copiaSemInternos(d); delete o.arquivo; return o; }

function acaoDocumentoEnviar(ctx, d) {
  exigir(d && Comum.TIPOS_DOC.indexOf(d.tipo) >= 0, 'entrada_invalida', 'tipo de documento inválido');
  exigirPerm(ctx, 'doc_' + d.tipo + '_enviar');
  exigir(idValido(d.id), 'entrada_invalida', 'id inválido');
  exigir(MIMES_PERMITIDOS.indexOf(d.mime) >= 0, 'entrada_invalida', 'Tipo de arquivo não permitido (use foto ou PDF).');
  exigir(typeof d.base64 === 'string' && d.base64.length > 0 && d.base64.length <= Math.ceil(LIMITES.arquivoMax * 4 / 3) + 8,
    'entrada_invalida', 'Arquivo grande demais (máximo 10 MB).');
  var status = d.status || STATUS_ENVIO[d.tipo][0];
  exigir(STATUS_ENVIO[d.tipo].indexOf(status) >= 0, 'entrada_invalida', 'status inválido');
  var bytes;
  try { bytes = Utilities.base64Decode(d.base64); } catch (e) { throw erro('entrada_invalida', 'Arquivo corrompido.'); }
  exigir(bytes.length <= LIMITES.arquivoMax, 'entrada_invalida', 'Arquivo grande demais (máximo 10 MB).');
  exigir(conteudoConfere(bytes, d.mime), 'entrada_invalida', 'O conteúdo do arquivo não confere com o tipo informado.');
  var competencia = /^\d{4}-(0[1-9]|1[0-2])$/.test(d.competencia || '') ? d.competencia : '';
  var nome = nomePadrao(d.tipo, competencia, d.complemento, d.mime) || nomeArquivoSeguro(d.nome, d.mime);
  return comCadeado(function () {
    var tab = new Tabela('documentos');
    var existente = tab.porId(d.id);
    if (existente) {
      if (normalizarEmail(existente.enviadoPor) === ctx.email) return { documento: saidaDoc(existente) };
      throw erro('entrada_invalida', 'id já existe');
    }
    var arquivo = pastaDoTipo(d.tipo).createFile(Utilities.newBlob(bytes, d.mime, nome));
    var doc = { id: d.id, tipo: d.tipo, nome: nome, arquivo: arquivo.getId(), enviadoPor: ctx.email, enviadoEm: agoraISO(),
      status: status, lancamentos: 0, observacoes: Comum.limitarTexto(d.observacoes, 300), apagadoEm: '', competencia: competencia, versao: 1, seq: proximoSeq() };
    tab.normalizar(doc);
    doc.hash = tab.assinatura(doc);
    tab.inserir([doc]);
    registrar(ctx.email, 'documento_enviar', 'ok', d.tipo + ' · ' + nome);
    if (status === 'aguardando transcrição') avisarTranscricao(ctx);
    return { documento: saidaDoc(doc) };
  });
}

/** Avisa por e-mail quem tem IA vinculada (e pode ver notas) que há uma nota esperando transcrição. */
function avisarTranscricao(ctx) {
  try {
    var link = urlApp() ? urlApp() + '#/transcrever' : '';
    tabelaPessoas().ler().forEach(function (p) {
      if (p.status !== 'ativo' || p.ia !== true || normalizarEmail(p.email) === ctx.email) return;
      var pc = contexto(p, null);
      if (!pc.perms.doc_nota_ver) return;
      if (MailApp.getRemainingDailyQuota() < 1) return;
      MailApp.sendEmail({ to: pc.email, subject: 'Nota para transcrever — Controle de gastos', name: 'Controle de gastos',
        body: ctx.nome + ' enviou a foto de uma nota para você transcrever com a sua IA.\nAbra o app → Mais → Notas para transcrever.' + (link ? '\n' + link : ''),
        htmlBody: '<p>' + escaparHtml(ctx.nome) + ' enviou a foto de uma nota para você transcrever com a sua IA.</p><p>Abra o app → <b>Mais → Notas para transcrever</b>' +
          (link ? ' (<a href="' + escaparHtml(link) + '">abrir</a>)' : '') + '.</p>' });
    });
  } catch (e) { registrar('', 'email_transcricao', 'erro', String(e && e.message || e)); }
}

function acaoDocumentoObter(ctx, d) {
  exigir(d && idValido(d.id), 'entrada_invalida');
  var doc = new Tabela('documentos').porId(d.id);
  if (!doc || doc.status === 'apagado' || !podeVerDoc(ctx, doc)) throw erro('nao_encontrado', 'Documento não encontrado.');
  var blob;
  try { blob = DriveApp.getFileById(doc.arquivo).getBlob(); } catch (e) { throw erro('nao_encontrado', 'Arquivo não está mais no Drive.'); }
  var bytes = blob.getBytes();
  exigir(bytes.length <= LIMITES.arquivoMax, 'nao_suportado', 'Arquivo grande demais para abrir no app.');
  return { id: doc.id, nome: doc.nome, mime: blob.getContentType(), base64: Utilities.base64Encode(bytes) };
}

function acaoDocumentoApagar(ctx, d) {
  exigirMestre(ctx);
  exigir(d && idValido(d.id), 'entrada_invalida');
  return comCadeado(function () {
    var tab = new Tabela('documentos');
    var doc = tab.porId(d.id);
    if (!doc) throw erro('nao_encontrado', 'Documento não encontrado.');
    if (doc.status === 'apagado') return { documento: saidaDoc(doc) };
    try { DriveApp.getFileById(doc.arquivo).setTrashed(true); } catch (e) { /* já não existe */ }
    doc.status = 'apagado'; doc.apagadoEm = agoraISO();
    doc.versao = (Number(doc.versao) || 0) + 1; doc.seq = proximoSeq();
    doc.hash = tab.assinatura(doc);
    tab.escreverLinha(doc);
    registrar(ctx.email, 'documento_apagar', 'ok', doc.tipo + ' · ' + doc.nome);
    return { documento: saidaDoc(doc) };
  });
}

/** Muda o status de um documento (ex.: extrato lido no app; nota digitada à mão em vez de transcrita). */
function acaoDocumentoStatus(ctx, d) {
  exigir(d && idValido(d.id), 'entrada_invalida');
  return comCadeado(function () {
    var tab = new Tabela('documentos');
    var doc = tab.porId(d.id);
    if (!doc || doc.status === 'apagado' || !podeVerDoc(ctx, doc)) throw erro('nao_encontrado', 'Documento não encontrado.');
    var dono = normalizarEmail(doc.enviadoPor) === ctx.email && ctx.perms['doc_' + doc.tipo + '_enviar'];
    if (!ctx.mestre && !dono) throw erro('sem_permissao');
    exigir(STATUS_ENVIO[doc.tipo].indexOf(d.status) >= 0, 'entrada_invalida', 'status inválido');
    doc.status = d.status;
    if (d.lancamentos !== undefined) doc.lancamentos = Math.max(0, Math.min(100000, parseInt(d.lancamentos, 10) || 0));
    if (d.observacoes !== undefined) doc.observacoes = Comum.limitarTexto(d.observacoes, 300);
    doc.versao = (Number(doc.versao) || 0) + 1; doc.seq = proximoSeq();
    tab.normalizar(doc);
    doc.hash = tab.assinatura(doc);
    tab.escreverLinha(doc);
    return { documento: saidaDoc(doc) };
  });
}

/** Quem tem IA transcreve a nota que outra pessoa fotografou (decisão de 07/12/2026). */
function acaoTranscricaoConcluir(ctx, d) {
  exigir(d && idValido(d.doc_id), 'entrada_invalida');
  var lancs = Array.isArray(d.lancamentos) ? d.lancamentos : [];
  var itens = Array.isArray(d.itens) ? d.itens : [];
  exigir(lancs.length >= 1 && lancs.length <= 50 && itens.length <= 300, 'entrada_invalida', 'transcrição vazia ou grande demais');
  return comCadeado(function () {
    var tabs = abrirTabelasSync();
    var doc = tabs.documentos.porId(d.doc_id);
    if (!doc || doc.tipo !== 'nota' || !podeVerDoc(ctx, doc)) throw erro('nao_encontrado', 'Nota não encontrada.');
    if (doc.status !== 'aguardando transcrição') throw erro('entrada_invalida', 'Esta nota já foi transcrita.');
    var autor = normalizarEmail(doc.enviadoPor);
    if (!ctx.mestre && autor !== ctx.email && !ctx.perms.lanc_outros_editar) throw erro('sem_permissao');
    var taxIdx = Comum.indiceTaxonomia(lerTaxonomia());
    var agora = agoraISO();
    var novosL = lancs.map(function (x) {
      exigir(x && idValido(x.id) && !tabs.lancamentos.porId(x.id), 'entrada_invalida', 'id inválido');
      var o = REGRAS_TABELAS.lancamentos.validar(ctx, x.dados, taxIdx, tabs);
      o.documento = doc.id; o.id = x.id; o.lancadoPor = autor; o.lancadoEm = agora; o.alteradoPor = ctx.email; o.alteradoEm = agora;
      o.versao = 1; o.seq = proximoSeq();
      tabs.lancamentos.normalizar(o); o.hash = tabs.lancamentos.assinatura(o);
      return o;
    });
    var novosI = itens.map(function (x) {
      exigir(x && idValido(x.id) && !tabs.itens.porId(x.id), 'entrada_invalida', 'id inválido');
      var o = REGRAS_TABELAS.itens.validar(ctx, x.dados, taxIdx, tabs);
      o.id = x.id; o.lancadoPor = autor; o.lancadoEm = agora; o.alteradoPor = ctx.email; o.alteradoEm = agora;
      o.versao = 1; o.seq = proximoSeq();
      tabs.itens.normalizar(o); o.hash = tabs.itens.assinatura(o);
      return o;
    });
    tabs.lancamentos.inserir(novosL);
    tabs.itens.inserir(novosI);
    doc.status = 'lido'; doc.lancamentos = novosL.length;
    doc.versao = (Number(doc.versao) || 0) + 1; doc.seq = proximoSeq();
    doc.hash = tabs.documentos.assinatura(doc);
    tabs.documentos.escreverLinha(doc);
    registrar(ctx.email, 'transcricao_concluir', 'ok', 'nota de ' + autor + ': ' + novosL.length + ' lançamentos');
    return { documento: saidaDoc(doc), lancamentos: novosL.length, itens: novosI.length };
  });
}

// ───────────────────────── Backups (RF-21) ─────────────────────────
function fazerBackup(motivo) {
  var id = pastas().backups;
  if (!id) return false;
  var pasta = DriveApp.getFolderById(id);
  var ss = planilha();
  var carimbo = Utilities.formatDate(new Date(), fusoHorario(), 'yyyy-MM-dd_HHmm');
  DriveApp.getFileById(ss.getId()).makeCopy('Backup ' + carimbo + ' (' + motivo + ')', pasta);
  try {
    var r = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx',
      { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (r.getResponseCode() === 200) pasta.createFile(r.getBlob().setName('Banco_de_Dados_' + carimbo + '.xlsx'));
  } catch (e) { /* a cópia em Google Planilha já garante o backup */ }
  limparBackupsAntigos(pasta);
  return true;
}

function limparBackupsAntigos(pasta) {
  var arquivos = [], it = pasta.getFiles();
  while (it.hasNext()) arquivos.push(it.next());
  arquivos.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
  arquivos.slice(LIMITES.backupsMax * 2).forEach(function (f) { try { f.setTrashed(true); } catch (e) { /* ignora */ } });
}

/** Backup antes de gravação em lote — no máximo um por hora. */
function backupAntesDeLote(motivo) {
  var cache = CacheService.getScriptCache();
  if (cache.get('backup_recente')) return;
  if (fazerBackup(motivo)) cache.put('backup_recente', '1', 3600);
}

/** Gatilho diário: backup, aparar o registro. */
function rotinaDiaria() {
  try { varrerPastasDocumentos(); } catch (e) { registrar('', 'varrer_pastas', 'erro', String(e && e.message || e)); }
  try { conferirDocumentosDoMes(); } catch (e) { registrar('', 'conferir_documentos', 'erro', String(e && e.message || e)); }
  comCadeado(function () {
    fazerBackup('diário');
    var sh = planilha().getSheetByName(ABAS.registro.nome);
    if (sh) {
      var excesso = sh.getLastRow() - 1 - LIMITES.registroMax;
      if (excesso > 0) sh.deleteRows(2, excesso);
    }
  });
}

/** Melhoria de 12/12/2026: a partir do dia 11, confere se já chegaram o extrato e o holerite do mês anterior; se faltar,
 * avisa o mestre por e-mail todo dia até aparecer. Automático, sem IA. */
function conferirDocumentosDoMes() {
  var hoje = hojeISO(), dia = Number(hoje.slice(8, 10));
  if (dia < 11) return;
  var ref = Comum.somarMeses(hoje.slice(0, 7), -1);
  var docs = new Tabela('documentos').ler().filter(function (d) { return d.status !== 'apagado'; });
  var tem = function (tipo) {
    return docs.some(function (d) { return d.tipo === tipo && (d.competencia === ref || (!d.competencia && String(d.enviadoEm || '').slice(0, 7) >= hoje.slice(0, 7))); });
  };
  var faltam = ['extrato', 'holerite'].filter(function (t) { return !tem(t); });
  if (!faltam.length) return;
  var nomes = { extrato: 'o extrato bancário', holerite: 'o holerite' };
  var mes = ref.slice(5, 7) + '/' + ref.slice(0, 4);
  var link = urlApp() ? urlApp() + '#/documentos' : '';
  MailApp.sendEmail({ to: emailMestre(), subject: 'Controle de gastos: falta ' + faltam.map(function (t) { return nomes[t]; }).join(' e ') + ' de ' + mes,
    body: 'Ainda não chegou ' + faltam.map(function (t) { return nomes[t]; }).join(' nem ') + ' de ' + mes + '. Envie pelo app (Mais → Documentos)' +
      (link ? ': ' + link : '') + '.\n\nEste aviso se repete todo dia a partir do dia 11 até o documento aparecer.' });
  registrar('', 'conferir_documentos', 'aviso', 'faltam ' + faltam.join(', ') + ' de ' + ref);
}

/** 12/12/2026: arquivos colocados DIRETO nas pastas do Drive (sem passar pelo app) entram em Documentos.
 * - Tira o "Cópia de " do nome (o Drive põe ao copiar de outra pasta) e completa ".pdf" quando falta.
 * - Extrato, fatura e holerite ainda não registrados viram documentos com o mês tirado do nome "AA,MM".
 *   Mês já coberto antes do app (extrato/holerite antes do mês anterior; fatura com vencimento antes do mês atual)
 *   entra como "lido"; o resto fica "aguardando leitura" para a rotina do PC conferir e lançar o que faltar.
 * Roda na rotina diária e quando o PC pede (pc.py pendentes). */
function varrerPastasDocumentos() {
  return comCadeado(function () {
    var tab = new Tabela('documentos');
    var conhecidos = {};
    tab.ler().forEach(function (d) { if (d.arquivo) conhecidos[d.arquivo] = true; });
    var atual = hojeISO().slice(0, 7), anterior = Comum.somarMeses(atual, -1);
    var novos = [], renomeados = 0;
    Comum.TIPOS_DOC.forEach(function (tipo) {
      var pasta;
      try { pasta = pastaDoTipo(tipo); } catch (e) { return; }
      var it = pasta.getFiles();
      while (it.hasNext()) {
        var f = it.next(), nome = f.getName(), mime = f.getMimeType();
        var limpo = nome.replace(/^c[óo]pia de\s+/i, '');
        if (mime === 'application/pdf' && !/\.pdf$/i.test(limpo)) limpo += '.pdf';
        if (limpo !== nome) { f.setName(limpo); renomeados++; }
        if (conhecidos[f.getId()] || ['extrato', 'fatura', 'holerite'].indexOf(tipo) < 0 || MIMES_PERMITIDOS.indexOf(mime) < 0) continue;
        var m = limpo.match(/^(\d{2}),(0[1-9]|1[0-2])(?!\d)/);
        var comp = m ? '20' + m[1] + '-' + m[2] : '';
        var antigo = !!comp && comp < (tipo === 'fatura' ? atual : anterior);
        var doc = { id: novoId('D'), tipo: tipo, nome: Comum.limitarTexto(limpo, 120), arquivo: f.getId(), enviadoPor: emailMestre(),
          enviadoEm: f.getDateCreated().toISOString(), status: antigo ? 'lido' : 'aguardando leitura', lancamentos: 0,
          observacoes: antigo ? 'Colocado direto no Drive; mês já lançado antes do app.' : 'Colocado direto no Drive.',
          apagadoEm: '', competencia: comp, versao: 1, seq: proximoSeq() };
        tab.normalizar(doc);
        doc.hash = tab.assinatura(doc);
        novos.push(doc);
      }
    });
    if (novos.length) tab.inserir(novos);
    var aguardando = novos.filter(function (d) { return d.status === 'aguardando leitura'; });
    if (novos.length || renomeados) registrar('', 'varrer_pastas', 'ok', novos.length + ' novo(s), ' + aguardando.length + ' aguardando leitura, ' + renomeados + ' renomeado(s)');
    return { novos: novos.length, aguardando: aguardando.map(function (d) { return d.tipo + ' ' + d.nome; }), renomeados: renomeados };
  });
}

function acaoDocumentosVarrer(ctx) {
  exigirMestre(ctx);
  return varrerPastasDocumentos();
}

/* ===== 08_pessoas.js ===== */
/* Porteiro — pessoas, convites e aparelhos (só o mestre gerencia; RF-06 a RF-08). */

function urlApp() {
  var u = config('url_app');
  return /^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._~\/-]*)?$/.test(u) ? u : '';
}

function saidaPessoa(p, sessoes, convites) {
  var mestre = ehMestre(p);
  var e = normalizarEmail(p.email);
  return {
    email: e, nome: p.nome || '', papel: mestre ? 'mestre' : 'convidado', status: p.status, ia: p.ia === true,
    permissoes: mestre ? Comum.permissoesTotais() : permissoesDaLinha(p),
    restritas: mestre ? [] : Comum.parseRestritas(p.restritas),
    convidadoEm: p.convidadoEm || '', atualizadoEm: p.atualizadoEm || '',
    aparelhos: sessoes.filter(function (s) { return normalizarEmail(s.email) === e; }).map(function (s) {
      return { id: String(s.hash).slice(0, 12), aparelho: s.aparelho, criadaEm: s.criadaEm, ultimoUso: s.ultimoUso, ia: s.ia === true };
    }),
    convitePendente: convites.some(function (c) { return normalizarEmail(c.email) === e; })
  };
}

function sessoesAtivas() {
  var agora = Date.now();
  return new Tabela('sessoes').ler().filter(function (s) {
    return !s.revogadaEm && (!s.expiraEm || new Date(s.expiraEm).getTime() > agora);
  });
}
function convitesPendentes() {
  var agora = Date.now();
  return new Tabela('convites').ler().filter(function (c) { return !c.usadoEm && c.expiraEm && new Date(c.expiraEm).getTime() > agora; });
}

function acaoPessoasListar(ctx) {
  exigirMestre(ctx);
  var sess = sessoesAtivas(), conv = convitesPendentes();
  return {
    pessoas: tabelaPessoas().ler().filter(function (p) { return p.status !== 'removido'; })
      .map(function (p) { return saidaPessoa(p, sess, conv); }),
    urlApp: urlApp(),
    cotaEmail: (function () { try { return MailApp.getRemainingDailyQuota(); } catch (e) { return null; } })()
  };
}

function validarRestritas(lista, taxIdx) {
  if (!Array.isArray(lista)) return [];
  var cats = {};
  Object.keys(taxIdx).forEach(function (k) { cats[taxIdx[k].categoria] = true; });
  var out = [];
  lista.slice(0, 60).forEach(function (r) {
    r = String(r || '').trim();
    var partes = r.split('/');
    var ok = partes.length === 1 ? cats[r] : !!taxIdx[partes[0] + '|' + partes.slice(1).join('/')];
    if (ok && out.indexOf(r) < 0) out.push(r);
  });
  return out;
}

function aplicarPermissoesNaLinha(p, perms) {
  var n = Comum.normalizarPermissoes(perms);
  Comum.PERMISSOES.forEach(function (x) { p['perm_' + x[0]] = n[x[0]]; });
}

function acaoPessoaConvidar(ctx, d) {
  exigirMestre(ctx);
  var email = normalizarEmail(d && d.email);
  exigir(emailValido(email), 'entrada_invalida', 'E-mail inválido.');
  var nome = Comum.limitarTexto(d && d.nome, 60);
  var enviarEmail = !(d && d.enviarEmail === false);
  return comCadeado(function () {
    var agora = agoraISO();
    var p = obterPessoa(email);
    var proprio = email === emailMestre();
    if (!proprio) {
      var taxIdx = Comum.indiceTaxonomia(lerTaxonomia());
      if (!p) {
        p = { email: email, nome: nome || email.split('@')[0], papel: 'convidado', status: 'convidado', convidadoEm: agora,
          atualizadoEm: agora, ia: false, restritas: validarRestritas(d && d.restritas, taxIdx).join('; ') };
        aplicarPermissoesNaLinha(p, d && d.permissoes ? d.permissoes : Comum.permissoesPadrao());
        tabelaPessoas().inserir([p]);
        registrar(ctx.email, 'pessoa_convidar', 'ok', email);
      } else {
        if (p.status === 'removido') {
          p.status = 'convidado';
          aplicarPermissoesNaLinha(p, d && d.permissoes ? d.permissoes : Comum.permissoesPadrao());
          p.restritas = validarRestritas(d && d.restritas, taxIdx).join('; ');
        }
        if (nome) p.nome = nome;
        p.atualizadoEm = agora;
        tabelaPessoas().escreverLinha(p);
        registrar(ctx.email, 'pessoa_convidar', 'ok', email + ' (novo código)');
      }
    } else {
      registrar(ctx.email, 'aparelho_mestre', 'ok', 'novo código para aparelho do mestre');
    }
    var codigo = criarConvite(email, ctx.email);
    var link = urlApp() ? urlApp() + '#convite=' + encodeURIComponent(codigo) : '';
    var enviado = false;
    if (enviarEmail && !proprio) enviado = enviarEmailConvite(email, p.nome, ctx.nome, codigo, link);
    return { codigo: codigo, link: link, enviado: enviado, expiraEmDias: LIMITES.conviteDias };
  });
}

function enviarEmailConvite(email, nome, deQuem, codigo, link) {
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return false;
    var casa = config('nome_casa') || 'Casa';
    var html = '<p>Olá, ' + escaparHtml(nome || '') + '!</p>' +
      '<p>' + escaparHtml(deQuem) + ' convidou você para o app <b>Controle de gastos</b> da conta "' + escaparHtml(casa) + '".</p>' +
      (link ? '<p><b>1.</b> Abra este link no celular: <a href="' + escaparHtml(link) + '">instalar o app</a></p>' : '') +
      '<p><b>2.</b> No iPhone: toque em Compartilhar → "Adicionar à Tela de Início". No Android: "Instalar app".</p>' +
      '<p><b>3.</b> Abra o app instalado e cole este código (vale por ' + LIMITES.conviteDias + ' dias e uma única vez):</p>' +
      '<p style="font-family:monospace;word-break:break-all;background:#f5ead8;padding:8px">' + escaparHtml(codigo) + '</p>' +
      '<p>Se você não esperava este convite, ignore este e-mail.</p>';
    var texto = 'Convite para o app Controle de gastos (' + casa + ').\n' + (link ? 'Instale: ' + link + '\n' : '') +
      'Código (uso único, ' + LIMITES.conviteDias + ' dias):\n' + codigo;
    MailApp.sendEmail({ to: email, subject: 'Convite: Controle de gastos', htmlBody: html, body: texto, name: 'Controle de gastos' });
    return true;
  } catch (e) {
    registrar('', 'email_convite', 'erro', String(e && e.message || e));
    return false;
  }
}

function acaoPessoaAtualizar(ctx, d) {
  exigirMestre(ctx);
  var email = normalizarEmail(d && d.email);
  exigir(emailValido(email), 'entrada_invalida', 'E-mail inválido.');
  return comCadeado(function () {
    var p = obterPessoa(email);
    if (!p || p.status === 'removido') throw erro('nao_encontrado', 'Pessoa não encontrada.');
    var antes = JSON.stringify({ perms: permissoesDaLinha(p), restritas: p.restritas, nome: p.nome });
    if (d.nome !== undefined) p.nome = Comum.limitarTexto(d.nome, 60) || p.nome;
    if (!ehMestre(p)) {
      if (d.permissoes) aplicarPermissoesNaLinha(p, d.permissoes);
      if (d.restritas) p.restritas = validarRestritas(d.restritas, Comum.indiceTaxonomia(lerTaxonomia())).join('; ');
    }
    p.atualizadoEm = agoraISO();
    tabelaPessoas().escreverLinha(p);
    var depois = JSON.stringify({ perms: permissoesDaLinha(p), restritas: p.restritas, nome: p.nome });
    if (antes !== depois) registrar(ctx.email, 'permissoes_alteradas', 'ok', email + ': ' + diferencaPermissoes(JSON.parse(antes), JSON.parse(depois)));
    return { pessoa: saidaPessoa(p, sessoesAtivas(), convitesPendentes()) };
  });
}

function diferencaPermissoes(a, b) {
  var mud = [];
  Comum.PERMISSOES.forEach(function (x) {
    if (a.perms[x[0]] !== b.perms[x[0]]) mud.push(x[1] + ' ' + (b.perms[x[0]] ? 'LIGADO' : 'desligado'));
  });
  if (a.restritas !== b.restritas) mud.push('restritas: "' + (a.restritas || '') + '" → "' + (b.restritas || '') + '"');
  if (a.nome !== b.nome) mud.push('nome: ' + a.nome + ' → ' + b.nome);
  return mud.join('; ');
}

function acaoPessoaRemover(ctx, d) {
  exigirMestre(ctx);
  var email = normalizarEmail(d && d.email);
  return comCadeado(function () {
    var p = obterPessoa(email);
    if (!p) throw erro('nao_encontrado', 'Pessoa não encontrada.');
    if (ehMestre(p)) throw erro('entrada_invalida', 'O mestre não pode ser removido.');
    p.status = 'removido'; p.atualizadoEm = agoraISO();
    tabelaPessoas().escreverLinha(p);
    revogarSessoesDe(email);
    cancelarConvitesDe(email);
    registrar(ctx.email, 'pessoa_remover', 'ok', email);
    return { ok: true };
  });
}

function acaoSessaoRevogar(ctx, d) {
  var id = String(d && d.id || '');
  exigir(/^[A-Za-z0-9_-]{12}$/.test(id), 'entrada_invalida');
  return comCadeado(function () {
    var tab = new Tabela('sessoes');
    var alvo = null;
    tab.ler().forEach(function (s) { if (String(s.hash).slice(0, 12) === id && !s.revogadaEm) alvo = s; });
    if (!alvo) throw erro('nao_encontrado', 'Aparelho não encontrado.');
    if (!ctx.mestre && normalizarEmail(alvo.email) !== ctx.email) throw erro('sem_permissao');
    alvo.revogadaEm = agoraISO();
    tab.escreverLinha(alvo);
    recalcularIaDaPessoa(obterPessoa(alvo.email), tab.ler());
    registrar(ctx.email, 'sessao_revogar', 'ok', alvo.email + ' · ' + alvo.aparelho);
    return { ok: true };
  });
}

function acaoSair(ctx) {
  return comCadeado(function () {
    var tab = new Tabela('sessoes');
    tab.ler().forEach(function (s) { if (ctx.sessao && s.hash === ctx.sessao.hash && !s.revogadaEm) { s.revogadaEm = agoraISO(); tab.escreverLinha(s); } });
    recalcularIaDaPessoa(ctx.pessoa, tab.ler());
    registrar(ctx.email, 'sair', 'ok', '');
    return { ok: true };
  });
}

/* ===== 09_api.js ===== */
/* Porteiro — porta de entrada (app da Web). Todo pedido: JSON {v:1, acao, sessao, dados}. */

function acoes() {
  return {
    ping: function () { return { versao: PORTEIRO_VERSAO, esquema: ESQUEMA_VERSAO }; },
    resgatar_convite: function (ctx, d) { return acaoResgatarConvite(d); },
    sincronizar: acaoSincronizar,
    documento_enviar: acaoDocumentoEnviar,
    documento_obter: acaoDocumentoObter,
    documento_apagar: acaoDocumentoApagar,
    documento_status: acaoDocumentoStatus,
    documentos_varrer: acaoDocumentosVarrer,
    transcricao_concluir: acaoTranscricaoConcluir,
    pessoas_listar: acaoPessoasListar,
    pessoa_convidar: acaoPessoaConvidar,
    pessoa_atualizar: acaoPessoaAtualizar,
    pessoa_remover: acaoPessoaRemover,
    sessao_revogar: acaoSessaoRevogar,
    sair: acaoSair
  };
}

function contaConfigurada() {
  try { return !!emailMestre(); } catch (e) { return false; }
}

function tratarPedido(corpo) {
  if (typeof corpo !== 'string' || !corpo || corpo.length > LIMITES.corpoMax) throw erro('entrada_invalida');
  var req;
  try { req = JSON.parse(corpo); } catch (x) { throw erro('entrada_invalida'); }
  var mapa = acoes();
  if (!req || typeof req !== 'object' || req.v !== 1 || typeof req.acao !== 'string' || !Object.prototype.hasOwnProperty.call(mapa, req.acao)) {
    throw erro('entrada_invalida');
  }
  var dados = req.dados && typeof req.dados === 'object' && !Array.isArray(req.dados) ? req.dados : {};
  if (req.acao === 'ping') return mapa.ping();
  if (!contaConfigurada()) throw erro('nao_configurado');
  atualizarEsquemaSePreciso();
  var ctx = null;
  if (ACOES_SEM_SESSAO.indexOf(req.acao) < 0) ctx = autenticar(req.sessao);
  return mapa[req.acao](ctx, dados);
}

function doPost(e) {
  try {
    var corpo = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
    var r = tratarPedido(corpo);
    return respostaJson({ ok: true, dados: r, servidor: { versao: PORTEIRO_VERSAO } });
  } catch (err) {
    var conhecido = err instanceof ErroPorteiro;
    var codigo = conhecido ? err.codigo : 'erro_interno';
    var msg = conhecido && err.message && err.message !== codigo ? err.message : (MENSAGENS[codigo] || codigo);
    if (!conhecido) registrar('', 'erro_interno', 'erro', String(err && (err.stack || err.message) || err));
    return respostaJson({ ok: false, erro: { codigo: codigo, mensagem: msg } });
  } finally {
    gravarRegistro();
  }
}

function doGet() {
  return respostaJson({ ok: true, dados: { porteiro: 'Controle de gastos', versao: PORTEIRO_VERSAO } });
}

/* ===== 10_configurar.js ===== */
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
