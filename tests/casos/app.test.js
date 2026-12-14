/* Testes do app (módulos do navegador): segurança da interface, leitura de cupom, divisão de nota, cálculos e assistente. */
import { h, adicionar } from '/web/js/util.js';
import { decodificarCodigo } from '/web/js/api.js';
import { interpretarCupom } from '/web/js/leitura/ocr.js';
import { interpretarQR } from '/web/js/leitura/qr.js';
import { dividirNota, comentarioDe, limparComentario } from '/web/js/telas/lancar.js';
import { parecidos } from '/web/js/telas/compras.js';
import { estado } from '/web/js/dados.js';
import { agregadosAtuais, totaisMes, metas, pendentesDoMes, previsoesTiradas, sugestoesComprasDe, possivelDuplicata, mediasMensais, compararComMesAnterior, inflacaoDe, ondeComprar, documentosFaltando } from '/web/js/calc.js';
import { interpretar, executar, ferramentasIA } from '/web/js/assistente-motor.js';
import { responderComFerramentas, escolherModeloGemini, lerNotaComIA, custoUSD, registrarUso, resumoUso, iaPara, saldoEstimado } from '/web/js/ia.js';

const C = window.Comum;
const ARQUIVOS_APP = ['util.js', 'db.js', 'transporte.js', 'api.js', 'dados.js', 'calc.js', 'ui.js', 'icones.js', 'main.js', 'ia.js', 'assistente-motor.js', 'config.js',
  'leitura/imagem.js', 'leitura/bibliotecas.js', 'leitura/qr.js', 'leitura/ocr.js',
  'telas/partes.js', 'telas/inicio.js', 'telas/mensal.js', 'telas/categoria.js', 'telas/lancar.js', 'telas/compras.js', 'telas/assistente.js', 'telas/mais.js',
  'telas/metas.js', 'telas/pessoas.js', 'telas/documentos.js', 'telas/aprendizado.js', 'telas/ajustes.js', 'telas/pendencias.js', 'telas/lancamentos.js',
  'telas/transcrever.js', 'telas/holerites.js', 'telas/melhorias.js', 'telas/entrada.js', 'telas/bloqueio.js'];

