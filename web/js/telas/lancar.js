/* Lançar (RF-31): QR da NFC-e → chave → IA (se houver) / transcrição por quem tem IA / OCR → manual.
 * Também: edição de lançamento existente, aprendizado de estabelecimentos e produtos (RF-54 a RF-58). */
import { h, adicionar, v, moeda, hoje, dataBR, dataHoraBR, novoId, corCategoria, limpar, numero, mesCurto } from '../util.js';
import { estado, salvar, excluir, pode, souMestre, visiveis, taxIdx, nomePessoa, guardarArquivo, acao, sincronizar } from '../dados.js';
import { categoriasApp, mediasMensaisAtuais, compararComMesAnterior, possivelDuplicata } from '../calc.js';
import { abrirFolha, confirmar, avisar, campo, seletor, entrada, interruptor, botaoAcao, escolherArquivos } from '../ui.js';
import { icone } from '../icones.js';
import { comprimir } from '../leitura/imagem.js';
import { lerQR, interpretarQR } from '../leitura/qr.js';
import { lerCupom } from '../leitura/ocr.js';
import { iaPara, casaTemIa, lerNotaComIA } from '../ia.js';

const C = window.Comum;

function folhaProgresso(texto) {
  let el;
  const f = abrirFolha('Aguarde', (corpo) => { el = h('p', { class: 'texto' }, texto); corpo.appendChild(h('div', { class: 'carregando' })); corpo.appendChild(el); }, { fixa: true });
  return { atualizar: (t) => { el.textContent = t; }, fechar: f.fechar };
}

// ───────────────────────── Ponto de entrada ─────────────────────────
export function abrirLancar(pre) {
  if (!pode('lanc_proprios_editar')) { avisar('Seu acesso não permite lançar gastos. Fale com o mestre da conta.', 'erro'); return; }
  if (pre) { abrirFormulario({ pre }); return; }
  abrirFolha('Lançar gasto', (corpo, fechar) => {
    const opcao = (ic, titulo, sub, fn) => h('button', { class: 'opcao-grande', type: 'button', onclick: () => { fechar(); fn(); } },
      icone(ic, 26), h('span', null, h('strong', null, titulo), h('br'), h('span', { class: 'texto-suave' }, sub)));
    adicionar(corpo, 
      opcao('camera', 'Fotografar a nota', 'pega o QR code sozinho; uma ou mais fotos (nota longa)', () => fluxoFotos(null, true)),
      opcao('documento', 'Escolher foto da galeria', 'foto já tirada ou print do cupom', () => fluxoFotos(null, false)),
      opcao('documento', 'Escolher nos Arquivos', 'imagem ou PDF salvo no celular, iCloud ou Drive', fluxoArquivos),
      opcao('teclado', 'Digitar a chave de 44 dígitos', 'quando o QR está apagado', fluxoChave),
      opcao('lapis', 'Lançar à mão', 'Pix, dinheiro, gasto sem nota', () => abrirFormulario({})),
      destinoTexto() ? opcao('balao', 'Escrever o gasto', 'do seu jeito; ' + destinoTexto() + ' interpreta e lança', fluxoTexto) : null);
  });
}

/** Quem interpreta o texto: o computador do próprio usuário (IA vinculada lá) ou outra pessoa da casa com IA. */
function destinoTexto() {
  if (!pode('doc_nota_enviar')) return '';
  const outros = (estado.casa && estado.casa.comIa || []).filter((n) => n !== (estado.pessoa && estado.pessoa.nome));
  if (estado.pessoa && estado.pessoa.ia) return 'o computador';
  return outros.length ? outros.join(' / ') : '';
}

/** "Escrever o gasto" (12/12/2026): texto livre, ex. "pix 113,29 pro Diogo dia 03/11, carona do trabalho".
 *  Vai como nota "aguardando transcrição" (igual à foto); quem tem IA interpreta, lança e pergunta o que faltar. */
function fluxoTexto() {
  abrirFolha('Escrever o gasto', (corpo, fechar) => {
    const ta = h('textarea', { class: 'entrada', rows: '4', maxlength: '290', 'aria-label': 'Gasto em texto livre',
      placeholder: 'Ex.: pix 113,29 pro Diogo dia 03/11, carona do trabalho' });
    corpo.appendChild(h('p', { class: 'texto-suave' }, 'Escreva valor, data, para quem/onde e o motivo. ' + destinoTexto().replace(/^o /, 'O ') + ' interpreta e lança no seu nome; se faltar alguma informação, pergunta.'));
    corpo.appendChild(campo('Gasto', ta));
    corpo.appendChild(botaoAcao('Enviar', async () => {
      const t = ta.value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
      if (t.length < 5) throw new Error('Escreva o gasto (valor, data e motivo).');
      await guardarArquivo(new Blob([t], { type: 'text/plain' }), { tipo: 'nota', nome: 'texto_' + hoje() + '.txt', status: 'aguardando transcrição', observacoes: 'texto: ' + t });
      fechar();
      avisar('Enviado. ' + destinoTexto().replace(/^o /, 'O ') + ' vai interpretar e lançar.');
    }));
  });
}

/* O QR da NFC-e NÃO é usado para buscar os itens na SEFAZ: os portais têm verificação anti-robô e o app não a contorna.
 * O QR serve para: chave da nota (evita lançar duas vezes), CNPJ (reconhece a loja) e link para a pessoa abrir a nota oficial. */
