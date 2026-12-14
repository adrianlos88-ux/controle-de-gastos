/* Melhorias do app (pedido de 08/12/2026): qualquer pessoa da casa anota ideias; ficam na aba "Melhorias" da planilha do mestre.
 * O mestre vê todas, marca o status e responde; no PC, `python ferramentas/pc.py melhorias` extrai a lista para o Claude Code. */
import { h, adicionar, dataBR } from '../util.js';
import { estado, visiveis, salvar, excluir, souMestre, nomePessoa } from '../dados.js';
import { cartao, campo, seletor, confirmar, avisar, botaoAcao, vazio, abrirFolha } from '../ui.js';

const TELAS = ['', 'Início', 'Lançar', 'Lançamentos', 'Mensal', 'Categorias', 'Compras', 'Inflação', 'Metas', 'Documentos', 'Holerites',
  'Assistente', 'Pessoas e acessos', 'Configurações', 'Planilha', 'Outro'];
const STATUS = ['nova', 'em análise', 'feita', 'descartada'];
const ROTULO_STATUS = { nova: 'Nova', 'em análise': 'Em análise', feita: 'Feita', descartada: 'Descartada' };
// Crivo do mestre (melhoria de 12/12/2026): sugestão de outra pessoa fica "Aguardando o mestre" até ele aprovar
// (aprovar = "em análise", que é o que o computador executa) ou recusar ("descartada").
function deOutraPessoa(x) { return String(x.criadoPor || '').toLowerCase() !== String((estado.pessoa && estado.pessoa.email) || '').toLowerCase(); }
function aguardandoMestre(x) { return (x.status || 'nova') === 'nova' && (souMestre() ? deOutraPessoa(x) : true); }

