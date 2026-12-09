/* Conversa com o porteiro: monta o pedido, trata erros de rede e de permissão. */
import { enviar } from './transporte.js';

export class ErroApi extends Error {
  constructor(codigo, mensagem, rede) { super(mensagem); this.codigo = codigo; this.rede = !!rede; }
}

const URL_PORTEIRO = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,}\/exec$/;

export async function chamar(url, acao, dados, sessao, opcoes) {
  if (!URL_PORTEIRO.test(url || '')) throw new ErroApi('sem_porteiro', 'Endereço da conta inválido. Conecte o aparelho de novo.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ErroApi('offline', 'Sem internet agora.', true);
  let texto;
  try {
    texto = await enviar(url, JSON.stringify({ v: 1, acao, sessao: sessao || undefined, dados: dados || {} }), opcoes);
  } catch (e) {
    throw new ErroApi('rede', 'Não consegui falar com a nuvem. Verifique a internet e tente de novo.', true);
  }
  let r;
  try { r = JSON.parse(texto); } catch (e) {
    throw new ErroApi('resposta_invalida', 'A nuvem respondeu algo inesperado. O porteiro está implantado como "App da Web"?', true);
  }
  if (!r || typeof r !== 'object') throw new ErroApi('resposta_invalida', 'Resposta inválida da nuvem.', true);
  if (!r.ok) {
    const e = r.erro || {};
    throw new ErroApi(String(e.codigo || 'erro'), String(e.mensagem || 'Erro na nuvem.'), false);
  }
  return r.dados;
}

/** Código de convite "CG1.<endereço do porteiro em base64url>.<segredo>" → {url, segredo} */
export function decodificarCodigo(texto) {
  let t = String(texto || '').trim();
  const m1 = t.match(/#convite=([^\s&]+)/);
  if (m1) t = decodeURIComponent(m1[1]);
  t = t.replace(/\s+/g, '');
  const m = t.match(/^CG1\.([A-Za-z0-9_-]+)\.([a-f0-9]{32})$/);
  if (!m) return null;
  let url;
  try {
    const b = m[1].replace(/-/g, '+').replace(/_/g, '/');
    url = atob(b + '==='.slice((b.length + 3) % 4));
  } catch (e) { return null; }
  if (!URL_PORTEIRO.test(url)) return null;
  return { url, segredo: m[2] };
}
