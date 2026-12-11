/* Pedaços de tela usados em vários lugares. */
import { h, v, dataBR, iniciais, corCategoria } from '../util.js';
import { nomePessoa, salvar, pode } from '../dados.js';
import { abrirLancar, editarLancamento } from './lancar.js';
import { avisar } from '../ui.js';

export function linhaLancamento(l) {
  const autor = nomePessoa(l.lancadoPor);
  return h('button', { class: 'linha-lanc', type: 'button', onclick: () => editarLancamento(l) },
    h('span', { class: 'mini-avatar', title: 'Lançado por ' + autor }, iniciais(autor)),
    h('span', { class: 'linha-lanc-textos' },
      h('span', { class: 'linha-lanc-desc' }, l.descricao || '(sem descrição)', l.conferir ? h('span', { class: 'etiqueta alerta' }, 'conferir') : null,
        l._local ? h('span', { class: 'etiqueta' }, l._local === 'excluido' ? 'excluindo…' : 'a enviar') : null),
      h('span', { class: 'linha-lanc-meta' },
        h('span', { class: 'bolinha', style: { background: corCategoria(l.categoria) } }),
        l.categoria + ' › ' + l.subcategoria + (l.origem ? ' · ' + l.origem : ''))),
    h('span', { class: 'linha-lanc-direita' },
      h('span', { class: 'linha-lanc-valor' + (l.valor < 0 ? ' credito' : '') }, v(l.valor)),
      h('span', { class: 'linha-lanc-data' }, dataBR(l.data).slice(0, 5) + (String(l.data).slice(0, 4) !== String(new Date().getFullYear()) ? '/' + String(l.data).slice(2, 4) : ''))));
}

export function linhaPendente(p, mes) {
  const podeAgir = pode('lanc_proprios_editar') && pode('totais_ver');
  return h('div', { class: 'pendente' + (p.atrasada ? ' atrasada' : '') },
    h('div', { class: 'pendente-topo' },
      h('span', { class: 'pendente-nome' }, h('span', { class: 'bolinha', style: { background: corCategoria(p.categoria) } }), p.subcategoria),
      h('span', { class: 'pendente-valor' }, v(p.valor))),
    h('div', { class: 'pendente-base' }, (p.atrasada ? 'costuma vir até o dia ' + p.dia + ' e não veio · ' : '') + p.categoria + ' · ' + p.base),
    podeAgir ? h('div', { class: 'pendente-acoes' },
      h('button', { class: 'btn btn-fantasma', type: 'button', onclick: () => abrirLancar({ categoria: p.categoria, subcategoria: p.subcategoria, valor: p.tipo === 'variavel' ? '' : p.valor, descricao: p.tipo === 'parcela' ? (p.base.split(' · ')[1] || p.subcategoria) : p.subcategoria }) }, 'Lançar agora'),
      h('button', { class: 'btn btn-fantasma', type: 'button', onclick: async () => {
        await salvar('ajustes', { mes, chave: p.chave, acao: 'ignorar' });
        avisar('Tirado da previsão deste mês.');
      } }, 'Não vem este mês')) : null);
}

export function cabecalhoSecao(titulo, extra) {
  return h('div', { class: 'secao-cab' }, h('h3', null, titulo), extra || null);
}

export { dataBR };