export function render(raiz) {
  const mestre = souMestre();
  const area = h('textarea', { class: 'entrada', rows: '4', maxlength: '2000', placeholder: 'Ex.: na tela de Compras, mostrar o preço por kg ao lado do item…', 'aria-label': 'Melhoria' });
  let tela = '';
  adicionar(raiz, cartao('Sugerir uma melhoria',
    h('p', { class: 'texto-suave' }, 'Escreva o que gostaria de mudar ou acrescentar no app. Fica salvo na planilha' +
      (mestre ? ' e você extrai tudo pelo computador quando for pedir a atualização.' : ' e o mestre da conta avalia; só depois de aprovada ela entra na atualização.')),
    campo('O que melhorar', area),
    campo('Onde no app (opcional)', seletor(TELAS.map((t) => ({ valor: t, rotulo: t || '—' })), '', (x) => { tela = x; })),
    botaoAcao('Salvar melhoria', async () => {
      const texto = area.value.trim();
      if (!texto) throw new Error('Escreva a melhoria antes de salvar.');
      await salvar('melhorias', { texto, tela, status: 'nova', resposta: '' });
      area.value = '';
      avisar('Melhoria salva. Obrigado!');
    })));

  const lista = visiveis('melhorias').sort((a, b) => ordem(a) - ordem(b) || String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
  if (!lista.length) { adicionar(raiz, vazio('Nenhuma melhoria anotada ainda.')); return; }

  const abertas = lista.filter((x) => (!x.status || x.status === 'nova' || x.status === 'em análise') && !(mestre && aguardandoMestre(x)));
  const paraAprovar = mestre ? lista.filter(aguardandoMestre) : [];
  if (paraAprovar.length) {
    adicionar(raiz, cartao('Aguardando sua aprovação (' + paraAprovar.length + ')', paraAprovar.map((x) => h('div', { class: 'item-melhoria' },
      h('strong', null, x.texto),
      h('div', { class: 'texto-suave pequeno' }, [x.tela, nomePessoa(x.criadoPor), x.criadoEm ? dataBR(String(x.criadoEm).slice(0, 10)) : null].filter(Boolean).join(' · ')),
      h('div', { class: 'linha-botoes' },
        botaoAcao('Aprovar', async () => { await salvar('melhorias', { texto: x.texto, tela: x.tela || '', status: 'em análise', resposta: x.resposta || 'Aprovada pelo mestre.' }, x.id); avisar('Aprovada: entra na próxima atualização.'); }),
        botaoAcao('Recusar', async () => { await salvar('melhorias', { texto: x.texto, tela: x.tela || '', status: 'descartada', resposta: x.resposta || 'Não aprovada pelo mestre.' }, x.id); avisar('Recusada.'); }, 'btn-fantasma'))))),
      h('p', { class: 'nota' }, 'Sugestões de outras pessoas só entram na atualização depois de aprovadas.'));
  }
  if (mestre) {
    adicionar(raiz, h('div', { class: 'linha-botoes' },
      botaoAcao('Copiar as abertas (' + abertas.length + ')', async () => {
        await copiar(textoParaCopiar(abertas));
        avisar('Copiado. Cole na conversa do Claude Code para a atualização.');
      }, 'btn-secundario')));
  }

  // Feitas e descartadas saem da tela (pedido de 13/12/2026); continuam na aba "Melhorias" da planilha e no histórico fechado abaixo
  const encerrada = (x) => x.status === 'feita' || x.status === 'descartada';
  const ativas = lista.filter((x) => !encerrada(x) && !(mestre && aguardandoMestre(x)));
  const historico = lista.filter(encerrada).sort((a, b) => String(b.alteradoEm || b.criadoEm || '').localeCompare(String(a.alteradoEm || a.criadoEm || '')));
  adicionar(raiz, ativas.length ? cartao(mestre ? 'Em aberto' : 'Minhas sugestões', ativas.map((x) => itemMelhoria(x, mestre)))
    : h('p', { class: 'texto-suave centro' }, 'Nenhuma melhoria em aberto.'));
  if (historico.length) {
    adicionar(raiz, h('details', { class: 'cartao historico-melhorias' },
      h('summary', null, 'Histórico (' + historico.length + ' feitas ou descartadas)'),
      historico.map((x) => h('div', { class: 'item-melhoria' },
        h('div', { class: 'linha-valor' }, h('span', null, x.texto), h('span', { class: 'etiqueta status-' + x.status }, ROTULO_STATUS[x.status])),
        h('div', { class: 'texto-suave pequeno' }, [x.tela, mestre ? nomePessoa(x.criadoPor) : null, x.criadoEm ? dataBR(String(x.criadoEm).slice(0, 10)) : null].filter(Boolean).join(' · ')),
        x.resposta ? h('p', { class: 'nota' }, x.resposta) : null))));
  }
  adicionar(raiz, h('p', { class: 'nota' }, mestre
    ? 'No computador: "python ferramentas/pc.py melhorias" lista as abertas para o Claude Code; marque "Feita" quando a atualização sair.'
    : 'Você pode corrigir ou apagar a sugestão enquanto ela estiver como "Nova".'));
}

function ordem(x) { const i = STATUS.indexOf(x.status || 'nova'); return i < 0 ? 0 : i; }

function itemMelhoria(x, mestre) {
  const st = x.status || 'nova';
  const meu = estado.pessoa && String(x.criadoPor || '').toLowerCase() === String(estado.pessoa.email || '').toLowerCase();
  const editavel = mestre || (meu && st === 'nova');
  const cab = h('div', { class: 'texto-suave pequeno' },
    [x.tela, mestre ? nomePessoa(x.criadoPor) : null, x.criadoEm ? dataBR(String(x.criadoEm).slice(0, 10)) : null].filter(Boolean).join(' · '));
  const rotulo = st === 'nova' && aguardandoMestre(x) ? 'Aguardando o mestre' : (ROTULO_STATUS[st] || st);
  const corpo = [h('div', { class: 'linha-valor' }, h('strong', null, x.texto), h('span', { class: 'etiqueta status-' + st.replace(/\s/g, '-') }, rotulo)), cab];
  if (x.resposta && !mestre) corpo.push(h('p', { class: 'nota' }, 'Resposta: ' + x.resposta));
  if (mestre) {
    const resp = h('textarea', { class: 'entrada', rows: '2', maxlength: '2000', placeholder: 'Resposta para quem sugeriu (opcional)' }, x.resposta || '');
    let novoStatus = st;
    corpo.push(h('div', { class: 'grade-melhoria' },
      campo('Status', seletor(STATUS.map((s) => ({ valor: s, rotulo: ROTULO_STATUS[s] })), st, (s) => { novoStatus = s; })),
      campo('Resposta', resp)));
    corpo.push(h('div', { class: 'linha-botoes' },
      botaoAcao('Salvar', async () => { await salvar('melhorias', { texto: x.texto, tela: x.tela || '', status: novoStatus, resposta: resp.value.trim() }, x.id); avisar('Atualizada.'); }, 'btn-secundario'),
      botaoAcao('Apagar', () => apagar(x), 'btn-fantasma')));
  } else if (editavel) {
    corpo.push(h('div', { class: 'linha-botoes' },
      botaoAcao('Corrigir', () => abrirFolha('Corrigir melhoria', (corpo, fechar) => {
        const area = h('textarea', { class: 'entrada', rows: '5', maxlength: '2000', 'aria-label': 'Melhoria' }, x.texto);
        adicionar(corpo, area, botaoAcao('Salvar', async () => {
          const texto = area.value.trim();
          if (!texto) throw new Error('A melhoria não pode ficar vazia.');
          await salvar('melhorias', { texto, tela: x.tela || '' }, x.id); fechar(); avisar('Corrigida.');
        }));
      }), 'btn-fantasma'),
      botaoAcao('Apagar', () => apagar(x), 'btn-fantasma')));
  }
  return h('div', { class: 'item-melhoria' }, corpo);
}

async function apagar(x) {
  if (!(await confirmar('Apagar esta melhoria?', { ok: 'Apagar', perigo: true }))) return;
  await excluir('melhorias', x.id); avisar('Apagada.');
}

export function textoParaCopiar(lista) {
  return 'Melhorias do app (' + lista.length + ')\n' + lista.map((x, i) => (i + 1) + '. [' + (x.status || 'nova') + '] ' +
    (x.tela ? '(' + x.tela + ') ' : '') + x.texto + ' — ' + nomePessoa(x.criadoPor) + (x.criadoEm ? ', ' + dataBR(String(x.criadoEm).slice(0, 10)) : '') +
    ' [id ' + x.id + ']').join('\n');
}

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); }
  catch (e) {
    const t = h('textarea', { readOnly: true, style: 'position:fixed;opacity:0' }, texto);
    document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
  }
}
