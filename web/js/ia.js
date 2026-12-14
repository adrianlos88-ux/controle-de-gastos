/* IA OPCIONAL (RF-61 a RF-64): só funciona se a própria pessoa colar a chave dela da API do Claude — ou, de graça,
 * a chave do Gemini (Google AI Studio, plano gratuito; 13/12/2026). Claude vinculado = Claude; sem Claude (ou se a chave/
 * crédito do Claude falhar) = Gemini. No plano gratuito o Google pode usar o conteúdo para melhorar os produtos dele.
 * - A chave fica só neste aparelho (IndexedDB) e vai direto para api.anthropic.com — nunca para o porteiro nem para terceiros.
 * - A IA só LÊ (nota, documento, pergunta) e devolve JSON estruturado; os números exibidos continuam vindo dos dados (RF-62).
 * - Chamada HTTP direta com os mesmos cabeçalhos do SDK oficial @anthropic-ai/sdk 1.13.0 com dangerouslyAllowBrowser
 *   (conferido no código do SDK): o app não tem etapa de build, e o pacote do SDK na CDN é gerado na hora e não aceita
 *   verificação de integridade (SRI) — rodar código de terceiros não verificado junto com a chave seria o risco maior. */
import { estado, definirPreferencia } from './dados.js';
import { blobParaBase64 } from './util.js';

export const MODELOS_IA = [
  { id: 'claude-opus-5-5', rotulo: 'Claude Opus 5.5 (recomendado)' },
  { id: 'claude-sonnet-5-5', rotulo: 'Claude Sonnet 5.5 (mais barato)' },
  { id: 'claude-haiku-5-5', rotulo: 'Claude Haiku 5.5 (o mais barato)' }
];

function temClaude() { return !!(estado.ia && estado.ia.chave); }
function temGemini() { return !!(estado.iaGemini && estado.iaGemini.chave); }
export function iaDisponivel() { return temClaude() || temGemini(); }
/** Onde usar a IA deste aparelho (Configurações, 14/12/2026): 'assistente' | 'notas' | 'documentos'. Padrão: tudo ligado.
 * Com 'notas' desligado, a foto da nota fica para o computador transcrever (rotina), mesmo com a chave colada aqui. */
export const USOS_IA = [
  { id: 'assistente', rotulo: 'Responder no Assistente' },
  { id: 'notas', rotulo: 'Ler fotos de notas fiscais', dica: 'desligado (padrão): a foto fica para o computador transcrever na rotina' },
  { id: 'documentos', rotulo: 'Ler extratos, faturas e holerites', dica: 'desligado (padrão): o computador confere na rotina' }
];
// Padrão (pedido de 14/12/2026): só o Assistente usa a IA externa; notas e documentos ficam para a rotina do computador até ligar.
export const USOS_PADRAO = { assistente: true, notas: false, documentos: false };
export function usoLigado(uso) { const u = estado.iaUsos || {}; return typeof u[uso] === 'boolean' ? u[uso] : !!USOS_PADRAO[uso]; }
export function iaPara(uso) { return iaDisponivel() && usoLigado(uso); }

