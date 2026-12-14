/* Estado do app + fila offline + sincronização com o porteiro (RF-47 a RF-52, PO-04/PO-05).
 * Regras:
 *  - toda mudança local é gravada no aparelho na hora e entra na fila (outbox);
 *  - a fila é enviada em lote quando há internet; reenvio nunca duplica (o porteiro é idempotente);
 *  - conflito com versão mais nova da nuvem vira um "aviso" para a pessoa escolher (nada é sobrescrito em silêncio);
 *  - sessão inválida/acesso removido apaga todos os dados do aparelho. */
import * as db from './db.js';
import { chamar, decodificarCodigo, ErroApi } from './api.js';
import { novoId, blobParaBase64, hoje } from './util.js';

const C = window.Comum;
export const PERIODOS = [3, 6, 13, 24, 36, 0];

export const estado = {
  carregado: false, conectado: false,
  url: '', sessao: '', pessoa: null, casa: null, permissoes: {}, taxonomia: [],
  cursor: -1, assinatura: '', periodo: 13, hojeServidor: '',
  agregados: { meses: {}, origens: {} }, padroes: [],
  t: {}, // tabelas: Map id → registro
  filaN: 0, arquivosN: 0, avisos: [], rascunhos: [],
  sincronizando: false, ultimaSync: null, erroSync: null, online: navigator.onLine,
  ocultarValores: false, ia: null, iaGemini: null, iaUsos: null, iaUso: null, iaCredito: null, comprasIgnorar: []
};
db.TABELAS.forEach((t) => { estado.t[t] = new Map(); });

const ouvintes = new Set();
let agendado = false;
export function assinar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
export function notificar() {
  if (agendado) return;
  agendado = true;
  requestAnimationFrame(() => { agendado = false; ouvintes.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); });
}

// ───────────────────────── Carregar do aparelho ─────────────────────────
export async function carregar() {
  const metas = await db.tudo('meta');
  const m = {}; metas.forEach((x) => { m[x.k] = x.v; });
  estado.url = m.url || ''; estado.sessao = m.sessao || '';
  estado.conectado = !!(estado.url && estado.sessao);
  estado.pessoa = m.pessoa || null; estado.casa = m.casa || null;
  estado.permissoes = m.permissoes || {}; estado.taxonomia = m.taxonomia || [];
  estado.cursor = typeof m.cursor === 'number' ? m.cursor : -1; estado.assinatura = m.assinatura || '';
  estado.periodo = PERIODOS.indexOf(m.periodo) >= 0 ? m.periodo : 13;
  estado.agregados = m.agregados || { meses: {}, origens: {} }; estado.padroes = m.padroes || [];
  estado.ultimaSync = m.ultimaSync || null; estado.hojeServidor = m.hojeServidor || '';
  estado.ocultarAoAbrir = !!m.ocultarAoAbrir;
  estado.ocultarValores = !!m.ocultarValores || estado.ocultarAoAbrir; estado.ia = m.ia || null; estado.iaGemini = m.iaGemini || null; estado.iaUsos = m.iaUsos || null; estado.iaUso = m.iaUso || null; estado.iaCredito = m.iaCredito || null;
  estado.comprasIgnorar = Array.isArray(m.comprasIgnorar) ? m.comprasIgnorar : [];
  for (const t of db.TABELAS) {
    const mapa = new Map();
    (await db.tudo(t)).forEach((r) => mapa.set(r.id, r));
    estado.t[t] = mapa;
  }
  await contarPendencias();
  estado.carregado = true;
  notificar();
}

async function contarPendencias() {
  estado.filaN = (await db.tudo('outbox')).length;
  estado.arquivosN = (await db.tudo('arquivos')).filter((a) => a.status !== 'erro').length;
  estado.avisos = (await db.tudo('avisos')).sort((a, b) => String(b.em).localeCompare(String(a.em)));
  estado.rascunhos = await db.tudo('rascunhos');
}

export async function definirPreferencia(k, valor) {
  estado[k] = valor;
  await db.definirMeta(k, valor);
  notificar();
}

