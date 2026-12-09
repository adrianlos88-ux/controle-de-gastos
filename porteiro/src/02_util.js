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
