/* Ícones em SVG montados por código (sem innerHTML). Traço simples, 24×24. */
import { h } from './util.js';

const CAMINHOS = {
  casa: ['M3 11l9-7 9 7', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  grafico: ['M4 20V10', 'M10 20V4', 'M16 20v-8', 'M22 20H2'],
  mais: ['M12 5v14', 'M5 12h14'],
  carrinho: ['M3 4h2l2.4 11h11.2L21 7H6.2', 'M9 20h.01', 'M18 20h.01'],
  balao: ['M4 5h16v11H8l-4 4z'],
  olho: ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z', 'M12 15a3 3 0 100-6 3 3 0 000 6z'],
  'olho-fechado': ['M3 3l18 18', 'M10.6 5.1A10.9 10.9 0 0112 5c6.4 0 10 7 10 7a17 17 0 01-3.2 4', 'M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a10 10 0 004.4-1'],
  camera: ['M4 8h3l2-3h6l2 3h3v11H4z', 'M12 17a4 4 0 100-8 4 4 0 000 8z'],
  qr: ['M4 4h6v6H4z', 'M14 4h6v6h-6z', 'M4 14h6v6H4z', 'M14 14h2v2h-2z', 'M18 18h2v2h-2z', 'M14 18h2', 'M18 14h2'],
  teclado: ['M3 7h18v10H3z', 'M7 11h.01', 'M11 11h.01', 'M15 11h.01', 'M7 14h10'],
  lapis: ['M4 20h4L20 8l-4-4L4 16z'],
  lixo: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  mic: ['M12 4a3 3 0 013 3v5a3 3 0 01-6 0V7a3 3 0 013-3z', 'M6 11a6 6 0 0012 0', 'M12 17v3'],
  enviar: ['M4 12l16-8-6 16-2-6z'],
  seta: ['M9 6l6 6-6 6'],
  voltar: ['M15 6l-6 6 6 6'],
  documento: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'],
  alvo: ['M12 21a9 9 0 100-18 9 9 0 000 18z', 'M12 16a4 4 0 100-8 4 4 0 000 8z'],
  pessoas: ['M9 11a3 3 0 100-6 3 3 0 000 6z', 'M3 20c0-3 3-5 6-5s6 2 6 5', 'M17 11a3 3 0 100-6', 'M21 20c0-2.5-1.6-4.3-4-4.9'],
  engrenagem: ['M12 15a3 3 0 100-6 3 3 0 000 6z', 'M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12a7 7 0 00.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6A7 7 0 0019 12z'],
  livro: ['M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z', 'M4 19V5'],
  sino: ['M6 16V11a6 6 0 0112 0v5l2 2H4z', 'M10 20a2 2 0 004 0'],
  lista: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  ia: ['M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z']
};

export function icone(nome, tamanho) {
  const t = tamanho || 22;
  return h('svg', { class: 'icone', width: t, height: t, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' },
  (CAMINHOS[nome] || []).map((d) => h('path', { d })));
}
