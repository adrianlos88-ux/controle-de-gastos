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