const SITES_SEFAZ = /^https:\/\/(sat\.sef\.sc\.gov\.br|www\.fazenda\.pr\.gov\.br|www\.sefaz\.rs\.gov\.br|dfe-portal\.svrs\.rs\.gov\.br|(www\.)?nfce\.fazenda\.sp\.gov\.br|portalsped\.fazenda\.mg\.gov\.br|www4\.fazenda\.rj\.gov\.br|nfe\.sefaz\.go\.gov\.br|www\.fazenda\.df\.gov\.br|app\.sefaz\.es\.gov\.br|nfe\.sefaz\.ba\.gov\.br|nfce\.sefaz\.pe\.gov\.br|nfce\.sefaz\.ce\.gov\.br)\/[^\s]*$/;

function notaJaLancada(chave) {
  return chave ? visiveis('lancamentos').find((l) => String(l.observacoes || '').indexOf(chave) >= 0) : null;
}

/** Foto e QR num passo só (melhoria de 10/12/2026): a foto é a nota; o QR, se aparecer em alguma foto, dá a chave
 * (evita lançar duas vezes), o CNPJ e o link da nota oficial. Se não achar QR, segue só com a foto, sem perguntar. */
/** Arquivo salvo (melhoria de 12/12/2026): imagem segue o fluxo da foto; PDF da nota fica para o computador transcrever. */
async function fluxoArquivos() {
  const arqs = await escolherArquivos({ accept: 'image/*,application/pdf,.pdf,.heic,.heif', multiple: true });
  if (!arqs.length) return;
  const pdfs = arqs.filter((a) => a.type === 'application/pdf' || /\.pdf$/i.test(a.name || ''));
  const imagens = arqs.filter((a) => pdfs.indexOf(a) < 0);
  if (pdfs.length) {
    const temComputador = !!(estado.pessoa && estado.pessoa.ia) || (estado.casa && estado.casa.comIa || []).some((n) => n !== (estado.pessoa && estado.pessoa.nome));
    if (!temComputador || !pode('doc_nota_enviar')) avisar('PDF de nota só pode ser lido por quem tem IA. Abra o PDF, tire um print e escolha a imagem.', 'erro');
    else {
      for (const f of pdfs) {
        if (f.size > 8 * 1024 * 1024) { avisar('PDF grande demais (máx. 8 MB): ' + (f.name || ''), 'erro'); continue; }
        await guardarArquivo(new Blob([await f.arrayBuffer()], { type: 'application/pdf' }), { tipo: 'nota', nome: 'nota_' + hoje() + '.pdf', status: 'aguardando transcrição', observacoes: 'PDF escolhido nos Arquivos' });
      }
      avisar(pdfs.length + ' PDF(s) guardado(s): o computador transcreve e o lançamento aparece no seu nome.');
    }
  }
  if (imagens.length) fluxoFotos(null, false, imagens);
}

