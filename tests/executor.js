/* Executor de testes mínimo (sem dependências). Resultado em #saida e em window.__resultado. */
(function (global) {
  'use strict';
  const TESTES = [];
  function teste(nome, fn) { TESTES.push({ nome, fn }); }
  function ok(cond, msg) { if (!cond) throw new Error('falhou: ' + (msg || '(sem mensagem)')); }
  function igual(a, b, msg) {
    const sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg ? msg + ' — ' : '') + 'esperado ' + sb + ', veio ' + sa);
  }
  function perto(a, b, msg, tol) { if (Math.abs(a - b) > (tol || 0.005)) throw new Error((msg || '') + ' — esperado ≈' + b + ', veio ' + a); }
  function erroCodigo(resp, codigo, msg) {
    ok(resp && resp.ok === false && resp.erro && resp.erro.codigo === codigo,
      (msg ? msg + ': ' : '') + 'esperado erro "' + codigo + '", veio ' + JSON.stringify(resp).slice(0, 400));
  }
  function sucesso(resp, msg) {
    ok(resp && resp.ok === true, (msg ? msg + ': ' : '') + 'esperado ok, veio ' + JSON.stringify(resp).slice(0, 600));
    return resp.dados;
  }

  async function rodarTestes(filtro) {
    const saida = document.getElementById('saida');
    const resultados = [];
    const inicio = performance.now();
    for (const t of TESTES) {
      if (filtro && t.nome.indexOf(filtro) < 0) continue;
      const t0 = performance.now();
      let erro = null;
      try { await t.fn(); } catch (e) { erro = (e && e.stack) ? String(e.stack).split('\n').slice(0, 4).join(' | ') : String(e); }
      resultados.push({ nome: t.nome, ok: !erro, erro, ms: Math.round(performance.now() - t0) });
    }
    const falhas = resultados.filter((r) => !r.ok);
    global.__resultado = { total: resultados.length, falhas: falhas.length, ms: Math.round(performance.now() - inicio), lista: resultados };
    if (saida) {
      saida.textContent = '';
      const cab = document.createElement('h2');
      cab.textContent = (falhas.length ? '❌ ' : '✅ ') + (resultados.length - falhas.length) + '/' + resultados.length + ' testes passaram (' + global.__resultado.ms + ' ms)';
      saida.appendChild(cab);
      resultados.forEach((r) => {
        const li = document.createElement('div');
        li.className = r.ok ? 'ok' : 'falha';
        li.textContent = (r.ok ? '✓ ' : '✗ ') + r.nome + ' (' + r.ms + ' ms)' + (r.erro ? ' — ' + r.erro : '');
        saida.appendChild(li);
      });
    }
    return global.__resultado;
  }

  Object.assign(global, { teste, ok, igual, perto, erroCodigo, sucesso, rodarTestes });
})(window);
