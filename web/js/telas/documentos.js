/* Documentos (RF-18, RF-19, PO-06): enviar e abrir conforme permissão por tipo; apagar só o mestre;
 * leitura de extrato/fatura/holerite com IA vinculada → revisão → lançamentos (com conciliação, RF-26). */
import { h, v, moeda, dataBR, dataHoraBR, limpar, hoje, base64ParaBlob, mesCurto, mesNome } from '../util.js';
import { estado, pode, souMestre, visiveis, guardarArquivo, acao, salvar, nomePessoa, sincronizar } from '../dados.js';
import { cartao, vazio, abrirFolha, confirmar, avisar, seletor, botaoAcao, interruptor, campo, entrada, escolherArquivos } from '../ui.js';
import { verDocumento } from './lancar.js';
import { iaPara, lerDocumentoComIA } from '../ia.js';
import { categoriasApp } from '../calc.js';
import { comprimir } from '../leitura/imagem.js';

const C = window.Comum;
const NOMES = { nota: 'Notas fiscais', extrato: 'Extratos bancários', fatura: 'Faturas de cartão', holerite: 'Holerites', outros: 'Outros' };
const ORIGEM = { extrato: 'Extrato Bancário', fatura: 'Fatura Cartão', holerite: 'Holerite', nota: 'Recibo/Nota', outros: 'Manual' };

export function render(raiz) {
  const podeEnviar = C.TIPOS_DOC.filter((t) => pode('doc_' + t + '_enviar'));
  if (podeEnviar.length) {
    raiz.appendChild(cartao('Enviar documento', h('p', { class: 'texto-suave' }, 'PDF ou foto. Fica na pasta do Drive do mestre; só vê quem tem permissão.'),
      h('div', { class: 'linha-botoes' }, podeEnviar.map((t) => h('button', { class: 'btn btn-secundario', type: 'button', onclick: () => enviar(t) }, NOMES[t])))));
  }
  const docs = visiveis('documentos').sort((a, b) => String(b.enviadoEm).localeCompare(String(a.enviadoEm)));
  const tipos = C.TIPOS_DOC.filter((t) => pode('doc_' + t + '_ver'));
  if (!tipos.length) { raiz.appendChild(vazio('Seu acesso não inclui ver documentos.')); return; }
  const mesRef = (d) => d.competencia || String(d.enviadoEm || '').slice(0, 7);
  tipos.forEach((t) => {
    const lista = docs.filter((d) => d.tipo === t);
    if (!lista.length) return;
    const ultimo = lista.filter((d) => d.status !== 'apagado').map(mesRef).filter(Boolean).sort().pop();
    raiz.appendChild(cartao(NOMES[t] + (t !== 'nota' && t !== 'outros' && ultimo ? ' · último: ' + mesCurto(ultimo) : ''), lista.map((d) => h('div', { class: 'linha-doc' },
      h('div', null, h('strong', null, d.nome), h('br'), h('span', { class: 'texto-suave pequeno' }, d.status + ' · ' + nomePessoa(d.enviadoPor) + ' · ' + dataHoraBR(d.enviadoEm) +
        (d.lancamentos ? ' · ' + d.lancamentos + ' lançamento(s)' : '') + (d.observacoes ? ' · ' + d.observacoes : ''))),
      h('div', { class: 'linha-botoes' },
        d.status !== 'apagado' ? botaoAcao('Abrir', () => verDocumento(d.id), 'btn-fantasma') : null,
        d.status === 'aguardando leitura' && iaPara('documentos') && (souMestre() || pode('doc_' + d.tipo + '_enviar')) ? botaoAcao('Ler com IA', async () => {
          const r = await acao('documento_obter', { id: d.id }, { timeout: 90000 });
          await lerERevisar(base64ParaBlob(r.base64, r.mime), d);
        }, 'btn-fantasma') : null,
        souMestre() && d.status !== 'apagado' ? botaoAcao('Apagar', async () => {
          if (!(await confirmar('Apagar o arquivo "' + d.nome + '"? Ele vai para a lixeira do Drive do mestre. Os lançamentos que vieram dele continuam na planilha.', { ok: 'Apagar', perigo: true }))) return;
          await acao('documento_apagar', { id: d.id }); await sincronizar(); avisar('Documento apagado.');
        }, 'btn-fantasma') : null)))));
  });
  if (!docs.length) raiz.appendChild(vazio('Nenhum documento ainda.'));
  if (!iaPara('documentos') && podeEnviar.some((t) => t !== 'nota')) {
    if (tipos.some((t) => t !== 'nota')) raiz.appendChild(h('p', { class: 'nota' }, 'Extratos, faturas e holerites (pode ser print da prévia) ficam "aguardando leitura". Todo dia às 21h o computador confere com o que já está lançado e lança só o que faltar; quem tem IA no celular pode ler na hora.'));
  }
}

