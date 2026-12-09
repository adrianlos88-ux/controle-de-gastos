/* Fotos: reduz e recomprime no próprio aparelho antes de guardar/enviar (nota legível, arquivo leve). */

export async function carregarImagem(arquivo) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch (e) { /* cai no <img> */ }
  }
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não consegui abrir a imagem.')); };
    img.src = url;
  });
}

function dimensoes(img) { return { l: img.width || img.naturalWidth, a: img.height || img.naturalHeight }; }

/** Desenha a imagem em um canvas com o maior lado limitado. */
export function desenhar(img, maxLado) {
  const { l, a } = dimensoes(img);
  const f = Math.min(1, maxLado / Math.max(l, a));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(l * f)); c.height = Math.max(1, Math.round(a * f));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Foto → JPEG com no máximo 2000 px no maior lado (≈ 300–800 KB). */
export async function comprimir(arquivo, maxLado, qualidade) {
  const img = await carregarImagem(arquivo);
  const c = desenhar(img, maxLado || 2000);
  if (img.close) img.close();
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', qualidade || 0.82));
  if (!blob) throw new Error('Não consegui processar a foto.');
  return blob;
}