teste('app: nenhum arquivo usa innerHTML/eval/document.write (XSS)', async () => {
  const proibidos = /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|setTimeout\(\s*['"`]|\.append\(/;
  for (const f of ARQUIVOS_APP) {
    const src = (await (await fetch('/web/js/' + f, { cache: 'no-store' })).text())
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1'); // ignora comentários
    const m = src.match(proibidos);
    ok(!m, f + ' contém "' + (m && m[0]) + '"');
  }
});

teste('app: service worker lista todos os arquivos do app (abre offline)', async () => {
  const sw = await (await fetch('/web/sw.js', { cache: 'no-store' })).text();
  ARQUIVOS_APP.forEach((f) => ok(sw.indexOf("'js/" + f + "'") >= 0, 'sw.js não guarda js/' + f));
  ok(/const CACHE_VERSAO = 'cg-[0-9a-f]{12}'/.test(sw), 'versão do cache montada');
});

teste('app: texto de usuário nunca vira HTML; links javascript: são descartados', () => {
  const el = h('div', null, '<img src=x onerror=alert(1)>', null, false, undefined);
  igual(el.children.length, 0, 'sem elementos criados');
  igual(el.textContent, '<img src=x onerror=alert(1)>');
  ok(!h('a', { href: 'javascript:alert(1)' }).hasAttribute('href'), 'href javascript: bloqueado');
  ok(!h('a', { href: ' JaVaScRiPt:alert(1)' }).hasAttribute('href'), 'variação de caixa bloqueada');
  ok(!h('img', { src: 'data:text/html,<script>' }).hasAttribute('src'), 'data: não-imagem bloqueado');
  ok(h('img', { src: 'blob:http://x/1' }).hasAttribute('src'), 'blob: permitido');
  igual(adicionar(h('div'), null, 'a', undefined, false).textContent, 'a', 'adicionar ignora null');
});

teste('app: código de convite — só aceita porteiro do Google e formato exato', () => {
  const b64 = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const bom = 'CG1.' + b64('https://script.google.com/macros/s/AKfycbABCDEFGHIJ1234/exec') + '.' + 'a'.repeat(32);
  igual(decodificarCodigo(bom).url, 'https://script.google.com/macros/s/AKfycbABCDEFGHIJ1234/exec');
  igual(decodificarCodigo('  ' + bom.slice(0, 20) + '\n' + bom.slice(20) + ' ').segredo, 'a'.repeat(32), 'aceita quebra de linha do e-mail');
  igual(decodificarCodigo('https://app.exemplo.com/#convite=' + encodeURIComponent(bom)).segredo, 'a'.repeat(32), 'aceita o link inteiro');
  igual(decodificarCodigo('CG1.' + b64('https://evil.com/macros/s/x/exec') + '.' + 'a'.repeat(32)), null, 'porteiro falso');
  igual(decodificarCodigo('CG1.' + b64('https://script.google.com.evil.com/macros/s/AKfycbABCDEFGHIJ/exec') + '.' + 'a'.repeat(32)), null);
  igual(decodificarCodigo('CG1.' + b64('https://script.google.com/macros/s/AKfycbABCDEFGHIJ1234/exec') + '.ZZZ'), null, 'segredo inválido');
  igual(decodificarCodigo('qualquer coisa'), null);
});

teste('app: QR da NFC-e → endereço e chave', () => {
  const q = interpretarQR('https://sat.sef.sc.gov.br/nfce/consulta?p=42260112345678000190650010000001231000000013|2|1|1|000000');
  igual(q.chave, '42260112345678000190650010000001231000000013');
  igual(interpretarQR('texto qualquer'), null);
});

teste('app: OCR de cupom — formatos de uma e duas linhas, erros típicos (K6, 1.660, "6, 64")', () => {
  const r = interpretarCupom('RUA EXEMPLO 1 MERCADO MAR CIA LTDA\n1 3465 BATATA LAVADA KG PROMOCAO 1.660 K6 4,99 8,28\n; 2 1043 CEBOLA K6 PROMOCAO 1,440 K6 4,99 7,19\nA 3 98 CEBOLA ROXA KG 0,665 K6 9,99 6, 64\nValor total) R$ 22,11\nNFCe 12.345 Serie 1 05/03/2026 10:00:00\n422601123456780001906500100000012310 00000013');
  igual(r.itens.map((i) => [i.descricao, i.quantidade, i.valorTotal]), [['BATATA LAVADA KG PROMOCAO', 1.66, 8.28], ['CEBOLA KG PROMOCAO', 1.44, 7.19], ['CEBOLA ROXA KG', 0.665, 6.64]]);
  igual([r.total, r.data, r.cnpj], [22.11, '2026-03-05', ''], 'não confunde a chave com CNPJ');
  const d = interpretarCupom('MERCADO X LTDA\nCNPJ: 11.222.333/0001-81\n1 5465 BATATA KG\n1,660 KG 4,99 8,28\nLEITE 2 UN x 9,69 19,38\nVALOR A PAGAR R$ 27,66');
  igual(d.itens.length, 2); igual(d.cnpj, '11222333000181'); igual(d.total, 27.66);
  igual(interpretarCupom('').itens, []);
});

teste('app: dividir nota rateia o desconto e soma exatamente o pago', () => {
  const f = { total: '100,00', catSub: 'Alimentação|Mercado', grupo: 'Essencial', itens: [
    { valorTotal: 60, grupo: 'Essencial' }, { valorTotal: 30, grupo: 'Essencial' }, { valorTotal: 13.33, grupo: 'Não essencial' }] };
  const p = dividirNota(f);
  igual(p.length, 2);
  perto(p.reduce((a, x) => a + x.valor, 0), 100, 'soma = pago');
  perto(p.find((x) => x.grupo === 'Não essencial').valor, 12.9, 'desconto proporcional');
  igual(dividirNota({ total: '55,10', catSub: 'Carro|Combustível', grupo: 'Essencial', itens: [] }), [{ catSub: 'Carro|Combustível', grupo: 'Essencial', valor: 55.1, itens: [] }]);
});

function estadoFicticio() {
  const mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
  estado.taxonomia = C.taxonomiaPadrao();
  estado.agregados = { meses: { [mes]: { 'Alimentação|Mercado': [100, 20, 2], 'Moradia|Luz': [-50, 0, 1] } }, origens: {} };
  estado.padroes = [];
  estado.permissoes = C.permissoesTotais();
  ['lancamentos', 'metas', 'ajustes', 'itens'].forEach((t) => { estado.t[t] = new Map(); });
  return mes;
}

teste('app: estratégia de compra compara tudo numa loja, 2 lojas e cada item no mais barato', () => {
  const mes = estadoFicticio();
  const d = mes + '-01';
  const pr = [['Arroz', 'A', 20], ['Arroz', 'B', 25], ['Arroz', 'C', 18], ['Café', 'A', 30], ['Café', 'B', 22], ['Leite', 'A', 5], ['Leite', 'B', 6], ['Leite', 'C', 4.5]];
  pr.forEach(([p, l, v], i) => estado.t.itens.set('I' + i, { id: 'I' + i, data: d, produto: p, estabelecimento: l, quantidade: 1, valorTotal: v }));
  const r = ondeComprar([{ item: 'Arroz' }, { item: 'Café' }, { item: 'Leite' }]);
  const e = r.estrategia;
  igual([e.uma.lojas[0].loja, e.uma.total], ['B', 53], 'B tem os 3 itens e é a mais barata entre as completas');
  igual([e.par.total, e.par.economia], [44.5, 8.5], 'par B+C: café na B, arroz e leite na C');
  igual(e.cadaItem, null, 'com 3 lojas não fica mais barato que o melhor par');
});

teste('app: aviso do mestre a partir do dia 11 quando falta extrato/holerite do mês anterior (sem e-mail)', () => {
  estadoFicticio();
  estado.t.documentos = new Map();
  igual(documentosFaltando('2026-12-10').faltam, [], 'antes do dia 11 não avisa');
  igual(documentosFaltando('2026-12-11'), { mes: '2026-11', faltam: ['extrato', 'holerite'] });
  estado.t.documentos.set('D1', { id: 'D1', tipo: 'extrato', competencia: '2026-11', status: 'aguardando leitura' });
  estado.t.documentos.set('D2', { id: 'D2', tipo: 'holerite', competencia: '2026-10', status: 'lido' });
  igual(documentosFaltando('2026-12-20').faltam, ['holerite']);
  estado.t.documentos.set('D3', { id: 'D3', tipo: 'holerite', competencia: '2026-11', status: 'apagado' });
  igual(documentosFaltando('2026-12-20').faltam, ['holerite'], 'apagado não conta');
});

teste('app: totais somam pendências locais e nunca mostram categoria negativa (RF-42)', () => {
  const mes = estadoFicticio();
  estado.t.lancamentos.set('L1', { id: 'L1', data: mes + '-02', descricao: 'x', grupo: 'Essencial', categoria: 'Alimentação', subcategoria: 'Mercado', valor: 30, _local: 'criado' });
  estado.t.lancamentos.set('L2', { id: 'L2', data: mes + '-02', descricao: 'y', grupo: 'Essencial', categoria: 'Alimentação', subcategoria: 'Mercado', valor: 25, _local: 'excluido',
    _base: { id: 'L2', data: mes + '-02', descricao: 'y', grupo: 'Essencial', categoria: 'Alimentação', subcategoria: 'Mercado', valor: 25 } });
  estado.t.lancamentos.set('L3', { id: 'L3', data: mes + '-03', descricao: 'imp', grupo: 'Essencial', categoria: 'Impostos', subcategoria: 'IRRF', valor: 999, _local: 'criado' });
  const t = totaisMes(agregadosAtuais(), mes);
  perto(t.porCat['Alimentação'].valor, 125, '120 + 30 − 25');
  igual(t.porCat['Moradia'].valor, 0, 'estorno não deixa negativo na tela');
  ok(!t.porCat['Impostos'], 'imposto fora dos totais');
  perto(t.total, 125);
});

teste('app: meta do mês = soma das metas de categoria (ou das subcategorias)', () => {
  estadoFicticio();
  estado.t.metas.set('M1', { id: 'M1', categoria: 'Alimentação', subcategoria: '', valor: 1000 });
  estado.t.metas.set('M2', { id: 'M2', categoria: 'Moradia', subcategoria: 'Luz', valor: 300 });
  estado.t.metas.set('M3', { id: 'M3', categoria: 'Moradia', subcategoria: 'Água', valor: 100 });
  estado.t.metas.set('M4', { id: 'M4', categoria: 'Alimentação', subcategoria: 'Padaria', valor: 50 });
  const m = metas();
  igual(m.porCat, { 'Alimentação': 1000, 'Moradia': 400 });
  igual(m.total, 1400);
});

teste('app: duplicata = mesma data, valor e estabelecimento (RF-52)', () => {
  const mes = estadoFicticio();
  estado.t.lancamentos.set('L9', { id: 'L9', data: mes + '-05', descricao: 'Mercado Sol - mercado', estabelecimento: 'MERCADO SOL', valor: 87.3, categoria: 'Alimentação', subcategoria: 'Mercado' });
  ok(possivelDuplicata({ data: mes + '-05', valor: 87.3, estabelecimento: 'Mercado Sol' }), 'achou');
  ok(!possivelDuplicata({ data: mes + '-05', valor: 87.31, estabelecimento: 'Mercado Sol' }), 'valor diferente');
  ok(!possivelDuplicata({ data: mes + '-06', valor: 87.3, estabelecimento: 'Mercado Sol' }), 'data diferente');
});

teste('app: preço do mês = média de TODAS as lojas; comparação com o mês anterior (ou o último com compra)', () => {
  const it = (data, loja, u, extra) => Object.assign({ data, produto: 'Leite', estabelecimento: loja, quantidade: 1, valorUnitario: u, valorTotal: u }, extra || {});
  const medias = mediasMensais([it('2026-09-03', 'Mercado Sol', 4), it('2026-10-02', 'Mercado Sol', 5), it('2026-10-20', 'Mercado Mar', 6), it('2026-10-25', 'Mercado Rio', 7)]);
  const out = compararComMesAnterior(medias, { produto: 'leite', valorUnitario: 6.6 }, '2026-11-10');
  igual([out.mes, out.mesAnterior, out.lojas, out.compras], ['2026-10', true, 3, 3]);
  perto(out.media, 6, 'média de 5, 6 e 7 em lojas diferentes');
  perto(out.variacao, 10, '6,60 contra a média de 6,00');
  const salto = compararComMesAnterior(medias, { produto: 'Leite', valorUnitario: 6 }, '2026-12-01');
  igual([salto.mes, salto.mesAnterior], ['2026-10', false], 'sem compra em novembro → último mês com compra, sinalizado');
  ok(!compararComMesAnterior(medias, { produto: 'Leite', valorUnitario: 4 }, '2026-09-15'), 'sem histórico antes → sem comparação');
  ok(!compararComMesAnterior(medias, { produto: 'Leite', valorUnitario: 19.9 }, '2026-11-10'), 'mais que o dobro da média: provável outra embalagem, não compara');
  const kg = mediasMensais([it('2026-10-02', 'Mercado Sol', 30, { produto: 'Queijo', valorPadrao: 60, unidadePadrao: 'R$/kg' }), it('2026-10-05', 'Mercado Sol', 9, { produto: 'Queijo' })]);
  igual(kg.size, 2, 'R$/kg e preço por item não se misturam');
});

teste('app: inflação mês a mês encadeada, com todas as lojas e sem contar alta duas vezes', () => {
  const it = (data, produto, loja, u, total, un) => ({ data, produto, estabelecimento: loja, quantidade: 1, valorUnitario: u, valorTotal: total || u,
    valorPadrao: un === '' ? '' : u, unidadePadrao: un === '' ? '' : (un || 'R$/kg') });
  const itens = [
    it('2026-08-10', 'Arroz', 'Mercado Sol', 10, 100), it('2026-09-10', 'Arroz', 'Mercado Mar', 11, 100), it('2026-10-10', 'Arroz', 'Mercado Rio', 11, 100),
    it('2026-08-12', 'Café', 'Mercado Sol', 20, 150), it('2026-10-12', 'Café', 'Mercado Sol', 24, 150),
    it('2026-09-05', 'Bala', 'Mercado Sol', 1, 50, ''), it('2026-10-05', 'Bala', 'Mercado Sol', 6.5, 50, ''),   // sem tamanho: fica de fora
    it('2026-09-06', 'Queijo', 'Mercado Sol', 50, 80), it('2026-10-06', 'Queijo', 'Mercado Sol', 140, 80)      // +180%: embalagem diferente, descartado
  ];
  const inf = inflacaoDe(itens, '2026-10', 3);
  const porMes = Object.fromEntries(inf.serie.map((s) => [s.mes, s]));
  perto(porMes['2026-09'].variacao, 10, 'set: só o arroz (+10%) — café não comprado não entra');
  igual(porMes['2026-09'].produtos, 1);
  perto(porMes['2026-10'].variacao, 10, 'out: arroz 0% e café +20% (contra agosto, carregado) com pesos iguais');
  perto(inf.acum3.variacao, 21, '1,10 × 1,10 encadeado');
  const cafe = inf.linhas.find((l) => l.produto === 'Café');
  igual(cafe.anterior.mes, '2026-08');
  perto(cafe.varAnterior, 20);
  igual([inf.semTamanho, inf.descartados], [1, 1], 'produto sem tamanho e salto implausível ficam fora');
  ok(!inf.linhas.some((l) => l.produto === 'Bala'), 'sem tamanho não aparece na lista');
  igual(inf.linhas.find((l) => l.produto === 'Queijo').varAnterior, null, 'salto implausível não vira "maior alta"');
});

teste('app: "não vem este mês" tira a previsão só do mês atual', () => {
  const mes = estadoFicticio();
  estado.padroes = [{ tipo: 'fixa', chave: 'fixa:Moradia|Condomínio', categoria: 'Moradia', subcategoria: 'Condomínio', valor: 530, dia: 28, presenca: '12/12' }];
  igual(pendentesDoMes(agregadosAtuais()).length, 1);
  estado.t.ajustes.set('A1', { id: 'A1', mes: C.somarMeses(mes, -1), chave: 'fixa:Moradia|Condomínio', acao: 'ignorar' });
  igual(pendentesDoMes(agregadosAtuais()).length, 1, 'ajuste de outro mês não vale');
  estado.t.ajustes.set('A2', { id: 'A2', mes, chave: 'fixa:Moradia|Condomínio', acao: 'ignorar' });
  igual(pendentesDoMes(agregadosAtuais()).length, 0);
  const t = previsoesTiradas(agregadosAtuais());
  igual(t.map((x) => [x.subcategoria, x.valor, x.ajusteId, x.tirada]), [['Condomínio', 530, 'A2', true]], 'tirada aparece para poder desfazer');
});

teste('app: assistente entende período, categoria, forma e recusa renda', () => {
  estadoFicticio();
  const mes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).slice(0, 7);
  let q = interpretar('Quanto gastei com mercado este mês?');
  igual([q.intencao, q.categoria, q.subcategoria, q.mes_inicio], ['total', 'Alimentação', 'Mercado', mes]);
  q = interpretar('paguei a conta de luz de janeiro?');
  igual([q.intencao, q.subcategoria, q.mes_inicio.slice(5)], ['pagou', 'Luz', '01']);
  ok(q.mes_inicio <= mes, 'janeiro sem ano = o último janeiro');
  igual(interpretar('quanto saiu de pix no mês passado').forma, 'Pix');
  igual(interpretar('quanto saiu de pix no mês passado').mes_inicio, C.somarMeses(mes, -1));
  igual(interpretar('qual o meu salário?').intencao, 'fora_do_escopo');
  igual(interpretar('quanto paguei de imposto').intencao, 'fora_do_escopo');
  igual(executar({ intencao: 'fora_do_escopo' }).tipo, 'recusa');
  igual(executar(interpretar('quanto gastei com mercado este mês')).texto.indexOf('R$') > 0, true);
});

teste('app: assistente lembra a pergunta anterior (e em outubro? quais foram? e no restaurante?)', () => {
  estadoFicticio();
  const q1 = interpretar('quanto gastei com mercado em outubro?');
  igual([q1.subcategoria, q1.mes_inicio.slice(5)], ['Mercado', '10']);
  const q2 = interpretar('e em novembro?', q1);
  igual([q2.intencao, q2.subcategoria, q2.mes_inicio.slice(5)], ['total', 'Mercado', '11'], 'troca só o mês');
  const q3 = interpretar('quais foram?', q2);
  igual([q3.intencao, q3.subcategoria, q3.mes_inicio], ['listar', 'Mercado', q2.mes_inicio], 'lista o que acabou de somar');
  const q4 = interpretar('e no restaurante?', q2);
  igual([q4.subcategoria, q4.mes_inicio], ['Restaurante', q2.mes_inicio], 'troca só a categoria');
  const q5 = interpretar('quanto paguei de pix em janeiro', q2);
  igual([q5.forma, q5.subcategoria, q5.mes_inicio.slice(5)], ['Pix', '', '01'], 'pergunta completa nova não herda nada');
  const hj = interpretar('quanto gastei hoje');
  ok(hj.dia_inicio && hj.dia_inicio === hj.dia_fim, 'hoje');
  igual(interpretar('gastei mais que o mês passado com mercado?').intencao, 'comparar');
  igual(interpretar('gastei mais que o mês passado com mercado?').mes_inicio, estadoFicticio(), 'este mês contra o anterior');
  ok(/contra/.test(executar(interpretar('comparar mercado deste mês')).texto), 'comparação responde os dois meses');
  igual(interpretar('quanto foi de lanche este mês').subcategoria, 'Restaurante');
});

function estadoComItens() {
  const mes = estadoFicticio();
  estado.t.estabelecimentos = new Map();
  const ant = C.somarMeses(mes, -1);
  const L = (id, d, desc, cat, sub, v, est) => estado.t.lancamentos.set(id, { id, data: d, descricao: desc, grupo: 'Essencial', categoria: cat, subcategoria: sub, valor: v, estabelecimento: est || '', forma: 'Crédito', observacoes: '' });
  L('L1', ant + '-10', 'Giassi', 'Alimentação', 'Mercado', 120, 'Giassi');
  L('L2', ant + '-20', 'Fort Atacadista', 'Alimentação', 'Mercado', 80, 'Fort');
  L('L3', ant + '-21', 'Posto Tal', 'Carro', 'Combustível', 250, 'Posto Tal');
  const I = (id, d, prod, v, l, est, cat) => estado.t.itens.set(id, { id, data: d, produto: prod, descricao: prod.toUpperCase(), quantidade: 1, valorTotal: v, lancamento: l || '', estabelecimento: est, categoria: cat || 'Alimentação' });
  I('I1', ant + '-10', 'Detergente', 3.96, 'L1', 'Giassi');
  I('I2', ant + '-10', 'Amaciante', 21.9, 'L1', 'Giassi');
  I('I3', ant + '-10', 'Leite', 5.49, 'L1', 'Giassi');
  I('I4', ant + '-20', 'Leite', 4.99, 'L2', 'Fort');
  I('I5', ant + '-20', 'Shampoo', 30, 'L2', 'Fort', 'Diversos');
  I('I6', ant + '-21', 'Palheta Limpador', 16.99, 'L3', 'Posto Tal', 'Carro');
  return { mes, ant };
}

teste('app: assistente entende produtos das notas ("tem produto de limpeza em Alimentação?")', () => {
  const { ant } = estadoComItens();
  const q = interpretar('Dentro da categoria alimentação, tem produtos de limpeza?');
  igual([q.intencao, q.categoria, q.grupos, q.todoPeriodo], ['itens_existe', 'Alimentação', ['limpeza'], true]);
  const r = executar(q);
  ok(/^Sim\. 2 item/.test(r.texto), r.texto);
  ok(/25,86/.test(r.texto), 'soma detergente + amaciante: ' + r.texto);
  ok(r.linhas.some((l) => /Detergente/.test(l)) && !r.linhas.some((l) => /Palheta|Leite/.test(l)), 'só limpeza; palheta do carro fora');
  ok(/Não/.test(executar(interpretar('tem produtos de limpeza em moradia?')).texto), 'nenhum em Moradia');
  const p = executar(interpretar('qual o preço do leite?'));
  ok(/mais barato: Fort/.test(p.texto), p.texto);
  const u = executar(interpretar('quando comprei detergente pela última vez?'));
  ok(u.texto.indexOf(ant.slice(5, 7) + '/' + ant.slice(0, 4)) > 0 && /Giassi/.test(u.texto), u.texto);
  igual(interpretar('quanto gastei com café').subcategoria, 'Restaurante', 'café sem palavra de produto continua Restaurante');
});

teste('app: assistente não chuta total quando não entende; agrupa, média e contagem', () => {
  const { ant } = estadoComItens();
  const r = executar(interpretar('quanto gastei com xablau em alimentação?'));
  ok(/^Não encontrei "xablau".*considerei só Alimentação/.test(r.texto), r.texto);
  ok(/^Não encontrei "xablau"/.test(executar(interpretar('xablau?')).texto), 'sem nada entendido');
  const g = executar(interpretar('em que gastei mais no mês passado?'));
  igual(g.linhas[0].indexOf('Carro'), 0, 'Carro primeiro');
  const lj = executar(interpretar('onde gastei mais com mercado no mês passado?'));
  ok(/^Giassi/.test(lj.linhas[0]), lj.linhas[0]);
  ok(/^2 lançamento/.test(executar(interpretar('quantas vezes fui ao mercado no mês passado?')).texto));
  igual(interpretar('qual a média de mercado?').intencao, 'media');
  const sh = executar(interpretar('quanto gastei com shampoo ' + ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(ant.slice(5)) - 1] + '?'));
  ok(/30,00/.test(sh.texto), sh.texto);
});

