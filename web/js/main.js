/* Início do app: carrega dados do aparelho, monta a casca (topo + abas) e troca de tela pelo endereço (#/tela). */
import { CONFIG } from './config.js';
import { estado, carregar, assinar, sincronizar, definirPreferencia, souMestre, pode } from './dados.js';
import { h, adicionar, limpar, dataHoraBR, iniciais } from './util.js';
import { icone } from './icones.js';
import * as inicio from './telas/inicio.js';
import * as mensal from './telas/mensal.js';
import * as categoria from './telas/categoria.js';
import * as compras from './telas/compras.js';
import * as assistente from './telas/assistente.js';
import * as mais from './telas/mais.js';
import * as metasTela from './telas/metas.js';
import * as pessoas from './telas/pessoas.js';
import * as documentos from './telas/documentos.js';
import * as aprendizado from './telas/aprendizado.js';
import * as ajustes from './telas/ajustes.js';
import * as pendencias from './telas/pendencias.js';
import * as lancamentos from './telas/lancamentos.js';
import * as transcrever from './telas/transcrever.js';
import * as holerites from './telas/holerites.js';
import * as melhorias from './telas/melhorias.js';
import * as entrada from './telas/entrada.js';
import { abrirLancar } from './telas/lancar.js';
import { verificarBloqueio } from './telas/bloqueio.js';

const TELAS = {
  inicio: { m: inicio, titulo: null, aba: 'inicio' },
  mensal: { m: mensal, titulo: 'Mensal', aba: 'mensal' },
  categoria: { m: categoria, titulo: 'Categoria', aba: 'mensal' },
  compras: { m: compras, titulo: 'Compras', aba: 'compras' },
  assistente: { m: assistente, titulo: 'Assistente', aba: 'assistente' },
  mais: { m: mais, titulo: 'Mais', aba: null },
  metas: { m: metasTela, titulo: 'Metas', aba: null },
  pessoas: { m: pessoas, titulo: 'Pessoas e acessos', aba: null, mestre: true },
  documentos: { m: documentos, titulo: 'Documentos', aba: null },
  aprendizado: { m: aprendizado, titulo: 'O que o app aprendeu', aba: null },
  ajustes: { m: ajustes, titulo: 'Configurações', aba: null },
  pendencias: { m: pendencias, titulo: 'Avisos e pendências', aba: null },
  lancamentos: { m: lancamentos, titulo: 'Lançamentos', aba: null },
  transcrever: { m: transcrever, titulo: 'Notas para transcrever', aba: null },
  holerites: { m: holerites, titulo: 'Holerites', aba: null },
  melhorias: { m: melhorias, titulo: 'Melhorias do app', aba: null }
};

function rota() {
  const hash = location.hash || '';
  if (/^#convite=/.test(hash)) return { nome: 'entrada', params: [] };
  const partes = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
  return { nome: partes[0] || 'inicio', params: partes.slice(1) };
}

const app = document.getElementById('app');
let telaAtual = null;
const rolagens = {};

function statusSync() {
  if (estado.sincronizando) return { texto: 'Sincronizando…', classe: 'ok' };
  const pend = estado.filaN + estado.arquivosN;
  if (!estado.online) return { texto: 'Sem internet' + (estado.ultimaSync ? ' · dados de ' + dataHoraBR(estado.ultimaSync) : '') + (pend ? ' · ' + pend + ' a enviar' : ''), classe: 'off' };
  if (estado.erroSync) return { texto: pend ? pend + ' a enviar · ' + estado.erroSync : estado.erroSync, classe: 'erro' };
  if (pend) return { texto: pend + ' aguardando envio', classe: 'pend' };
  return { texto: estado.ultimaSync ? 'Sincronizado ' + dataHoraBR(estado.ultimaSync) : 'Ainda não sincronizado', classe: 'ok' };
}

function topo(titulo) {
  const s = statusSync();
  return h('header', { class: 'topo' },
    h('div', { class: 'topo-textos' },
      h('div', { class: 'topo-titulo' }, titulo || (estado.casa && estado.casa.nome) || 'Controle de gastos'),
      h('button', { class: 'topo-status ' + s.classe, type: 'button', onclick: () => sincronizar(), title: 'Sincronizar agora' }, s.texto)),
    h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': estado.ocultarValores ? 'Mostrar valores' : 'Ocultar valores',
      'aria-pressed': estado.ocultarValores ? 'true' : 'false', onclick: () => definirPreferencia('ocultarValores', !estado.ocultarValores) },
    icone(estado.ocultarValores ? 'olho-fechado' : 'olho')),
    h('a', { class: 'avatar', href: '#/mais', 'aria-label': 'Mais opções' }, iniciais(estado.pessoa && estado.pessoa.nome)));
}

