/* OCR no próprio aparelho, usado quando a foto não vai para a IA (melhoria de 11/12/2026: troca do Tesseract pelo
 * PaddleOCR "PP-OCRv6 tiny", que lê cupom térmico bem melhor). Tudo vem do próprio site (web/vendor/ocr, versões fixas
 * conferidas por ferramentas/vendor_ocr.py); a primeira leitura baixa ~20 MB e depois funciona sem internet.
 * Tudo que vem daqui é marcado como "conferir". */
const C = window.Comum;
const BASE = new URL('../../vendor/ocr/', import.meta.url).href;
let servico = null;

async function obterServico(aoProgredir) {
  if (servico) return servico;
  if (aoProgredir) aoProgredir('baixando o leitor (só na primeira vez)', 0.05);
  const ort = await import(BASE + 'ort/ort.wasm.bundle.min.mjs');
  ort.env.wasm.wasmPaths = BASE + 'ort/';
  ort.env.wasm.numThreads = 1; // o site não é "cross-origin isolated" (GitHub Pages); 1 thread funciona em qualquer aparelho
  const { PaddleOcrService } = await import(BASE + 'ppu-paddle-ocr/web/index.js');
  const s = new PaddleOcrService({
    model: { detection: BASE + 'modelos/det.ort', recognition: BASE + 'modelos/rec.ort', charactersDictionary: BASE + 'modelos/dict.txt' },
    session: { executionProviders: ['wasm'], graphOptimizationLevel: 'all' },
    processing: { engine: 'canvas-native' }
  });
  if (aoProgredir) aoProgredir('preparando o leitor', 0.3);
  await s.initialize();
  servico = s;
  return s;
}

async function paraCanvas(foto) {
  const bmp = await createImageBitmap(foto);
  const cv = document.createElement('canvas');
  cv.width = bmp.width; cv.height = bmp.height;
  cv.getContext('2d').drawImage(bmp, 0, 0);
  if (bmp.close) bmp.close();
  return cv;
}

/** Lê as fotos e devolve o texto e as caixas (posição de cada trecho na foto), já deslocadas foto a foto. */
export async function lerFotos(fotos, aoProgredir) {
  const s = await obterServico(aoProgredir);
  const partes = [], caixas = [];
  let desloc = 0, largura = 0;
  for (let i = 0; i < fotos.length; i++) {
    if (aoProgredir) aoProgredir('lendo a foto ' + (i + 1) + ' de ' + fotos.length, 0.4 + (0.6 * i) / fotos.length);
    const cv = await paraCanvas(fotos[i]);
    const r = await s.recognize(cv);
    partes.push(r && r.text ? r.text : '');
    ((r && r.lines) || []).flat().forEach((b) => caixas.push({ t: String(b.text || '').trim(), x: b.box.x, y: b.box.y + desloc, w: b.box.width, h: b.box.height }));
    desloc += cv.height; largura = Math.max(largura, cv.width);
  }
  if (aoProgredir) aoProgredir('pronto', 1);
  return { texto: partes.join('\n'), caixas, largura };
}

export async function lerTexto(fotos, aoProgredir) { return (await lerFotos(fotos, aoProgredir)).texto; }

/** Leitura completa de um cupom: junta o parser por texto com o parser por posição (NFC-e: item "001 código
 * descrição qtd UN" à esquerda e o valor na coluna da direita, na mesma ordem). Fica o que achar mais itens. */
export async function lerCupom(fotos, aoProgredir) {
  const l = await lerFotos(fotos, aoProgredir);
  const porTexto = interpretarCupom(l.texto);
  const porCaixa = interpretarCaixas(l.caixas, l.largura);
  const nota = porCaixa.itens.length > porTexto.itens.length ? Object.assign({}, porTexto, { itens: porCaixa.itens }) : porTexto;
  if (porCaixa.total !== null && porCaixa.total > 0) nota.total = porCaixa.total; // "valor a pagar" ao lado do rótulo é mais confiável
  if (nota.total !== null && !(nota.total > 0)) nota.total = null;
  const semValor = nota.itens.filter((it) => it.valorTotal === null || !isFinite(it.valorTotal));
  if (semValor.length) {
    nota.itens = nota.itens.filter((it) => semValor.indexOf(it) < 0);
    nota.incertos = (nota.incertos || []).concat('itens sem valor legível: ' + semValor.map((it) => it.descricao).join(', '));
  }
  return { texto: l.texto, nota };
}

