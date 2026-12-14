/* Bloqueio opcional do app (DEVERIA, seção 14): por PIN (guardado só como hash PBKDF2 com sal aleatório) e/ou por
 * Face ID / digital (melhoria de 14/12/2026). A biometria usa o WebAuthn do próprio aparelho (autenticador da
 * plataforma, com verificação do usuário): o app só guarda o id da credencial; o rosto/digital nunca sai do aparelho.
 * Como o PIN, é uma trava local contra quem pega o celular desbloqueado — não substitui desconectar o aparelho. */
import { h, adicionar } from '../util.js';
import * as db from '../db.js';
import { abrirFolha, campo, entrada, avisar } from '../ui.js';

let pinSalvo = null;
let bioSalva = null;
let bloqueado = false;
let escondidoEm = 0;
const RETRAVAR_MS = 5 * 60 * 1000; // voltar ao app depois de 5 min em segundo plano pede de novo

async function derivar(pin, salB64) {
  const sal = Uint8Array.from(atob(salB64), (c) => c.charCodeAt(0));
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: sal, iterations: 210000, hash: 'SHA-256' }, chave, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}

const paraB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function nomeBiometria() { return /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent) ? 'Face ID' : 'digital ou rosto'; }
export function temPin() { return !!pinSalvo; }
export function temBiometria() { return !!bioSalva; }

export async function biometriaDisponivel() {
  try {
    return !!(window.PublicKeyCredential && window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch (e) { return false; }
}

/** Pede o Face ID/digital. true só se a credencial certa respondeu COM verificação do usuário (bit UV). */
async function conferirBiometria() {
  const cred = await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), timeout: 60000, userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: deB64(bioSalva.id), transports: ['internal'] }] } });
  if (!cred || paraB64(cred.rawId) !== bioSalva.id) return false;
  const dadosAut = new Uint8Array(cred.response.authenticatorData);
  return !!(dadosAut[32] & 0x04); // flags: UV = usuário verificado (rosto, digital ou senha do aparelho)
}

export async function verificarBloqueio() {
  try { pinSalvo = await db.meta('pin'); } catch (e) { pinSalvo = null; }
  try { bioSalva = await db.meta('biometria'); } catch (e) { bioSalva = null; }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { escondidoEm = Date.now(); return; }
    if ((pinSalvo || bioSalva) && !bloqueado && escondidoEm && Date.now() - escondidoEm > RETRAVAR_MS) mostrarBloqueio();
  });
  if (pinSalvo || bioSalva) await mostrarBloqueio();
}

function mostrarBloqueio() {
  bloqueado = true;
  return new Promise((ok) => {
    const tela = h('div', { class: 'bloqueio', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'App bloqueado' });
    const msg = h('p', { class: 'erro-form', role: 'alert' });
    const liberar = () => { bloqueado = false; tela.remove(); ok(); };
    let inp = null;
    let tentativas = 0;
    const tentarPin = async () => {
      if (Date.now() < (Number(sessionStorage.getItem('pinEspera')) || 0)) { msg.textContent = 'Aguarde alguns segundos.'; return; }
      const hsh = await derivar(inp.value, pinSalvo.sal);
      if (hsh === pinSalvo.hash) { liberar(); return; }
      tentativas++; inp.value = '';
      msg.textContent = 'PIN incorreto.';
      if (tentativas >= 5) { try { sessionStorage.setItem('pinEspera', String(Date.now() + 30000)); } catch (e) { /* ok */ } tentativas = 0; }
    };
    let pedindo = false;
    const tentarBio = async () => {
      if (pedindo) return;
      pedindo = true; msg.textContent = '';
      try {
        if (await conferirBiometria()) { liberar(); return; }
        msg.textContent = 'Não reconheceu. Tente de novo' + (pinSalvo ? ' ou use o PIN.' : '.');
      } catch (e) {
        msg.textContent = e && e.name === 'NotAllowedError' ? 'Toque no botão para usar o ' + nomeBiometria() + (pinSalvo ? ' ou digite o PIN.' : '.') : 'O ' + nomeBiometria() + ' não respondeu' + (pinSalvo ? '; use o PIN.' : '.');
      } finally { pedindo = false; }
    };
    adicionar(tela, h('h1', null, 'Controle de gastos'));
    if (bioSalva) {
      adicionar(tela, h('button', { class: 'btn btn-primario', type: 'button', onclick: tentarBio }, 'Desbloquear com ' + nomeBiometria()));
    }
    if (pinSalvo) {
      inp = entrada({ type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: '12', 'aria-label': 'PIN' });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') tentarPin(); });
      adicionar(tela, h('p', null, bioSalva ? 'ou digite o PIN' : 'Digite o PIN para abrir'), inp,
        h('button', { class: 'btn ' + (bioSalva ? 'btn-secundario' : 'btn-primario'), type: 'button', onclick: tentarPin }, 'Abrir com PIN'));
    }
    adicionar(tela, msg, h('p', { class: 'nota' }, 'Não consegue entrar? Peça ao mestre para desconectar este aparelho e gerar um novo código.'));
    document.body.appendChild(tela);
    if (bioSalva) setTimeout(tentarBio, 150); // já pede ao abrir; se o navegador exigir um toque, fica o botão
    else setTimeout(() => inp && inp.focus(), 50);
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

/** Cria a credencial do aparelho (pede o Face ID/digital uma vez) e confere na hora antes de ligar o bloqueio. */
export async function ativarBiometria() {
  if (!(await biometriaDisponivel())) throw new Error('Este aparelho/navegador não oferece ' + nomeBiometria() + ' para apps da web.');
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'Controle de gastos' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Controle de gastos', displayName: 'Controle de gastos (bloqueio do app)' },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000, attestation: 'none' } });
  } catch (e) {
    throw new Error(e && e.name === 'NotAllowedError' ? 'Cancelado.' : 'Não foi possível ativar o ' + nomeBiometria() + ' (' + ((e && e.message) || e) + ').');
  }
  if (!cred) throw new Error('Não foi possível ativar o ' + nomeBiometria() + '.');
  // confere o bit UV da criação (sem pedir o rosto de novo: o Safari só aceita um pedido por toque)
  const dadosAut = cred.response && typeof cred.response.getAuthenticatorData === 'function' ? new Uint8Array(cred.response.getAuthenticatorData()) : null;
  if (dadosAut && !(dadosAut[32] & 0x04)) throw new Error('O ' + nomeBiometria() + ' não confirmou. Nada foi ativado.');
  bioSalva = { id: paraB64(cred.rawId), criadoEm: new Date().toISOString() };
  await db.definirMeta('biometria', bioSalva);
}

export async function removerBiometria() { bioSalva = null; await db.apagar('meta', 'biometria'); }
