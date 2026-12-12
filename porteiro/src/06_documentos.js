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
