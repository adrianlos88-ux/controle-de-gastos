/* Componentes de interface reutilizáveis (folha deslizante, confirmação, avisos, campos, barras). */
import { h, limpar, v } from './util.js';

const camada = () => document.getElementById('camada');

/** Folha (bottom sheet) por cima da tela. conteudo(corpo, fechar) monta o conteúdo. */
export function abrirFolha(titulo, conteudo, opcoes) {
  opcoes = opcoes || {};
  const fundo = h('div', { class: 'folha-fundo', role: 'presentation' });
  const corpo = h('div', { class: 'folha-corpo' });
  const fechar = () => {
    if (!fundo.isConnected) return;
    fundo.remove();
    document.body.classList.toggle('com-folha', !!camada().querySelector('.folha-fundo'));
    if (opcoes.aoFechar) opcoes.aoFechar();
  };
  const folha = h('div', { class: 'folha' + (opcoes.cheia ? ' cheia' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo },
    h('div', { class: 'folha-topo' },
      h('h2', { class: 'folha-titulo' }, titulo),
      h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': 'Fechar', onclick: fechar }, '✕')),
    corpo);
  fundo.appendChild(folha);
  fundo.addEventListener('click', (e) => { if (e.target === fundo && !opcoes.fixa) fechar(); });
  camada().appendChild(fundo);
  document.body.classList.add('com-folha');
  conteudo(corpo, fechar);
  const primeiro = folha.querySelector('input:not([type=hidden]),select,textarea,button.btn-primario');
  if (primeiro && opcoes.foco !== false && primeiro.tagName !== 'BUTTON') setTimeout(() => primeiro.focus({ preventScroll: true }), 50);
  return { fechar, corpo };
}

export function confirmar(mensagem, opcoes) {
  opcoes = opcoes || {};
  return new Promise((ok) => {
    let respondeu = false;
    abrirFolha(opcoes.titulo || 'Confirmar', (corpo, fechar) => {
      corpo.appendChild(h('p', { class: 'texto' }, mensagem));
      corpo.appendChild(h('div', { class: 'acoes' },
        h('button', { class: 'btn btn-secundario', type: 'button', onclick: () => { respondeu = true; fechar(); ok(false); } }, opcoes.cancelar || 'Cancelar'),
        h('button', { class: 'btn ' + (opcoes.perigo ? 'btn-perigo' : 'btn-primario'), type: 'button', onclick: () => { respondeu = true; fechar(); ok(true); } }, opcoes.ok || 'Confirmar')));
    }, { aoFechar: () => { if (!respondeu) ok(false); } });
  });
}

let tempoAviso = null;
export function avisar(mensagem, tipo) {
  const el = document.getElementById('aviso');
  limpar(el).appendChild(h('div', { class: 'aviso-caixa ' + (tipo || '') , role: 'status' }, mensagem));
  el.classList.add('visivel');
  clearTimeout(tempoAviso);
  tempoAviso = setTimeout(() => el.classList.remove('visivel'), tipo === 'erro' ? 6000 : 3000);
}

export function campo(rotulo, controle, ajuda) {
  const id = controle.id || ('c' + Math.random().toString(36).slice(2, 9));
  controle.id = id;
  return h('div', { class: 'campo' }, h('label', { for: id }, rotulo), controle, ajuda ? h('div', { class: 'ajuda' }, ajuda) : null);
}

export function seletor(opcoes, valor, aoMudar, attrs) {
  const s = h('select', Object.assign({ class: 'entrada' }, attrs || {}));
  opcoes.forEach((o) => {
    const ov = typeof o === 'object' ? o : { valor: o, rotulo: o };
    s.appendChild(h('option', { value: ov.valor, selected: ov.valor === valor }, ov.rotulo));
  });
  if (aoMudar) s.addEventListener('change', () => aoMudar(s.value));
  return s;
}

export function entrada(attrs) { return h('input', Object.assign({ class: 'entrada' }, attrs)); }

export function interruptor(rotulo, ligado, aoMudar, attrs) {
  const cb = h('input', Object.assign({ type: 'checkbox', checked: !!ligado, role: 'switch' }, attrs || {}));
  cb.addEventListener('change', () => aoMudar(cb.checked, cb));
  return h('label', { class: 'interruptor' }, cb, h('span', { class: 'trilho', 'aria-hidden': 'true' }), h('span', { class: 'rotulo' }, rotulo));
}

/** Barra de progresso com marcador do mês passado (tracejado) e da meta (vermelho). */
export function barra(valor, opcoes) {
  opcoes = opcoes || {};
  const max = Math.max(valor, opcoes.previsto || 0, opcoes.anterior || 0, opcoes.meta || 0, 1) * 1.08;
  const p = (x) => Math.max(0, Math.min(100, (x / max) * 100)) + '%';
  const b = h('div', { class: 'barra' + (opcoes.meta && (opcoes.previsto || valor) > opcoes.meta ? ' estourou' : '') });
  if (opcoes.previsto && opcoes.previsto > valor) b.appendChild(h('div', { class: 'barra-previsto', style: { width: p(opcoes.previsto) } }));
  b.appendChild(h('div', { class: 'barra-valor', style: { width: p(valor), background: opcoes.cor || '' } }));
  if (opcoes.anterior) b.appendChild(h('div', { class: 'marca-anterior', style: { left: p(opcoes.anterior) }, title: 'mês passado' }));
  if (opcoes.meta) b.appendChild(h('div', { class: 'marca-meta', style: { left: p(opcoes.meta) }, title: 'meta' }));
  if (opcoes.aoTocar && opcoes.previsto && opcoes.previsto > valor) { // a parte prevista abre o que ainda deve entrar
    b.classList.add('barra-tocavel');
    b.setAttribute('role', 'button'); b.setAttribute('tabindex', '0'); b.setAttribute('aria-label', 'Ver o que ainda deve entrar');
    const abrir = (e) => { e.preventDefault(); e.stopPropagation(); opcoes.aoTocar(); };
    b.addEventListener('click', abrir);
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') abrir(e); });
  }
  return b;
}

export function vazio(texto, acao) {
  return h('div', { class: 'vazio' }, h('p', null, texto), acao || null);
}

export function cartao(titulo, ...filhos) {
  return h('section', { class: 'cartao' }, titulo ? h('h3', { class: 'cartao-titulo' }, titulo) : null, ...filhos);
}

export function linhaValor(rotulo, valor, extra) {
  return h('div', { class: 'linha-valor' }, h('span', null, rotulo), extra || null, v(valor));
}

/** Botão que mostra "Aguarde…" enquanto a ação assíncrona roda, e avisa erro. */
export function botaoAcao(texto, acao, classe) {
  const b = h('button', { class: 'btn ' + (classe || 'btn-primario'), type: 'button' }, texto);
  b.addEventListener('click', async () => {
    if (b.disabled) return;
    b.disabled = true; const original = b.textContent; b.textContent = 'Aguarde…';
    try { await acao(b); } catch (e) { avisar((e && e.message) || 'Não foi possível.', 'erro'); }
    finally { if (b.isConnected) { b.disabled = false; b.textContent = original; } }
  });
  return b;
}

/** Abre a câmera (camera: true) ou o seletor de arquivos. O input fica invisível mas não "display:none" (alguns Android
 * ignoram o clique em input oculto). Se a câmera não abrir em 3 s (permissão de câmera negada ao navegador, comum no
 * Android), avisa o que liberar e sugere a galeria — antes o toque simplesmente não fazia nada (relato de 11/12/2026). */
export function escolherArquivos(opcoes) {
  opcoes = opcoes || {};
  return new Promise((ok) => {
    const inp = h('input', { type: 'file', accept: opcoes.accept || 'image/*', multiple: !!opcoes.multiple,
      capture: opcoes.camera ? 'environment' : null, class: 'arquivo-invisivel', tabindex: '-1', 'aria-hidden': 'true' });
    let abriu = false, fim = false;
    const marcar = () => { abriu = true; };
    const terminar = (lista) => {
      if (fim) return;
      fim = true;
      window.removeEventListener('blur', marcar);
      document.removeEventListener('visibilitychange', marcar);
      inp.remove();
      ok(lista);
    };
    window.addEventListener('blur', marcar);
    document.addEventListener('visibilitychange', marcar);
    inp.addEventListener('change', () => terminar(Array.from(inp.files || [])));
    inp.addEventListener('cancel', () => terminar([]));
    document.body.appendChild(inp);
    inp.click();
    if (opcoes.camera) {
      setTimeout(() => {
        if (abriu || fim) return;
        avisar(/Android/i.test(navigator.userAgent)
          ? 'A câmera não abriu. Libere a câmera para o navegador: Configurações do Android → Apps → Chrome → Permissões → Câmera → Permitir. Ou use "Escolher da galeria".'
          : 'A câmera não abriu. Verifique a permissão de câmera do navegador ou use "Escolher da galeria".', 'erro');
      }, 3000);
    }
  });
}
