/* Pedaços de tela usados em vários lugares. */
import { h, v, dataBR, iniciais, corCategoria } from '../util.js';
import { nomePessoa, salvar, excluir, pode } from '../dados.js';
import { agregadosAtuais, pendentesDoMes, previsoesTiradas } from '../calc.js';
import { abrirLancar, editarLancamento } from './lancar.js';
import { avisar, abrirFolha } from '../ui.js';

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Linha de despesa: a DATA vem primeiro (melhorias de 10 e 13/12/2026), sem aumentar a altura da linha. */
export function linhaLancamento(l) {
  const autor = nomePessoa(l.lancadoPor);
  const d = String(l.data || '');
  const outroAno = d.slice(0, 4) !== String(new Date().getFullYear());
  return h('button', { class: 'linha-lanc', type: 'button', onclick: () => editarLancamento(l) },
    h('span', { class: 'linha-lanc-data', title: dataBR(d) },
      h('span', { class: 'linha-lanc-dia' }, d.slice(8, 10) || '—'),
      h('span', { class: 'linha-lanc-mes' }, (MESES_CURTOS[Number(d.slice(5, 7)) - 1] || '') + (outroAno ? '/' + d.slice(2, 4) : ''))),
    h('span', { class: 'linha-lanc-textos' },
      h('span', { class: 'linha-lanc-desc' }, l.descricao || '(sem descrição)', l.conferir ? h('span', { class: 'etiqueta alerta' }, 'conferir') : null,
        l._local ? h('span', { class: 'etiqueta' }, l._local === 'excluido' ? 'excluindo…' : 'a enviar') : null),
      h('span', { class: 'linha-lanc-meta' },
        h('span', { class: 'bolinha', style: { background: corCategoria(l.categoria) } }),
        l.categoria + ' › ' + l.subcategoria + (l.origem ? ' · ' + l.origem : '') + ' · ' + iniciais(autor))),
    h('span', { class: 'linha-lanc-direita' },
      h('span', { class: 'linha-lanc-valor' + (l.valor < 0 ? ' credito' : '') }, v(l.valor))));
}

export function linhaPendente(p, mes, aoMudar) {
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
        if (aoMudar) aoMudar();
      } }, 'Não vem este mês')) : null);
}

/** Folha "o que ainda deve entrar" (melhoria de 14/12/2026): tocar na parte prevista de um gráfico mostra o que é,
 * permite marcar o que não vem este mês e desfazer. `categoria` vazia = o mês todo; `sub` filtra a subcategoria. */
export function abrirPrevisao(categoria, sub) {
  const mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
  const casa = (p) => (!categoria || p.categoria === categoria) && (!sub || p.subcategoria === sub);
  abrirFolha('Ainda deve entrar' + (sub ? ' · ' + sub : categoria ? ' · ' + categoria : ''), (corpo) => {
    const desenhar = () => {
      while (corpo.firstChild) corpo.removeChild(corpo.firstChild);
      const ag = agregadosAtuais();
      const pend = pendentesDoMes(ag).filter(casa);
      const tiradas = previsoesTiradas(ag).filter(casa);
      const total = pend.reduce((a, p) => a + p.valor, 0);
      corpo.appendChild(h('p', { class: 'texto-suave' }, pend.length ? [String(pend.length) + (pend.length === 1 ? ' gasto previsto · ' : ' gastos previstos · '), v(total)] : 'Nada previsto para entrar.'));
      pend.forEach((p) => corpo.appendChild(linhaPendente(p, mes, desenhar)));
      if (tiradas.length) {
        corpo.appendChild(h('h3', { class: 'cartao-titulo' }, 'Tirados da previsão deste mês'));
        tiradas.forEach((p) => corpo.appendChild(h('div', { class: 'pendente tirada' },
          h('div', { class: 'pendente-topo' }, h('span', { class: 'pendente-nome' }, h('span', { class: 'bolinha', style: { background: corCategoria(p.categoria) } }), p.subcategoria),
            p.valor ? h('span', { class: 'pendente-valor' }, v(p.valor)) : null),
          h('div', { class: 'pendente-base' }, p.categoria + (p.base ? ' · ' + p.base : '')),
          pode('lanc_proprios_editar') ? h('div', { class: 'pendente-acoes' }, h('button', { class: 'btn btn-fantasma', type: 'button', onclick: async () => {
            await excluir('ajustes', p.ajusteId); avisar('Voltou para a previsão.'); desenhar();
          } }, 'Voltar para a previsão')) : null)));
      }
      corpo.appendChild(h('p', { class: 'nota' }, 'A previsão vem das contas fixas que ainda não entraram e do quanto falta para cada gasto rotineiro chegar na média. "Não vem este mês" vale só para ' + mes.slice(5, 7) + '/' + mes.slice(0, 4) + '.'));
    };
    desenhar();
  });
}

/** Texto "ainda deve entrar R$ X ›" que abre a folha da previsão (funciona dentro de um link de categoria). */
export function botaoPrevisao(conteudo, categoria, sub, classe) {
  return h('button', { class: 'link-previsao ' + (classe || ''), type: 'button', onclick: (e) => { e.preventDefault(); e.stopPropagation(); abrirPrevisao(categoria, sub); } }, conteudo, ' ›');
}

/** Opções da barra para a parte prevista abrir a folha ao tocar. */
export function tocarPrevisao(categoria, sub) { return () => abrirPrevisao(categoria, sub); }

export function cabecalhoSecao(titulo, extra) {
  return h('div', { class: 'secao-cab' }, h('h3', null, titulo), extra || null);
}

export { dataBR };
