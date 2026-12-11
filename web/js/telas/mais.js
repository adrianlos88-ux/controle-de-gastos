/* Menu "Mais": atalhos para as telas secundárias, conforme as permissões. */
import { h, adicionar } from '../util.js';
import { estado, pode, souMestre, visiveis } from '../dados.js';
import { icone } from '../icones.js';
import { iaDisponivel } from '../ia.js';

export function render(raiz) {
  const item = (href, ic, titulo, sub, badge) => h('a', { class: 'item-menu', href }, icone(ic), h('span', null, h('strong', null, titulo), sub ? h('br') : null, sub ? h('span', { class: 'texto-suave' }, sub) : null),
    badge ? h('span', { class: 'badge' }, String(badge)) : null, icone('seta', 18));
  const aguardando = visiveis('documentos').filter((d) => d.status === 'aguardando transcrição').length;
  adicionar(raiz, 
    h('section', { class: 'cartao' },
      h('div', { class: 'rotulo-peq' }, 'Conectado como'),
      h('strong', null, (estado.pessoa && estado.pessoa.nome) || '—'), h('span', { class: 'texto-suave' }, ' · ' + (souMestre() ? 'mestre da conta' : 'convidado')),
      h('div', { class: 'texto-suave pequeno' }, (estado.casa && estado.casa.nome) || '')),
    h('nav', { class: 'menu' },
      item('#/lancamentos', 'lista', 'Lançamentos', 'todos os que você pode ver'),
      pode('metas_ver') ? item('#/metas', 'alvo', 'Metas', pode('metas_editar') ? 'ver e ajustar' : 'ver') : null,
      souMestre() ? item('#/pessoas', 'pessoas', 'Pessoas e acessos', 'convidar, permissões, aparelhos') : null,
      (() => { const NOMES = { nota: 'notas', extrato: 'extratos', fatura: 'faturas', holerite: 'holerites', outros: 'outros' };
        const t = Object.keys(NOMES).filter((k) => pode('doc_' + k + '_ver'));
        return t.length ? item('#/documentos', 'documento', 'Documentos', t.map((k) => NOMES[k]).join(', ')) : null; })(),
      iaDisponivel() && pode('doc_nota_ver') ? item('#/transcrever', 'ia', 'Notas para transcrever', 'fotos enviadas por quem não tem IA', aguardando) : null,
      pode('holerites_ver') ? item('#/holerites', 'documento', 'Holerites', 'renda bruta e líquida') : null,
      pode('aprender_ver') ? item('#/aprendizado', 'livro', 'O que o app aprendeu', 'lojas e produtos') : null,
      item('#/melhorias', 'lapis', 'Melhorias do app', souMestre() ? 'ideias da casa para a próxima versão' : 'sugerir uma ideia', souMestre() ? visiveis('melhorias').filter((m) => !m.status || m.status === 'nova').length || null : null),
      item('#/pendencias', 'sino', 'Avisos e pendências', 'conflitos, recusas, fila', estado.avisos.length + estado.rascunhos.length || null),
      item('#/ajustes', 'engrenagem', 'Configurações', 'período offline, IA, bloqueio, sair')));
}