teste('app: assistente com IA usa ferramentas e os números vêm do app (fetch simulado)', async () => {
  estadoComItens();
  const f = ferramentasIA();
  const r1 = f.executar('consultar_itens', { categoria: 'Alimentacao', grupos_produto: ['limpeza'], agrupar_por: 'produto' });
  igual([r1.quantidade, r1.total], [2, 25.86]);
  igual(f.executar('consultar_lancamentos', { agrupar_por: 'categoria', limite: 0 }).grupos[0].chave, 'Carro');
  let erro = '';
  try { f.executar('consultar_lancamentos', { categoria: 'Salário' }); } catch (e) { erro = e.message; }
  ok(/desconhecida/.test(erro));
  const original = window.fetch, iaAntes = estado.ia;
  const pedidos = [];
  window.fetch = async (url, op) => {
    const corpo = JSON.parse(op.body); pedidos.push(corpo);
    const resp = pedidos.length === 1
      ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu1', name: 'consultar_itens', input: { grupos_produto: ['limpeza'], categoria: 'Alimentação' } }] }
      : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sim, R$ 25,86.' }] };
    return { ok: true, status: 200, json: async () => resp };
  };
  estado.ia = { chave: 'teste', modelo: 'claude-opus-5-5' };
  try {
    const r = await responderComFerramentas('tem limpeza em alimentação?', [{ de: 'eu', texto: 'oi' }, { de: 'app', texto: 'olá' }], f);
    igual([r.texto, r.consultas], ['Sim, R$ 25,86.', 1]);
    igual(pedidos[0].model, 'claude-haiku-5-5');
    igual(pedidos[0].messages.map((m) => m.role), ['user', 'assistant', 'user']);
    const res = pedidos[1].messages[pedidos[1].messages.length - 1].content[0];
    igual([res.type, res.tool_use_id, JSON.parse(res.content).total], ['tool_result', 'tu1', 25.86]);
  } finally { window.fetch = original; estado.ia = iaAntes; }
});

