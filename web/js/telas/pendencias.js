/* Avisos e pendências: conflitos (RF-51: as duas versões, a pessoa escolhe), recusas, notas lidas offline, fila. */
import { h, v, dataBR, dataHoraBR } from '../util.js';
import { estado, resolverConflito, dispensarAviso, sincronizar } from '../dados.js';
import { cartao, vazio, botaoAcao } from '../ui.js';

function resumoRegistro(r) {
  if (!r) return '—';
  if (r.descricao !== undefined) return [dataBR(r.data), r.descricao, r.categoria && r.categoria + ' › ' + r.subcategoria, r.grupo, r.forma].filter(Boolean).join(' · ');
  return Object.keys(r).filter((k) => ['id', 'versao', 'seq', 'hash'].indexOf(k) < 0).slice(0, 6).map((k) => k + ': ' + r[k]).join(' · ');
}

export function render(raiz) {
  const pend = estado.filaN + estado.arquivosN;
  raiz.appendChild(cartao('Fila de envio',
    h('p', null, pend ? pend + ' item(ns) aguardando internet/sincronização.' : 'Nada aguardando envio.'),
    estado.erroSync ? h('p', { class: 'texto-alerta pequeno' }, estado.erroSync) : null,
    botaoAcao('Sincronizar agora', () => sincronizar(), 'btn-secundario')));

  if (!estado.avisos.length) { raiz.appendChild(vazio('Nenhum aviso.')); return; }
  estado.avisos.forEach((a) => {
    if (a.tipo === 'conflito') {
      raiz.appendChild(h('section', { class: 'cartao aviso-conflito' },
        h('h3', { class: 'cartao-titulo' }, 'Conflito: alterado em dois lugares'),
        h('p', { class: 'texto-suave pequeno' }, 'Você mudou um registro que, nesse meio tempo, foi alterado na planilha ou por outra pessoa. Escolha qual versão vale.'),
        h('div', { class: 'versao' }, h('strong', null, 'A sua: '), resumoRegistro(a.local), a.local && a.local.valor !== undefined ? [' · ', v(a.local.valor)] : null),
        h('div', { class: 'versao' }, h('strong', null, 'A da nuvem: '), resumoRegistro(a.servidor), a.servidor && a.servidor.valor !== undefined ? [' · ', v(a.servidor.valor)] : null),
        h('div', { class: 'acoes' },
          botaoAcao('Ficar com a da nuvem', () => resolverConflito(a, false), 'btn-secundario'),
          a.local && a.servidor ? botaoAcao('Ficar com a minha', () => resolverConflito(a, true)) : null)));
    } else {
      raiz.appendChild(h('section', { class: 'cartao aviso-recusa' },
        h('h3', { class: 'cartao-titulo' }, 'Não aceito pela nuvem'),
        h('p', null, a.mensagem || 'A operação foi recusada.'),
        a.local ? h('p', { class: 'texto-suave pequeno' }, resumoRegistro(a.local)) : null,
        h('p', { class: 'texto-suave pequeno' }, dataHoraBR(a.em)),
        h('div', { class: 'acoes' }, botaoAcao('Entendi', () => dispensarAviso(a), 'btn-secundario'))));
    }
  });
}
