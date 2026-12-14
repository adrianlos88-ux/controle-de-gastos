/* Mensal (RF-30): seletor de mês, categorias, origem do gasto e gráfico de 13 meses (toque amplia). */
import { h, v, mesNome, mesCurto, mesAtual, corCategoria, moedaCurta, pct } from '../util.js';
import { agregadosAtuais, totaisMes, serie13, porOrigem, metas, pendentesDoMes, categoriasApp } from '../calc.js';
import { barra, cartao, seletor, abrirFolha } from '../ui.js';
import { cabecalhoSecao, botaoPrevisao, tocarPrevisao } from './partes.js';

const C = window.Comum;
let mesEscolhido = null;

export function render(raiz, params) {
  const atual = mesAtual();
  if (params && params[0] && /^\d{4}-\d{2}$/.test(params[0])) mesEscolhido = params[0];
  const mes = mesEscolhido || atual;
  const ag = agregadosAtuais();
  const t = totaisMes(ag, mes);
  const ant = totaisMes(ag, C.somarMeses(mes, -1));
  const m = metas(mes);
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
    corrente && pendTotal > 0 ? h('div', { class: 'previsto-linha' }, botaoPrevisao(['previsto ', v(t.total + pendTotal), m.total ? [' · ', v(m.total - t.total - pendTotal), ' até o teto'] : null])) : null,
    barra(t.total, { previsto: corrente ? t.total + pendTotal : 0, anterior: ant.total, meta: m.total, aoTocar: tocarPrevisao() }),
    h('div', { class: 'tres-colunas' },
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Mês anterior'), v(ant.total, true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Essencial'), v(t.essencial, true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Não essencial'), v(t.naoEssencial, true)))));

  // gráfico 13 meses: tocar num pedaço da barra mostra categoria e valor; tocar de novo abre os itens
  const serie = serie13(ag, atual);
  const metasSerie = serie.map((x) => metas(x.mes).total);
  raiz.appendChild(h('section', { class: 'cartao grafico-cartao' },
    h('div', { class: 'secao-cab' }, h('h3', null, '13 meses'),
      h('button', { class: 'btn btn-fantasma', type: 'button', onclick: () => ampliarGrafico(serie, metasSerie) }, 'ampliar')),
    graficoBarras(serie, { metas: metasSerie, previsto: pendTotal, alto: 170, destacar: mes, interativo: true })));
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
        barra(val, { previsto: val + pc, anterior: a, meta: m.porCat[c], cor: corCategoria(c), aoTocar: tocarPrevisao(c) }),
        pc > 0 ? botaoPrevisao(['ainda deve entrar ', v(pc)], c, '', 'pequeno') : null);
    }) : h('p', { class: 'texto-suave' }, 'Sem gastos neste mês.')));

  // por origem
  const orig = porOrigem(ag, mes);
  if (orig.length) {
    raiz.appendChild(cartao(null, cabecalhoSecao('Por origem do gasto'),
      orig.map((o) => h('div', { class: 'linha-valor' }, h('span', null, o.origem), v(o.valor)))));
  }
  void subs;
}

/** Gráfico de barras empilhadas por categoria, escala de R$ 5 mil, meta de cada mês em linha pontilhada ligada entre os
 * meses (melhorias de 10/12/2026) e topo hachurado do previsto. interativo: tocar/passar o dedo mostra categoria e valor;
 * tocar de novo no mesmo pedaço abre os lançamentos da categoria naquele mês. */