teste('app: Gemini gratuito — escolhe o Flash mais novo, usa ferramentas e entra quando o Claude falha (fetch simulado)', async () => {
  estadoComItens();
  const f = ferramentasIA();
  const original = window.fetch, iaAntes = estado.ia, gAntes = estado.iaGemini;
  const pedidos = [];
  const resp = (status, corpo) => ({ ok: status < 400, status, json: async () => corpo });
  window.fetch = async (url, op) => {
    pedidos.push({ url, corpo: op && op.body ? JSON.parse(op.body) : null, cab: op && op.headers });
    if (/api\.anthropic\.com/.test(url)) return resp(401, { error: { type: 'authentication_error' } });
    if (/\/models\?/.test(url)) return resp(200, { models: ['gemini-3.1-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3-flash-preview', 'gemini-4-carbon']
      .map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
    const n = pedidos.filter((p) => /generateContent/.test(p.url)).length;
    if (n === 1) return resp(200, { candidates: [{ content: { role: 'model', parts: [{ functionCall: { id: 'c1', name: 'consultar_itens', args: { grupos_produto: ['limpeza'] } }, thoughtSignature: 'xyz' }] } }] });
    return resp(200, { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: 'Sim, R$ 25,86.' }] } }] });
  };
  try {
    estado.iaGemini = { chave: 'AIzaTESTE' };
    igual(await escolherModeloGemini('AIzaTESTE'), 'gemini-3.8-flash', 'Flash estável mais novo (sem lite/preview)');
    estado.ia = { chave: 'sk-ant-teste', modelo: 'claude-opus-5-5' }; // Claude recusa (401) → cai no Gemini
    const r = await responderComFerramentas('tem limpeza?', [], f);
    igual([r.texto, r.consultas, r.provedor], ['Sim, R$ 25,86.', 1, 'gemini']);
    const g = pedidos.filter((p) => /generateContent/.test(p.url));
    ok(/gemini-3\.8-flash:generateContent$/.test(g[0].url), g[0].url);
    igual(g[0].cab['x-goog-api-key'], 'AIzaTESTE', 'chave no cabeçalho, não na URL');
    ok(!JSON.stringify(g[0].corpo.tools).includes('additionalProperties'), 'esquema sem additionalProperties');
    const volta = g[1].corpo.contents;
    igual(volta[1].parts[0].thoughtSignature, 'xyz', 'devolve a volta do modelo intacta');
    const fr = volta[2].parts[0].functionResponse;
    igual([fr.name, fr.id, fr.response.resultado.total], ['consultar_itens', 'c1', 25.86]);
  } finally { window.fetch = original; estado.ia = iaAntes; estado.iaGemini = gAntes; }
});