// ───────────────────────── Contador de gasto (estimativa por tokens, neste aparelho) ─────────────────────────
// Preços por milhão de tokens (entrada, saída) — página de preços da Anthropic, conferidos em 14/12/2026.
const PRECOS = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.10, 0.50, 0.50, 2.50] }; // Haiku: 2º par acima de 100 mil tokens de entrada
export function custoUSD(modelo, entrada, saida) {
  const p = PRECOS[String(modelo || '').replace(/-\d{8}$/, '')];
  if (!p) return 0;
  const longo = p.length > 2 && entrada > 100000;
  return ((longo ? p[2] : p[0]) * entrada + (longo ? p[3] : p[1]) * saida) / 1e6;
}
function mesAtual() { return new Date().toISOString().slice(0, 7); }
/** Soma um uso no contador do mês: provedor 'claude'|'gemini', uso 'assistente'|'notas'|'documentos', tokens e custo. */
export async function registrarUso(provedor, uso, entrada, saida, usd) {
  let u = estado.iaUso && estado.iaUso.mes === mesAtual() ? JSON.parse(JSON.stringify(estado.iaUso)) : null;
  if (!u) u = { mes: mesAtual(), anterior: estado.iaUso && estado.iaUso.mes ? { mes: estado.iaUso.mes, usd: totalUSD(estado.iaUso), n: totalN(estado.iaUso) } : null, usos: {},
    acumulado: (estado.iaUso && estado.iaUso.acumulado) || 0 };
  u.acumulado = (u.acumulado || 0) + (usd || 0); // total desde sempre (para o saldo estimado dos créditos)
  const k = provedor + '|' + uso;
  const x = u.usos[k] || { n: 0, entrada: 0, saida: 0, usd: 0 };
  x.n += 1; x.entrada += entrada || 0; x.saida += saida || 0; x.usd += usd || 0;
  u.usos[k] = x;
  try { await definirPreferencia('iaUso', u); } catch (e) { /* contador é só informativo */ }
}
function totalUSD(u) { return Object.values((u && u.usos) || {}).reduce((a, x) => a + (x.usd || 0), 0); }
function totalN(u) { return Object.values((u && u.usos) || {}).reduce((a, x) => a + (x.n || 0), 0); }
/** Saldo estimado dos créditos do Claude: valor comprado (informado pela pessoa) − gasto estimado desde que informou. */
export function acumuladoUSD() { return (estado.iaUso && estado.iaUso.acumulado) || 0; }
export function saldoEstimado() {
  const c = estado.iaCredito;
  if (!c || !(c.usd > 0)) return null;
  const gasto = Math.max(0, acumuladoUSD() - (c.base || 0));
  return { comprado: c.usd, gasto, saldo: c.usd - gasto, desde: c.desde };
}
/** Resumo para a tela: {mes, usd, porUso:[{provedor, uso, n, usd}], anterior} (zerado se o mês virou). */
export function resumoUso() {
  const u = estado.iaUso && estado.iaUso.mes === mesAtual() ? estado.iaUso : { mes: mesAtual(), usos: {},
    anterior: estado.iaUso && estado.iaUso.mes ? { mes: estado.iaUso.mes, usd: totalUSD(estado.iaUso), n: totalN(estado.iaUso) } : null };
  return { mes: u.mes, usd: totalUSD(u), n: totalN(u), anterior: u.anterior || null,
    porUso: Object.keys(u.usos).map((k) => Object.assign({ provedor: k.split('|')[0], uso: k.split('|')[1] }, u.usos[k])) };
}

/** 'claude' | 'gemini' | '' — qual IA este aparelho usa primeiro. */
export function provedorIA() { return temClaude() ? 'claude' : temGemini() ? 'gemini' : ''; }
export function casaTemIa() { return !!(estado.casa && estado.casa.comIa && estado.casa.comIa.length); }

export class ErroIA extends Error { constructor(msg, codigo) { super(msg); this.codigo = codigo; } }

function modeloEscolhido() { return MODELOS_IA.some((m) => m.id === estado.ia.modelo) ? estado.ia.modelo : 'claude-opus-5-5'; }

