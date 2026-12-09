/* Substitui web/js/transporte.js nos testes: em vez de ir ao Google, roda o porteiro no emulador (estado compartilhado entre abas). */
export async function enviar(url, corpo) {
  if (localStorage.getItem('emulador-offline') === '1') throw new TypeError('Failed to fetch');
  await window.NuvemTeste.carregarFonte();
  const texto = await navigator.locks.request('emulador-nuvem', async () => {
    const estado = window.NuvemTeste.carregarPersistido();
    if (!estado) throw new TypeError('Failed to fetch');
    const t = window.NuvemTeste.pedidoBruto(estado, corpo);
    window.NuvemTeste.salvarPersistido(estado);
    return t;
  });
  await new Promise((r) => setTimeout(r, Number(localStorage.getItem('emulador-latencia') || 150)));
  return texto;
}
