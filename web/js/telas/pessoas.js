/* Pessoas e acessos (RF-06 a RF-08, RF-07b): só o mestre. Matriz pessoa × permissão (ver/editar), convites, aparelhos. */
import { h, adicionar, limpar, dataHoraBR, dataBR } from '../util.js';
import { acao, souMestre, estado } from '../dados.js';
import { categoriasApp } from '../calc.js';
import { cartao, vazio, abrirFolha, confirmar, avisar, campo, entrada, interruptor, botaoAcao } from '../ui.js';

const C = window.Comum;
let cache = null, carregando = false, erro = '';

const GRUPOS_PERM = [
  ['Lançamentos próprios', 'lanc_proprios_ver', 'lanc_proprios_editar'],
  ['Lançamentos dos outros', 'lanc_outros_ver', 'lanc_outros_editar'],
  ['Totais da casa', 'totais_ver', null],
  ['Metas', 'metas_ver', 'metas_editar'],
  ['Lista de compras', 'compras_ver', 'compras_editar'],
  ['Histórico de preços', 'precos_ver', 'precos_editar'],
  ['Aprendizado', 'aprender_ver', 'aprender_editar'],
  ['Notas fiscais (fotos)', 'doc_nota_ver', 'doc_nota_enviar'],
  ['Extratos', 'doc_extrato_ver', 'doc_extrato_enviar'],
  ['Faturas', 'doc_fatura_ver', 'doc_fatura_enviar'],
  ['Holerites (arquivos)', 'doc_holerite_ver', 'doc_holerite_enviar'],
  ['Holerites completos (renda)', 'holerites_ver', 'holerites_editar'],
  ['Outros documentos', 'doc_outros_ver', 'doc_outros_enviar'],
  ['Assistente', 'assistente_usar', null]
];