// ───────────────────────── Conectar / desconectar ─────────────────────────
export async function conectar(textoCodigo, nomeAparelho) {
  const c = decodificarCodigo(textoCodigo);
  if (!c) throw new ErroApi('codigo', 'Código inválido. Copie o código inteiro do e-mail (começa com CG1.).');
  const r = await chamar(c.url, 'resgatar_convite', { codigo: c.segredo, aparelho: String(nomeAparelho || descreverAparelho()).slice(0, 60) });
  if (!r || !/^[a-f0-9]{64}$/.test(r.sessao || '')) throw new ErroApi('resposta_invalida', 'A nuvem não devolveu uma sessão válida.');
  await db.apagarTudo();
  await db.lote([{ store: 'meta', put: [{ k: 'url', v: c.url }, { k: 'sessao', v: r.sessao }, { k: 'pessoa', v: r.pessoa }, { k: 'casa', v: r.casa }, { k: 'periodo', v: 13 }] }]);
  await carregar();
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* opcional */ }
  await sincronizar();
  return r;
}

export function descreverAparelho() {
  const ua = navigator.userAgent || '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'PC Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Aparelho';
}

/** Apaga tudo do aparelho. motivo: 'sair' | 'sessao_invalida' | 'acesso_revogado' */
export async function desconectar(motivo, avisarNuvem) {
  if (avisarNuvem && estado.conectado) { try { await chamar(estado.url, 'sair', {}, estado.sessao, { timeout: 8000 }); } catch (e) { /* segue apagando */ } }
  await db.apagarTudo();
  Object.assign(estado, { conectado: false, url: '', sessao: '', pessoa: null, casa: null, permissoes: {}, taxonomia: [], cursor: -1, assinatura: '',
    agregados: { meses: {}, origens: {} }, padroes: [], filaN: 0, arquivosN: 0, avisos: [], rascunhos: [], ultimaSync: null, erroSync: null, ia: null });
  db.TABELAS.forEach((t) => { estado.t[t] = new Map(); });
  estado.motivoDesconexao = motivo || '';
  notificar();
}

// ───────────────────────── Mudanças locais (otimistas) + fila ─────────────────────────
let emVoo = new Set(); // chaves da outbox enviadas e ainda sem resposta

/** Cria ou altera um registro. Devolve o registro gravado. */
export async function salvar(tabela, dados, id) {
  const mapa = estado.t[tabela];
  const existente = id ? mapa.get(id) : null;
  const fila = await db.tudo('outbox');
  if (!existente) {
    const novo = Object.assign({}, dados, { id: id || novoId(prefixo(tabela)), versao: 0, _local: 'criado', _versaoEsperada: 1 });
    autoria(tabela, novo, true);
    const op = { op_id: novoId('o'), tabela, acao: 'criar', id: novo.id, dados: limparDados(dados) };
    await db.lote([{ store: tabela, put: [novo] }, { store: 'outbox', put: [{ op }] }]);
    mapa.set(novo.id, novo);
    await depoisDeMudar();
    return novo;
  }
  const reg = Object.assign({}, existente, dados);
  autoria(tabela, reg, false);
  if (!reg._local) { reg._local = 'alterado'; reg._base = semInternos(existente); reg._versaoEsperada = (existente.versao || 0) + 1; }
  else if (reg._local === 'alterado') reg._versaoEsperada = (reg._versaoEsperada || existente.versao + 1);
  // junta com operação ainda não enviada do mesmo registro
  const pendente = fila.find((x) => x.op.tabela === tabela && x.op.id === reg.id && !emVoo.has(x.n) && x.op.acao !== 'excluir');
  const mudancas = [{ store: tabela, put: [reg] }];
  if (pendente) {
    pendente.op.dados = limparDados(Object.assign({}, pendente.op.dados, dados));
    mudancas.push({ store: 'outbox', put: [pendente] });
  } else {
    const base = reg._local === 'criado' ? 1 : versaoBase(existente, fila);
    mudancas.push({ store: 'outbox', put: [{ op: { op_id: novoId('o'), tabela, acao: 'alterar', id: reg.id, versao: base, dados: limparDados(dadosCompletos(tabela, reg)) } }] });
    reg._versaoEsperada = base + 1;
  }
  await db.lote(mudancas);
  mapa.set(reg.id, reg);
  await depoisDeMudar();
  return reg;
}

