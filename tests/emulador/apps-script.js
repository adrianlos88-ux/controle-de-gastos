/* Emulador do Google Apps Script para testes locais (NÃO vai para produção).
 * Imita o comportamento relevante do Google Planilhas/Drive/Apps Script, inclusive armadilhas reais:
 *  - texto começando com "=" vira FÓRMULA (detecta injeção) — a célula passa a valer "#FORMULA!";
 *  - texto em coluna sem formato "@" pode ser convertido em número/data (como o Planilhas faz);
 *  - apóstrofo inicial marca texto literal e não faz parte do valor;
 *  - intervalos fora dos limites da aba geram erro.
 * Cada execução do porteiro roda em um contexto novo (como no Google). */
(function (global) {
  'use strict';

  // ───────── SHA-256 puro (computeDigest precisa ser síncrono) ─────────
  function sha256(bytes) {
    const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const l = bytes.length, nb = ((l + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(nb); m.set(bytes); m[l] = 0x80;
    const bits = l * 8; const dv = new DataView(m.buffer);
    dv.setUint32(nb - 4, bits >>> 0); dv.setUint32(nb - 8, Math.floor(bits / 4294967296));
    const W = new Uint32Array(64);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < nb; i += 64) {
      for (let t = 0; t < 16; t++) W[t] = dv.getUint32(i + t * 4);
      for (let t = 16; t < 64; t++) {
        const s0 = r(W[t - 15], 7) ^ r(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = r(W[t - 2], 17) ^ r(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = r(e, 6) ^ r(e, 11) ^ r(e, 25), ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
        const S0 = r(a, 2) ^ r(a, 13) ^ r(a, 22), maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32); const dvo = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) dvo.setUint32(i * 4, H[i]);
    return out;
  }

  const paraAssinado = (u8) => Array.from(u8, (b) => (b > 127 ? b - 256 : b));
  const paraU8 = (arr) => Uint8Array.from(arr, (b) => (b + 256) % 256);
  const utf8 = (s) => new TextEncoder().encode(String(s));
  function b64(u8) { let s = ''; u8.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); }
  function deB64(s) { const bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); }

  // ───────── Estado da "nuvem" (serializável) ─────────
  function novoEstado(opcoes) {
    opcoes = opcoes || {};
    return {
      dono: opcoes.dono || 'mestre@exemplo.com',
      urlPorteiro: opcoes.urlPorteiro || 'https://script.google.com/macros/s/AKfycbTESTEemuladoPorteiro123/exec',
      planilhas: {}, planilhaAtiva: null,
      drive: { pastas: {}, arquivos: {} },
      props: {}, cache: {}, emails: [], gatilhos: [], fetch: [], chamadasFetch: [],
      hojeFixo: opcoes.hojeFixo || null, contadorId: 0
    };
  }

  const reviverData = (k, v) => (v && typeof v === 'object' && v.__d ? new Date(v.__d) : v);
  function serializar(estado) {
    return JSON.stringify(estado, function (k, v) {
      const orig = this[k];
      return orig instanceof Date ? { __d: orig.toISOString() } : v;
    });
  }
  function desserializar(s) { return JSON.parse(s, reviverData); }

  function erroApps(msg) { const e = new Error(msg); e.name = 'Exception'; return e; }

  // ───────── Planilha ─────────
  function criarPlanilha(estado, nome) {
    const id = ('1SS' + (++estado.contadorId) + crypto.randomUUID().replace(/-/g, '') + 'abcdefghij').slice(0, 44);
    estado.planilhas[id] = { id, nome: nome || 'Planilha sem título', tz: 'America/Sao_Paulo', abas: [] };
    estado.drive.arquivos[id] = { id, nome: nome || 'Planilha sem título', pasta: 'raiz', mime: 'application/vnd.google-apps.spreadsheet', criado: new Date().toISOString(), lixeira: false };
    return id;
  }

  function converterTexto(s, formato) {
    if (formato === '@') return s;
    if (/^-?\d+([.,]\d+)?$/.test(s)) return Number(s.replace(',', '.'));
    const m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (m) return new Date(Number(m[3] || 2026), Number(m[2]) - 1, Number(m[1]), 0, 0, 0);
    return s;
  }

  function api(estado) {
    function Range(aba, r, c, nr, nc) {
      if (r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > aba.maxLinhas || c + nc - 1 > aba.maxColunas) {
        throw erroApps('Os limites do intervalo estão fora dos limites da página (' + aba.nome + ' ' + r + ',' + c + ',' + nr + ',' + nc + ').');
      }
      this.aba = aba; this.r = r; this.c = c; this.nr = nr; this.nc = nc;
    }
    Range.prototype.getValues = function () {
      const out = [];
      for (let i = 0; i < this.nr; i++) {
        const linha = [];
        const src = this.aba.valores[this.r - 1 + i] || [];
        for (let j = 0; j < this.nc; j++) {
          let v = src[this.c - 1 + j];
          if (v === undefined || v === null) v = '';
          if (v && typeof v === 'object' && v.__f) v = '#FORMULA!';
          else if (v instanceof Date) v = new Date(v.getTime());
          linha.push(v);
        }
        out.push(linha);
      }
      return out;
    };
    Range.prototype.getValue = function () { return this.getValues()[0][0]; };
    Range.prototype.setValues = function (vals) {
      if (!Array.isArray(vals) || vals.length !== this.nr) throw erroApps('O número de linhas não corresponde ao intervalo.');
      for (let i = 0; i < this.nr; i++) {
        if (!Array.isArray(vals[i]) || vals[i].length !== this.nc) throw erroApps('O número de colunas não corresponde ao intervalo.');
        const li = this.r - 1 + i;
        while (this.aba.valores.length <= li) this.aba.valores.push([]);
        for (let j = 0; j < this.nc; j++) {
          const cj = this.c - 1 + j;
          let v = vals[i][j];
          if (typeof v === 'string') {
            if (v.charAt(0) === "'") v = v.slice(1);
            else if (v.charAt(0) === '=') v = { __f: v };
            else v = converterTexto(v, this.aba.formatos[cj]);
          } else if (v instanceof Date) v = new Date(v.getTime());
          else if (typeof v === 'boolean' || typeof v === 'number' || v === null || v === undefined) { /* ok */ }
          else throw erroApps('Tipo de valor não suportado na célula: ' + typeof v);
          this.aba.valores[li][cj] = v === undefined ? '' : v;
        }
      }
      return this;
    };
    Range.prototype.setValue = function (v) { return this.setValues([[v]]); };
    Range.prototype.setNumberFormat = function (f) { for (let j = 0; j < this.nc; j++) this.aba.formatos[this.c - 1 + j] = f; return this; };
    Range.prototype.setFontWeight = function () { return this; };
    Range.prototype.setDataValidation = function () { this.aba.validacoes = (this.aba.validacoes || 0) + 1; return this; };

    function Aba(dados) { this.d = dados; }
    Aba.prototype.getName = function () { return this.d.nome; };
    Aba.prototype.getRange = function (r, c, nr, nc) {
      if (typeof r === 'string') throw erroApps('Notação A1 não emulada');
      return new Range(this.d, r, c, nr || 1, nc || 1);
    };
    Aba.prototype.getLastRow = function () {
      for (let i = this.d.valores.length - 1; i >= 0; i--) {
        const l = this.d.valores[i] || [];
        if (l.some((v) => v !== '' && v !== null && v !== undefined)) return i + 1;
      }
      return 0;
    };
    Aba.prototype.getLastColumn = function () {
      let m = 0;
      this.d.valores.forEach((l) => { (l || []).forEach((v, j) => { if (v !== '' && v !== null && v !== undefined) m = Math.max(m, j + 1); }); });
      return m;
    };
    Aba.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); };
    Aba.prototype.getMaxRows = function () { return this.d.maxLinhas; };
    Aba.prototype.getMaxColumns = function () { return this.d.maxColunas; };
    Aba.prototype.insertRowsAfter = function (pos, n) { this.d.maxLinhas += n; this.d.valores.splice(pos, 0, ...Array.from({ length: n }, () => [])); return this; };
    Aba.prototype.insertColumnsAfter = function (pos, n) { this.d.maxColunas += n; this.d.valores.forEach((l) => l.splice(pos, 0, ...Array(n).fill(''))); return this; };
    Aba.prototype.deleteRow = function (r) { this.deleteRows(r, 1); };
    Aba.prototype.deleteRows = function (r, n) {
      if (r < 1 || r + n - 1 > this.d.maxLinhas) throw erroApps('Linha fora dos limites');
      this.d.valores.splice(r - 1, n); this.d.maxLinhas -= n;
    };
    Aba.prototype.appendRow = function (arr) {
      const r = this.getLastRow() + 1;
      if (r > this.d.maxLinhas) this.insertRowsAfter(this.d.maxLinhas, 1);
      if (arr.length > this.d.maxColunas) this.d.maxColunas = arr.length;
      this.getRange(r, 1, 1, arr.length).setValues([arr]);
      return this;
    };
    Aba.prototype.hideSheet = function () { this.d.oculta = true; return this; };
    Aba.prototype.setFrozenRows = function () { return this; };
    Aba.prototype.protect = function () { this.d.protegida = true; return { setWarningOnly: () => this }; };
    Aba.prototype.getProtections = function () { return this.d.protegida ? [{}] : []; };

    function Planilha(id) { this.d = estado.planilhas[id]; if (!this.d) throw erroApps('Planilha não encontrada'); }
    Planilha.prototype.getId = function () { return this.d.id; };
    Planilha.prototype.getName = function () { return this.d.nome; };
    Planilha.prototype.rename = function (n) { this.d.nome = n; estado.drive.arquivos[this.d.id].nome = n; };
    Planilha.prototype.getUrl = function () { return 'https://docs.google.com/spreadsheets/d/' + this.d.id + '/edit'; };
    Planilha.prototype.getSpreadsheetTimeZone = function () { return this.d.tz; };
    Planilha.prototype.setSpreadsheetTimeZone = function (tz) { this.d.tz = tz; };
    Planilha.prototype.getSheetByName = function (n) { const a = this.d.abas.find((x) => x.nome === n); return a ? new Aba(a) : null; };
    Planilha.prototype.getSheets = function () { return this.d.abas.map((a) => new Aba(a)); };
    Planilha.prototype.insertSheet = function (n) {
      if (this.d.abas.some((x) => x.nome === n)) throw erroApps('Já existe uma página com o nome "' + n + '"');
      const a = { nome: n, valores: [], formatos: {}, maxLinhas: 1000, maxColunas: 26 };
      this.d.abas.push(a); return new Aba(a);
    };

    // ───────── Drive ─────────
    function Blob(bytesU8, mime, nome) { this.bytes = bytesU8; this.mime = mime || 'application/octet-stream'; this.nome = nome || ''; }
    Blob.prototype.getBytes = function () { return paraAssinado(this.bytes); };
    Blob.prototype.getContentType = function () { return this.mime; };
    Blob.prototype.getName = function () { return this.nome; };
    Blob.prototype.setName = function (n) { this.nome = n; return this; };
    Blob.prototype.getDataAsString = function () { return new TextDecoder().decode(this.bytes); };

    function Arquivo(id) { this.d = estado.drive.arquivos[id]; if (!this.d) throw erroApps('Arquivo não encontrado: ' + id); }
    Arquivo.prototype.getId = function () { return this.d.id; };
    Arquivo.prototype.getName = function () { return this.d.nome; };
    Arquivo.prototype.setName = function (n) { this.d.nome = n; return this; };
    Arquivo.prototype.getMimeType = function () { return this.d.mime; };
    Arquivo.prototype.getBlob = function () { if (this.d.lixeira) throw erroApps('Arquivo na lixeira'); return new Blob(deB64(this.d.conteudo || ''), this.d.mime, this.d.nome); };
    Arquivo.prototype.setTrashed = function (t) { this.d.lixeira = !!t; return this; };
    Arquivo.prototype.isTrashed = function () { return !!this.d.lixeira; };
    Arquivo.prototype.moveTo = function (pasta) { this.d.pasta = pasta.getId(); return this; };
    Arquivo.prototype.getDateCreated = function () { return new Date(this.d.criado); };
    Arquivo.prototype.makeCopy = function (nome, pasta) {
      const id = 'F' + (++estado.contadorId);
      estado.drive.arquivos[id] = Object.assign({}, JSON.parse(JSON.stringify(this.d)), { id, nome, pasta: pasta ? pasta.getId() : this.d.pasta, criado: new Date().toISOString() });
      return new Arquivo(id);
    };
    function iterador(lista) { let i = 0; return { hasNext: () => i < lista.length, next: () => lista[i++] }; }
    function Pasta(id) { this.d = estado.drive.pastas[id]; if (!this.d) throw erroApps('Pasta não encontrada: ' + id); }
    Pasta.prototype.getId = function () { return this.d.id; };
    Pasta.prototype.getName = function () { return this.d.nome; };
    Pasta.prototype.createFolder = function (n) { return criarPasta(n, this.d.id); };
    Pasta.prototype.getFoldersByName = function (n) {
      return iterador(Object.values(estado.drive.pastas).filter((p) => p.pai === this.d.id && p.nome === n).map((p) => new Pasta(p.id)));
    };
    Pasta.prototype.createFile = function (blob) {
      const id = 'F' + (++estado.contadorId) + Math.random().toString(36).slice(2, 8);
      estado.drive.arquivos[id] = { id, nome: blob.getName(), pasta: this.d.id, mime: blob.getContentType(), conteudo: b64(blob.bytes), criado: new Date().toISOString(), lixeira: false };
      return new Arquivo(id);
    };
    Pasta.prototype.getFiles = function () {
      return iterador(Object.values(estado.drive.arquivos).filter((f) => f.pasta === this.d.id && !f.lixeira).map((f) => new Arquivo(f.id)));
    };
    function criarPasta(nome, pai) {
      const id = 'P' + (++estado.contadorId) + Math.random().toString(36).slice(2, 8);
      estado.drive.pastas[id] = { id, nome, pai: pai || 'raiz' };
      return new Pasta(id);
    }

    // ───────── Utilities ─────────
    function formatarData(d, tz, fmt) {
      const p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
        .formatToParts(d).forEach((x) => { p[x.type] = x.value; });
      return fmt.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
    }

    const Utilities = {
      DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (alg, valor) => { if (alg !== 'SHA_256') throw erroApps('algoritmo não emulado'); return paraAssinado(sha256(typeof valor === 'string' ? utf8(valor) : paraU8(valor))); },
      base64Encode: (bytes) => b64(typeof bytes === 'string' ? utf8(bytes) : paraU8(bytes)),
      base64EncodeWebSafe: (bytes) => b64(typeof bytes === 'string' ? utf8(bytes) : paraU8(bytes)).replace(/\+/g, '-').replace(/\//g, '_'),
      base64Decode: (s) => { if (!/^[A-Za-z0-9+/=\s]*$/.test(s)) throw erroApps('base64 inválido'); return paraAssinado(deB64(s)); },
      newBlob: (dados, mime, nome) => new Blob(typeof dados === 'string' ? utf8(dados) : paraU8(dados), mime, nome),
      formatDate: formatarData,
      sleep: () => {}
    };

    const SpreadsheetApp = {
      getActiveSpreadsheet: () => (estado.planilhaAtiva ? new Planilha(estado.planilhaAtiva) : null),
      openById: (id) => new Planilha(id),
      newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; },
      ProtectionType: { SHEET: 'SHEET', RANGE: 'RANGE' },
      getUi: () => estado._ui || {
        createMenu: () => { const m = { addItem: () => m, addSeparator: () => m, addToUi: () => {} }; return m; },
        alert: function () { (estado.alertas = estado.alertas || []).push(Array.from(arguments).slice(0, 2).join(' | ')); },
        prompt: () => ({ getSelectedButton: () => 'CANCEL', getResponseText: () => '' }),
        showModalDialog: (h, t) => { (estado.dialogos = estado.dialogos || []).push({ titulo: t, html: h.html }); },
        ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL' }, Button: { OK: 'OK', CANCEL: 'CANCEL' }
      }
    };

    const props = {
      getProperty: (k) => (Object.prototype.hasOwnProperty.call(estado.props, k) ? estado.props[k] : null),
      setProperty: (k, v) => { estado.props[k] = String(v); return props; },
      deleteProperty: (k) => { delete estado.props[k]; return props; }
    };
    const cache = {
      get: (k) => { const c = estado.cache[k]; if (!c || c.expira < Date.now()) return null; return c.v; },
      put: (k, v, ttl) => { estado.cache[k] = { v: String(v), expira: Date.now() + (ttl || 600) * 1000 }; },
      remove: (k) => { delete estado.cache[k]; }
    };

    const ambiente = {
      SpreadsheetApp, Utilities,
      DriveApp: {
        createFolder: (n) => criarPasta(n, 'raiz'),
        getFolderById: (id) => new Pasta(id),
        getFileById: (id) => new Arquivo(id),
        getRootFolder: () => ({ getId: () => 'raiz' })
      },
      PropertiesService: { getScriptProperties: () => props },
      CacheService: { getScriptCache: () => cache },
      LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
      MailApp: {
        sendEmail: (o) => { estado.emails.push({ to: o.to, subject: o.subject, body: o.body, htmlBody: o.htmlBody }); },
        getRemainingDailyQuota: () => 100 - estado.emails.length
      },
      UrlFetchApp: {
        fetch: (url, params) => {
          estado.chamadasFetch.push({ url, params: params ? { followRedirects: params.followRedirects } : null });
          const fx = estado.fetch.find((f) => f.url === url) || estado.fetch.find((f) => f.prefixo && url.indexOf(f.prefixo) === 0);
          const r = fx || { codigo: 404, corpo: 'não encontrado', cabecalhos: {} };
          return {
            getResponseCode: () => r.codigo, getContentText: () => r.corpo, getHeaders: () => r.cabecalhos || {},
            getBlob: () => new Blob(utf8(r.corpo), 'application/octet-stream', 'download')
          };
        }
      },
      ScriptApp: {
        getService: () => ({ getUrl: () => estado.urlPorteiro }),
        getOAuthToken: () => 'token-emulado',
        getProjectTriggers: () => estado.gatilhos.map((g) => ({ getHandlerFunction: () => g })),
        newTrigger: (fn) => { const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, create: () => { estado.gatilhos.push(fn); } }; return b; }
      },
      Session: { getEffectiveUser: () => ({ getEmail: () => estado.dono }), getScriptTimeZone: () => 'America/Sao_Paulo' },
      ContentService: {
        MimeType: { JSON: 'JSON' },
        createTextOutput: (s) => { const o = { conteudo: s, setMimeType: () => o, getContent: () => s }; return o; }
      },
      HtmlService: { createHtmlOutput: (h) => { const o = { html: h, setWidth: () => o, setHeight: () => o }; return o; } },
      Logger: { log: function () { console.log.apply(console, arguments); } },
      console: console
    };
    ambiente.__criarPlanilha = (nome) => criarPlanilha(estado, nome);
    return ambiente;
  }

  /** Executa uma expressão no porteiro, com globais novos (como cada execução no Google). */
  function executar(fonte, estado, expressao, extras) {
    const amb = Object.assign(api(estado), extras || {});
    const nomes = Object.keys(amb).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
    const f = new Function(...nomes, fonte + '\n;return (' + expressao + ');');
    return f(...nomes.map((n) => amb[n]));
  }

  global.EmuladorGAS = { novoEstado, serializar, desserializar, executar, criarPlanilha, sha256, b64, deB64, utf8 };
})(typeof window !== 'undefined' ? window : globalThis);
