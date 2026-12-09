/* Utilitários de interface. REGRA DE SEGURANÇA: o app nunca usa innerHTML/outerHTML/insertAdjacentHTML/eval.
 * Todo conteúdo vira nó de texto (textContent), então dados digitados por qualquer pessoa não viram código. */

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'rect', 'line', 'path', 'circle', 'text', 'defs', 'pattern', 'polyline', 'title', 'tspan']);
const PROPRIEDADES = new Set(['value', 'checked', 'disabled', 'selected', 'readOnly', 'multiple', 'indeterminate']);

/** Cria elemento: h('div', {class:'x', onclick: fn}, 'texto', outroNo, [lista]) */
export function h(tag, attrs, ...filhos) {
  const svg = SVG_TAGS.has(tag);
  const el = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') { el.addEventListener(k.slice(2).toLowerCase(), v); continue; }
      if (k === 'style') { if (typeof v === 'object') Object.assign(el.style, v); continue; } // CSSOM: permitido pela CSP
      if (k === 'dataset') { Object.assign(el.dataset, v); continue; }
      if (PROPRIEDADES.has(k) && !svg) { el[k] = v; continue; }
      if ((k === 'href' || k === 'src' || k === 'action' || k === 'formaction') && /^\s*(javascript|data|vbscript):/i.test(String(v))) {
        if (!(k === 'src' && /^\s*data:image\//i.test(String(v)))) continue;
      }
      el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  anexar(el, filhos);
  return el;
}

function anexar(el, filhos) {
  for (const f of filhos) {
    if (f === null || f === undefined || f === false) continue;
    if (Array.isArray(f)) anexar(el, f);
    else if (f instanceof Node) el.appendChild(f);
    else el.appendChild(document.createTextNode(String(f)));
  }
}

export function limpar(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
/** Como el.append(), mas ignora null/undefined/false (append escreveria "null" na tela). */
export function adicionar(el, ...filhos) { anexar(el, filhos); return el; }

// ───────── Formatação (pt-BR) ─────────
const FMT_MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const FMT_INT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const FMT_NUM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function moeda(n) { return FMT_MOEDA.format(Number(n) || 0); }
export function moedaCurta(n) {
  const v = Number(n) || 0;
  return Math.abs(v) >= 10000 ? 'R$ ' + FMT_INT.format(v) : moeda(v);
}
export function numero(n) { return FMT_NUM.format(Number(n) || 0); }
/** Valor monetário que o "olhinho" esconde. */
export function v(n, curta) { return h('span', { class: 'v' }, curta ? moedaCurta(n) : moeda(n)); }
export function pct(n) { return (n > 0 ? '+' : '') + Math.round(n) + '%'; }

export function dataBR(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '—';
  return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
}
export function dataHoraBR(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function mesNome(mes) { return MESES[Number(mes.slice(5, 7)) - 1] + ' ' + mes.slice(0, 4); }
export function mesCurto(mes) { return MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3) + '/' + mes.slice(2, 4); }
export function mesSoNome(mes) { return MESES[Number(mes.slice(5, 7)) - 1]; }

export function hoje() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }
export function mesAtual() { return hoje().slice(0, 7); }

// ───────── Identificadores ─────────
export function novoId(prefixo) {
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return (prefixo || 'X') + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function debounce(fn, ms) {
  let t = null;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function iniciais(nome) {
  return String(nome || '?').trim().split(/\s+|@/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}

/** Lê um Blob como base64 (sem o prefixo data:). */
export function blobParaBase64(blob) {
  return new Promise((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => falha(r.error);
    r.readAsDataURL(blob);
  });
}
export function base64ParaBlob(b64, mime) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: mime });
}

export const CORES_CATEGORIA = {
  'Alimentação': '#c67139', 'Moradia': '#7a8a5e', 'Saúde': '#5f8fa3', 'Carro': '#8c6d9e',
  'Lazer': '#d4a13c', 'Diversos': '#a1665e', 'Estudos': '#4f7a6a'
};
export function corCategoria(cat) {
  if (CORES_CATEGORIA[cat]) return CORES_CATEGORIA[cat];
  let x = 0; for (const c of String(cat)) x = (x * 31 + c.charCodeAt(0)) % 360;
  return 'hsl(' + x + ' 35% 50%)';
}