const RE_VALOR = /^-?\d{1,3}(?:\.\d{3})*[.,]\d{2}$/;
const RE_ITEM = /^\d{3}\s+\d{6,14}\s+(.+?)\s+(\d+(?:[.,]\d+)?)\s*(UN|UND|KG|LT|L|CX|PC|PCT|G|M)\b/i;

export function interpretarCaixas(caixas, largura) {
  const W = largura || Math.max(1, ...caixas.map((c) => c.x + c.w));
  const cy = (c) => c.y + c.h / 2;
  const fimItens = caixas.filter((c) => /TOTAL|A PAGAR|PAGAR|DESCONTO R/i.test(C.semAcentos(c.t)) && c.x < W * 0.5).map(cy);
  const eventos = [];
  caixas.forEach((c) => {
    const m = c.t.replace(/\s+/g, ' ').match(RE_ITEM);
    if (m) eventos.push({ tipo: 'item', y: cy(c), desc: m[1].replace(/\bPA0\b/g, 'PAO'), q: m[2], un: m[3].toUpperCase() });
    else if (/^desconto item/i.test(c.t)) eventos.push({ tipo: 'desconto', y: cy(c) });
  });
  eventos.sort((a, b) => a.y - b.y);
  if (!eventos.length) return { itens: [], total: null };
  const y0 = eventos[0].y - 60, y1 = fimItens.filter((y) => y > eventos[eventos.length - 1].y).sort((a, b) => a - b)[0] || Infinity;
  const coluna = caixas.filter((c) => c.x > W * 0.6 && cy(c) > y0 && cy(c) < y1);
  const alturaTipica = coluna.filter((c) => RE_VALOR.test(c.t.replace(/^R\$?S?\s*/i, ''))).map((c) => c.h).sort((a, b) => a - b)[0] || 50;
  const valores = [];
  coluna.sort((a, b) => cy(a) - cy(b)).forEach((c) => {
    const t = c.t.replace(/^R\$?S?\s*/i, '').replace(/\s/g, '');
    if (RE_VALOR.test(t)) valores.push(C.parseValor(t.replace(/\.(\d{2})$/, ',$1')));
    else if (!t) for (let k = 0; k < Math.max(1, Math.round(c.h / (alturaTipica * 1.1))); k++) valores.push(null); // caixa ilegível = valor(es) a conferir
  });
  const itens = [];
  const pareia = valores.length === eventos.length;
  eventos.forEach((e, i) => {
    const v = pareia ? valores[i] : null;
    if (e.tipo === 'desconto') { const ult = itens[itens.length - 1]; if (ult && v !== null && ult.valorTotal !== null) ult.valorTotal = C.arred(ult.valorTotal + v); return; }
    let qtd = C.parseValor(String(e.q).replace(/^(\d+)\.(\d{3})$/, '$1,$2'));
    if (!isFinite(qtd) || qtd <= 0) qtd = 1;
    itens.push({ descricao: e.desc.slice(0, 160), quantidade: qtd, unidade: e.un, valorUnitario: v !== null ? C.arred(v / qtd) : null, valorTotal: v, conferir: v === null });
  });
  const tot = caixas.filter((c) => /A PAGAR|PRGAR|VALOR PAGO/i.test(c.t)).map((c) => caixas
    .filter((d) => d !== c && Math.abs(cy(d) - cy(c)) < c.h && d.x > W * 0.6 && RE_VALOR.test(d.t.replace(/^R\$?S?\s*/i, '').replace(/\s/g, '')))
    .sort((a, b) => Math.abs(cy(a) - cy(c)) - Math.abs(cy(b) - cy(c)))[0]).filter(Boolean)[0];
  return { itens, total: tot ? C.parseValor(tot.t.replace(/^R\$?S?\s*/i, '').replace(/\s/g, '').replace(/\.(\d{2})$/, ',$1')) : null };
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