async function recarregar() {
  if (carregando) return;
  carregando = true; erro = '';
  try { cache = await acao('pessoas_listar', {}); } catch (e) { erro = e.message; }
  carregando = false;
  if (/^#\/pessoas/.test(location.hash)) { const t = document.getElementById('conteudo'); if (t) { limpar(t); render(t); } }
}

export function render(raiz) {
  if (!souMestre()) { raiz.appendChild(vazio('Só o mestre da conta gerencia pessoas.')); return; }
  if (!cache && !carregando) recarregar();
  if (!cache) { raiz.appendChild(vazio(erro ? 'Não consegui carregar (' + erro + '). Precisa de internet.' : 'Carregando…', erro ? h('button', { class: 'btn btn-secundario', type: 'button', onclick: recarregar }, 'Tentar de novo') : null)); return; }
  raiz.appendChild(h('div', { class: 'linha-botoes' },
    h('button', { class: 'btn btn-primario', type: 'button', onclick: () => convidar() }, '+ Convidar pessoa'),
    botaoAcao('Conectar outro aparelho meu', async () => {
      const r = await acao('pessoa_convidar', { email: estado.pessoa.email, enviarEmail: false });
      mostrarCodigo('Código para o seu outro aparelho', r);
    }, 'btn-secundario'),
    h('button', { class: 'btn btn-fantasma', type: 'button', onclick: recarregar }, 'Atualizar')));

  // matriz pessoa × permissão (visão única — RF-07b)
  const pessoas = cache.pessoas;
  const tabela = h('table', { class: 'tabela matriz' });
  tabela.appendChild(h('thead', null, h('tr', null, h('th', null, 'Acesso'), pessoas.map((p) => h('th', null, p.nome || p.email)))));
  const tb = h('tbody');
  GRUPOS_PERM.forEach(([rot, ver, editar]) => {
    tb.appendChild(h('tr', null, h('td', null, rot), pessoas.map((p) => {
      const pv = p.permissoes[ver], pe = editar ? p.permissoes[editar] : null;
      const txt = editar ? (pe ? (ver.indexOf('doc_') === 0 ? 'ver + enviar' : 'ver + editar') : pv ? 'ver' : '—') : (pv ? 'sim' : '—');
      return h('td', { class: pv ? 'sim' : 'nao' }, txt);
    })));
  });
  tb.appendChild(h('tr', null, h('td', null, 'Apagar documentos'), pessoas.map((p) => h('td', { class: p.papel === 'mestre' ? 'sim' : 'nao' }, p.papel === 'mestre' ? 'sim' : '—'))));
  tb.appendChild(h('tr', null, h('td', null, 'Categorias restritas'), pessoas.map((p) => h('td', null, p.restritas.length ? p.restritas.join(', ') : '—'))));
  tabela.appendChild(tb);
  raiz.appendChild(cartao('Quem acessa o quê', h('div', { class: 'tabela-rolagem' }, tabela)));

  pessoas.forEach((p) => {
    raiz.appendChild(cartao(null,
      h('div', { class: 'secao-cab' }, h('h3', null, (p.nome || p.email) + (p.papel === 'mestre' ? ' (mestre)' : '')),
        p.papel !== 'mestre' ? h('button', { class: 'btn btn-fantasma', type: 'button', onclick: () => editarPessoa(p) }, 'Editar acessos') : null),
      h('div', { class: 'texto-suave pequeno' }, p.email + ' · ' + (p.status === 'ativo' ? 'ativo' : 'convite enviado, ainda não entrou') + (p.ia ? ' · tem IA vinculada' : '')),
      p.convitePendente ? h('div', { class: 'pequeno' }, 'Há um código de convite válido aguardando uso.') : null,
      p.aparelhos.length ? h('div', { class: 'aparelhos' }, p.aparelhos.map((a) => h('div', { class: 'linha-valor' },
        h('span', null, a.aparelho + ' · desde ' + dataBR(String(a.criadaEm).slice(0, 10)) + ' · último uso ' + dataHoraBR(a.ultimoUso)),
        botaoAcao('Desconectar', async () => {
          if (!(await confirmar('Desconectar este aparelho? Ele perde o acesso na hora e apaga os dados locais na próxima tentativa.', { ok: 'Desconectar', perigo: true }))) return;
          await acao('sessao_revogar', { id: a.id }); avisar('Aparelho desconectado.'); recarregar();
        }, 'btn-fantasma')))) : h('div', { class: 'texto-suave pequeno' }, 'Nenhum aparelho conectado.'),
      p.papel !== 'mestre' ? h('div', { class: 'linha-botoes' },
        botaoAcao('Gerar novo código', async () => { const r = await acao('pessoa_convidar', { email: p.email, enviarEmail: true }); mostrarCodigo('Novo convite para ' + (p.nome || p.email), r); recarregar(); }, 'btn-secundario'),
        botaoAcao('Remover da conta', async () => {
          if (!(await confirmar('Remover ' + (p.nome || p.email) + '? O acesso acaba na hora e todos os aparelhos dessa pessoa são desconectados. Os lançamentos dela continuam na planilha.', { ok: 'Remover', perigo: true }))) return;
          await acao('pessoa_remover', { email: p.email }); avisar('Pessoa removida.'); recarregar();
        }, 'btn-perigo')) : null));
  });
  if (cache.cotaEmail !== null && cache.cotaEmail !== undefined) raiz.appendChild(h('p', { class: 'nota' }, 'E-mails de convite restantes hoje (limite do Google): ' + cache.cotaEmail + '.'));
  if (!cache.urlApp) raiz.appendChild(h('p', { class: 'nota alerta' }, 'O endereço do app ainda não foi configurado na planilha (menu "Controle de gastos → 2. Endereços"). Os convites vão sem link de instalação.'));
}

function mostrarCodigo(titulo, r) {
  abrirFolha(titulo, (corpo) => {
    const area = h('textarea', { class: 'entrada codigo', readOnly: true, rows: '4' }, r.codigo);
    adicionar(corpo, 
      r.enviado ? h('p', null, 'O convite foi enviado por e-mail.') : h('p', null, 'Envie este código à pessoa (ou use no seu aparelho). Vale ' + r.expiraEmDias + ' dias e uma única vez.'),
      area,
      h('button', { class: 'btn btn-primario', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(r.codigo); avisar('Código copiado.'); } catch (e) { area.select(); } } }, 'Copiar código'),
      r.link ? h('p', { class: 'texto-suave pequeno' }, 'Link de instalação: ' + r.link.split('#')[0]) : null);
  });
}

