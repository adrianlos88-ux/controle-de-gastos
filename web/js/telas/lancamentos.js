/* Lista de lançamentos visíveis, com busca e filtro de mês. */
import { h, mesAtual, mesNome, v } from '../util.js';
import { visiveis } from '../dados.js';
import { cartao, vazio, entrada, seletor } from '../ui.js';
import { linhaLancamento } from './partes.js';

const C = window.Comum;
let filtro = { texto: '', mes: '' };

export function render(raiz) {
  const busca = entrada({ placeholder: 'Buscar descrição, loja, categoria', value: filtro.texto, 'aria-label': 'Buscar' });
  busca.addEventListener('change', () => { filtro.texto = busca.value; location.hash = '#/lancamentos/' + Date.now(); });
  const meses = [{ valor: '', rotulo: 'Todos os meses' }];
  for (let k = 0; k < 36; k++) { const m = C.somarMeses(mesAtual(), -k); meses.push({ valor: m, rotulo: mesNome(m) }); }
  raiz.appendChild(h('div', { class: 'duas-colunas' }, busca, seletor(meses, filtro.mes, (x) => { filtro.mes = x; location.hash = '#/lancamentos/' + Date.now(); }, { 'aria-label': 'Mês' })));
  const t = C.normalizar(filtro.texto);
  const lista = visiveis('lancamentos').filter((l) => (!filtro.mes || C.mesDe(l.data) === filtro.mes) &&
    (!t || C.normalizar([l.descricao, l.estabelecimento, l.categoria, l.subcategoria, l.observacoes].join(' ')).indexOf(t) >= 0))
    .sort((a, b) => String(b.data).localeCompare(String(a.data)) || String(b.lancadoEm).localeCompare(String(a.lancadoEm)));
  if (!lista.length) { raiz.appendChild(vazio('Nenhum lançamento encontrado.')); return; }
  const total = lista.reduce((a, l) => a + (Number(l.valor) || 0), 0);
  raiz.appendChild(cartao(null, h('div', { class: 'secao-cab' }, h('h3', null, lista.length + ' lançamento(s)'), v(total)),
    lista.slice(0, 300).map(linhaLancamento),
    lista.length > 300 ? h('p', { class: 'nota' }, 'Mostrando os 300 mais recentes. Use a busca ou o mês para filtrar.') : null));
}
