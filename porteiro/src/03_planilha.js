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