function editorPermissoes(perms, aoMudar) {
  const box = h('div', { class: 'editor-perms' });
  GRUPOS_PERM.forEach(([rot, ver, editar]) => {
    const linha = h('div', { class: 'perm-linha' }, h('span', { class: 'perm-rotulo' }, rot));
    const cbVer = interruptor('ver', perms[ver], (x) => { perms[ver] = x; if (!x && editar) { perms[editar] = false; cbEd.querySelector('input').checked = false; } aoMudar(); });
    linha.appendChild(cbVer);
    let cbEd = null;
    if (editar) {
      cbEd = interruptor(ver.indexOf('doc_') === 0 ? 'enviar' : 'editar', perms[editar], (x) => { perms[editar] = x; if (x) { perms[ver] = true; cbVer.querySelector('input').checked = true; } aoMudar(); });
      linha.appendChild(cbEd);
    }
    box.appendChild(linha);
  });
  return box;
}

function editorRestritas(restritas) {
  const { categorias, subs } = categoriasApp();
  const box = h('div', { class: 'editor-restritas' }, h('p', { class: 'ajuda' }, 'Marcadas = a pessoa não vê nem nos totais. Marque a categoria inteira ou só uma subcategoria.'));
  categorias.forEach((c) => {
    const det = h('details', null, h('summary', null, c));
    det.appendChild(interruptor('Categoria inteira', restritas.indexOf(c) >= 0, (x) => { const i = restritas.indexOf(c); if (x && i < 0) restritas.push(c); if (!x && i >= 0) restritas.splice(i, 1); }));
    (subs[c] || []).forEach((s) => {
      const chave = c + '/' + s;
      det.appendChild(interruptor(s, restritas.indexOf(chave) >= 0, (x) => { const i = restritas.indexOf(chave); if (x && i < 0) restritas.push(chave); if (!x && i >= 0) restritas.splice(i, 1); }));
    });
    box.appendChild(det);
  });
  return box;
}

function convidar() {
  abrirFolha('Convidar pessoa', (corpo, fechar) => {
    const perms = C.permissoesPadrao();
    const restritas = [];
    const inEmail = entrada({ type: 'email', autocomplete: 'off', placeholder: 'pessoa@gmail.com', maxlength: '120' });
    const inNome = entrada({ autocomplete: 'off', placeholder: 'Nome', maxlength: '60' });
    const erroEl = h('p', { class: 'erro-form', role: 'alert' });
    adicionar(corpo, campo('E-mail (Google) da pessoa', inEmail), campo('Nome', inNome),
      h('h3', null, 'Acessos'), editorPermissoes(perms, () => {}),
      h('h3', null, 'Categorias restritas'), editorRestritas(restritas), erroEl,
      h('div', { class: 'acoes' }, h('button', { class: 'btn btn-secundario', type: 'button', onclick: fechar }, 'Cancelar'),
        botaoAcao('Convidar e enviar e-mail', async () => {
          const email = inEmail.value.trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) { erroEl.textContent = 'E-mail inválido.'; return; }
          const r = await acao('pessoa_convidar', { email, nome: inNome.value.trim(), permissoes: perms, restritas, enviarEmail: true });
          fechar(); mostrarCodigo('Convite criado', r); recarregar();
        })));
  }, { cheia: true });
}

function editarPessoa(p) {
  abrirFolha('Acessos de ' + (p.nome || p.email), (corpo, fechar) => {
    const perms = Object.assign({}, p.permissoes);
    const restritas = p.restritas.slice();
    const inNome = entrada({ value: p.nome || '', maxlength: '60' });
    adicionar(corpo, campo('Nome', inNome), h('h3', null, 'Acessos'), editorPermissoes(perms, () => {}),
      h('h3', null, 'Categorias restritas'), editorRestritas(restritas),
      h('p', { class: 'nota' }, 'Vale na próxima sincronização do aparelho dela; o que ela deixar de poder ver é apagado do celular dela.'),
      h('div', { class: 'acoes' }, h('button', { class: 'btn btn-secundario', type: 'button', onclick: fechar }, 'Cancelar'),
        botaoAcao('Salvar acessos', async () => {
          await acao('pessoa_atualizar', { email: p.email, nome: inNome.value.trim(), permissoes: perms, restritas });
          fechar(); avisar('Acessos atualizados.'); recarregar();
        })));
  }, { cheia: true });
}
