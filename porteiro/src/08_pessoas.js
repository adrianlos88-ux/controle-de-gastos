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