export function graficoBarras(serie, opcoes) {
  const L = 340, A = opcoes.alto || 150, base = A - 18, esq = 22, n = serie.length;
  const largura = (L - esq) / n, barraL = largura * 0.62;
  const metasM = opcoes.metas || serie.map(() => opcoes.meta || 0);
  const pico = Math.max(1, ...metasM, ...serie.map((s, i) => s.total + (i === n - 1 ? (opcoes.previsto || 0) : 0)));
  const passo = pico > 60000 ? 10000 : 5000;
  const maximo = Math.ceil((pico * 1.05) / passo) * passo;
  const y = (val) => base - (val / maximo) * (base - 6);
  const idHachura = 'hachura-' + Math.random().toString(36).slice(2, 8);
  const svg = h('svg', { viewBox: '0 0 ' + L + ' ' + A, class: 'grafico', role: 'img', 'aria-label': 'Gastos dos últimos 13 meses por categoria' },
    h('defs', null, h('pattern', { id: idHachura, width: '5', height: '5', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      h('rect', { width: '5', height: '5', fill: 'rgba(198,113,57,0.12)' }), h('line', { x1: '0', y1: '0', x2: '0', y2: '5', stroke: '#c67139', 'stroke-width': '2' }))));
  for (let g = passo; g <= maximo; g += passo) {
    const yg = y(g).toFixed(1);
    svg.appendChild(h('line', { x1: String(esq), x2: String(L), y1: yg, y2: yg, class: 'grade' }));
    svg.appendChild(h('text', { x: String(esq - 3), y: (y(g) + 3).toFixed(1), 'text-anchor': 'end', class: 'eixo' }, (g / 1000) + 'k'));
  }
  const dica = h('div', { class: 'dica-grafico', hidden: true });
  let marcado = null;
  const mostrar = (info, rect) => {
    if (!opcoes.interativo) return;
    if (marcado === rect && info.cat) { location.hash = '#/categoria/' + encodeURIComponent(info.cat) + '/' + info.mes; return; }
    if (marcado) marcado.classList.remove('marcado');
    marcado = rect; if (rect) rect.classList.add('marcado');
    dica.hidden = false;
    dica.textContent = '';
    dica.appendChild(h('strong', null, info.cat || 'Total'));
    dica.appendChild(h('span', null, ' · ' + mesCurto(info.mes) + ' · '));
    dica.appendChild(v(info.valor));
    if (info.meta) dica.appendChild(h('span', { class: 'texto-suave' }, ' · meta do mês ', v(info.meta, true)));
    if (info.cat) dica.appendChild(h('a', { href: '#/categoria/' + encodeURIComponent(info.cat) + '/' + info.mes }, ' ver itens ›'));
  };
  serie.forEach((s, i) => {
    const x = esq + i * largura + (largura - barraL) / 2;
    let topo = base;
    s.categorias.forEach((c) => {
      const val = (s.porCat[c] && s.porCat[c].valor) || 0;
      if (val <= 0) return;
      const alt = (val / maximo) * (base - 6);
      topo -= alt;
      const r = h('rect', { x: x.toFixed(1), y: topo.toFixed(1), width: barraL.toFixed(1), height: Math.max(0.5, alt).toFixed(1), fill: corCategoria(c), rx: '1.5', class: 'segmento' });
      const info = { cat: c, mes: s.mes, valor: val, meta: metasM[i] };
      r.addEventListener('click', (e) => { e.stopPropagation(); mostrar(info, r); });
      r.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' || e.buttons) mostrar(info, r); });
      svg.appendChild(r);
    });
    if (i === n - 1 && opcoes.previsto > 0) {
      const alt = (opcoes.previsto / maximo) * (base - 6);
      svg.appendChild(h('rect', { x: x.toFixed(1), y: (topo - alt).toFixed(1), width: barraL.toFixed(1), height: alt.toFixed(1), fill: 'url(#' + idHachura + ')', rx: '1.5' }));
    }
    svg.appendChild(h('text', { x: (x + barraL / 2).toFixed(1), y: (A - 4).toFixed(1), 'text-anchor': 'middle', class: 'eixo' + (s.mes === opcoes.destacar ? ' destaque' : '') }, mesCurto(s.mes).slice(0, 3)));
  });
  // meta: um degrau por mês, ligado ao mês seguinte (pode variar entre meses)
  const pts = [];
  metasM.forEach((mt, i) => {
    if (!mt) return;
    const x0 = esq + i * largura + 2, x1 = esq + (i + 1) * largura - 2;
    pts.push(x0.toFixed(1) + ',' + y(mt).toFixed(1), x1.toFixed(1) + ',' + y(mt).toFixed(1));
  });
  if (pts.length) svg.appendChild(h('polyline', { points: pts.join(' '), class: 'linha-meta', fill: 'none' }));
  // arrastar o dedo pelo gráfico vai mostrando os valores
  if (opcoes.interativo) {
    svg.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && !e.buttons) return;
      const alvo = document.elementFromPoint(e.clientX, e.clientY);
      if (alvo && alvo.classList && alvo.classList.contains('segmento') && alvo !== marcado) alvo.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', buttons: 1 }));
    });
  }
  return opcoes.interativo ? h('div', { class: 'grafico-interativo' }, svg, dica) : svg;
}

function ampliarGrafico(serie, metasSerie) {
  try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* iOS não deixa travar: o layout se adapta ao girar */ }
  abrirFolha('Gastos dos últimos 13 meses', (corpo) => {
    corpo.appendChild(h('p', { class: 'texto-suave' }, 'Gire o celular para ver maior. Cada barra soma as categorias; a linha pontilhada é a meta de cada mês. Toque num pedaço para ver o valor; toque de novo para abrir os itens.'));
    corpo.appendChild(h('div', { class: 'grafico-largo' }, graficoBarras(serie, { metas: metasSerie, alto: 240, interativo: true })));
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