function abas(ativa) {
  const item = (id, rotulo, ic) => h('a', { class: 'aba' + (ativa === id ? ' ativa' : ''), href: '#/' + id, 'aria-current': ativa === id ? 'page' : null }, icone(ic), h('span', null, rotulo));
  return h('nav', { class: 'abas', 'aria-label': 'Navegação' },
    item('inicio', 'Início', 'casa'), item('mensal', 'Mensal', 'grafico'),
    h('button', { class: 'aba aba-lancar', type: 'button', 'aria-label': 'Lançar gasto', onclick: () => abrirLancar() }, icone('mais')),
    // o que a pessoa não pode ver nem aparece (melhoria de 10/12/2026)
    pode('compras_ver') || pode('precos_ver') ? item('compras', 'Compras', 'carrinho') : null,
    pode('assistente_usar') ? item('assistente', 'Assistente', 'balao') : null);
}

function avisosFaixa() {
  const n = estado.avisos.length;
  if (!n) return null;
  return h('a', { class: 'faixa-aviso', href: '#/pendencias' }, n === 1 ? '1 aviso precisa da sua atenção' : n + ' avisos precisam da sua atenção');
}

function renderizar() {
  if (!estado.carregado) return;
  const r = rota();
  document.body.classList.toggle('ocultar-valores', !!estado.ocultarValores);
  if (!estado.conectado || r.nome === 'entrada') {
    if (estado.conectado && r.nome === 'entrada') { /* já conectado: o código no endereço é ignorado */ location.hash = '#/inicio'; return; }
    telaAtual = 'entrada';
    limpar(app).appendChild(entrada.render());
    return;
  }
  let def = TELAS[r.nome];
  if (!def || (def.mestre && !souMestre())) { location.hash = '#/inicio'; return; }
  const chave = r.nome + '/' + r.params.join('/');
  const ativo = document.activeElement;
  if (telaAtual === chave && ativo && app.contains(ativo) && /^(INPUT|TEXTAREA|SELECT)$/.test(ativo.tagName)) return; // não interrompe digitação
  const principal = app.querySelector('main');
  if (principal && telaAtual) rolagens[telaAtual] = principal.scrollTop;
  const conteudo = h('main', { class: 'tela tela-' + r.nome, id: 'conteudo' });
  adicionar(limpar(app), topo(def.titulo), avisosFaixa(), conteudo, abas(def.aba));
  try { def.m.render(conteudo, r.params); }
  catch (e) { console.error(e); conteudo.appendChild(h('div', { class: 'vazio' }, 'Erro ao montar a tela: ' + (e && e.message))); }
  if (telaAtual === chave && rolagens[chave]) conteudo.scrollTop = rolagens[chave];
  telaAtual = chave;
}

window.addEventListener('hashchange', () => { telaAtual = null; renderizar(); window.scrollTo(0, 0); });
assinar(renderizar);

async function iniciar() {
  if (CONFIG.RECUSAR_MOLDURA && window.top !== window.self) {
    limpar(app).appendChild(h('div', { class: 'vazio' }, 'Por segurança, o Controle de gastos só abre direto no navegador ou pelo ícone instalado.'));
    return;
  }
  try {
    await carregar();
  } catch (e) {
    limpar(app).appendChild(h('div', { class: 'vazio' }, 'Não foi possível abrir o armazenamento do aparelho. Feche outras abas do app e tente de novo. (' + (e && e.message) + ')'));
    return;
  }
  await verificarBloqueio();
  renderizar();
  if (estado.conectado) sincronizar();
  if (CONFIG.SERVICE_WORKER && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      reg.addEventListener('updatefound', () => {
        const novo = reg.installing;
        if (novo) novo.addEventListener('statechange', () => {
          if (novo.state === 'installed' && navigator.serviceWorker.controller) {
            const b = document.getElementById('atualizar');
            if (b) b.hidden = false;
          }
        });
      });
    } catch (e) { /* app funciona sem SW (só não abre offline) */ }
  }
}

document.getElementById('atualizar').addEventListener('click', () => location.reload());
iniciar();
