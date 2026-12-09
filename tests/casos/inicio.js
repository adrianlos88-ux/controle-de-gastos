/* Dispara os testes depois que todos os arquivos de caso foram carregados. ?f=trecho filtra pelo nome. */
(async function () {
  await window.NuvemTeste.carregarFonte();
  const filtro = new URLSearchParams(location.search).get('f') || '';
  await window.rodarTestes(filtro);
})();
