/* Primeira abertura: conectar o aparelho com o código de convite (RF-13). Ninguém entra sem convite do mestre. */
import { h } from '../util.js';
import { conectar, estado, descreverAparelho } from '../dados.js';
import { decodificarCodigo } from '../api.js';
import { avisar } from '../ui.js';

const MOTIVOS = {
  acesso_revogado: 'Seu acesso foi removido pelo mestre da conta. Os dados foram apagados deste aparelho.',
  sessao_invalida: 'Este aparelho foi desconectado (pelo mestre ou por tempo sem uso). Os dados foram apagados deste aparelho.',
  sair: 'Você saiu. Os dados foram apagados deste aparelho.'
};

export function render() {
  const doLink = (location.hash.match(/#convite=([^&]+)/) || [])[1];
  let codigoLink = '';
  try { codigoLink = doLink ? decodeURIComponent(doLink) : ''; } catch (e) { codigoLink = ''; }
  const instalado = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const area = h('textarea', { class: 'entrada codigo', rows: '4', placeholder: 'Cole aqui o código (começa com CG1.)', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Código de convite' }, codigoLink);
  const erroEl = h('p', { class: 'erro-form', role: 'alert' });
  const botao = h('button', { class: 'btn btn-primario btn-bloco', type: 'button' }, 'Entrar');
  botao.addEventListener('click', async () => {
    erroEl.textContent = '';
    if (!decodificarCodigo(area.value)) { erroEl.textContent = 'Código inválido. Copie o código inteiro do e-mail (começa com CG1.).'; return; }
    botao.disabled = true; botao.textContent = 'Conectando…';
    try {
      await conectar(area.value, descreverAparelho());
      history.replaceState(null, '', location.pathname + location.search + '#/inicio');
      avisar('Aparelho conectado.');
    } catch (e) {
      erroEl.textContent = e.message || 'Não foi possível conectar.';
    } finally { botao.disabled = false; botao.textContent = 'Entrar'; }
  });
  return h('main', { class: 'tela tela-entrada' },
    h('div', { class: 'entrada-marca' }, h('img', { src: 'icones/icone-192.png', alt: '', width: '72', height: '72' }), h('h1', null, 'Controle de gastos')),
    estado.motivoDesconexao && MOTIVOS[estado.motivoDesconexao] ? h('p', { class: 'nota alerta' }, MOTIVOS[estado.motivoDesconexao]) : null,
    !instalado && codigoLink ? h('section', { class: 'cartao' },
      h('h3', { class: 'cartao-titulo' }, '1. Instale o app primeiro'),
      ios ? h('p', null, 'No Safari, toque em Compartilhar (quadrado com seta) → "Adicionar à Tela de Início". Depois abra o app pelo ícone novo.')
        : h('p', null, 'No menu do navegador, toque em "Instalar app" ou "Adicionar à tela inicial". Depois abra pelo ícone.'),
      h('p', null, '2. No app instalado, cole o código. Copie agora:'),
      h('button', { class: 'btn btn-secundario', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(codigoLink); avisar('Código copiado.'); } catch (e) { area.select(); } } }, 'Copiar código'),
      h('p', { class: 'texto-suave pequeno' }, 'Se preferir usar pelo navegador mesmo, é só tocar em Entrar abaixo.')) : null,
    h('section', { class: 'cartao' },
      h('h3', { class: 'cartao-titulo' }, 'Tenho um código de convite'),
      h('p', { class: 'texto-suave' }, 'O mestre da conta da casa envia o código por e-mail. Ele vale uma vez e por 7 dias.'),
      area,
      h('button', { class: 'btn btn-secundario', type: 'button', onclick: async () => {
        try { area.value = (await navigator.clipboard.readText()).trim(); } catch (e) { avisar('Não consegui colar automaticamente. Toque e segure no campo → Colar.', 'erro'); }
      } }, 'Colar'),
      erroEl, botao),
    h('section', { class: 'cartao' },
      h('h3', { class: 'cartao-titulo' }, 'Vou criar a conta da casa'),
      h('p', { class: 'texto-suave' }, 'A conta é criada no computador, na sua conta Google: uma planilha com o "porteiro" do app. Siga o guia de instalação (README do projeto) e depois use "Conectar meu celular" no menu da planilha.')),
    h('p', { class: 'nota centro' }, 'Seus dados ficam no Google Drive do mestre da conta. Este app não tem servidor próprio.'));
}