/** Mês de referência do documento (vira o nome do arquivo no Drive: "AA,MM", como nas pastas do Adrian).
 * Sugestão: extrato e holerite = mês anterior; fatura = mês atual (vencimento). */
function perguntarMes(tipo, quantos) {
  return new Promise((ok) => {
    const atual = hoje().slice(0, 7);
    let mes = tipo === 'fatura' ? atual : C.somarMeses(atual, -1);
    let feito = false;
    abrirFolha('Mês do ' + (tipo === 'fatura' ? 'vencimento da fatura' : tipo === 'holerite' ? 'holerite (competência)' : 'extrato'), (corpo, fechar) => {
      const opcoes = [];
      for (let k = -1; k < 14; k++) { const m = C.somarMeses(atual, -k); opcoes.push({ valor: m, rotulo: mesNome(m) }); }
      const comp = entrada({ placeholder: tipo === 'holerite' ? 'ex.: 13, plr, ferias (opcional)' : 'opcional', maxlength: '30', 'aria-label': 'Complemento do nome' });
      corpo.appendChild(campo('Mês', seletor(opcoes, mes, (x) => { mes = x; })));
      corpo.appendChild(campo('Complemento do nome', comp, 'O arquivo fica no Drive como "AA,MM" + complemento' + (quantos > 1 ? ' + número do print.' : '.')));
      corpo.appendChild(botaoAcao('Enviar', () => { feito = true; fechar(); ok({ competencia: mes, complemento: comp.value.trim() }); }));
    }, { aoFechar: () => { if (!feito) ok(null); } });
  });
}

