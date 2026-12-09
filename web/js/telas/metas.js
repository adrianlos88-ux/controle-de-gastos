/* Metas (RF-35): meta por categoria (soma = meta do mês), sugestão pela média de 6 meses, barras do mês. */
import { h, v, mesAtual, mesNome, corCategoria } from '../util.js';
import { pode, salvar, visiveis } from '../dados.js';
import { agregadosAtuais, totaisMes, metas, categoriasApp } from '../calc.js';
import { barra, cartao, vazio, entrada, avisar } from '../ui.js';

const C = window.Comum;

export function render(raiz) {
  if (!pode('metas_ver')) { raiz.appendChild(vazio('Seu acesso não inclui as metas.')); return; }
  const editar = pode('metas_editar');
  const mes = mesAtual();
  const ag = agregadosAtuais();
  const t = totaisMes(ag, mes);
  const m = metas();
  const { categorias } = categoriasApp();
  const media6 = (cat) => {
    let s = 0;
    for (let k = 1; k <= 6; k++) { const tt = totaisMes(ag, C.somarMeses(mes, -k)); s += (tt.porCat[cat] && tt.porCat[cat].valor) || 0; }
    return C.arred(s / 6);
  };
  raiz.appendChild(h('section', { class: 'cartao destaque' },
    h('div', { class: 'kicker' }, mesNome(mes)),
    h('div', { class: 'rotulo-peq' }, 'Meta do mês (soma das categorias)'),
    h('div', { class: 'valor-grande' }, v(m.total)),
    barra(t.total, { meta: m.total }), h('div', { class: 'texto-suave' }, 'Gasto até agora: ', v(t.total))));
  const existentes = {};
  visiveis('metas').forEach((x) => { if (!x.subcategoria) existentes[x.categoria] = x; });
  raiz.appendChild(cartao('Por categoria', categorias.filter((c) => c !== 'Estudos' || t.porCat[c] || existentes[c]).map((c) => {
    const gasto = (t.porCat[c] && t.porCat[c].valor) || 0;
    const meta = m.porCat[c] || 0;
    const sug = media6(c);
    const inp = editar ? entrada({ inputmode: 'decimal', value: meta ? String(meta).replace('.', ',') : '', placeholder: sug ? 'sugestão ' + String(sug).replace('.', ',') : '0,00', 'aria-label': 'Meta de ' + c }) : null;
    const gravar = async (valor) => {
      const n = C.parseValor(valor);
      if (!isFinite(n) || n < 0) { avisar('Valor inválido.', 'erro'); return; }
      await salvar('metas', { categoria: c, subcategoria: '', valor: C.arred(n) }, existentes[c] ? existentes[c].id : null);
      avisar('Meta de ' + c + ' salva.');
    };
    if (inp) inp.addEventListener('change', () => gravar(inp.value));
    return h('div', { class: 'linha-cat' },
      h('div', { class: 'linha-cat-topo' }, h('span', null, h('span', { class: 'bolinha', style: { background: corCategoria(c) } }), c), h('span', null, v(gasto), ' / ', meta ? v(meta) : '—')),
      barra(gasto, { meta, cor: corCategoria(c) }),
      editar ? h('div', { class: 'linha-meta-edicao' }, inp, sug && !meta ? h('button', { class: 'btn btn-fantasma', type: 'button', onclick: () => gravar(String(sug)) }, 'usar média 6 meses') : null) : null);
  })));
  if (editar) raiz.appendChild(h('p', { class: 'nota' }, 'A sugestão é a média dos últimos 6 meses fechados. A linha vermelha em todas as telas vem da soma destas metas.'));
}
