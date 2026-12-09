/* Envio ao porteiro (Google Apps Script). Texto simples evita o "preflight" de CORS; sem cookies; sem referrer. */
export async function enviar(url, corpo, opcoes) {
  const timeout = (opcoes && opcoes.timeout) || 45000;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, {
      method: 'POST', body: corpo, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctrl.signal
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}
