/* Leitura do QR code da NFC-e a partir de uma foto (funciona no iPhone, que não tem BarcodeDetector). */
import { carregarImagem, desenhar } from './imagem.js';
import { carregarScript } from './bibliotecas.js';

export async function lerQR(arquivo) {
  const img = await carregarImagem(arquivo);
  try {
    if ('BarcodeDetector' in window) {
      try {
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        const r = await det.detect(img);
        if (r && r[0] && r[0].rawValue) return r[0].rawValue;
      } catch (e) { /* segue para o jsQR */ }
    }
    const jsQR = await carregarScript('jsqr');
    for (const lado of [1400, 1000, 700, 2000]) {
      const c = desenhar(img, lado);
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      const r = jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' });
      if (r && r.data) return r.data;
    }
    return null;
  } finally {
    if (img.close) img.close();
  }
}

/** O texto do QR da NFC-e é um endereço da SEFAZ com o parâmetro p=chave|... */
export function interpretarQR(texto) {
  const t = String(texto || '').trim();
  if (!/^https?:\/\//i.test(t)) return null;
  const chave = (t.match(/[?&]p=(\d{44})/) || t.match(/(\d{44})/) || [])[1] || '';
  return { url: t, chave };
}