export async function excluir(tabela, id) {
  const mapa = estado.t[tabela];
  const reg = mapa.get(id);
  if (!reg) return;
  const fila = await db.tudo('outbox');
  const doRegistro = fila.filter((x) => x.op.tabela === tabela && x.op.id === id);
  const naoEnviadas = doRegistro.filter((x) => !emVoo.has(x.n));
  if (reg._local === 'criado' && naoEnviadas.length === doRegistro.length && naoEnviadas.length) {
    // nunca chegou à nuvem: some local e da fila
    await db.lote([{ store: tabela, del: [id] }, { store: 'outbox', del: naoEnviadas.map((x) => x.n) }]);
    mapa.delete(id);
    await depoisDeMudar();
    return;
  }
  const base = versaoBase(reg, fila);
  const marcado = Object.assign({}, reg, { _local: 'excluido', _base: reg._base || semInternos(reg) });
  await db.lote([
    { store: tabela, put: [marcado] },
    { store: 'outbox', del: naoEnviadas.map((x) => x.n), put: [{ op: { op_id: novoId('o'), tabela, acao: 'excluir', id, versao: base } }] }
  ]);
  mapa.set(id, marcado);
  await depoisDeMudar();
}

function versaoBase(reg, fila) {
  const emAndamento = fila.some((x) => x.op.tabela && x.op.id === reg.id && emVoo.has(x.n));
  if (emAndamento && reg._versaoEsperada) return reg._versaoEsperada;
  return reg._local === 'alterado' ? (reg._base && reg._base.versao) || reg.versao : reg.versao;
}

function prefixo(t) { return { lancamentos: 'L', itens: 'I', estabelecimentos: 'E', regras: 'R', metas: 'M', compras: 'C', ajustes: 'A', holerites: 'H', melhorias: 'S' }[t] || 'X'; }
function semInternos(r) { const o = {}; Object.keys(r).forEach((k) => { if (k[0] !== '_') o[k] = r[k]; }); return o; }
const CAMPOS_META = ['id', 'versao', 'lancadoPor', 'lancadoEm', 'alteradoPor', 'alteradoEm', 'ensinadoPor', 'ensinadoEm', 'criadoPor', 'criadoEm', 'por', 'em', 'seq', 'hash', 'conferirTax'];
function limparDados(d) { const o = {}; Object.keys(d || {}).forEach((k) => { if (k[0] !== '_' && CAMPOS_META.indexOf(k) < 0) o[k] = d[k]; }); return o; }
function dadosCompletos(tabela, reg) { return limparDados(reg); }
function autoria(tabela, r, novo) {
  const e = estado.pessoa && estado.pessoa.email;
  const agora = new Date().toISOString();
  if (tabela === 'lancamentos' || tabela === 'itens' || tabela === 'holerites') { if (novo) { r.lancadoPor = e; r.lancadoEm = agora; } else { r.alteradoPor = e; r.alteradoEm = agora; } }
  else if (tabela === 'melhorias') { if (novo) { r.criadoPor = e; r.criadoEm = agora; } else { r.alteradoPor = e; r.alteradoEm = agora; } }
  else if (tabela === 'compras') { if (novo) { r.criadoPor = e; r.criadoEm = agora; } else { r.alteradoPor = e; r.alteradoEm = agora; } }
  else if (tabela === 'estabelecimentos' || tabela === 'regras') { r.ensinadoPor = e; r.ensinadoEm = agora; }
  else if (tabela === 'metas') { r.alteradoPor = e; r.alteradoEm = agora; }
  else if (tabela === 'ajustes') { r.por = e; r.em = agora; }
}

const agendarSync = (() => { let t = null; return (ms) => { clearTimeout(t); t = setTimeout(() => { sincronizar(); }, ms); }; })();
async function depoisDeMudar() { await contarPendencias(); notificar(); agendarSync(1500); }

/** Guarda um arquivo (foto/PDF) para enviar à nuvem. */
export async function guardarArquivo(blob, info) {
  const id = info.id || novoId('D');
  await db.gravar('arquivos', { id, tipo: info.tipo, nome: info.nome || 'documento', mime: blob.type || info.mime, blob, status: info.status || 'anexo', observacoes: info.observacoes || '',
    competencia: info.competencia || '', complemento: info.complemento || '', criadoEm: new Date().toISOString() });
  await depoisDeMudar();
  return id;
}

// ───────────────────────── Sincronização ─────────────────────────
let sincronizacaoAtual = null;
export function sincronizar() {
  if (sincronizacaoAtual) return sincronizacaoAtual;
  sincronizacaoAtual = executarSync().finally(() => { sincronizacaoAtual = null; });
  return sincronizacaoAtual;
}

