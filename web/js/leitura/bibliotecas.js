/* Bibliotecas de terceiros carregadas só quando usadas, com versão FIXA e verificação de integridade (SRI):
 * se o arquivo na CDN for alterado, o navegador recusa. O service worker guarda cópia para uso offline. */

export const BIBLIOTECAS = {
  jsqr: { url: 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', sri: 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx', global: 'jsQR' },
  tesseract: { url: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', sri: 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F', global: 'Tesseract' }
};

const carregando = {};

export function carregarScript(nome) {
  const b = BIBLIOTECAS[nome];
  if (window[b.global]) return Promise.resolve(window[b.global]);
  if (carregando[nome]) return carregando[nome];
  carregando[nome] = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = b.url;
    s.integrity = b.sri;
    s.crossOrigin = 'anonymous';
    s.referrerPolicy = 'no-referrer';
    s.onload = () => (window[b.global] ? ok(window[b.global]) : falha(new Error('Biblioteca ' + nome + ' não carregou.')));
    s.onerror = () => { delete carregando[nome]; falha(new Error('Não consegui baixar o leitor (' + nome + '). Precisa de internet na primeira vez.')); };
    document.head.appendChild(s);
  });
  return carregando[nome];
}
