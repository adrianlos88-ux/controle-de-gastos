/* Notas para transcrever: fotos enviadas por quem não tem IA, lidas pela IA de quem tem (decisão de 07/12/2026). */
import { h, dataHoraBR, base64ParaBlob } from '../util.js';
import { visiveis, nomePessoa, acao } from '../dados.js';
import { cartao, vazio, botaoAcao } from '../ui.js';
import { iaPara, lerNotaComIA } from '../ia.js';
import { abrirFormulario, verDocumento, comentarioDe } from './lancar.js';

export function render(raiz) {
  if (!iaPara('notas')) { raiz.appendChild(vazio('A leitura de notas pela IA está desligada neste aparelho (Configurações → Onde usar a IA). As fotos ficam para o computador.')); return; }
  const docs = visiveis('documentos').filter((d) => d.tipo === 'nota' && d.status === 'aguardando transcrição');
  if (!docs.length) { raiz.appendChild(vazio('Nenhuma nota aguardando transcrição.')); return; }
  raiz.appendChild(cartao(null, docs.map((d) => {
    const grupo = /^nota /.test(d.observacoes || '') ? d.observacoes.split(' · ')[0] : ''; // só fotos da mesma nota longa
    const partes = grupo ? visiveis('documentos').filter((x) => x.id !== d.id && x.observacoes && x.observacoes.split(' · ')[0] === grupo) : [];
    const comentario = comentarioDe(d.observacoes);
    const texto = /^texto: /.test(d.observacoes || '') ? d.observacoes.slice(7) : null;
    if (texto !== null) { // gasto escrito: a pessoa com IA lê e lança à mão (a IA do app lê fotos)
      return h('div', { class: 'linha-doc' },
        h('div', null, h('strong', null, 'Gasto escrito por ' + nomePessoa(d.enviadoPor)), h('br'), h('span', { class: 'texto-livre' }, texto), h('br'),
          h('span', { class: 'texto-suave pequeno' }, dataHoraBR(d.enviadoEm))),
        h('div', { class: 'linha-botoes' },
          botaoAcao('Lançar', async () => abrirFormulario({ fotos: [], fonte: 'texto de ' + nomePessoa(d.enviadoPor), transcricao: d }))));
    }
    return h('div', { class: 'linha-doc' },
      h('div', null, h('strong', null, 'Nota de ' + nomePessoa(d.enviadoPor)), h('br'), h('span', { class: 'texto-suave pequeno' }, dataHoraBR(d.enviadoEm) + (partes.length ? ' · ' + (partes.length + 1) + ' fotos' : '')),
        comentario ? h('div', { class: 'texto-livre' }, '💬 ' + comentario) : null),
      h('div', { class: 'linha-botoes' },
        botaoAcao('Ver', () => verDocumento(d.id), 'btn-fantasma'),
        botaoAcao('Transcrever com IA', async () => {
          const fotos = [];
          for (const doc of [d].concat(partes)) {
            const r = await acao('documento_obter', { id: doc.id }, { timeout: 90000 });
            fotos.push(base64ParaBlob(r.base64, r.mime));
          }
          const nota = await lerNotaComIA(fotos);
          abrirFormulario({ nota, fotos: [], fonte: 'foto de ' + nomePessoa(d.enviadoPor) + ' lida pela IA', transcricao: d, comentario });
        })));
  })));
}
