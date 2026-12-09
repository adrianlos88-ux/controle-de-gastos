/* ARQUIVO GERADO por ferramentas/montar.py a partir de comum/comum.js — não edite aqui. */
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
