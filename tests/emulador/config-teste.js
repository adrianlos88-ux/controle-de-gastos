/* Substitui web/js/config.js nos testes (via import map): banco separado por "aparelho" e sem service worker. */
const p = new URLSearchParams(location.search);
export const CONFIG = {
  DB_NOME: 'cg-teste-' + (p.get('aparelho') || 'a').replace(/[^a-z0-9-]/gi, ''),
  SERVICE_WORKER: false,
  VERSAO_APP: 'teste',
  TRANSPORTE: 'emulador'
};