teste('app: Gemini lê nota em JSON e tenta o formato antigo se o campo novo não existir (fetch simulado)', async () => {
  const original = window.fetch, iaAntes = estado.ia, gAntes = estado.iaGemini;
  const corpos = [];
  window.fetch = async (url, op) => {
    const c = JSON.parse(op.body); corpos.push(c);
    if (c.generationConfig.responseJsonSchema) return { ok: false, status: 400, json: async () => ({ error: { code: 400, message: 'Invalid JSON payload received. Unknown name "responseJsonSchema"' } }) };
    const nota = { estabelecimento: 'MERCADO X', cnpj: '', data: '2026-12-13', total: 10.5, desconto: 0, forma_pagamento: 'Pix',
      itens: [{ descricao: 'LEITE', produto: 'Leite', quantidade: 2, unidade: 'UN', valor_unitario: 5.25, valor_total: 10.5 }], campos_incertos: [] };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '```json\n' + JSON.stringify(nota) + '\n```' }] } }] }) };
  };
  try {
    estado.ia = null; estado.iaGemini = { chave: 'AIzaTESTE', modelo: 'gemini-3.8-flash' };
    const r = await lerNotaComIA([new Blob(['x'], { type: 'image/jpeg' })]);
    igual([r.total, r.itens.length, r.formas[0], r.data], [10.5, 1, 'Pix', '2026-12-13']);
    igual(corpos.length, 2);
    ok(corpos[1].generationConfig.responseSchema && !JSON.stringify(corpos[1].generationConfig.responseSchema).includes('additionalProperties'));
    igual(corpos[0].contents[0].parts[0].inlineData.mimeType, 'image/jpeg');
  } finally { window.fetch = original; estado.ia = iaAntes; estado.iaGemini = gAntes; }
});

