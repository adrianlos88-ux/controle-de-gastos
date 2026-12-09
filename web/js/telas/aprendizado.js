/* O que o app aprendeu (RF-55 a RF-59): lojas e produtos. Corrigir uma loja pode reclassificar os lançamentos antigos. */
import { h, adicionar, v } from '../util.js';
import { pode, visiveis, salvar, excluir, estado } from '../dados.js';
import { podeEditarLancamento } from './lancar.js';
import { cartao, vazio, abrirFolha, confirmar, avisar, campo, entrada, seletor, botaoAcao } from '../ui.js';
import { categoriasApp } from '../calc.js';

const C = window.Comum;
let filtro = '';

export function render(raiz) {
  if (!pode('aprender_ver')) { raiz.appendChild(vazio('Seu acesso não inclui o aprendizado.')); return; }
  const editar = pode('aprender_editar');
  const busca = entrada({ placeholder: 'Buscar loja ou produto', value: filtro, 'aria-label': 'Buscar' });
  busca.addEventListener('input', () => { filtro = busca.value; });
  busca.addEventListener('change', () => { location.hash = '#/aprendizado/' + Date.now(); });
  raiz.appendChild(busca);
  const f = C.normalizar(filtro);
  const estabs = visiveis('estabelecimentos').filter((e) => !f || C.normalizar(e.nome + ' ' + e.padrao).indexOf(f) >= 0).sort((a, b) => a.nome.localeCompare(b.nome));
  const regras = visiveis('regras').filter((r) => !f || C.normalizar(r.padrao).indexOf(f) >= 0).sort((a, b) => a.padrao.localeCompare(b.padrao));
  raiz.appendChild(cartao('Lojas e pagamentos (' + estabs.length + ')',
    estabs.length ? estabs.map((e) => h('button', { class: 'linha-valor botao-linha', type: 'button', disabled: !editar, onclick: () => editarEstab(e) },
      h('span', null, h('strong', null, e.nome), h('br'), h('span', { class: 'texto-suave pequeno' }, 'como aparece: ' + e.padrao + (e.cnpj ? ' · CNPJ ' + e.cnpj : ''))),
      h('span', { class: 'texto-suave' }, e.categoria + ' › ' + e.subcategoria + ' · ' + e.grupo))) : h('p', { class: 'texto-suave' }, 'Nada aprendido ainda. O app pergunta quando não conhece uma loja.')));
  raiz.appendChild(cartao('Produtos (' + regras.length + ')',
    regras.length ? regras.map((r) => h('div', { class: 'linha-valor' }, h('span', null, r.padrao), h('span', null, r.grupo,
      editar ? h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': 'Esquecer ' + r.padrao, onclick: async () => {
        if (await confirmar('Esquecer a regra "' + r.padrao + ' → ' + r.grupo + '"?', { ok: 'Esquecer' })) excluir('regras', r.id);
      } }, '✕') : null))) : h('p', { class: 'texto-suave' }, 'Quando você troca Essencial/Não essencial de um item e marca "sempre assim", a regra aparece aqui.')));
  raiz.appendChild(h('p', { class: 'nota' }, 'Tudo isto também está na planilha (abas Estabelecimentos e Regras_Produto) e pode ser corrigido lá.'));
}

function editarEstab(e) {
  const { categorias, subs } = categoriasApp();
  const opcoes = [];
  categorias.forEach((c) => (subs[c] || []).forEach((s) => opcoes.push({ valor: c + '|' + s, rotulo: c + ' › ' + s })));
  abrirFolha('Corrigir loja', (corpo, fechar) => {
    const d = { nome: e.nome, catSub: e.categoria + '|' + e.subcategoria, grupo: e.grupo };
    const inNome = entrada({ value: e.nome, maxlength: '80' }); inNome.addEventListener('input', () => { d.nome = inNome.value; });
    adicionar(corpo, h('p', { class: 'texto-suave' }, 'Como aparece nos documentos: ' + e.padrao), campo('Nome amigável', inNome),
      campo('Categoria', seletor(opcoes, d.catSub, (x) => { d.catSub = x; })), campo('Tipo', seletor(C.GRUPOS, d.grupo, (x) => { d.grupo = x; })),
      h('div', { class: 'acoes' },
        botaoAcao('Esquecer', async () => { if (await confirmar('Esquecer esta loja? O app volta a perguntar na próxima vez.', { ok: 'Esquecer', perigo: true })) { await excluir('estabelecimentos', e.id); fechar(); } }, 'btn-perigo'),
        botaoAcao('Salvar', async () => {
          const [cat, sub] = d.catSub.split('|');
          await salvar('estabelecimentos', { padrao: e.padrao, nome: d.nome || e.nome, cnpj: e.cnpj || '', categoria: cat, subcategoria: sub, grupo: d.grupo }, e.id);
          const antigos = visiveis('lancamentos').filter((l) => C.casarEstabelecimento(l.estabelecimento || l.descricao, [e]) && (l.categoria !== cat || l.subcategoria !== sub || l.grupo !== d.grupo) && podeEditarLancamento(l));
          if (antigos.length && (await confirmar('Aplicar também aos ' + antigos.length + ' lançamentos antigos desta loja que você pode editar?', { ok: 'Aplicar', cancelar: 'Só daqui para frente' }))) {
            for (const l of antigos) await salvar('lancamentos', Object.assign({}, l, { categoria: cat, subcategoria: sub, grupo: d.grupo }), l.id);
            avisar(antigos.length + ' lançamentos reclassificados.');
          }
          fechar();
        })));
  });
  void v; void estado;
}