/** POST /v1/messages com tratamento de erro; devolve a resposta inteira (content, stop_reason, usage). */
async function postarMensagens(corpo, timeout) {
  if (!temClaude()) throw new ErroIA('Nenhuma IA vinculada neste aparelho.', 'sem_ia');
  if (navigator.onLine === false) throw new ErroIA('A IA precisa de internet.', 'offline');
  const cab = {
    'content-type': 'application/json',
    'x-api-key': estado.ia.chave,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true'
  };
  if (corpo.model !== 'claude-haiku-5-5') { // recusa de segurança cai para outro modelo em vez de falhar
    corpo.fallbacks = 'default';
    cab['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout || 180000);
  let r;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: cab, body: JSON.stringify(corpo), signal: ctrl.signal,
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch (e) {
    throw new ErroIA('Não consegui falar com a IA (internet ou tempo esgotado).', 'rede');
  } finally { clearTimeout(t); }
  let dados = null;
  try { dados = await r.json(); } catch (e) { dados = null; }
  if (!r.ok) {
    const tipo = dados && dados.error && dados.error.type;
    if (r.status === 401) throw new ErroIA('A chave da IA foi recusada. Confira em Configurações.', 'chave');
    if (r.status === 429) throw new ErroIA('Limite de uso da IA atingido. Tente daqui a pouco.', 'limite');
    if (r.status === 529 || r.status >= 500) throw new ErroIA('A IA está sobrecarregada agora. Tente de novo.', 'servidor');
    throw new ErroIA('A IA recusou o pedido (' + (tipo || r.status) + ').', 'pedido');
  }
  if (!dados || !Array.isArray(dados.content)) throw new ErroIA('Resposta inesperada da IA.', 'resposta');
  if (dados.stop_reason === 'refusal') throw new ErroIA('A IA não quis processar este conteúdo.', 'recusa');
  return dados;
}

async function chamarClaudeJSON(conteudo, esquema, opcoes) {
  const dados = await postarMensagens({
    model: modeloEscolhido(),
    max_tokens: 16000,
    system: opcoes.sistema,
    messages: [{ role: 'user', content: conteudo }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: esquema } }
  }, opcoes.timeout);
  const us = dados.usage || {};
  if (opcoes.uso) registrarUso('claude', opcoes.uso, us.input_tokens || 0, us.output_tokens || 0, custoUSD(dados.model || modeloEscolhido(), us.input_tokens || 0, us.output_tokens || 0));
  if (dados.stop_reason === 'max_tokens') throw new ErroIA('A resposta da IA ficou grande demais. Tente com menos fotos.', 'tamanho');
  const texto = dados.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return JSON.parse(texto); } catch (e) { throw new ErroIA('A IA devolveu um formato inválido.', 'formato'); }
}

/** Assistente com IA (v1.4): a IA conversa e chama FERRAMENTAS que consultam os dados deste aparelho; quem soma é o app (RF-62).
 * ferr = { sistema, definicoes: [tools], executar(nome, entrada) → objeto }. historico = [{de:'eu'|'app', texto}] (só desta tela).
 * Modelo: Haiku 5.5 (rápido e barato — cerca de 1 centavo de real por pergunta). */
export const MODELO_ASSISTENTE = 'claude-haiku-5-5';
async function responderClaude(pergunta, historico, ferr) {
  const mensagens = [];
  (historico || []).slice(-8).forEach((m) => {
    const role = m.de === 'eu' ? 'user' : 'assistant';
    if (mensagens.length && mensagens[mensagens.length - 1].role === role) mensagens[mensagens.length - 1].content += '\n' + m.texto;
    else if (mensagens.length || role === 'user') mensagens.push({ role, content: String(m.texto || '') });
  });
  if (mensagens.length && mensagens[mensagens.length - 1].role === 'user') mensagens.pop();
  mensagens.push({ role: 'user', content: pergunta });
  let consultas = 0, ent = 0, sai = 0, usd = 0;
  try {
  for (let volta = 0; volta < 8; volta++) {
    const dados = await postarMensagens({ model: MODELO_ASSISTENTE, max_tokens: 6000, system: ferr.sistema, tools: ferr.definicoes,
      messages: mensagens, output_config: { effort: 'low' } }, 90000);
    const us = dados.usage || {};
    ent += us.input_tokens || 0; sai += us.output_tokens || 0; usd += custoUSD(dados.model || MODELO_ASSISTENTE, us.input_tokens || 0, us.output_tokens || 0);
    if (dados.stop_reason === 'tool_use') {
      mensagens.push({ role: 'assistant', content: dados.content });
      const resultados = [];
      for (const b of dados.content) {
        if (b.type !== 'tool_use') continue;
        consultas += 1;
        let saida, erro = false;
        try { saida = JSON.stringify(ferr.executar(b.name, b.input || {})); } catch (e) { saida = 'Erro: ' + e.message; erro = true; }
        resultados.push({ type: 'tool_result', tool_use_id: b.id, content: saida.slice(0, 60000), is_error: erro });
      }
      mensagens.push({ role: 'user', content: resultados });
      continue;
    }
    if (dados.stop_reason === 'max_tokens') throw new ErroIA('A resposta da IA ficou grande demais.', 'tamanho');
    const texto = dados.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    if (!texto) throw new ErroIA('A IA não respondeu.', 'resposta');
    return { texto, consultas };
  }
  throw new ErroIA('A IA não terminou a resposta.', 'resposta');
  } finally { if (ent) registrarUso('claude', 'assistente', ent, sai, usd); }
}