async function fluxoFotos(iniciais, camera, escolhidos) {
  const fotos = iniciais ? iniciais.slice() : [];
  const originais = [];
  if (!fotos.length) {
    const arqs = escolhidos || await escolherArquivos({ camera: camera !== false, multiple: true });
    if (!arqs.length) return;
    const p = folhaProgresso('Preparando as fotos e procurando o QR code…');
    try {
      for (const a of arqs) { originais.push(a); fotos.push(await comprimir(a)); }
    } finally { p.fechar(); }
  }
  let extra = {};
  for (const arq of (originais.length ? originais : fotos).slice().reverse()) { // o QR costuma estar no fim da nota
    let qr = null;
    try { qr = interpretarQR(await lerQR(arq)); } catch (e) { qr = null; }
    if (!qr) continue;
    const vc = C.validarChave(qr.chave);
    const url = qr.url.replace(/^http:\/\//i, 'https://');
    extra = { chave: vc && vc.ok ? vc : null, urlSefaz: SITES_SEFAZ.test(url) ? url : '' };
    break;
  }
  const dup = notaJaLancada(extra.chave && extra.chave.chave);
  if (dup && !(await confirmar('Esta nota já foi lançada em ' + dataBR(dup.data) + ' (' + dup.descricao + ', ' + moeda(dup.valor) + '). Lançar de novo?', { ok: 'Lançar de novo', titulo: 'Nota repetida' }))) return;
  if (extra.chave) avisar('QR code lido: chave da nota guardada.');
  escolherLeitura(fotos, extra);
}

/** Comentário da foto da nota (melhoria de 14/12/2026): vai no fim das observações do documento como "Comentário: …". */
export function comentarioDe(obs) {
  const m = /(?:^| · )Comentário: (.*)$/.exec(String(obs || ''));
  return m ? m[1] : '';
}
export function limparComentario(t) {
  return C.limitarTexto(String(t || '').replace(/·/g, '-').replace(/\s+/g, ' ').trim(), 300);
}

function escolherLeitura(fotos, extra) {
  extra = extra || {};
  abrirFolha('Fotos da nota', (corpo, fechar) => {
    const miniaturas = h('div', { class: 'miniaturas' });
    const desenhar = () => {
      limpar(miniaturas);
      fotos.forEach((f, i) => {
        const url = URL.createObjectURL(f);
        miniaturas.appendChild(h('div', { class: 'miniatura' }, h('img', { src: url, alt: 'Foto ' + (i + 1), onload: () => URL.revokeObjectURL(url) }),
          h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': 'Remover foto', onclick: () => { fotos.splice(i, 1); desenhar(); } }, '✕')));
      });
    };
    desenhar();
    corpo.appendChild(miniaturas);
    const mais = (camera) => async () => {
      const arqs = await escolherArquivos({ camera, multiple: true });
      for (const a of arqs) fotos.push(await comprimir(a));
      desenhar();
    };
    corpo.appendChild(h('div', { class: 'linha-botoes' },
      h('button', { class: 'btn btn-secundario', type: 'button', onclick: mais(true) }, '+ Outra foto (nota longa)'),
      h('button', { class: 'btn btn-fantasma', type: 'button', onclick: mais(false) }, '+ Da galeria')));
    const inComent = h('textarea', { class: 'entrada', rows: '2', maxlength: '300', placeholder: 'Ex.: reembolsável WEG; o sabão é da Flávia; presente…' }, extra.comentario || '');
    inComent.addEventListener('input', () => { extra.comentario = inComent.value; });
    corpo.appendChild(h('div', { class: 'comentario-nota' }, campo('Comentário (opcional)', inComent, 'Vai junto com a nota para quem transcrever. "Reembolsável" já marca o grupo.')));
    const comentario = () => limparComentario(inComent.value);
    const acoes = h('div', { class: 'lista-acoes' });
    const outros = (estado.casa && estado.casa.comIa || []).filter((n) => n !== (estado.pessoa && estado.pessoa.nome));
    // "IA vinculada" é por aparelho: quem tem IA só no computador (Claude Code com a assinatura) deixa a foto lá para transcrever
    const minhaIaEmOutroAparelho = !!(estado.pessoa && estado.pessoa.ia);
    const destinos = (minhaIaEmOutroAparelho ? ['seu computador'] : []).concat(outros);
    if (iaPara('notas')) {
      acoes.appendChild(botaoAcao('Ler com a minha IA', async () => {
        if (!fotos.length) throw new Error('Tire pelo menos uma foto.');
        const nota = await lerNotaComIA(fotos);
        fechar();
        abrirFormulario({ nota, fotos, fonte: 'foto lida pela IA', chave: extra.chave, urlSefaz: extra.urlSefaz, comentario: comentario() });
      }));
    } else if (destinos.length && pode('doc_nota_enviar')) {
      acoes.appendChild(botaoAcao((minhaIaEmOutroAparelho && !outros.length ? 'Deixar para transcrever no seu computador (IA)' : 'Enviar para transcrever com IA (' + destinos.join(' / ') + ')'), async () => {
        if (!fotos.length) throw new Error('Tire pelo menos uma foto.');
        const grupo = novoId('N');
        for (let i = 0; i < fotos.length; i++) {
          await guardarArquivo(fotos[i], { tipo: 'nota', nome: 'nota_' + hoje() + (fotos.length > 1 ? '_parte' + (i + 1) : '') + '.jpg',
            status: i === 0 ? 'aguardando transcrição' : 'anexo',
            observacoes: [fotos.length > 1 ? 'nota ' + grupo + ' · parte ' + (i + 1) + '/' + fotos.length : '', extra.chave && i === 0 ? 'Chave NFC-e ' + extra.chave.chave : '',
              comentario() && i === 0 ? 'Comentário: ' + comentario() : ''].filter(Boolean).join(' · ') });
        }
        fechar();
        avisar(outros.length ? 'Foto enviada. Quem tem IA vai transcrever e o lançamento aparece no seu nome.' : 'Foto guardada. Ela será transcrita pelo computador e o lançamento aparece no seu nome.');
      }));
    }
    if (!iaPara('notas')) {
      acoes.appendChild(botaoAcao(casaTemIa() ? 'Ler aqui mesmo (OCR, menos preciso)' : 'Ler a foto (OCR — confira os valores)', async (b) => {
        if (!fotos.length) throw new Error('Tire pelo menos uma foto.');
        const { texto, nota } = await lerCupom(fotos, (st, pr) => { b.textContent = (pr < 0.35 ? 'Preparando o leitor… ' : 'Lendo… ') + Math.round(pr * 100) + '%'; });
        fechar();
        abrirFormulario({ nota, fotos, fonte: 'foto lida por OCR (confira)', textoOcr: texto, chave: extra.chave, urlSefaz: extra.urlSefaz, comentario: comentario() });
      }, casaTemIa() ? 'btn-secundario' : 'btn-primario'));
    }
    acoes.appendChild(h('button', { class: 'btn btn-secundario', type: 'button', onclick: () => { fechar(); abrirFormulario({ fotos, fonte: 'foto (digitado à mão)', chave: extra.chave, urlSefaz: extra.urlSefaz, comentario: comentario() }); } }, 'Digitar os dados'));
    corpo.appendChild(acoes);
  }, { cheia: true, foco: false });
}

function fluxoChave() {
  abrirFolha('Chave da nota', (corpo, fechar) => {
    const inp = entrada({ inputmode: 'numeric', autocomplete: 'off', placeholder: '44 dígitos', maxlength: '60' });
    const msg = h('p', { class: 'ajuda' });
    adicionar(corpo, campo('Chave de acesso (números abaixo do código de barras)', inp), msg,
      h('button', { class: 'btn btn-primario', type: 'button', onclick: () => {
        const r = C.validarChave(inp.value);
        if (!r.ok) { msg.textContent = r.motivo; return; }
        const dup = notaJaLancada(r.chave);
        if (dup) { msg.textContent = 'Esta nota já foi lançada em ' + dataBR(dup.data) + ' (' + dup.descricao + ').'; return; }
        fechar();
        abrirFormulario({ chave: r, fonte: 'chave da nota (' + r.uf + ', ' + String(r.mes).padStart(2, '0') + '/' + r.ano + ')' });
      } }, 'Continuar'),
      h('p', { class: 'nota' }, 'A chave confere a nota (dígito verificador), reconhece a loja pelo CNPJ e evita lançar a mesma nota duas vezes. Os valores você digita ou lê pela foto.'));
  });
}

// ───────────────────────── Formulário de conferência ─────────────────────────
function opcoesCategoria(atual) {
  const { categorias, subs } = categoriasApp();
  const s = h('select', { class: 'entrada' }, h('option', { value: '' }, 'Escolha…'));
  let achou = false;
  categorias.forEach((c) => {
    const g = h('optgroup', { label: c });
    (subs[c] || []).forEach((sub) => { const val = c + '|' + sub; if (val === atual) achou = true; g.appendChild(h('option', { value: val, selected: val === atual }, sub)); });
    s.appendChild(g);
  });
  if (atual && !achou && taxIdx()[atual]) s.appendChild(h('option', { value: atual, selected: true }, atual.replace('|', ' › ')));
  return s;
}

function formaDe(formas) {
  const t = C.normalizar((formas || []).join(' '));
  if (/CREDITO/.test(t)) return 'Crédito';
  if (/DEBITO/.test(t)) return 'Débito';
  if (/PIX/.test(t)) return 'Pix';
  if (/DINHEIRO/.test(t)) return 'Dinheiro';
  return '';
}

function montarEstadoInicial(o) {
  const nota = o.nota || {};
  const pre = o.pre || {};
  const estabs = visiveis('estabelecimentos');
  const cnpj = nota.cnpj || (o.chave && o.chave.cnpj) || '';
  const bruto = nota.emitente || pre.estabelecimento || '';
  const aprendido = C.casarEstabelecimento(bruto, estabs, cnpj);
  const regras = visiveis('regras');
  const catSub = pre.categoria ? pre.categoria + '|' + pre.subcategoria : (aprendido ? aprendido.categoria + '|' + aprendido.subcategoria : '');
  const incertos = nota.incertos || [];
  const itens = (nota.itens || []).map((it) => {
    const produto = it.produto || C.produtoGenerico(it.descricao);
    const cl = C.classificarGrupo(it.descricao + ' ' + produto, regras);
    return { descricao: it.descricao, produto, quantidade: it.quantidade, unidade: it.unidade, valorUnitario: it.valorUnitario, valorTotal: it.valorTotal,
      grupo: cl.grupo, fonteGrupo: cl.fonte === 'aprendido' ? 'aprendido' : 'regra da planilha', ajustado: false, lembrar: true,
      // regra com categoria (ex.: detergente → Moradia › Limpeza e manutenção; shampoo → Diversos › Beleza/Estética) separa o item da nota
      catSub: cl.regra && cl.regra.categoria && cl.regra.subcategoria && taxIdx()[cl.regra.categoria + '|' + cl.regra.subcategoria] ? cl.regra.categoria + '|' + cl.regra.subcategoria : '' };
  });
  const somaItens = itens.reduce((a, it) => a + (Number(it.valorTotal) || 0), 0);
  return {
    estabBruto: bruto, cnpj, aprendido,
    estabelecimento: aprendido ? aprendido.nome : (bruto ? tituloBonito(bruto) : ''),
    data: nota.data || pre.data || hoje(),
    total: nota.total || (somaItens ? C.arred(somaItens) : '') || pre.valor || '',
    forma: formaDe(nota.formas) || pre.forma || 'Crédito',
    catSub, catSubOriginal: catSub,
    grupo: pre.grupo || (/reembols/i.test(o.comentario || '') ? 'Reembolsável' : '') || (aprendido ? aprendido.grupo : 'Essencial'),
    descricao: pre.descricao || '',
    observacoes: [o.fonte ? 'Origem: ' + o.fonte : '', o.comentario ? 'Comentário: ' + o.comentario : '', o.chave ? 'Chave NFC-e ' + o.chave.chave : '', incertos.length ? 'Conferir: ' + incertos.join(', ') : '', nota.desconto ? 'Desconto na nota: ' + moeda(nota.desconto) : ''].filter(Boolean).join(' · '),
    conferir: nota.fonte === 'ocr' || incertos.length > 0,
    origem: o.fotos && o.fotos.length || o.nota || o.chave ? 'Recibo/Nota' : 'Manual',
    itens, lembrarEstab: !aprendido, fotos: o.fotos || [], fonteOcr: nota.fonte === 'ocr'
  };
}

function tituloBonito(s) {
  return String(s).toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()).slice(0, 80);
}

/** Divide a nota em lançamentos por categoria/grupo, somando exatamente o total pago (rateia desconto). */
export function dividirNota(f) {
  const total = C.arred(C.parseValor(f.total));
  if (!f.itens.length) return [{ catSub: f.catSub, grupo: f.grupo, valor: total, itens: [] }];
  const soma = f.itens.reduce((a, it) => a + (Number(it.valorTotal) || 0), 0);
  const fator = soma ? total / soma : 1;
  const grupos = {};
  f.itens.forEach((it) => {
    const cs = it.catSub || f.catSub;
    const k = cs + '#' + it.grupo;
    (grupos[k] = grupos[k] || { catSub: cs, grupo: it.grupo, bruto: 0, itens: [] });
    grupos[k].bruto += Number(it.valorTotal) || 0;
    grupos[k].itens.push(it);
  });
  const lista = Object.values(grupos).sort((a, b) => b.bruto - a.bruto);
  let acumulado = 0;
  lista.forEach((g, i) => {
    g.valor = i === lista.length - 1 ? C.arred(total - acumulado) : C.arred(g.bruto * fator);
    acumulado += g.valor;
  });
  return lista;
}

export function abrirFormulario(o) {
  const f = montarEstadoInicial(o);
  abrirFolha(o.transcricao ? 'Transcrever nota' : 'Conferir e lançar', (corpo, fechar) => {
    const area = h('div');
    corpo.appendChild(area);
    const desenhar = () => { limpar(area); area.appendChild(conteudoFormulario(f, o, desenhar, fechar)); };
    desenhar();
  }, { cheia: true, fixa: true });
}

function conteudoFormulario(f, o, redesenhar, fechar) {
  const frag = h('div', { class: 'formulario' });
  if (o.urlSefaz) frag.appendChild(h('p', { class: 'nota' }, 'Nota identificada pelo QR. ',
    h('a', { href: o.urlSefaz, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir a nota no site da SEFAZ'), ' para conferir os itens.'));
  if (o.textoOcr) frag.appendChild(h('details', { class: 'detalhes' }, h('summary', null, 'Texto lido pelo OCR'), h('pre', { class: 'texto-ocr' }, o.textoOcr)));
  const inEstab = entrada({ value: f.estabelecimento, list: 'lista-estabs', autocomplete: 'off', maxlength: '80' });
  const lista = h('datalist', { id: 'lista-estabs' }, visiveis('estabelecimentos').map((e) => h('option', { value: e.nome })));
  inEstab.addEventListener('change', () => {
    f.estabelecimento = inEstab.value;
    if (!f.estabBruto || f.estabBruto === f.estabelecimento) {
      const ap = C.casarEstabelecimento(inEstab.value, visiveis('estabelecimentos').concat(visiveis('estabelecimentos').map((e) => ({ ...e, padrao: e.nome }))));
      if (ap && !f.catSub) { f.catSub = ap.categoria + '|' + ap.subcategoria; f.catSubOriginal = f.catSub; f.grupo = ap.grupo; f.aprendido = ap; f.lembrarEstab = false; redesenhar(); }
    }
  });
  adicionar(frag, campo('Estabelecimento', inEstab, f.aprendido ? 'Reconhecido: ' + f.aprendido.categoria + ' › ' + f.aprendido.subcategoria : (f.estabBruto ? 'Como veio na nota: ' + f.estabBruto : null)), lista);

  const inData = entrada({ type: 'date', value: f.data, max: C.somarDias(hoje(), 31) });
  inData.addEventListener('change', () => { f.data = inData.value; });
  const inTotal = entrada({ inputmode: 'decimal', value: f.total === '' ? '' : String(f.total).replace('.', ','), placeholder: '0,00', autocomplete: 'off' });
  inTotal.addEventListener('input', () => { f.total = inTotal.value; });
  inTotal.addEventListener('change', () => { if (f.itens.length) redesenhar(); });
  frag.appendChild(h('div', { class: 'duas-colunas' }, campo('Data', inData), campo('Valor pago (R$)', inTotal, 'Estorno/reembolso: use valor negativo')));

  const selCat = opcoesCategoria(f.catSub);
  selCat.addEventListener('change', () => { f.catSub = selCat.value; if (f.itens.length) redesenhar(); });
  frag.appendChild(campo('Categoria › subcategoria', selCat));

  const selForma = seletor(C.FORMAS, f.forma, (val) => { f.forma = val; });
  const selGrupo = seletor(C.GRUPOS, f.grupo, (val) => { f.grupo = val; });
  frag.appendChild(h('div', { class: 'duas-colunas' }, campo('Forma de pagamento', selForma), f.itens.length ? null : campo('Tipo', selGrupo)));

  if (!f.itens.length) {
    const inDesc = entrada({ value: f.descricao, maxlength: '200', placeholder: 'ex.: Pix para Diogo (carona)' });
    inDesc.addEventListener('input', () => { f.descricao = inDesc.value; });
    frag.appendChild(campo('Descrição (opcional)', inDesc));
  }

  if (f.itens.length) frag.appendChild(listaItens(f, redesenhar));

  const inObs = h('textarea', { class: 'entrada', rows: '2', maxlength: '1000' }, f.observacoes);
  inObs.addEventListener('input', () => { f.observacoes = inObs.value; });
  frag.appendChild(campo('Observações', inObs));
  frag.appendChild(interruptor('Marcar para conferir depois', f.conferir, (x) => { f.conferir = x; }));

  if (!f.aprendido && pode('aprender_editar')) {
    frag.appendChild(interruptor('Lembrar este estabelecimento com esta categoria (não pergunto de novo)', f.lembrarEstab, (x) => { f.lembrarEstab = x; }));
  }
  if (f.fotos.length) frag.appendChild(h('p', { class: 'texto-suave' }, f.fotos.length + (f.fotos.length > 1 ? ' fotos serão guardadas' : ' foto será guardada') + ' junto com o lançamento' + (pode('doc_nota_enviar') ? '.' : ' (sem permissão de enviar notas: a foto não será guardada).')));

  const erroEl = h('p', { class: 'erro-form', role: 'alert' });
  frag.appendChild(erroEl);
  frag.appendChild(h('div', { class: 'acoes' },
    h('button', { class: 'btn btn-secundario', type: 'button', onclick: fechar }, 'Cancelar'),
    botaoAcao(o.transcricao ? 'Concluir transcrição' : 'Lançar', async () => {
      erroEl.textContent = '';
      const msg = await salvarNota(f, o);
      if (msg) { erroEl.textContent = msg; return; }
      fechar();
    })));
  return frag;
}

/** O item da nota no mesmo formato gravado no histórico (produto genérico + preço por unidade padrão). */
function itemComparavel(it) {
  const t = C.tamanhoDe(it.descricao, it.quantidade, it.unidade);
  const vu = Number(it.valorUnitario) || (Number(it.valorTotal) / (Number(it.quantidade) || 1));
  return { produto: it.produto || C.produtoGenerico(it.descricao) || it.descricao, valorUnitario: vu, valorTotal: it.valorTotal, quantidade: it.quantidade,
    valorPadrao: t ? C.arred(vu / t.tamanho) : '', unidadePadrao: t ? 'R$/' + t.unidadePadrao : '' };
}

function listaItens(f, redesenhar) {
  const total = C.parseValor(f.total);
  const soma = f.itens.reduce((a, it) => a + (Number(it.valorTotal) || 0), 0);
  const caixa = h('div', { class: 'itens-nota' },
    h('div', { class: 'secao-cab' }, h('h3', null, 'Itens (' + f.itens.length + ')'), h('span', { class: 'texto-suave' }, 'toque no tipo para trocar')));
  const medias = pode('precos_ver') ? mediasMensaisAtuais() : null;
  f.itens.forEach((it, i) => {
    // comparação com a MÉDIA do mês anterior em todas as lojas (decisão de 08/12/2026), na mesma unidade (R$/kg, R$/L…)
    let comp = null;
    const cmp = medias && Number(it.valorUnitario) > 0 ? compararComMesAnterior(medias, itemComparavel(it), f.data) : null;
    if (cmp) {
      const varia = cmp.variacao;
      const un = cmp.unidade === 'R$/item' ? '' : '/' + cmp.unidade.replace('R$/', '');
      comp = h('span', { class: 'comparacao ' + (varia > 2 ? 'mais-caro' : varia < -2 ? 'mais-barato' : '') },
        'média ' + mesCurto(cmp.mes) + ' ', moeda(cmp.media) + un, cmp.lojas > 1 ? ' (' + cmp.lojas + ' lojas)' : '',
        Math.abs(varia) >= 0.5 ? ' ' + (varia > 0 ? '+' : '') + Math.round(varia) + '%' : '');
    }
    caixa.appendChild(h('div', { class: 'item-nota' },
      h('div', { class: 'item-topo' }, h('span', { class: 'item-desc' }, it.descricao), h('span', null, v(it.valorTotal))),
      h('div', { class: 'item-meta' }, numero(it.quantidade) + ' ' + (it.unidade || '') + ' × ' + moeda(it.valorUnitario), comp ? ' · ' : '', comp),
      h('div', { class: 'item-acoes' },
        h('button', { class: 'chip ' + (it.grupo === 'Não essencial' ? 'nao-essencial' : 'essencial'), type: 'button', onclick: () => {
          it.grupo = it.grupo === 'Essencial' ? 'Não essencial' : 'Essencial'; it.ajustado = true; it.fonteGrupo = 'ajustado por você'; redesenhar();
        } }, it.grupo),
        h('span', { class: 'texto-suave pequeno' }, it.fonteGrupo),
        it.ajustado && pode('aprender_editar') ? interruptor('sempre assim', it.lembrar, (x) => { it.lembrar = x; }) : null)));
  });
  if (isFinite(total) && Math.abs(total - soma) >= 0.01) {
    caixa.appendChild(h('p', { class: 'nota' }, 'Soma dos itens ', moeda(soma), ' ≠ valor pago ', moeda(total), '. A diferença (desconto/acréscimo) é distribuída proporcionalmente.'));
  }
  const partes = dividirNota(f);
  if (partes.length > 1) {
    caixa.appendChild(h('div', { class: 'nota' }, 'Vai virar ' + partes.length + ' lançamentos: ',
      partes.map((p, i) => h('span', null, (i ? ' · ' : '') + (p.catSub || '?').split('|').pop() + ' ' + p.grupo.toLowerCase() + ' ', v(p.valor)))));
  }
  return caixa;
}

async function salvarNota(f, o) {
  const total = C.parseValor(f.total);
  if (!C.dataValida(f.data)) return 'Informe a data.';
  if (!isFinite(total) || total === 0) return 'Informe o valor pago.';
  if (!f.catSub) return 'Escolha a categoria.';
  if (!f.estabelecimento && !f.descricao) return 'Informe o estabelecimento ou uma descrição.';
  const [cat, sub] = f.catSub.split('|');
  const partes = dividirNota(f);
  const tidx = taxIdx();
  const nomeEstab = C.limitarTexto(f.estabelecimento, 120);
  const lancs = partes.map((p) => {
    const [pc, ps] = (p.catSub || f.catSub).split('|');
    const desc = f.descricao || (nomeEstab + (partes.length > 1 ? ' - ' + (p.grupo === 'Não essencial' ? 'não essenciais' : ps.toLowerCase()) : ''));
    return { id: novoId('L'), parte: p, dados: { data: f.data, descricao: C.limitarTexto(desc, 200), grupo: p.grupo, categoria: pc, subcategoria: ps, forma: f.forma,
      origem: f.origem, valor: p.valor, observacoes: C.limitarTexto(f.observacoes, 1000), estabelecimento: nomeEstab, documento: '', conferir: !!f.conferir } };
  });
  for (const l of lancs) {
    const r = C.validarLancamento(l.dados, tidx);
    if (!r.ok) return 'Confira: ' + r.erros.join(', ') + '.';
  }
  if (!o.transcricao) {
    const dup = possivelDuplicata({ data: f.data, valor: total, estabelecimento: nomeEstab });
    if (dup && !(await confirmar('Já existe um lançamento de ' + moeda(dup.valor) + ' em ' + dataBR(dup.data) + ' (' + dup.descricao + ', lançado por ' + nomePessoa(dup.lancadoPor) + '). Pode ser a mesma compra. Lançar mesmo assim?', { ok: 'Lançar mesmo assim', titulo: 'Possível duplicata' }))) {
      return 'Cancelado para não duplicar.';
    }
  }
  // itens do histórico de preços
  const itens = [];
  lancs.forEach((l) => l.parte.itens.forEach((it) => {
    const t = C.tamanhoDe(it.descricao, it.quantidade, it.unidade);
    const vu = Number(it.valorUnitario) || (Number(it.valorTotal) / (Number(it.quantidade) || 1));
    itens.push({ id: novoId('I'), dados: { data: f.data, produto: C.limitarTexto(it.produto || C.produtoGenerico(it.descricao) || it.descricao, 80), descricao: it.descricao,
      categoria: l.dados.categoria, estabelecimento: nomeEstab, quantidade: Number(it.quantidade) || 1, valorUnitario: C.arred(vu), valorTotal: C.arred(Number(it.valorTotal)),
      lancamento: l.id, observacoes: '', marca: C.marcaDe(it.descricao), unidade: t ? t.texto : '', valorPadrao: t ? C.arred(vu / t.tamanho) : '',
      unidadePadrao: t ? 'R$/' + t.unidadePadrao : '', grupo: it.grupo } });
  }));

  if (o.transcricao) {
    await acao('transcricao_concluir', { doc_id: o.transcricao.id, lancamentos: lancs.map((l) => ({ id: l.id, dados: Object.assign({}, l.dados, { documento: o.transcricao.id }) })), itens });
    await aprender(f, cat, sub);
    sincronizar();
    avisar('Transcrição concluída: ' + lancs.length + ' lançamento(s) no nome de ' + nomePessoa(o.transcricao.enviadoPor) + '.');
    return null;
  }
  if (f.fotos.length && pode('doc_nota_enviar')) {
    const ids = [];
    for (let i = 0; i < f.fotos.length; i++) {
      ids.push(await guardarArquivo(f.fotos[i], { tipo: 'nota', nome: 'nota_' + f.data + '_' + C.normalizarEstab(nomeEstab).slice(0, 30).replace(/\s+/g, '_') + (f.fotos.length > 1 ? '_parte' + (i + 1) : '') + '.jpg', status: 'anexo' }));
    }
    lancs.forEach((l) => { l.dados.documento = ids[0]; if (ids.length > 1) l.dados.observacoes = C.limitarTexto(l.dados.observacoes + ' · ' + ids.length + ' fotos', 1000); });
  }
  for (const l of lancs) await salvar('lancamentos', l.dados, l.id);
  for (const it of itens) await salvar('itens', it.dados, it.id);
  await aprender(f, cat, sub);
  avisar(lancs.length > 1 ? lancs.length + ' lançamentos gravados.' : 'Lançado.');
  return null;
}

async function aprender(f, cat, sub) {
  if (!pode('aprender_editar')) return;
  // nome vindo do OCR costuma sair embaralhado: nesse caso aprende pelo nome digitado (e pelo CNPJ, se houver)
  const padrao = C.normalizarEstab(f.fonteOcr ? (f.estabelecimento || f.estabBruto) : (f.estabBruto || f.estabelecimento));
  if (f.aprendido && f.catSubOriginal && f.catSub !== f.catSubOriginal) {
    if (await confirmar('Sempre classificar "' + f.aprendido.nome + '" como ' + cat + ' › ' + sub + '?', { ok: 'Sim, sempre', cancelar: 'Só desta vez', titulo: 'Aprender' })) {
      await salvar('estabelecimentos', { padrao: f.aprendido.padrao, nome: f.aprendido.nome, cnpj: f.aprendido.cnpj || f.cnpj || '', categoria: cat, subcategoria: sub, grupo: f.grupo }, f.aprendido.id);
    }
  } else if (!f.aprendido && f.lembrarEstab && padrao.length >= 2) {
    await salvar('estabelecimentos', { padrao, nome: C.limitarTexto(f.estabelecimento || f.estabBruto, 80), cnpj: f.cnpj && f.cnpj.length === 14 ? f.cnpj : '', categoria: cat, subcategoria: sub, grupo: f.itens.length ? 'Essencial' : f.grupo }, null);
  }
  for (const it of f.itens) {
    if (it.ajustado && it.lembrar) {
      const p = C.normalizar(it.produto || it.descricao).slice(0, 80);
      if (p.length >= 3) await salvar('regras', { padrao: p, grupo: it.grupo, categoria: '', subcategoria: '' }, null);
    }
  }
}

// ───────────────────────── Ver / editar um lançamento existente ─────────────────────────
export function podeEditarLancamento(l) {
  const meu = estado.pessoa && String(l.lancadoPor || '').toLowerCase() === estado.pessoa.email;
  return meu ? pode('lanc_proprios_editar') : pode('lanc_outros_editar');
}

export function editarLancamento(l) {
  const editavel = podeEditarLancamento(l) && l._local !== 'excluido';
  abrirFolha('Lançamento', (corpo, fechar) => {
    corpo.appendChild(h('div', { class: 'info-lanc' },
      h('div', { class: 'valor-grande' }, v(l.valor)),
      h('div', null, h('span', { class: 'bolinha', style: { background: corCategoria(l.categoria) } }), l.categoria + ' › ' + l.subcategoria + ' · ' + l.grupo),
      h('div', { class: 'texto-suave' }, 'Lançado por ' + nomePessoa(l.lancadoPor) + (l.lancadoEm ? ' em ' + dataHoraBR(l.lancadoEm) : '') +
        (l.alteradoPor ? ' · alterado por ' + nomePessoa(l.alteradoPor) + (l.alteradoEm ? ' em ' + dataHoraBR(l.alteradoEm) : '') : '') + ' · origem: ' + (l.origem || '—'))));
    if (l.documento && pode('doc_nota_ver')) {
      corpo.appendChild(botaoAcao('Ver a foto/documento', async () => { await verDocumento(l.documento); }, 'btn-secundario'));
    }
    if (!editavel) {
      adicionar(corpo, h('p', null, h('strong', null, l.descricao)), h('p', null, dataBR(l.data) + ' · ' + l.forma), l.observacoes ? h('p', { class: 'texto-suave' }, l.observacoes) : null,
        h('p', { class: 'nota' }, l._local === 'excluido' ? 'Exclusão aguardando envio.' : 'Seu acesso permite ver, mas não alterar este lançamento.'));
      return;
    }
    const f = { descricao: l.descricao, data: l.data, valor: l.valor, catSub: l.categoria + '|' + l.subcategoria, grupo: l.grupo, forma: l.forma, observacoes: l.observacoes || '', conferir: !!l.conferir };
    const inDesc = entrada({ value: f.descricao, maxlength: '200' }); inDesc.addEventListener('input', () => { f.descricao = inDesc.value; });
    const inData = entrada({ type: 'date', value: f.data }); inData.addEventListener('change', () => { f.data = inData.value; });
    const inValor = entrada({ inputmode: 'decimal', value: String(f.valor).replace('.', ',') }); inValor.addEventListener('input', () => { f.valor = inValor.value; });
    const selCat = opcoesCategoria(f.catSub); selCat.addEventListener('change', () => { f.catSub = selCat.value; });
    const inObs = h('textarea', { class: 'entrada', rows: '2', maxlength: '1000' }, f.observacoes); inObs.addEventListener('input', () => { f.observacoes = inObs.value; });
    const erroEl = h('p', { class: 'erro-form', role: 'alert' });
    adicionar(corpo, campo('Descrição', inDesc), h('div', { class: 'duas-colunas' }, campo('Data', inData), campo('Valor (R$)', inValor)),
      campo('Categoria › subcategoria', selCat),
      h('div', { class: 'duas-colunas' }, campo('Tipo', seletor(C.GRUPOS, f.grupo, (x) => { f.grupo = x; })), campo('Forma', seletor(C.FORMAS, f.forma, (x) => { f.forma = x; }))),
      campo('Observações', inObs), interruptor('Marcar para conferir', f.conferir, (x) => { f.conferir = x; }), erroEl,
      h('div', { class: 'acoes' },
        botaoAcao('Excluir', async () => {
          if (!(await confirmar('Excluir este lançamento de ' + moeda(l.valor) + '? Fica registrado no histórico da planilha.', { ok: 'Excluir', perigo: true }))) return;
          await excluir('lancamentos', l.id); fechar(); avisar('Excluído.');
        }, 'btn-perigo'),
        botaoAcao('Salvar', async () => {
          const [cat, sub] = (f.catSub || '|').split('|');
          const dados = { data: f.data, descricao: f.descricao, grupo: f.grupo, categoria: cat, subcategoria: sub, forma: f.forma, origem: l.origem || 'Manual',
            valor: C.parseValor(f.valor), observacoes: f.observacoes, estabelecimento: l.estabelecimento || '', documento: l.documento || '', conferir: f.conferir };
          const r = C.validarLancamento(dados, taxIdx());
          if (!r.ok) { erroEl.textContent = 'Confira: ' + r.erros.join(', ') + '.'; return; }
          await salvar('lancamentos', r.l, l.id);
          if ((cat !== l.categoria || sub !== l.subcategoria || f.grupo !== l.grupo) && l.estabelecimento && pode('aprender_editar')) {
            const e = C.casarEstabelecimento(l.estabelecimento, visiveis('estabelecimentos'));
            if (await confirmar('Sempre classificar "' + l.estabelecimento + '" como ' + cat + ' › ' + sub + ' (' + f.grupo + ')?', { ok: 'Sim, sempre', cancelar: 'Só este', titulo: 'Aprender' })) {
              await salvar('estabelecimentos', { padrao: e ? e.padrao : C.normalizarEstab(l.estabelecimento), nome: e ? e.nome : l.estabelecimento, cnpj: e ? e.cnpj || '' : '', categoria: cat, subcategoria: sub, grupo: f.grupo }, e ? e.id : null);
            }
          }
          fechar(); avisar('Salvo.');
        })));
  });
}

export async function verDocumento(id) {
  const r = await acao('documento_obter', { id }, { timeout: 90000 });
  const bin = atob(r.base64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  if (/^text\/plain/.test(r.mime)) { // gasto escrito: mostra o texto (nunca como HTML)
    const texto = new TextDecoder().decode(Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0)));
    abrirFolha('Gasto escrito', (corpo) => corpo.appendChild(h('p', { class: 'texto-livre' }, texto)));
    return;
  }
  const tipo = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(r.mime) ? r.mime : 'application/octet-stream';
  const url = URL.createObjectURL(new Blob([u8], { type: tipo }));
  abrirFolha(r.nome || 'Documento', (corpo) => {
    if (tipo.indexOf('image/') === 0) corpo.appendChild(h('img', { src: url, alt: r.nome, class: 'documento-img' }));
    else corpo.appendChild(h('a', { class: 'btn btn-primario', href: url, target: '_blank', rel: 'noopener', download: r.nome }, 'Abrir o PDF'));
  }, { cheia: true, aoFechar: () => setTimeout(() => URL.revokeObjectURL(url), 60000) });
}

export { souMestre };
