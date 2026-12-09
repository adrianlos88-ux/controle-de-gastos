/* Bloqueio opcional por PIN (DEVERIA, seção 14). O PIN é guardado só como hash PBKDF2 com sal aleatório. */
import { h, adicionar } from '../util.js';
import * as db from '../db.js';
import { abrirFolha, campo, entrada, avisar } from '../ui.js';

let pinSalvo = null;

async function derivar(pin, salB64) {
  const sal = Uint8Array.from(atob(salB64), (c) => c.charCodeAt(0));
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: sal, iterations: 210000, hash: 'SHA-256' }, chave, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

export function temPin() { return !!pinSalvo; }

export async function verificarBloqueio() {
  try { pinSalvo = await db.meta('pin'); } catch (e) { pinSalvo = null; }
  if (!pinSalvo) return;
  await new Promise((ok) => {
    const tela = h('div', { class: 'bloqueio', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'App bloqueado' });
    const inp = entrada({ type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '12', 'aria-label': 'PIN' });
    const msg = h('p', { class: 'erro-form', role: 'alert' });
    let tentativas = 0;
    const tentar = async () => {
      if (Date.now() < (Number(sessionStorage.getItem('pinEspera')) || 0)) { msg.textContent = 'Aguarde alguns segundos.'; return; }
      const hsh = await derivar(inp.value, pinSalvo.sal);
      if (hsh === pinSalvo.hash) { tela.remove(); ok(); return; }
      tentativas++; inp.value = '';
      msg.textContent = 'PIN incorreto.';
      if (tentativas >= 5) { try { sessionStorage.setItem('pinEspera', String(Date.now() + 30000)); } catch (e) { /* ok */ } tentativas = 0; }
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') tentar(); });
    adicionar(tela, h('h1', null, 'Controle de gastos'), h('p', null, 'Digite o PIN para abrir'), inp, msg,
      h('button', { class: 'btn btn-primario', type: 'button', onclick: tentar }, 'Abrir'),
      h('p', { class: 'nota' }, 'Esqueceu? Peça ao mestre para desconectar este aparelho e gerar um novo código.'));
    document.body.appendChild(tela);
    setTimeout(() => inp.focus(), 50);
  });
}

export function definirPin() {
  return new Promise((ok) => {
    abrirFolha('Bloquear com PIN', (corpo, fechar) => {
      const a = entrada({ type: 'password', inputmode: 'numeric', maxlength: '12', autocomplete: 'new-password' });
      const b = entrada({ type: 'password', inputmode: 'numeric', maxlength: '12', autocomplete: 'new-password' });
      const msg = h('p', { class: 'erro-form', role: 'alert' });
      adicionar(corpo, campo('PIN (4 a 12 dígitos)', a), campo('Repita o PIN', b), msg,
        h('button', { class: 'btn btn-primario', type: 'button', onclick: async () => {
          if (!/^\d{4,12}$/.test(a.value)) { msg.textContent = 'Use de 4 a 12 dígitos.'; return; }
          if (a.value !== b.value) { msg.textContent = 'Os PINs não conferem.'; return; }
          const sal = crypto.getRandomValues(new Uint8Array(16));
          const salB64 = btoa(String.fromCharCode(...sal));
          pinSalvo = { sal: salB64, hash: await derivar(a.value, salB64) };
          await db.definirMeta('pin', pinSalvo);
          fechar(); avisar('PIN ativado.'); ok(true);
        } }, 'Ativar'));
    }, { aoFechar: () => ok(false) });
  });
}

export async function removerPin() { pinSalvo = null; await db.apagar('meta', 'pin'); }