// ───────────────────────── Gemini (plano gratuito do Google AI Studio) ─────────────────────────
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/';

async function pedirGemini(caminho, corpo, timeout, chave) {
  if (navigator.onLine === false) throw new ErroIA('A IA precisa de internet.', 'offline');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout || 120000);
  let r;
  try {
    r = await fetch(GEMINI + caminho, { method: corpo ? 'POST' : 'GET', signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: Object.assign({ 'x-goog-api-key': chave || estado.iaGemini.chave }, corpo ? { 'content-type': 'application/json' } : {}),
      body: corpo ? JSON.stringify(corpo) : undefined });
  } catch (e) {
    throw new ErroIA('Não consegui falar com o Gemini (internet ou tempo esgotado).', 'rede');
  } finally { clearTimeout(t); }
  let dados = null;
  try { dados = await r.json(); } catch (e) { dados = null; }
  if (!r.ok) {
    const msg = String((dados && dados.error && dados.error.message) || '');
    if (/API_KEY|API key/i.test(JSON.stringify(dados || {})) || r.status === 401 || r.status === 403) throw new ErroIA('A chave do Gemini foi recusada. Confira em Configurações.', 'chave');
    if (r.status === 429) throw new ErroIA('Limite gratuito do Gemini atingido. Tente mais tarde.', 'limite');
    if (r.status >= 500) throw new ErroIA('O Gemini está sobrecarregado agora. Tente de novo.', 'servidor');
    const e = new ErroIA('O Gemini recusou o pedido (' + (msg.slice(0, 120) || r.status) + ').', 'pedido');
    e.detalhe = msg;
    throw e;
  }
  return dados;
}