teste('app: lista de compras sugere parecidos do histórico (começo primeiro, sem acento, mais comprados antes)', () => {
  const L = (nome, n) => ({ chave: C.normalizar(nome), nome, n });
  const lista = [L('Leite condensado', 2), L('Leite', 9), L('Doce de leite', 5), L('Pão de queijo', 1), L('Café', 4), L('Açúcar', 3)];
  igual(parecidos(lista, 'lei').map((p) => p.nome), ['Leite', 'Leite condensado', 'Doce de leite']);
  igual(parecidos(lista, 'acu').map((p) => p.nome), ['Açúcar'], 'sem acento');
  igual(parecidos(lista, 'pao qu').map((p) => p.nome), ['Pão de queijo'], 'várias palavras');
  igual(parecidos(lista, 'xyz'), []);
});

teste('app: contador de gasto da IA e escolha de onde usar (assistente sim, notas não)', async () => {
  const antes = { ia: estado.ia, g: estado.iaGemini, usos: estado.iaUsos, uso: estado.iaUso, cr: estado.iaCredito };
  try {
    igual(Math.round(custoUSD('claude-haiku-5-5', 50000, 50000) * 1000) / 1000, 0.03);
    igual(Math.round(custoUSD('claude-haiku-5-5', 200000, 0) * 100) / 100, 0.1, 'acima de 100 mil tokens de entrada usa a 2ª tabela');
    igual(custoUSD('claude-opus-5-5', 1000, 1000), 0.024);
    igual(custoUSD('modelo-desconhecido', 1000, 1000), 0);
    const mes = new Date().toISOString().slice(0, 7);
    estado.iaUso = { mes: '2000-01', usos: { 'claude|assistente': { n: 3, entrada: 1, saida: 1, usd: 0.5 } } };
    await registrarUso('claude', 'assistente', 5000, 400, 0.0007);
    await registrarUso('claude', 'assistente', 5000, 400, 0.0007);
    await registrarUso('gemini', 'notas', 3000, 900, 0);
    const r = resumoUso();
    igual([r.mes, r.n, Math.round(r.usd * 10000), r.anterior.mes, r.anterior.usd], [mes, 3, 14, '2000-01', 0.5], 'mês virou: zera e guarda o anterior');
    estado.ia = { chave: 'sk-ant-x' }; estado.iaGemini = null;
    estado.iaUsos = { notas: false, documentos: true };
    igual([iaPara('assistente'), iaPara('notas'), iaPara('documentos')], [true, false, true]);
    estado.iaUsos = null;
    igual([iaPara('assistente'), iaPara('notas'), iaPara('documentos')], [true, false, false], 'padrão: só o Assistente');
    estado.iaCredito = { usd: 5, base: estado.iaUso.acumulado, desde: '2026-12-14' };
    await registrarUso('claude', 'assistente', 10000, 1000, 0.25);
    igual(Math.round(saldoEstimado().saldo * 100) / 100, 4.75, 'saldo = comprado − gasto desde que informou');
    estado.ia = null;
    igual(iaPara('assistente'), false, 'sem chave nenhuma, nada');
  } finally { estado.ia = antes.ia; estado.iaGemini = antes.g; estado.iaUsos = antes.usos; estado.iaUso = antes.uso; estado.iaCredito = antes.cr; }
});

