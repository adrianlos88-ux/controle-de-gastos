/* Mensal (RF-30): seletor de mês, categorias, origem do gasto e gráfico de 13 meses (toque amplia). */
import { h, v, mesNome, mesCurto, mesAtual, corCategoria, moedaCurta, pct } from '../util.js';
import { agregadosAtuais, totaisMes, serie13, porOrigem, metas, pendentesDoMes, categoriasApp } from '../calc.js';
import { barra, cartao, seletor, abrirFolha } from '../ui.js';
import { cabecalhoSecao } from './partes.js';

const C = window.Comum;
let mesEscolhido = null;

export function render(raiz, params) {
  const atual = mesAtual();
  if (params && params[0] && /^\d{4}-\d{2}$/.test(params[0])) mesEscolhido = params[0];
  const mes = mesEscolhido || atual;
  const ag = agregadosAtuais();
  const t = totaisMes(ag, mes);
  const ant = totaisMes(ag, C.somarMeses(mes, -1));
  const m = metas();
  const corrente = mes === atual;
  const pend = corrente ? pendentesDoMes(ag) : [];
  const pendTotal = pend.reduce((a, p) => a + p.valor, 0);

  const opcoes = [];
  for (let k = 0; k < 25; k++) { const mm = C.somarMeses(atual, -k); opcoes.push({ valor: mm, rotulo: mesNome(mm) }); }
  raiz.appendChild(h('div', { class: 'barra-mes' },
    h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': 'Mês anterior', onclick: () => { mesEscolhido = C.somarMeses(mes, -1); location.hash = '#/mensal/' + mesEscolhido; } }, '‹'),
    seletor(opcoes, mes, (val) => { mesEscolhido = val; location.hash = '#/mensal/' + val; }, { 'aria-label': 'Mês' }),
    h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': 'Próximo mês', disabled: mes >= atual, onclick: () => { mesEscolhido = C.somarMeses(mes, 1); location.hash = '#/mensal/' + mesEscolhido; } }, '›')));

  raiz.appendChild(h('section', { class: 'cartao destaque' },
    h('div', { class: 'rotulo-peq' }, corrente ? 'Gasto até agora' : 'Total gasto'),
    h('div', { class: 'valor-grande' }, v(t.total)),
    corrente && pendTotal > 0 ? h('div', { class: 'previsto-linha' }, 'previsto ', v(t.total + pendTotal), m.total ? [' · ', v(m.total - t.total - pendTotal), ' até o teto'] : null) : null,
    barra(t.total, { previsto: corrente ? t.total + pendTotal : 0, anterior: ant.total, meta: m.total }),
    h('div', { class: 'tres-colunas' },
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Mês anterior'), v(ant.total, true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Essencial'), v(t.essencial, true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Não essencial'), v(t.naoEssencial, true)))));

  // gráfico 13 meses
  const serie = serie13(ag, atual);
  const graf = h('button', { class: 'cartao grafico-cartao', type: 'button', 'aria-label': 'Ampliar gráfico de 13 meses', onclick: () => ampliarGrafico(serie, m.total) },
    h('div', { class: 'secao-cab' }, h('h3', null, '13 meses'), h('span', { class: 'texto-suave' }, 'toque para ampliar')),
    graficoBarras(serie, { meta: m.total, previsto: pendTotal, alto: 150, destacar: mes }));
  raiz.appendChild(graf);

  // por categoria
  const { categorias, subs } = categoriasApp();
  const linhas = categorias.filter((c) => (t.porCat[c] && t.porCat[c].valor) || (ant.porCat[c] && ant.porCat[c].valor) || m.porCat[c]);
  raiz.appendChild(cartao(null, cabecalhoSecao('Por categoria'),
    linhas.length ? linhas.map((c) => {
      const val = (t.porCat[c] && t.porCat[c].valor) || 0;
      const a = (ant.porCat[c] && ant.porCat[c].valor) || 0;
      const pc = pend.filter((p) => p.categoria === c).reduce((x, p) => x + p.valor, 0);
      const varia = a > 0 ? (((val + pc) - a) / a) * 100 : null;
      return h('a', { class: 'linha-cat', href: '#/categoria/' + encodeURIComponent(c) + '/' + mes },
        h('div', { class: 'linha-cat-topo' },
          h('span', null, h('span', { class: 'bolinha', style: { background: corCategoria(c) } }), c),
          h('span', null, varia !== null ? h('span', { class: 'variacao ' + (varia > 0 ? 'sobe' : 'desce') }, pct(varia) + (pc ? ' prev' : '')) : null, ' ', v(val))),
        barra(val, { previsto: val + pc, anterior: a, meta: m.porCat[c], cor: corCategoria(c) }));
    }) : h('p', { class: 'texto-suave' }, 'Sem gastos neste mês.')));

  // por origem
  const orig = porOrigem(ag, mes);
  if (orig.length) {
    raiz.appendChild(cartao(null, cabecalhoSecao('Por origem do gasto'),
      orig.map((o) => h('div', { class: 'linha-valor' }, h('span', null, o.origem), v(o.valor)))));
  }
  void subs;
}

/** Gráfico de barras empilhadas por categoria, com linha da meta e topo hachurado do previsto. */
export function graficoBarras(serie, opcoes) {
  const L = 340, A = opcoes.alto || 150, base = A - 18, n = serie.length;
  const largura = L / n, barraL = largura * 0.62;
  const maximo = Math.max(1, opcoes.meta || 0, ...serie.map((s, i) => s.total + (i === n - 1 ? (opcoes.previsto || 0) : 0))) * 1.1;
  const y = (val) => base - (val / maximo) * (base - 6);
  const idHachura = 'hachura-' + Math.random().toString(36).slice(2, 8);
  const svg = h('svg', { viewBox: '0 0 ' + L + ' ' + A, class: 'grafico', role: 'img', 'aria-label': 'Gastos dos últimos 13 meses por categoria' },
    h('defs', null, h('pattern', { id: idHachura, width: '5', height: '5', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      h('rect', { width: '5', height: '5', fill: 'rgba(198,113,57,0.12)' }), h('line', { x1: '0', y1: '0', x2: '0', y2: '5', stroke: '#c67139', 'stroke-width': '2' }))));
  serie.forEach((s, i) => {
    const x = i * largura + (largura - barraL) / 2;
    let topo = base;
    s.categorias.forEach((c) => {
      const val = (s.porCat[c] && s.porCat[c].valor) || 0;
      if (val <= 0) return;
      const alt = (val / maximo) * (base - 6);
      topo -= alt;
      svg.appendChild(h('rect', { x: x.toFixed(1), y: topo.toFixed(1), width: barraL.toFixed(1), height: Math.max(0.5, alt).toFixed(1), fill: corCategoria(c), rx: '1.5' }));
    });
    if (i === n - 1 && opcoes.previsto > 0) {
      const alt = (opcoes.previsto / maximo) * (base - 6);
      svg.appendChild(h('rect', { x: x.toFixed(1), y: (topo - alt).toFixed(1), width: barraL.toFixed(1), height: alt.toFixed(1), fill: 'url(#' + idHachura + ')', rx: '1.5' }));
    }
    svg.appendChild(h('text', { x: (x + barraL / 2).toFixed(1), y: (A - 4).toFixed(1), 'text-anchor': 'middle', class: 'eixo' + (s.mes === opcoes.destacar ? ' destaque' : '') }, mesCurto(s.mes).slice(0, 3)));
  });
  if (opcoes.meta) {
    const ym = y(opcoes.meta).toFixed(1);
    svg.appendChild(h('line', { x1: '0', x2: String(L), y1: ym, y2: ym, class: 'linha-meta' }));
  }
  return svg;
}

function ampliarGrafico(serie, meta) {
  try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* iOS não deixa travar: o layout se adapta ao girar */ }
  abrirFolha('Gastos dos últimos 13 meses', (corpo) => {
    corpo.appendChild(h('p', { class: 'texto-suave' }, 'Gire o celular para ver maior. Cada barra soma as categorias; a linha vermelha é a meta.'));
    corpo.appendChild(h('div', { class: 'grafico-largo' }, graficoBarras(serie, { meta, alto: 220 })));
    const cats = [];
    serie.forEach((s) => s.categorias.forEach((c) => { if (cats.indexOf(c) < 0) cats.push(c); }));
    corpo.appendChild(h('div', { class: 'legenda-cats' }, cats.map((c) => h('span', null, h('span', { class: 'bolinha', style: { background: corCategoria(c) } }), c))));
    const tabela = h('table', { class: 'tabela' }, h('thead', null, h('tr', null, h('th', null, 'Mês'), h('th', null, 'Total'), h('th', null, 'Ano anterior'))));
    const tb = h('tbody');
    const ag = agregadosAtuais();
    serie.slice().reverse().forEach((s) => {
      const ano = totaisMes(ag, C.somarMeses(s.mes, -12)).total;
      tb.appendChild(h('tr', null, h('td', null, mesNome(s.mes)), h('td', null, v(s.total)),
        h('td', null, ano ? [v(ano), ' ', h('span', { class: 'variacao ' + (s.total > ano ? 'sobe' : 'desce') }, pct(((s.total - ano) / ano) * 100))] : '—')));
    });
    tabela.appendChild(tb);
    corpo.appendChild(tabela);
    void moedaCurta;
  }, { cheia: true, aoFechar: () => { try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) { /* nada */ } } });
}