async function executarSync() {
  if (!estado.conectado) return;
  if (navigator.onLine === false) { estado.erroSync = 'Sem internet — os lançamentos ficam guardados e vão sozinhos depois.'; notificar(); return; }
  estado.sincronizando = true; notificar();
  try {
    await enviarArquivos();
    for (let rodada = 0; rodada < 8; rodada++) {
      const fila = await db.tudo('outbox');
      const lote = fila.slice(0, 200);
      emVoo = new Set(lote.map((x) => x.n));
      const resp = await chamar(estado.url, 'sincronizar', {
        cursor: estado.cursor, assinatura: estado.assinatura, periodo: estado.periodo,
        ops: lote.map((x) => x.op), ia: !!(((estado.ia && estado.ia.chave) || (estado.iaGemini && estado.iaGemini.chave)) && estado.iaUsos && estado.iaUsos.notas === true) // "tem IA para notas" neste aparelho (padrão: não)
      }, estado.sessao);
      await aplicarResposta(resp, lote);
      emVoo = new Set();
      if (fila.length <= 200) break;
    }
    estado.ultimaSync = new Date().toISOString();
    estado.erroSync = null;
    await db.definirMeta('ultimaSync', estado.ultimaSync);
  } catch (e) {
    emVoo = new Set();
    if (e && (e.codigo === 'sessao_invalida' || e.codigo === 'acesso_revogado')) { await desconectar(e.codigo, false); return; }
    estado.erroSync = (e && e.message) || 'Falha ao sincronizar.';
  } finally {
    estado.sincronizando = false;
    await contarPendencias();
    notificar();
  }
}

async function enviarArquivos() {
  const arquivos = (await db.tudo('arquivos')).filter((a) => a.status !== 'erro');
  for (const a of arquivos) {
    const base64 = await blobParaBase64(a.blob);
    try {
      const r = await chamar(estado.url, 'documento_enviar', { id: a.id, tipo: a.tipo, nome: a.nome, mime: a.mime, base64, status: a.status, observacoes: a.observacoes, competencia: a.competencia || '', complemento: a.complemento || '' }, estado.sessao, { timeout: 120000 });
      const doc = r.documento;
      await db.lote([{ store: 'arquivos', del: [a.id] }, { store: 'documentos', put: [doc] }]);
      estado.t.documentos.set(doc.id, doc);
    } catch (e) {
      if (e.rede || e.codigo === 'ocupado') throw e;
      if (e.codigo === 'sessao_invalida' || e.codigo === 'acesso_revogado') throw e;
      await db.lote([{ store: 'arquivos', del: [a.id] }, { store: 'avisos', put: [{ id: novoId('v'), tipo: 'recusado', tabela: 'documentos', idRegistro: a.id, mensagem: 'Arquivo "' + a.nome + '" não foi aceito: ' + e.message, em: new Date().toISOString() }] }]);
    }
  }
}