teste('app: "costuma acabar" só sugere compra de rotina (melhoria de 14/12/2026)', () => {
  const hj = '2026-12-14';
  const itens = [];
  const lancs = new Map();
  const add = (produto, cat, sub, datas, extra) => datas.forEach((d, i) => {
    const lid = 'L' + produto + i;
    lancs.set(lid, { id: lid, categoria: cat, subcategoria: sub });
    itens.push(Object.assign({ produto, categoria: cat, data: d, valorTotal: 10, quantidade: 1, lancamento: lid }, extra || {}));
  });
  add('Leite', 'Alimentação', 'Mercado', ['2026-10-01', '2026-10-15', '2026-11-01', '2026-11-15']);       // rotina, acabou
  add('Bermuda', 'Diversos', 'Vestuário', ['2026-09-01', '2026-10-01', '2026-11-01']);                  // roupa
  add('Cenoura', 'Alimentação', 'Mercado', ['2026-11-01', '2026-11-04', '2026-11-07']);                // 3 na mesma semana
  add('Morango', 'Alimentação', 'Mercado', ['2026-06-01', '2026-07-01', '2026-08-01']);                // parou de comprar
  add('Creme de leite', 'Alimentação', 'Mercado', ['2026-03-01', '2026-06-01', '2026-09-01']);         // de vez em quando
  add('Medicamento', 'Saúde', 'Farmácia', ['2026-09-01', '2026-10-01', '2026-10-20', '2026-11-10']);    // remédio avulso
  add('Losartana', 'Saúde', 'Farmácia', ['2026-08-15', '2026-09-14', '2026-10-14', '2026-11-13']);      // uso contínuo
  add('Pizza', 'Alimentação', 'Restaurante', ['2026-09-01', '2026-10-01', '2026-11-01']);              // restaurante
  add('Detergente', 'Moradia', 'Limpeza e manutenção', ['2026-08-20', '2026-09-20', '2026-10-20', '2026-11-10']);
  const r = sugestoesComprasDe(itens, hj, { lancamentos: lancs }).map((x) => x.produto).sort();
  igual(r, ['Detergente', 'Leite', 'Losartana']);
  igual(sugestoesComprasDe(itens, hj, { lancamentos: lancs, ignorar: ['leite'] }).map((x) => x.produto).sort(), ['Detergente', 'Losartana'], '"não sugerir" vale');
  igual(sugestoesComprasDe(itens, hj, { lancamentos: lancs, naLista: new Set(['DETERGENTE']) }).map((x) => x.produto).sort(), ['Leite', 'Losartana'], 'já na lista sai');
});

teste('app: comentário da foto da nota vai no fim das observações', () => {
  igual(limparComentario('  reembolsável · WEG\n hoje '), 'reembolsável - WEG hoje');
  igual(comentarioDe('nota N1 · parte 1/2 · Chave NFC-e 123 · Comentário: reembolsável WEG'), 'reembolsável WEG');
  igual(comentarioDe('Comentário: presente'), 'presente');
  igual(comentarioDe('nota N1 · parte 1/2'), '');
});
