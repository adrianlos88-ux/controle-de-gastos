/* Armazenamento no aparelho (IndexedDB): dados para uso offline, fila de envio e arquivos pendentes. */
import { CONFIG } from './config.js';

const VERSAO = 3; // 2: tabela holerites · 3: melhorias (08/12/2026)
export const TABELAS = ['lancamentos', 'itens', 'estabelecimentos', 'regras', 'metas', 'compras', 'ajustes', 'documentos', 'holerites', 'melhorias'];
const STORES = {
  meta: { keyPath: 'k' },
  outbox: { keyPath: 'n', autoIncrement: true },
  arquivos: { keyPath: 'id' },
  avisos: { keyPath: 'id' },
  rascunhos: { keyPath: 'id' }
};
TABELAS.forEach((t) => { STORES[t] = { keyPath: 'id' }; });

let conexao = null;

export function abrir() {
  if (conexao) return conexao;
  conexao = new Promise((ok, falha) => {
    const req = indexedDB.open(CONFIG.DB_NOME, VERSAO);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const nome of Object.keys(STORES)) if (!db.objectStoreNames.contains(nome)) db.createObjectStore(nome, STORES[nome]);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); conexao = null; };
      ok(db);
    };
    req.onerror = () => falha(req.error);
    req.onblocked = () => falha(new Error('Banco local bloqueado por outra aba do app.'));
  });
  return conexao;
}

async function transacao(stores, modo, fn) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const tx = db.transaction(stores, modo);
    let resultado;
    tx.oncomplete = () => ok(resultado);
    tx.onerror = () => falha(tx.error);
    tx.onabort = () => falha(tx.error || new Error('transação abortada'));
    resultado = fn(tx);
  });
}

function pedido(req) { return new Promise((ok, falha) => { req.onsuccess = () => ok(req.result); req.onerror = () => falha(req.error); }); }

export async function tudo(store) {
  const db = await abrir();
  return pedido(db.transaction(store, 'readonly').objectStore(store).getAll());
}
export async function obter(store, chave) {
  const db = await abrir();
  return pedido(db.transaction(store, 'readonly').objectStore(store).get(chave));
}
/** Grava um ou vários registros. Para 'outbox', devolve as chaves geradas. */
export async function gravar(store, registros) {
  const lista = Array.isArray(registros) ? registros : [registros];
  const chaves = [];
  await transacao([store], 'readwrite', (tx) => {
    const os = tx.objectStore(store);
    lista.forEach((r, i) => { const q = os.put(r); q.onsuccess = () => { chaves[i] = q.result; }; });
  });
  return chaves;
}
export async function apagar(store, chaves) {
  const lista = Array.isArray(chaves) ? chaves : [chaves];
  if (!lista.length) return;
  await transacao([store], 'readwrite', (tx) => { const os = tx.objectStore(store); lista.forEach((k) => os.delete(k)); });
}
export async function limpar(store) {
  await transacao([store], 'readwrite', (tx) => { tx.objectStore(store).clear(); });
}
/** Aplica várias mudanças em uma única transação (tudo ou nada). mudancas: [{store, put:[...], del:[...], limpar:bool}] */
export async function lote(mudancas) {
  const stores = [...new Set(mudancas.map((m) => m.store))];
  if (!stores.length) return;
  await transacao(stores, 'readwrite', (tx) => {
    mudancas.forEach((m) => {
      const os = tx.objectStore(m.store);
      if (m.limpar) os.clear();
      (m.del || []).forEach((k) => os.delete(k));
      (m.put || []).forEach((r) => os.put(r));
    });
  });
}
export async function meta(k) { const r = await obter('meta', k); return r ? r.v : undefined; }
export async function definirMeta(k, v) { await gravar('meta', { k, v }); }

/** Apaga TUDO deste aparelho (desconectar / acesso removido). */
export async function apagarTudo() {
  await transacao(Object.keys(STORES), 'readwrite', (tx) => { Object.keys(STORES).forEach((s) => tx.objectStore(s).clear()); });
}
