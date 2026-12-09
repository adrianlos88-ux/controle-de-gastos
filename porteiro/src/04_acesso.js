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
