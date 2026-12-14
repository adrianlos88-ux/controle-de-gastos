/* Detalhe da categoria (RF-29): subcategorias com realizado, previsto e variação; lançamentos do mês. */
import { h, v, mesNome, mesAtual, corCategoria, pct } from '../util.js';
import { agregadosAtuais, totaisMes, pendentesDoMes, metas, lancamentosDoMes, categoriasApp } from '../calc.js';
import { barra, cartao, vazio } from '../ui.js';
import { linhaLancamento, cabecalhoSecao, botaoPrevisao, tocarPrevisao } from './partes.js';

const C = window.Comum;

export function render(raiz, params) {
  const cat = params[0] || '';
  const mes = /^\d{4}-\d{2}$/.test(params[1] || '') ? params[1] : mesAtual();
  const { categorias, subs } = categoriasApp();
  if (categorias.indexOf(cat) < 0) { raiz.appendChild(vazio('Categoria não encontrada.')); return; }
  const ag = agregadosAtuais();
  const t = totaisMes(ag, mes), ant = totaisMes(ag, C.somarMeses(mes, -1));
  const pc = t.porCat[cat] || { valor: 0, subs: {} }, pa = ant.porCat[cat] || { valor: 0, subs: {} };
  const pend = mes === mesAtual() ? pendentesDoMes(ag).filter((p) => p.categoria === cat) : [];
  const pendTotal = pend.reduce((a, p) => a + p.valor, 0);
  const m = metas(mes);

  raiz.appendChild(h('a', { class: 'voltar', href: '#/mensal/' + mes }, '‹ ', mesNome(mes)));
  raiz.appendChild(h('section', { class: 'cartao destaque' },
    h('div', { class: 'kicker' }, h('span', { class: 'bolinha', style: { background: corCategoria(cat) } }), cat),
    h('div', { class: 'valor-grande' }, v(pc.valor)),
    pendTotal > 0 ? h('div', { class: 'previsto-linha' }, botaoPrevisao(['Previsto ', v(pc.valor + pendTotal), ' · ainda deve entrar ', v(pendTotal)], cat)) : null,
    barra(pc.valor, { previsto: pc.valor + pendTotal, anterior: pa.valor, meta: m.porCat[cat], cor: corCategoria(cat), aoTocar: tocarPrevisao(cat) }),
    h('div', { class: 'tres-colunas' },
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Mês anterior'), v(pa.valor, true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Meta'), m.porCat[cat] ? v(m.porCat[cat], true) : '—'),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Variação'), pa.valor ? pct(((pc.valor + pendTotal - pa.valor) / pa.valor) * 100) : '—'))));

  const lista = (subs[cat] || []).filter((s) => pc.subs[s] || pa.subs[s] || pend.some((p) => p.subcategoria === s));
  raiz.appendChild(cartao(null, cabecalhoSecao('Subcategorias'),
    lista.length ? lista.map((s) => {
      const val = pc.subs[s] || 0, a = pa.subs[s] || 0;
      const p = pend.filter((x) => x.subcategoria === s);
      const pv = p.reduce((x, y) => x + y.valor, 0);
      const atrasada = p.some((x) => x.atrasada);
      return h('div', { class: 'linha-cat' },
        h('div', { class: 'linha-cat-topo' }, h('span', null, s), h('span', null, a > 0 ? h('span', { class: 'variacao ' + (val + pv > a ? 'sobe' : 'desce') }, pct(((val + pv - a) / a) * 100)) : null, ' ', v(val))),
        barra(val, { previsto: val + pv, anterior: a, meta: m.porSub[cat + '|' + s], cor: corCategoria(cat), aoTocar: tocarPrevisao(cat, s) }),
        pv > 0 ? botaoPrevisao(['previsto ', v(pv), p[0] && p[0].dia ? ' · dia ' + p[0].dia : '', atrasada ? ' · não veio' : ''], cat, s, 'pequeno' + (atrasada ? ' texto-alerta' : '')) : null);
    }) : h('p', { class: 'texto-suave' }, 'Sem gastos nesta categoria no mês.')));

  const lancs = lancamentosDoMes(mes, cat);
  raiz.appendChild(cartao(null, cabecalhoSecao('Lançamentos', h('span', { class: 'texto-suave' }, String(lancs.length))),
    lancs.length ? lancs.map(linhaLancamento) : h('p', { class: 'texto-suave' }, 'Nenhum lançamento visível para você neste mês.')));
}
