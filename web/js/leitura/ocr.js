/* OCR no próprio aparelho (Tesseract), usado só quando ninguém da casa tem IA vinculada.
 * Cupom térmico costuma sair com erros: tudo que vem daqui é marcado como "conferir". */
import { carregarScript } from './bibliotecas.js';

const C = window.Comum;
const CORE = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1';
const IDIOMA = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int';

export async function lerTexto(fotos, aoProgredir) {
  const T = await carregarScript('tesseract');
  const worker = await T.createWorker('por', 1, {
    corePath: CORE, langPath: IDIOMA, cacheMethod: 'write',
    logger: (m) => { if (aoProgredir && m && typeof m.progress === 'number') aoProgredir(m.status, m.progress); }
  });
  try {
    const partes = [];
    for (const f of fotos) {
      const r = await worker.recognize(f);
      partes.push(r && r.data ? r.data.text : '');
    }
    return partes.join('\n');
  } finally {
    await worker.terminate();
  }
}

// erros típicos do OCR em cupom térmico
function corrigirLinha(l) {
  return l.replace(/\b(K6|KC|K9|KQ)\b/g, 'KG').replace(/\b(UH|UM)\b/g, 'UN').replace(/(\d),\s(\d{2})\b/g, '$1,$2');
}
const UN = '(UN|UND|KG|LT|L|CX|PC|PCT|G|M)';
const DINHEIRO = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})';

/** Extrai o que for possível de um cupom fiscal em texto livre. Nada é inventado: o que não achar fica vazio. */
export function interpretarCupom(texto) {
  const linhas = String(texto || '').split(/\r?\n/).map((l) => corrigirLinha(l.replace(/\s+/g, ' ').trim())).filter(Boolean);
  const tudo = linhas.join('\n');
  const mc = tudo.match(/CN[PF]J\s*[:.]?\s*(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})/i);
  const cnpj = mc ? mc[1].replace(/\D/g, '') : '';
  let data = '';
  const datas = tudo.match(/(\d{2})\/(\d{2})\/(\d{4})/g) || [];
  for (const d of datas) { const p = d.split('/'); const iso = p[2] + '-' + p[1] + '-' + p[0]; if (C.dataValida(iso)) { data = iso; break; } }
  let total = null;
  for (const re of [new RegExp('VALOR A PAGAR[^\\d]*' + DINHEIRO, 'i'), new RegExp('VALOR TOTAL[^\\d]*' + DINHEIRO, 'i'), new RegExp('TOTAL\\s*R\\$[^\\d]*' + DINHEIRO, 'i'), new RegExp('\\bTOTAL\\b[^\\d]*' + DINHEIRO, 'i')]) {
    const m = tudo.match(re);
    if (m) { total = C.parseValor(m[1]); break; }
  }
  const emitente = linhas.slice(0, 8).find((l) => /\b(LTDA|S\.?\/?A|EIRELI|CIA|ME|EPP|COMERCIO|SUPERMERCADO|MERCADO|FARMACIA|POSTO)\b/i.test(C.semAcentos(l))) || '';
  const itens = [];
  const adicionar = (desc, q, un, vu, vt) => {
    vu = C.parseValor(vu); vt = C.parseValor(vt);
    if (!isFinite(vt) || vt <= 0) return;
    let qtd = C.parseValor(String(q).replace(/^(\d+)\.(\d{3})$/, '$1,$2')); // "1.660" no cupom é 1,660 kg
    if (isFinite(vu) && vu > 0 && (!isFinite(qtd) || Math.abs(qtd * vu - vt) > 0.05)) qtd = Math.round((vt / vu) * 1000) / 1000;
    if (!isFinite(qtd) || qtd <= 0) qtd = 1;
    const d = String(desc).replace(/^[^A-Za-zÀ-ú]+/, '').trim();
    if (d.length < 2) return;
    itens.push({ descricao: d.slice(0, 160), quantidade: qtd, unidade: (un || '').toUpperCase(), valorUnitario: isFinite(vu) && vu > 0 ? vu : vt, valorTotal: vt });
  };
  // uma linha: "1 5465 BATATA LAVADA KG 1,660 KG 4,99 8,28"  ou  "LEITE 2 UN x 4,99 9,98"
  const reUma = new RegExp('^(?:\\S{0,2}\\s*\\d{1,3}\\s+)?(?:\\d{1,14}\\s+)?(.*?[A-Za-zÀ-ú]{2,}.*?)\\s+(\\d+(?:[.,]\\d+)?)\\s*' + UN + '\\s*[xX*]?\\s*' + DINHEIRO + '\\s+' + DINHEIRO + '\\s*[A-Z]?$', 'i');
  // duas linhas: descrição numa, "1,660 KG 4,99 8,28" na seguinte
  const reValores = new RegExp('^(\\d+(?:[.,]\\d+)?)\\s*' + UN + '\\s*[xX*]?\\s*' + DINHEIRO + '\\s+' + DINHEIRO + '\\s*[A-Z]?$', 'i');
  const reDescricao = /^\S{0,2}\s*\d{1,3}\s+(?:\d{1,14}\s+)?(.*[A-Za-zÀ-ú]{2,}.*)$/;
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    const vals = l.match(reValores);
    if (vals) {
      const d = i > 0 ? linhas[i - 1].match(reDescricao) : null;
      if (d && !reValores.test(linhas[i - 1]) && !reUma.test(linhas[i - 1])) adicionar(d[1], vals[1], vals[2], vals[3], vals[4]);
      continue;
    }
    const um = l.match(reUma);
    if (um) adicionar(um[1], um[2], um[3], um[4], um[5]);
  }
  return { emitente: emitente.slice(0, 120), cnpj: cnpj.length === 14 ? cnpj : '', data, total: isFinite(total) ? total : null, itens, fonte: 'ocr' };
}
