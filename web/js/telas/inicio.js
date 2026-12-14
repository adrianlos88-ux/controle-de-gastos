/* Início (RF-28): gasto do mês, previsto, meta, sobra real, o que ainda deve entrar, categorias e últimos lançamentos. */
import { h, v, mesNome, pct, corCategoria } from '../util.js';
import { pode, visiveis, souMestre } from '../dados.js';
import { resumoInicio, ultimosLancamentos, documentosFaltando } from '../calc.js';
import { barra, cartao, vazio } from '../ui.js';
import { linhaLancamento, linhaPendente, cabecalhoSecao, botaoPrevisao, tocarPrevisao } from './partes.js';
import { abrirLancar } from './lancar.js';
import { icone } from '../icones.js';

export function render(raiz) {
  const r = resumoInicio();
  const casa = pode('totais_ver');
  const semDados = !visiveis('lancamentos').length && !r.total;

  if (souMestre()) {
    const f = documentosFaltando();
    if (f.faltam.length) {
      const nomes = { extrato: 'o extrato', holerite: 'o holerite' };
      raiz.appendChild(h('a', { class: 'faixa-aviso faixa-documentos', href: '#/documentos' },
        'Falta ' + f.faltam.map((t) => nomes[t]).join(' e ') + ' de ' + mesNome(f.mes) + ' — enviar pelo app ou salvar na pasta do Drive ›'));
    }
  }

  raiz.appendChild(h('section', { class: 'cartao destaque' },
    h('div', { class: 'kicker' }, mesNome(r.mes)),
    h('div', { class: 'rotulo-peq' }, casa ? 'Gasto do mês' : 'Seus gastos no mês'),
    h('div', { class: 'valor-grande' }, v(r.total)),
    r.pendTotal > 0 ? h('div', { class: 'previsto-linha' }, botaoPrevisao(['Previsto até fechar: ', v(r.previsto), ' · faltam ', String(r.pendentes.length), ' gastos rotineiros'])) : null,
    barra(r.total, { previsto: r.previsto, anterior: r.anterior, meta: r.meta, aoTocar: tocarPrevisao() }),
    h('div', { class: 'tres-colunas' },
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Mês passado'), v(r.anterior, true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Meta'), r.meta ? v(r.meta, true) : h('a', { href: '#/metas' }, 'definir')),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Faltam'), String(r.faltamDias) + (r.faltamDias === 1 ? ' dia' : ' dias'))),
    r.sobraReal !== null ? h('div', { class: 'sobra ' + (r.sobraReal >= 0 ? 'positiva' : 'negativa') },
      r.sobraReal >= 0 ? 'Sobra real até a meta: ' : 'Previsão passa da meta em ', v(Math.abs(r.sobraReal))) : null,
    h('div', { class: 'grupos' },
      h('span', { class: 'chip essencial' }, 'Essencial ', v(r.essencial, true)),
      h('span', { class: 'chip nao-essencial' }, 'Não essencial ', v(r.naoEssencial, true)))));

  if (semDados) {
    raiz.appendChild(vazio('Nenhum gasto lançado ainda.', h('button', { class: 'btn btn-primario', type: 'button', onclick: () => abrirLancar() }, 'Lançar o primeiro gasto')));
  }

  if (pode('assistente_usar')) {
    raiz.appendChild(h('a', { class: 'cartao atalho', href: '#/assistente' }, icone('balao'),
      h('span', null, h('strong', null, 'Perguntar ao assistente'), h('br'), h('span', { class: 'texto-suave' }, 'fale ou digite uma pergunta sobre os gastos'))));
  }

  if (r.pendentes.length) {
    raiz.appendChild(cartao(null, cabecalhoSecao('Ainda deve entrar este mês', h('span', { class: 'texto-suave' }, String(r.pendentes.length) + ' · ', v(r.pendTotal, true))),
      r.pendentes.slice(0, 10).map((p) => linhaPendente(p, r.mes)),
      h('p', { class: 'nota' }, 'Contas fixas que faltam e o quanto falta para cada gasto rotineiro chegar na média. Compras únicas não entram.')));
  }

  const cats = r.categorias.filter((c) => (r.porCat[c] && r.porCat[c].valor > 0) || (r.anteriorPorCat[c] && r.anteriorPorCat[c].valor > 0) || r.metasPorCat[c]);
  if (cats.length) {
    raiz.appendChild(cartao(null, cabecalhoSecao('Gastos por categoria', h('span', { class: 'texto-suave' }, 'toque para abrir')),
      cats.map((c) => {
        const atual = (r.porCat[c] && r.porCat[c].valor) || 0;
        const pend = r.pendentes.filter((p) => p.categoria === c).reduce((a, p) => a + p.valor, 0);
        const prev = atual + pend;
        const ant = (r.anteriorPorCat[c] && r.anteriorPorCat[c].valor) || 0;
        const variacao = ant > 0 ? ((prev - ant) / ant) * 100 : null;
        return h('a', { class: 'linha-cat', href: '#/categoria/' + encodeURIComponent(c) + '/' + r.mes },
          h('div', { class: 'linha-cat-topo' },
            h('span', null, h('span', { class: 'bolinha', style: { background: corCategoria(c) } }), c),
            h('span', null, variacao !== null ? h('span', { class: 'variacao ' + (variacao > 0 ? 'sobe' : 'desce') }, pct(variacao) + (pend ? ' prev' : '')) : null, ' ', v(atual))),
          barra(atual, { previsto: prev, anterior: ant, meta: r.metasPorCat[c], cor: corCategoria(c), aoTocar: tocarPrevisao(c) }),
          pend > 0 ? botaoPrevisao(['ainda deve entrar ', v(pend)], c, '', 'pequeno') : null);
      }),
      h('div', { class: 'legenda' }, h('span', { class: 'leg-anterior' }, 'mês passado'), h('span', { class: 'leg-meta' }, 'meta'), h('span', { class: 'leg-previsto' }, 'previsto'))));
  }

  const ult = ultimosLancamentos(8);
  if (ult.length) {
    raiz.appendChild(cartao(null, cabecalhoSecao('Últimos lançamentos', h('a', { href: '#/lancamentos' }, 'ver todos')), ult.map(linhaLancamento)));
  }
}