async function aplicarResposta(resp, lote) {
  const porOp = new Map((resp.resultados || []).map((r) => [r.op_id, r]));
  const mudancas = [];
  const avisosNovos = [];
  const delOutbox = [];
  const restaurar = []; // [tabela, registro]
  for (const item of lote) {
    const r = porOp.get(item.op.op_id);
    if (!r || r.status === 'erro') continue;
    delOutbox.push(item.n);
    const { tabela, id, acao } = item.op;
    const local = estado.t[tabela].get(id);
    if (r.status === 'ok') {
      if (r.id_final && r.id_final !== id) { estado.t[tabela].delete(id); mudancas.push({ store: tabela, del: [id] }); }
      continue;
    }
    if (r.status === 'conflito') {
      avisosNovos.push({ id: novoId('v'), tipo: 'conflito', tabela, idRegistro: id, acao, local: item.op.dados || null, servidor: r.atual || null, em: new Date().toISOString() });
      if (r.atual) restaurar.push([tabela, Object.assign({}, r.atual)]);
      continue;
    }
    // recusado
    avisosNovos.push({ id: novoId('v'), tipo: 'recusado', tabela, idRegistro: id, acao, local: item.op.dados || null, mensagem: r.mensagem || 'Não aceito pela nuvem.', em: new Date().toISOString() });
    if (local && local._base) restaurar.push([tabela, Object.assign({}, local._base)]);
  }
  const restantes = (await db.tudo('outbox')).filter((x) => delOutbox.indexOf(x.n) < 0);
  const pendentes = new Set(restantes.map((x) => x.op.tabela + ':' + x.op.id));
  restaurar.forEach(([t, reg]) => { if (!pendentes.has(t + ':' + reg.id)) { estado.t[t].set(reg.id, reg); mudancas.push({ store: t, put: [reg] }); } });

  for (const t of db.TABELAS) {
    const info = resp.tabelas && resp.tabelas[t];
    if (!info) continue;
    const mapa = estado.t[t];
    const put = [], del = [];
    if (resp.reset) {
      for (const [id] of mapa) if (!pendentes.has(t + ':' + id)) { mapa.delete(id); del.push(id); }
    }
    (info.alterados || []).forEach((row) => {
      if (pendentes.has(t + ':' + row.id)) return;
      mapa.set(row.id, row); put.push(row);
    });
    const ids = new Set(info.ids || []);
    for (const [id, reg] of mapa) {
      if (ids.has(id) || pendentes.has(t + ':' + id)) continue;
      if (reg._local === 'criado' && !pendentes.has(t + ':' + id)) { mapa.delete(id); del.push(id); continue; }
      mapa.delete(id); del.push(id);
    }
    mudancas.push({ store: t, put, del });
  }
  Object.assign(estado, {
    cursor: resp.cursor, assinatura: resp.assinatura, agregados: resp.agregados || { meses: {}, origens: {} }, padroes: resp.padroes || [],
    taxonomia: resp.taxonomia || [], permissoes: resp.permissoes || {}, pessoa: resp.pessoa, casa: resp.casa, hojeServidor: resp.hoje || '', periodo: resp.periodo
  });
  mudancas.push({ store: 'meta', put: ['cursor', 'assinatura', 'agregados', 'padroes', 'taxonomia', 'permissoes', 'pessoa', 'casa', 'hojeServidor', 'periodo'].map((k) => ({ k, v: estado[k] })) });
  mudancas.push({ store: 'outbox', del: delOutbox });
  if (avisosNovos.length) mudancas.push({ store: 'avisos', put: avisosNovos });
  await db.lote(mudancas);
}

// ───────────────────────── Avisos (conflitos/recusas) ─────────────────────────
export async function resolverConflito(aviso, manterMinha) {
  if (manterMinha && aviso.local && aviso.servidor) {
    const atual = estado.t[aviso.tabela].get(aviso.idRegistro) || aviso.servidor;
    const base = Object.assign({}, atual, { versao: aviso.servidor.versao });
    estado.t[aviso.tabela].set(base.id, base);
    await salvar(aviso.tabela, aviso.local, aviso.idRegistro);
  }
  await db.apagar('avisos', aviso.id);
  await contarPendencias(); notificar();
}
export async function dispensarAviso(aviso) { await db.apagar('avisos', aviso.id); await contarPendencias(); notificar(); }

// ───────────────────────── Ações diretas (precisam de internet) ─────────────────────────
export async function acao(nome, dadosAcao, opcoes) {
  try {
    return await chamar(estado.url, nome, dadosAcao, estado.sessao, opcoes);
  } catch (e) {
    if (e && (e.codigo === 'sessao_invalida' || e.codigo === 'acesso_revogado')) await desconectar(e.codigo, false);
    throw e;
  }
}

// ───────────────────────── Consultas usadas pelas telas ─────────────────────────
export function visiveis(tabela) {
  const out = [];
  for (const r of estado.t[tabela].values()) if (r._local !== 'excluido') out.push(r);
  return out;
}
export function pode(chave) { return !!(estado.permissoes && estado.permissoes[chave]); }
export function souMestre() { return !!(estado.pessoa && estado.pessoa.papel === 'mestre'); }
export function nomePessoa(email) {
  if (!email) return '—';
  if (email === 'planilha') return 'Planilha';
  const p = estado.casa && estado.casa.pessoas && estado.casa.pessoas[String(email).toLowerCase()];
  return p || String(email).split('@')[0];
}
export function taxIdx() { return C.indiceTaxonomia(estado.taxonomia); }
export function hojeApp() { return hoje(); }

// sincroniza ao voltar a internet, ao abrir e a cada 5 min com o app aberto
window.addEventListener('online', () => { estado.online = true; notificar(); sincronizar(); });
window.addEventListener('offline', () => { estado.online = false; notificar(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 5 * 60 * 1000);
