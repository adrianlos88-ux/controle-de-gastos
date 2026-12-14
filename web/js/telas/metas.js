/* Metas (RF-35): meta por categoria (soma = meta do mês), sugestão pela média de 6 meses, barras do mês. */
import { h, v, mesAtual, mesNome, corCategoria } from '../util.js';
import { pode, salvar, visiveis } from '../dados.js';
import { agregadosAtuais, totaisMes, metas, metasVigentes, categoriasApp, pendentesDoMes } from '../calc.js';
import { barra, cartao, vazio, entrada, avisar } from '../ui.js';
import { botaoPrevisao, tocarPrevisao } from './partes.js';

const C = window.Comum;

export function render(raiz) {
  if (!pode('metas_ver')) { raiz.appendChild(vazio('Seu acesso não inclui as metas.')); return; }
  const editar = pode('metas_editar');
  const mes = mesAtual();
  const ag = agregadosAtuais();
  const t = totaisMes(ag, mes);
  const m = metas();
  const { categorias } = categoriasApp();
  const pend = pendentesDoMes(ag);
  const pendDe = (c) => pend.filter((p) => !c || p.categoria === c).reduce((a, p) => a + p.valor, 0);
  const pendTotal = pendDe('');
  const media6 = (cat) => {
    let s = 0;
    for (let k = 1; k <= 6; k++) { const tt = totaisMes(ag, C.somarMeses(mes, -k)); s += (tt.porCat[cat] && tt.porCat[cat].valor) || 0; }
    return C.arred(s / 6);
  };
  raiz.appendChild(h('section', { class: 'cartao destaque' },
    h('div', { class: 'kicker' }, mesNome(mes)),
    h('div', { class: 'rotulo-peq' }, 'Meta do mês (soma das categorias)'),
    h('div', { class: 'valor-grande' }, v(m.total)),
    barra(t.total, { meta: m.total, previsto: t.total + pendTotal, aoTocar: tocarPrevisao() }), h('div', { class: 'texto-suave' }, 'Gasto até agora: ', v(t.total)),
    pendTotal > 0 ? h('div', { class: 'previsto-linha' }, botaoPrevisao(['Previsto até fechar: ', v(t.total + pendTotal), ' · ainda deve entrar ', v(pendTotal)])) : null));
  // a meta do mês vem da vigente (herdada do mês anterior); mudar cria/atualiza só a "desde este mês"
  const existentes = {};
  metasVigentes(mes).forEach((x) => { if (!x.subcategoria) existentes[x.categoria] = x; });
  raiz.appendChild(cartao('Por categoria', categorias.filter((c) => c !== 'Estudos' || t.porCat[c] || existentes[c]).map((c) => {
    const gasto = (t.porCat[c] && t.porCat[c].valor) || 0;
    const meta = m.porCat[c] || 0;
    const sug = media6(c);
    const inp = editar ? entrada({ inputmode: 'decimal', value: meta ? String(meta).replace('.', ',') : '', placeholder: sug ? 'sugestão ' + String(sug).replace('.', ',') : '0,00', 'aria-label': 'Meta de ' + c }) : null;
    const gravar = async (valor) => {
      const n = C.parseValor(valor);
      if (!isFinite(n) || n < 0) { avisar('Valor inválido.', 'erro'); return; }
      const atual = existentes[c];
      const doMes = atual && atual.desde === mes ? atual.id : null;
      await salvar('metas', { categoria: c, subcategoria: '', valor: C.arred(n), desde: mes }, doMes);
      avisar('Meta de ' + c + ' salva a partir de ' + mesNome(mes) + (atual && !doMes ? ' (os meses anteriores continuam com ' + String(atual.valor).replace('.', ',') + ')' : '') + '.');
    };
    if (inp) inp.addEventListener('change', () => gravar(inp.value));
    return h('div', { class: 'linha-cat' },
      h('div', { class: 'linha-cat-topo' }, h('span', null, h('span', { class: 'bolinha', style: { background: corCategoria(c) } }), c), h('span', null, v(gasto), ' / ', meta ? v(meta) : '—')),
      barra(gasto, { meta, cor: corCategoria(c), previsto: gasto + pendDe(c), aoTocar: tocarPrevisao(c) }),
      pendDe(c) > 0 ? botaoPrevisao(['ainda deve entrar ', v(pendDe(c)), meta && gasto + pendDe(c) > meta ? ' · passa da meta' : ''], c, '', 'pequeno' + (meta && gasto + pendDe(c) > meta ? ' texto-alerta' : '')) : null,
      editar ? h('div', { class: 'linha-meta-edicao' }, inp, sug && !meta ? h('button', { class: 'btn btn-fantasma', type: 'button', onclick: () => gravar(String(sug)) }, 'usar média 6 meses') : null) : null);
  })));
  if (editar) raiz.appendChild(h('p', { class: 'nota' }, 'Cada mês herda a meta do anterior. Se você mudar, vale a partir deste mês e os meses passados guardam a meta que tinham. A sugestão é a média dos últimos 6 meses fechados.'));
}