/** Escolhe o Flash estável mais novo disponível para a chave (os nomes mudam com frequência). */
export async function escolherModeloGemini(chave) {
  const d = await pedirGemini('models?pageSize=1000', null, 60000, chave);
  const nomes = (d.models || []).filter((m) => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0).map((m) => String(m.name || '').replace(/^models\//, ''));
  const versao = (n) => Number((n.match(/^gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const melhor = (re) => nomes.filter((n) => re.test(n)).sort((a, b) => versao(b) - versao(a))[0];
  return melhor(/^gemini-\d+(\.\d+)?-flash$/) || melhor(/^gemini-\d+(\.\d+)?-flash-lite$/) ||
    (nomes.indexOf('gemini-flash-latest') >= 0 ? 'gemini-flash-latest' : '') || nomes.find((n) => /flash/.test(n) && !/preview|exp|image|tts|live|audio/.test(n)) || '';
}

/** Esquema JSON → subconjunto aceito pelo Gemini nas ferramentas (sem additionalProperties). */
function esquemaGemini(x) {
  if (Array.isArray(x)) return x.map(esquemaGemini);
  if (!x || typeof x !== 'object') return x;
  const o = {};
  Object.keys(x).forEach((k) => { if (k !== 'additionalProperties') o[k] = esquemaGemini(x[k]); });
  return o;
}

function partesGemini(conteudo) {
  return conteudo.map((b) => b.type === 'text' ? { text: b.text } : { inlineData: { mimeType: b.source.media_type, data: b.source.data } });
}

function textoDaResposta(d) {
  const c = d && d.candidates && d.candidates[0];
  if (!c) throw new ErroIA(d && d.promptFeedback && d.promptFeedback.blockReason ? 'O Gemini bloqueou este conteúdo.' : 'Resposta inesperada do Gemini.', 'recusa');
  if (c.finishReason === 'MAX_TOKENS') throw new ErroIA('A resposta da IA ficou grande demais.', 'tamanho');
  if (c.finishReason && ['STOP', 'MAX_TOKENS'].indexOf(c.finishReason) < 0 && !(c.content && c.content.parts)) throw new ErroIA('O Gemini não quis processar este conteúdo (' + c.finishReason + ').', 'recusa');
  return ((c.content && c.content.parts) || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
}

async function modeloGemini() {
  if (estado.iaGemini.modelo) return estado.iaGemini.modelo;
  const m = await escolherModeloGemini();
  if (!m) throw new ErroIA('Nenhum modelo Flash disponível para esta chave do Gemini.', 'pedido');
  estado.iaGemini = Object.assign({}, estado.iaGemini, { modelo: m });
  return m;
}

async function chamarGeminiJSON(conteudo, esquema, opcoes) {
  const modelo = await modeloGemini();
  const base = { systemInstruction: { parts: [{ text: opcoes.sistema }] }, contents: [{ role: 'user', parts: partesGemini(conteudo) }] };
  // 1º: JSON Schema completo; se a API não aceitar o campo, tenta o formato antigo e, por fim, só "responda em JSON" com o esquema no texto
  const tentativas = [
    { responseMimeType: 'application/json', responseJsonSchema: esquema },
    { responseMimeType: 'application/json', responseSchema: esquemaGemini(esquema) },
    { responseMimeType: 'application/json' }
  ];
  let ultimo = null;
  for (let i = 0; i < tentativas.length; i++) {
    const corpo = Object.assign({}, base, { generationConfig: Object.assign({ maxOutputTokens: 16000 }, tentativas[i]) });
    if (i === 2) corpo.contents = [{ role: 'user', parts: partesGemini(conteudo).concat([{ text: 'Responda só com JSON neste esquema: ' + JSON.stringify(esquema) }]) }];
    try {
      const d = await pedirGemini('models/' + modelo + ':generateContent', corpo, opcoes.timeout);
      const um = d.usageMetadata || {};
      if (opcoes.uso) registrarUso('gemini', opcoes.uso, um.promptTokenCount || 0, (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0), 0);
      const texto = textoDaResposta(d).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
      try { return JSON.parse(texto); } catch (e) { throw new ErroIA('A IA devolveu um formato inválido.', 'formato'); }
    } catch (e) {
      ultimo = e;
      if (!(e.codigo === 'pedido' && /schema|Unknown name|Invalid JSON payload|response_?(json_)?schema/i.test(e.detalhe || ''))) throw e;
    }
  }
  throw ultimo;
}

async function responderGemini(pergunta, historico, ferr) {
  const modelo = await modeloGemini();
  const contents = [];
  (historico || []).slice(-8).forEach((m) => {
    const role = m.de === 'eu' ? 'user' : 'model';
    const ult = contents[contents.length - 1];
    if (ult && ult.role === role) ult.parts[0].text += '\n' + m.texto;
    else if (contents.length || role === 'user') contents.push({ role, parts: [{ text: String(m.texto || '') }] });
  });
  if (contents.length && contents[contents.length - 1].role === 'user') contents.pop();
  contents.push({ role: 'user', parts: [{ text: pergunta }] });
  const tools = [{ functionDeclarations: ferr.definicoes.map((d) => ({ name: d.name, description: d.description, parameters: esquemaGemini(d.input_schema) })) }];
  let consultas = 0, ent = 0, sai = 0;
  try {
  for (let volta = 0; volta < 8; volta++) {
    const d = await pedirGemini('models/' + modelo + ':generateContent', { systemInstruction: { parts: [{ text: ferr.sistema }] }, contents, tools,
      generationConfig: { maxOutputTokens: 6000 } }, 90000);
    const um = d.usageMetadata || {};
    ent += um.promptTokenCount || 0; sai += (um.candidatesTokenCount || 0) + (um.thoughtsTokenCount || 0);
    const c = d && d.candidates && d.candidates[0];
    const partes = (c && c.content && c.content.parts) || [];
    const chamadas = partes.filter((p) => p.functionCall);
    if (chamadas.length) {
      contents.push(c.content); // volta inteira (com thoughtSignature), sem mexer
      const respostas = chamadas.map((p) => {
        consultas += 1;
        let resp;
        try { resp = { resultado: ferr.executar(p.functionCall.name, p.functionCall.args || {}) }; } catch (e) { resp = { erro: e.message }; }
        const fr = { name: p.functionCall.name, response: resp };
        if (p.functionCall.id) fr.id = p.functionCall.id;
        return { functionResponse: fr };
      });
      contents.push({ role: 'user', parts: respostas });
      continue;
    }
    const texto = textoDaResposta(d).trim();
    if (!texto) throw new ErroIA('A IA não respondeu.', 'resposta');
    return { texto, consultas };
  }
  throw new ErroIA('A IA não terminou a resposta.', 'resposta');
  } finally { if (ent) registrarUso('gemini', 'assistente', ent, sai, 0); }
}

// ───────────────────────── Escolha do provedor ─────────────────────────
const VALE_TENTAR_GEMINI = ['chave', 'limite', 'pedido', 'servidor'];
async function comProvedor(fClaude, fGemini) {
  if (temClaude()) {
    try { return Object.assign(await fClaude(), { provedor: 'claude' }); } catch (e) {
      if (!temGemini() || VALE_TENTAR_GEMINI.indexOf(e.codigo) < 0) throw e;
    }
  }
  if (temGemini()) return Object.assign(await fGemini(), { provedor: 'gemini' });
  throw new ErroIA('Nenhuma IA vinculada neste aparelho.', 'sem_ia');
}
async function chamarJSON(conteudo, esquema, opcoes) {
  const r = await comProvedor(async () => ({ v: await chamarClaudeJSON(conteudo, esquema, opcoes) }), async () => ({ v: await chamarGeminiJSON(conteudo, esquema, opcoes) }));
  return r.v;
}
/** Assistente: Claude (Haiku) se vinculado; senão (ou se falhar) Gemini. → {texto, consultas, provedor} */
export function responderComFerramentas(pergunta, historico, ferr) {
  return comProvedor(() => responderClaude(pergunta, historico, ferr), () => responderGemini(pergunta, historico, ferr));
}

const ESQUEMA_OK = { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } };
/** Testa a chave do Claude com um pedido mínimo. */
export async function testarChave() {
  const r = await chamarClaudeJSON([{ type: 'text', text: 'Responda {"ok": true}.' }], ESQUEMA_OK, { sistema: 'Você responde apenas o JSON pedido.', timeout: 60000 });
  return r && r.ok === true;
}
/** Testa a chave do Gemini: escolhe o modelo e faz um pedido mínimo. → nome do modelo */
export async function testarGemini(chave) {
  const modelo = await escolherModeloGemini(chave);
  if (!modelo) throw new ErroIA('Nenhum modelo Flash disponível para esta chave.', 'pedido');
  const d = await pedirGemini('models/' + modelo + ':generateContent', { contents: [{ role: 'user', parts: [{ text: 'Responda só: ok' }] }],
    generationConfig: { maxOutputTokens: 200 } }, 60000, chave);
  textoDaResposta(d);
  return modelo;
}

const ESQUEMA_NOTA = {
  type: 'object', additionalProperties: false,
  required: ['estabelecimento', 'cnpj', 'data', 'total', 'desconto', 'forma_pagamento', 'itens', 'campos_incertos'],
  properties: {
    estabelecimento: { type: 'string', description: 'Nome do estabelecimento como impresso; vazio se ilegível' },
    cnpj: { type: 'string', description: 'Só dígitos; vazio se não houver' },
    data: { type: 'string', description: 'AAAA-MM-DD; vazio se ilegível' },
    total: { type: 'number', description: 'Valor efetivamente pago; 0 se ilegível' },
    desconto: { type: 'number', description: 'Desconto total; 0 se não houver' },
    forma_pagamento: { type: 'string', enum: ['Crédito', 'Débito', 'Pix', 'Dinheiro', 'Outro', 'Não informado'] },
    itens: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['descricao', 'produto', 'quantidade', 'unidade', 'valor_unitario', 'valor_total'],
      properties: {
        descricao: { type: 'string', description: 'Texto do item como impresso' },
        produto: { type: 'string', description: 'Nome genérico curto do produto em português (ex.: "Leite", "Arroz")' },
        quantidade: { type: 'number' }, unidade: { type: 'string', description: 'UN, KG, L etc.' },
        valor_unitario: { type: 'number' }, valor_total: { type: 'number' }
      } } },
    campos_incertos: { type: 'array', items: { type: 'string' }, description: 'Campos ou itens que não deu para ler com certeza' }
  }
};

const SISTEMA_NOTA = 'Você transcreve cupons e notas fiscais brasileiras a partir de fotos. Transcreva EXATAMENTE o que está impresso. ' +
  'Nunca invente: valor, data ou item que não der para ler fica 0 ou vazio e é listado em campos_incertos. ' +
  'Se houver várias fotos, são partes da mesma nota (uma continuação da outra); não repita itens que aparecem em duas fotos.';

/** Lê fotos de uma nota → {emitente, cnpj, data, total, desconto, formas, itens, incertos, fonte:'ia'} */
export async function lerNotaComIA(fotos) {
  const conteudo = [];
  for (const f of fotos) conteudo.push({ type: 'image', source: { type: 'base64', media_type: f.type || 'image/jpeg', data: await blobParaBase64(f) } });
  conteudo.push({ type: 'text', text: 'Transcreva esta nota fiscal no formato pedido.' });
  const r = await chamarJSON(conteudo, ESQUEMA_NOTA, { sistema: SISTEMA_NOTA, uso: 'notas' });
  return {
    emitente: String(r.estabelecimento || '').slice(0, 120), cnpj: String(r.cnpj || '').replace(/\D/g, ''),
    data: window.Comum.dataValida(r.data) ? r.data : '', total: Number(r.total) > 0 ? Number(r.total) : null, desconto: Number(r.desconto) || 0,
    formas: r.forma_pagamento && r.forma_pagamento !== 'Não informado' ? [r.forma_pagamento] : [],
    itens: (r.itens || []).filter((i) => Number(i.valor_total) !== 0).map((i) => ({
      descricao: String(i.descricao || '').slice(0, 160), produto: String(i.produto || '').slice(0, 80), quantidade: Number(i.quantidade) || 1,
      unidade: String(i.unidade || '').slice(0, 10), valorUnitario: Number(i.valor_unitario) || Number(i.valor_total), valorTotal: Number(i.valor_total) })),
    incertos: (r.campos_incertos || []).map(String), fonte: 'ia'
  };
}

const ESQUEMA_DOCUMENTO = {
  type: 'object', additionalProperties: false, required: ['tipo', 'periodo', 'total_documento', 'movimentos', 'campos_incertos'],
  properties: {
    tipo: { type: 'string', enum: ['extrato', 'fatura', 'holerite', 'outro'] },
    periodo: { type: 'string', description: 'Período ou vencimento como impresso' },
    total_documento: { type: 'number', description: 'Total da fatura / total de descontos do holerite / 0 se não se aplica' },
    movimentos: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['data', 'descricao', 'valor', 'natureza', 'parcela'],
      properties: {
        data: { type: 'string', description: 'AAAA-MM-DD' },
        descricao: { type: 'string', description: 'Como impresso' },
        valor: { type: 'number', description: 'Sempre positivo' },
        natureza: { type: 'string', enum: ['saida', 'entrada', 'pagamento_de_fatura', 'estorno', 'desconto_em_folha', 'imposto', 'provento', 'outro'] },
        parcela: { type: 'string', description: 'Ex.: 03/12; vazio se não for parcela' }
      } } },
    campos_incertos: { type: 'array', items: { type: 'string' } }
  }
};

/** Lê um extrato, fatura ou holerite (PDF ou foto) → lista de movimentos para revisão. */
export async function lerDocumentoComIA(blob, tipo) {
  const b64 = await blobParaBase64(blob);
  const bloco = blob.type === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } }
    : { type: 'image', source: { type: 'base64', media_type: blob.type || 'image/jpeg', data: b64 } };
  return chamarJSON([bloco, { type: 'text', text: 'Documento do tipo "' + tipo + '". Liste todos os movimentos no formato pedido.' }], ESQUEMA_DOCUMENTO, {
    sistema: 'Você transcreve documentos financeiros brasileiros (extrato bancário, fatura de cartão, holerite). Transcreva exatamente; nunca invente; ' +
      'valores sempre positivos com a natureza indicando entrada/saída. Em fatura de cartão, cada compra/parcela/encargo é "saida", créditos e estornos são "estorno", ' +
      'o pagamento da fatura anterior é "pagamento_de_fatura". Em holerite, descontos são "desconto_em_folha" (ou "imposto" para IRRF/INSS) e proventos são "provento".',
    timeout: 300000, uso: 'documentos'
  });
}

