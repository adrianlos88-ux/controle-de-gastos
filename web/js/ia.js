/* IA OPCIONAL (RF-61 a RF-64): só funciona se a própria pessoa colar a chave dela da API do Claude.
 * - A chave fica só neste aparelho (IndexedDB) e vai direto para api.anthropic.com — nunca para o porteiro nem para terceiros.
 * - A IA só LÊ (nota, documento, pergunta) e devolve JSON estruturado; os números exibidos continuam vindo dos dados (RF-62).
 * - Chamada HTTP direta com os mesmos cabeçalhos do SDK oficial @anthropic-ai/sdk 1.13.0 com dangerouslyAllowBrowser
 *   (conferido no código do SDK): o app não tem etapa de build, e o pacote do SDK na CDN é gerado na hora e não aceita
 *   verificação de integridade (SRI) — rodar código de terceiros não verificado junto com a chave seria o risco maior. */
import { estado } from './dados.js';
import { blobParaBase64 } from './util.js';

export const MODELOS_IA = [
  { id: 'claude-opus-5-5', rotulo: 'Claude Opus 5.5 (recomendado)' },
  { id: 'claude-sonnet-5-5', rotulo: 'Claude Sonnet 5.5 (mais barato)' },
  { id: 'claude-haiku-5-5', rotulo: 'Claude Haiku 5.5 (o mais barato)' }
];

export function iaDisponivel() { return !!(estado.ia && estado.ia.chave); }
export function casaTemIa() { return !!(estado.casa && estado.casa.comIa && estado.casa.comIa.length); }

export class ErroIA extends Error { constructor(msg, codigo) { super(msg); this.codigo = codigo; } }

function modeloEscolhido() { return MODELOS_IA.some((m) => m.id === estado.ia.modelo) ? estado.ia.modelo : 'claude-opus-5-5'; }

/** POST /v1/messages com tratamento de erro; devolve a resposta inteira (content, stop_reason, usage). */
async function postarMensagens(corpo, timeout) {
  if (!iaDisponivel()) throw new ErroIA('Nenhuma IA vinculada neste aparelho.', 'sem_ia');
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

async function chamarClaude(conteudo, esquema, opcoes) {
  const dados = await postarMensagens({
    model: modeloEscolhido(),
    max_tokens: 16000,
    system: opcoes.sistema,
    messages: [{ role: 'user', content: conteudo }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: esquema } }
  }, opcoes.timeout);
  if (dados.stop_reason === 'max_tokens') throw new ErroIA('A resposta da IA ficou grande demais. Tente com menos fotos.', 'tamanho');
  const texto = dados.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return JSON.parse(texto); } catch (e) { throw new ErroIA('A IA devolveu um formato inválido.', 'formato'); }
}

/** Assistente com IA (v1.4): a IA conversa e chama FERRAMENTAS que consultam os dados deste aparelho; quem soma é o app (RF-62).
 * ferr = { sistema, definicoes: [tools], executar(nome, entrada) → objeto }. historico = [{de:'eu'|'app', texto}] (só desta tela).
 * Modelo: Haiku 5.5 (rápido e barato — cerca de 1 centavo de real por pergunta). */
export const MODELO_ASSISTENTE = 'claude-haiku-5-5';
export async function responderComFerramentas(pergunta, historico, ferr) {
  const mensagens = [];
  (historico || []).slice(-8).forEach((m) => {
    const role = m.de === 'eu' ? 'user' : 'assistant';
    if (mensagens.length && mensagens[mensagens.length - 1].role === role) mensagens[mensagens.length - 1].content += '\n' + m.texto;
    else if (mensagens.length || role === 'user') mensagens.push({ role, content: String(m.texto || '') });
  });
  if (mensagens.length && mensagens[mensagens.length - 1].role === 'user') mensagens.pop();
  mensagens.push({ role: 'user', content: pergunta });
  let consultas = 0;
  for (let volta = 0; volta < 8; volta++) {
    const dados = await postarMensagens({ model: MODELO_ASSISTENTE, max_tokens: 6000, system: ferr.sistema, tools: ferr.definicoes,
      messages: mensagens, output_config: { effort: 'low' } }, 90000);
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
}

/** Testa a chave com um pedido mínimo. */
export async function testarChave() {
  const r = await chamarClaude([{ type: 'text', text: 'Responda {"ok": true}.' }],
    { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } },
    { sistema: 'Você responde apenas o JSON pedido.', timeout: 60000 });
  return r && r.ok === true;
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
  const r = await chamarClaude(conteudo, ESQUEMA_NOTA, { sistema: SISTEMA_NOTA });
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
  return chamarClaude([bloco, { type: 'text', text: 'Documento do tipo "' + tipo + '". Liste todos os movimentos no formato pedido.' }], ESQUEMA_DOCUMENTO, {
    sistema: 'Você transcreve documentos financeiros brasileiros (extrato bancário, fatura de cartão, holerite). Transcreva exatamente; nunca invente; ' +
      'valores sempre positivos com a natureza indicando entrada/saída. Em fatura de cartão, cada compra/parcela/encargo é "saida", créditos e estornos são "estorno", ' +
      'o pagamento da fatura anterior é "pagamento_de_fatura". Em holerite, descontos são "desconto_em_folha" (ou "imposto" para IRRF/INSS) e proventos são "provento".',
    timeout: 300000
  });
}

