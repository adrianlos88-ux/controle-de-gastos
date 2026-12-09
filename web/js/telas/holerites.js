/* Holerites completos (decisão de 08/12/2026): só aparecem para quem tem "Holerites completos: ver" (padrão: só o mestre).
 * Os descontos que são despesa continuam indo para Lançamentos; esta tela mostra a renda bruta/líquida. */
import { h, v, dataBR, mesAtual, adicionar } from '../util.js';
import { pode, visiveis, excluir } from '../dados.js';
import { cartao, vazio, confirmar, botaoAcao, avisar } from '../ui.js';

export function render(raiz) {
  if (!pode('holerites_ver')) { adicionar(raiz, vazio('Seu acesso não inclui os holerites.')); return; }
  const lista = visiveis('holerites').sort((a, b) => String(b.dataCredito).localeCompare(String(a.dataCredito)));
  if (!lista.length) {
    adicionar(raiz, vazio('Nenhum holerite registrado. Eles entram pela aba "Holerites" da planilha ou pela leitura de um holerite em Documentos (com IA).'));
    return;
  }
  const ano = mesAtual().slice(0, 4);
  const doAno = lista.filter((x) => String(x.dataCredito).slice(0, 4) === ano);
  const soma = (campo) => doAno.reduce((a, x) => a + (Number(x[campo]) || 0), 0);
  adicionar(raiz, h('section', { class: 'cartao destaque' },
    h('div', { class: 'kicker' }, 'Holerites de ' + ano),
    h('div', { class: 'rotulo-peq' }, 'Líquido recebido no ano'),
    h('div', { class: 'valor-grande' }, v(soma('liquido'))),
    h('div', { class: 'tres-colunas' },
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Proventos'), v(soma('proventos'), true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'Descontos'), v(soma('descontos'), true)),
      h('div', null, h('div', { class: 'rotulo-peq' }, 'IRRF + INSS'), v(soma('irrf') + soma('inss'), true)))));
  adicionar(raiz, cartao(null, lista.map((x) => h('details', { class: 'holerite' },
    h('summary', null,
      h('span', null, h('strong', null, (x.tipo || 'Holerite') + (x.competencia ? ' ' + x.competencia : '')), h('br'),
        h('span', { class: 'texto-suave pequeno' }, 'crédito em ' + dataBR(x.dataCredito))),
      h('span', null, v(x.liquido))),
    h('div', { class: 'linha-valor' }, h('span', null, 'Proventos'), v(x.proventos)),
    h('div', { class: 'linha-valor' }, h('span', null, 'Descontos'), v(x.descontos)),
    h('div', { class: 'linha-valor' }, h('span', null, 'IRRF'), v(x.irrf)),
    h('div', { class: 'linha-valor' }, h('span', null, 'INSS'), v(x.inss)),
    x.detalhe ? h('p', { class: 'texto-suave pequeno' }, x.detalhe) : null,
    x.observacoes ? h('p', { class: 'nota' }, x.observacoes) : null,
    pode('holerites_editar') ? botaoAcao('Excluir este holerite', async () => {
      if (!(await confirmar('Excluir o holerite ' + (x.competencia || dataBR(x.dataCredito)) + '? Fica registrado no histórico da planilha.', { ok: 'Excluir', perigo: true }))) return;
      await excluir('holerites', x.id); avisar('Excluído.');
    }, 'btn-fantasma') : null))));
  adicionar(raiz, h('p', { class: 'nota' }, 'Só aparece para quem o mestre liberou "Holerites completos". Para corrigir valores, edite a aba Holerites da planilha.'));
}
