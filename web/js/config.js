/* Configuração do app. Nos testes, este módulo é trocado por outro (import map) — nada de teste vive no código de produção. */
export const CONFIG = {
  DB_NOME: 'controle-gastos',
  SERVICE_WORKER: true,
  VERSAO_APP: '1.1.0',
  TRANSPORTE: 'fetch',
  // O GitHub Pages não deixa mandar o cabeçalho frame-ancestors: o próprio app se recusa a abrir dentro de outro site
  RECUSAR_MOLDURA: true
};