async function enviar(tipo) {
  const varios = tipo === 'extrato' || tipo === 'fatura'; // prints da prévia: vários de uma vez
  const arqs = await escolherArquivos({ accept: 'application/pdf,image/*', multiple: varios });
  if (!arqs.length) return;
  for (const arq of arqs) {
    if (arq.size > 10 * 1024 * 1024 && arq.type === 'application/pdf') { avisar('PDF maior que 10 MB não é aceito.', 'erro'); return; }
    if (!/^image\//.test(arq.type) && arq.type !== 'application/pdf') { avisar('Use PDF ou foto.', 'erro'); return; }
  }
  const status = tipo === 'nota' || tipo === 'outros' ? 'anexo' : 'aguardando leitura';
  let ref = { competencia: '', complemento: '' };
  if (tipo === 'extrato' || tipo === 'fatura' || tipo === 'holerite') {
    ref = await perguntarMes(tipo, arqs.length);
    if (!ref) return;
  }
  let ultimo = null;
  for (let i = 0; i < arqs.length; i++) {
    const arq = arqs[i];
    const blob = /^image\//.test(arq.type) ? await comprimir(arq) : arq;
    const complemento = arqs.length > 1 ? ((ref.complemento || 'print') + ' ' + (i + 1)) : ref.complemento;
    const id = await guardarArquivo(blob, { tipo, nome: arq.name || (tipo + '_' + hoje()), status, competencia: ref.competencia, complemento });
    ultimo = { id, blob, nome: arq.name };
  }
  avisar(arqs.length > 1 ? arqs.length + ' arquivos na fila de envio.' : 'Documento na fila de envio.' +
    (status === 'aguardando leitura' && !iaPara('documentos') ? ' O computador confere e lança o que faltar na rotina das 21h.' : ''));
  if (arqs.length === 1 && status === 'aguardando leitura' && iaPara('documentos') && (await confirmar('Ler agora com a sua IA e gerar os lançamentos?', { ok: 'Ler agora', cancelar: 'Depois' }))) {
    await lerERevisar(ultimo.blob, { id: ultimo.id, tipo, nome: ultimo.nome });
  }
}

/** IA lê o documento → lista para revisão → lançamentos. */
async function lerERevisar(blob, doc) {
  const p = abrirFolha('Lendo o documento…', (c) => { c.appendChild(h('div', { class: 'carregando' })); c.appendChild(h('p', null, 'A IA está transcrevendo. Pode levar um minuto.')); }, { fixa: true });
  let r;
  try { r = await lerDocumentoComIA(blob, doc.tipo); } finally { p.fechar(); }
  const venc = (String(r.periodo).match(/(\d{2})\/(\d{2})\/(\d{4})/) || []);
  const mesVenc = venc.length ? venc[3] + '-' + venc[2] : '';
  const estabs = visiveis('estabelecimentos');
  const existentes = visiveis('lancamentos');
  const { categorias } = categoriasApp();
  const linhas = (r.movimentos || []).filter((m) => ['saida', 'desconto_em_folha', 'estorno', 'imposto'].indexOf(m.natureza) >= 0 && C.dataValida(m.data) && Number(m.valor) > 0).map((m) => {
    const ap = C.casarEstabelecimento(m.descricao, estabs);
    let data = m.data;
    if (m.parcela && mesVenc && C.mesDe(data) < mesVenc) data = mesVenc + '-01'; // RF-27: parcela no mês da fatura
    const valor = m.natureza === 'estorno' ? -Number(m.valor) : Number(m.valor);
    const dup = existentes.find((l) => Math.abs(Number(l.valor) - valor) < 0.01 && Math.abs(C.diffDias(l.data, m.data)) <= 4);
    let catSub = ap ? ap.categoria + '|' + ap.subcategoria : '';
    if (!catSub && m.natureza === 'imposto') catSub = /INSS/i.test(m.descricao) ? 'Impostos|INSS' : 'Impostos|IRRF';
    if (!catSub || (!categorias.includes(catSub.split('|')[0]) && !/^Impostos/.test(catSub))) catSub = catSub || 'Diversos|Diversos';
    return { m, data, valor, catSub, grupo: ap ? ap.grupo : 'Essencial', reconhecido: !!ap, dup, incluir: !dup,
      forma: doc.tipo === 'fatura' ? 'Crédito' : doc.tipo === 'holerite' ? 'Desconto em Folha' : /PIX/i.test(m.descricao) ? 'Pix' : 'Débito' };
  });
  const resumoHolerite = doc.tipo === 'holerite' && pode('holerites_editar') ? montarResumoHolerite(r) : null;
  abrirFolha('Revisar ' + (NOMES[doc.tipo] || 'documento').toLowerCase(), (corpo, fechar) => {
    const resumo = h('p', { class: 'texto' });
    const atualizarResumo = () => {
      const sel = linhas.filter((l) => l.incluir);
      resumo.textContent = sel.length + ' de ' + linhas.length + ' movimentos serão lançados · total ' + moeda(sel.reduce((a, l) => a + l.valor, 0)) +
        (r.total_documento ? ' · total do documento ' + moeda(r.total_documento) : '');
    };
    corpo.appendChild(resumo);
    if ((r.campos_incertos || []).length) corpo.appendChild(h('p', { class: 'nota alerta' }, 'A IA não leu com certeza: ' + r.campos_incertos.join(', ')));
    const { subs } = categoriasApp();
    const opcoes = [];
    categorias.forEach((c) => (subs[c] || []).forEach((s) => opcoes.push({ valor: c + '|' + s, rotulo: c + ' › ' + s })));
    ['Impostos|IRRF', 'Impostos|INSS'].forEach((x) => opcoes.push({ valor: x, rotulo: x.replace('|', ' › ') + ' (fora dos totais)' }));
    linhas.forEach((l) => {
      corpo.appendChild(h('div', { class: 'linha-revisao' + (l.dup ? ' duplicada' : '') },
        interruptor(dataBR(l.data) + ' · ' + l.m.descricao + (l.m.parcela ? ' (' + l.m.parcela + ')' : ''), l.incluir, (x) => { l.incluir = x; atualizarResumo(); }),
        h('div', { class: 'linha-revisao-det' }, v(l.valor), seletor(opcoes, l.catSub, (x) => { l.catSub = x; }), seletor(C.GRUPOS, l.grupo, (x) => { l.grupo = x; })),
        l.dup ? h('div', { class: 'pequeno texto-alerta' }, 'Parece já lançado: ' + l.dup.descricao + ' em ' + dataBR(l.dup.data) + ' (desmarcado para não duplicar)') : null,
        !l.reconhecido ? h('div', { class: 'pequeno texto-suave' }, 'Loja nova — confira a categoria') : null));
    });
    atualizarResumo();
    if (resumoHolerite) corpo.appendChild(painelHolerite(resumoHolerite));
    corpo.appendChild(h('div', { class: 'acoes' }, h('button', { class: 'btn btn-secundario', type: 'button', onclick: fechar }, 'Cancelar'),
      botaoAcao('Lançar selecionados', async () => {
        const sel = linhas.filter((l) => l.incluir);
        if (resumoHolerite && resumoHolerite.registrar) {
          if (!C.dataValida(resumoHolerite.dataCredito)) throw new Error('Informe a data do crédito do holerite (ou desmarque "Registrar em Holerites").');
          await salvar('holerites', { dataCredito: resumoHolerite.dataCredito, competencia: C.limitarTexto(resumoHolerite.competencia, 60), tipo: resumoHolerite.tipo,
            proventos: resumoHolerite.proventos, descontos: resumoHolerite.descontos, irrf: resumoHolerite.irrf, inss: resumoHolerite.inss, liquido: resumoHolerite.liquido,
            detalhe: resumoHolerite.detalhe, observacoes: 'Lido por IA — ' + (doc.nome || 'holerite') }, null);
        }
        for (const l of sel) {
          const [cat, sub] = l.catSub.split('|');
          await salvar('lancamentos', { data: l.data, descricao: C.limitarTexto(l.m.descricao + (l.m.parcela ? ' (parcela ' + l.m.parcela + ')' : ''), 200), grupo: l.grupo,
            categoria: cat, subcategoria: sub, forma: l.forma, origem: ORIGEM[doc.tipo] || 'Manual', valor: C.arred(l.valor),
            observacoes: (NOMES[doc.tipo] || 'Documento') + ' ' + (r.periodo || '') + ' — lido por IA', estabelecimento: C.limitarTexto(l.m.descricao, 120), documento: doc.id, conferir: !l.reconhecido }, null);
        }
        try { await sincronizar(); await acao('documento_status', { id: doc.id, status: 'lido', lancamentos: sel.length }); } catch (e) { avisar('Lançado; o status do documento atualiza na próxima sincronização.', 'erro'); }
        fechar(); avisar(sel.length + ' lançamentos gravados.');
      })));
  }, { cheia: true, fixa: true });
  void limpar; void estado;
}

/** Holerite lido pela IA → linha da aba Holerites (renda completa; só para quem tem "Holerites completos: editar"). Nada é inventado:
 * os totais são somas do que a IA transcreveu e a data do crédito vem marcada para conferir. */
function montarResumoHolerite(r) {
  const mov = (r.movimentos || []).filter((m) => Number(m.valor) > 0);
  const soma = (f) => C.arred(mov.filter(f).reduce((a, m) => a + Number(m.valor), 0));
  const ehIrrf = (m) => /IRRF|IMPOSTO\s+(DE\s+)?RENDA|^\s*I\.?R\.?(\s|$)/i.test(m.descricao);
  const proventos = soma((m) => m.natureza === 'provento');
  const descontos = soma((m) => m.natureza === 'desconto_em_folha' || m.natureza === 'imposto');
  const datas = mov.map((m) => m.data).filter((d) => C.dataValida(d)).sort();
  const linha = (m) => m.descricao + ' ' + moeda(m.valor);
  return {
    registrar: true, dataCredito: datas.length ? datas[datas.length - 1] : '', competencia: String(r.periodo || ''),
    tipo: /13|DECIMO|DÉCIMO/i.test(r.periodo || '') ? '13º salário' : /F[EÉ]RIAS/i.test(r.periodo || '') ? 'Férias' : /PLR|PARTICIPA/i.test(r.periodo || '') ? 'PLR' : 'Mensal',
    proventos, descontos, liquido: C.arred(proventos - descontos),
    irrf: soma((m) => m.natureza === 'imposto' && ehIrrf(m)), inss: soma((m) => m.natureza === 'imposto' && /INSS/i.test(m.descricao)),
    detalhe: C.limitarTexto('Proventos: ' + mov.filter((m) => m.natureza === 'provento').map(linha).join('; ') +
      ' | Descontos: ' + mov.filter((m) => m.natureza === 'desconto_em_folha' || m.natureza === 'imposto').map(linha).join('; '), 1000)
  };
}

function painelHolerite(x) {
  const inData = entrada({ type: 'date', value: x.dataCredito, onchange: (e) => { x.dataCredito = e.target.value; } });
  const inComp = entrada({ value: x.competencia, onchange: (e) => { x.competencia = e.target.value; } });
  const inTipo = seletor(['Mensal', 'Adiantamento', '13º salário', 'Férias', 'PLR', 'Rescisão', 'Outro'], x.tipo, (t) => { x.tipo = t; });
  return h('div', { class: 'cartao' },
    interruptor('Registrar também em Holerites (renda completa)', x.registrar, (on) => { x.registrar = on; }),
    h('div', { class: 'linha-valor' }, h('span', null, 'Proventos'), v(x.proventos)),
    h('div', { class: 'linha-valor' }, h('span', null, 'Descontos (IRRF ' + moeda(x.irrf) + ' · INSS ' + moeda(x.inss) + ')'), v(x.descontos)),
    h('div', { class: 'linha-valor' }, h('span', null, 'Líquido'), v(x.liquido)),
    campo('Data do crédito (confira)', inData), campo('Competência', inComp), campo('Tipo', inTipo),
    h('p', { class: 'nota' }, 'Só quem tem "Holerites completos" vê esta linha. Os descontos marcados acima continuam indo para Lançamentos.'));
}
