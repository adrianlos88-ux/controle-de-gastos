/* Cálculos das telas. Os totais vêm do porteiro (já filtrados pelas permissões) e recebem por cima
 * as mudanças locais ainda não enviadas, para o app mostrar o certo mesmo offline. */
import { estado, visiveis, taxIdx } from './dados.js';
import { hoje } from './util.js';

const C = window.Comum;

/** Categorias exibidas no app (taxonomia sem "fora dos totais" e sem ocultas), na ordem da planilha. */
export function categoriasApp() {
  const vistas = [], subs = {};
  estado.taxonomia.forEach((t) => {
    if (!t.mostrar || t.foraTotais) return;
    if (vistas.indexOf(t.categoria) < 0) vistas.push(t.categoria);
    (subs[t.categoria] = subs[t.categoria] || []).push(t.subcategoria);
  });
  return { categorias: vistas, subs };
}

function contribuicao(l, tidx) {
  if (!l || l._local === 'excluido') return null;
  if (!C.dataValida(l.data) || typeof l.valor !== 'number' || !isFinite(l.valor)) return null;
  const t = tidx[l.categoria + '|' + l.subcategoria];
  if (!t || t.foraTotais || l.grupo === 'Reembolsável') return null;
  return { mes: C.mesDe(l.data), chave: l.categoria + '|' + l.subcategoria, nao: l.grupo === 'Não essencial', valor: l.valor, origem: l.origem || 'Manual' };
}

/** Agregados do porteiro + mudanças locais pendentes. Formato: {meses:{AAAA-MM:{'Cat|Sub':[ess,nao,qtd]}}, origens} */
export function agregadosAtuais() {
  const base = estado.agregados || { meses: {}, origens: {} };
  const meses = JSON.parse(JSON.stringify(base.meses || {}));
  const origens = JSON.parse(JSON.stringify(base.origens || {}));
  const tidx = taxIdx();
  const somar = (c, sinal) => {
    if (!c) return;
    const mm = meses[c.mes] || (meses[c.mes] = {});
    const a = mm[c.chave] || (mm[c.chave] = [0, 0, 0]);
    a[c.nao ? 1 : 0] += sinal * c.valor; a[2] += sinal;
    const om = origens[c.mes] || (origens[c.mes] = {});
    om[c.origem] = (om[c.origem] || 0) + sinal * c.valor;
  };
  for (const l of estado.t.lancamentos.values()) {
    if (!l._local) continue;
    if (l._local === 'alterado' || l._local === 'excluido') somar(contribuicao(l._base, tidx), -1);
    if (l._local !== 'excluido') somar(contribuicao(l, tidx), +1);
  }
  return { meses, origens };
}

/** Totais de um mês: por categoria e subcategoria (categorias nunca negativas na tela — RF-42). */
export function totaisMes(ag, mes) {
  const { categorias } = categoriasApp();
  const dados = (ag.meses && ag.meses[mes]) || {};
  const porCat = {};
  let ess = 0, nao = 0;
  Object.keys(dados).forEach((k) => {
    const [cat, sub] = k.split('|');
    const a = dados[k];
    const pc = porCat[cat] || (porCat[cat] = { valor: 0, ess: 0, nao: 0, subs: {} });
    pc.ess += a[0]; pc.nao += a[1]; pc.valor += a[0] + a[1];
    pc.subs[sub] = (pc.subs[sub] || 0) + a[0] + a[1];
  });
  let total = 0;
  Object.keys(porCat).forEach((cat) => {
    const pc = porCat[cat];
    pc.valor = Math.max(0, C.arred(pc.valor));
    Object.keys(pc.subs).forEach((s) => { pc.subs[s] = Math.max(0, C.arred(pc.subs[s])); });
    total += pc.valor;
    if (pc.valor > 0) { ess += Math.max(0, pc.ess); nao += Math.max(0, pc.nao); }
  });
  return { total: C.arred(total), essencial: C.arred(ess), naoEssencial: C.arred(nao), porCat, categorias: categorias.filter((c) => c !== 'Estudos' || porCat[c]) };
}

/** Metas do mês (RF-35): meta da categoria; se só houver metas de subcategoria, soma delas. */
/** Metas valendo no mês: para cada categoria/subcategoria, a de "desde" mais recente que não passe do mês
 * (melhoria de 10/12/2026: o mês herda a meta do anterior; mudar cria uma nova a partir do mês e guarda as antigas). */
export function metasVigentes(mes) {
  mes = mes || hoje().slice(0, 7);
  const vig = {};
  visiveis('metas').forEach((m) => {
    const d = m.desde || '';
    if (d && d > mes) return;
    const k = m.categoria + '|' + (m.subcategoria || '');
    if (!vig[k] || (vig[k].desde || '') < d) vig[k] = m;
  });
  return Object.values(vig);
}

export function metas(mes) {
  const porCat = {}, porSub = {};
  metasVigentes(mes).forEach((m) => {
    if (m.subcategoria) porSub[m.categoria + '|' + m.subcategoria] = m.valor;
    else porCat[m.categoria] = m.valor;
  });
  Object.keys(porSub).forEach((k) => {
    const cat = k.split('|')[0];
    if (porCat[cat] === undefined) porCat['__soma_' + cat] = (porCat['__soma_' + cat] || 0) + porSub[k];
  });
  const final = {};
  Object.keys(porCat).forEach((k) => {
    if (k.indexOf('__soma_') === 0) { const cat = k.slice(7); if (final[cat] === undefined) final[cat] = porCat[k]; }
    else final[k] = porCat[k];
  });
  const total = Object.values(final).reduce((a, b) => a + (Number(b) || 0), 0);
  return { porCat: final, porSub, total: C.arred(total) };
}

/** O que ainda deve entrar no mês corrente (RF-28, RF-38 a RF-41). */
export function pendentesDoMes(ag) {
  const hj = hoje();
  const mes = hj.slice(0, 7);
  const ignorados = {};
  visiveis('ajustes').forEach((a) => { if (a.mes === mes) ignorados[a.chave] = true; });
  const { categorias } = categoriasApp();
  return C.calcularPendentes(estado.padroes, realizadoDoMes(ag, mes), ignorados, hj).filter((p) => categorias.indexOf(p.categoria) >= 0);
}

function realizadoDoMes(ag, mes) {
  const realizado = {};
  const dados = (ag.meses && ag.meses[mes]) || {};
  Object.keys(dados).forEach((k) => { realizado[k] = dados[k][0] + dados[k][1]; });
  return realizado;
}

/** Previsões que a pessoa tirou do mês corrente ("não vem este mês"), com o id do ajuste para poder desfazer. */
export function previsoesTiradas(ag) {
  const hj = hoje();
  const mes = hj.slice(0, 7);
  const ajustes = visiveis('ajustes').filter((a) => a.mes === mes && (a.acao || 'ignorar') === 'ignorar');
  if (!ajustes.length) return [];
  const todos = C.calcularPendentes(estado.padroes, realizadoDoMes(ag, mes), {}, hj);
  return ajustes.map((a) => {
    const p = todos.find((x) => x.chave === a.chave);
    const partes = String(a.chave || '').split('|');
    return Object.assign({ categoria: partes[0] || '', subcategoria: partes[1] || a.chave, valor: 0, base: 'já entrou ou mudou' }, p || {}, { ajusteId: a.id, chave: a.chave, tirada: true });
  });
}

/** Resumo do mês corrente para o Início. */
export function resumoInicio() {
  const ag = agregadosAtuais();
  const mes = hoje().slice(0, 7);
  const t = totaisMes(ag, mes);
  const anterior = totaisMes(ag, C.somarMeses(mes, -1));
  const pend = pendentesDoMes(ag);
  const pendTotal = C.arred(pend.reduce((a, p) => a + p.valor, 0));
  const m = metas();
  const dia = Number(hoje().slice(8, 10));
  return {
    mes, total: t.total, essencial: t.essencial, naoEssencial: t.naoEssencial, porCat: t.porCat, categorias: t.categorias,
    anterior: anterior.total, anteriorPorCat: anterior.porCat, pendentes: pend, pendTotal, previsto: C.arred(t.total + pendTotal),
    meta: m.total, metasPorCat: m.porCat, faltamDias: C.diasNoMes(mes) - dia, sobraReal: m.total ? C.arred(m.total - t.total - pendTotal) : null
  };
}

/** Série de 13 meses por categoria (RF-30). */
export function serie13(ag, mesFinal) {
  const meses = [];
  for (let k = 12; k >= 0; k--) meses.push(C.somarMeses(mesFinal, -k));
  return meses.map((m) => ({ mes: m, ...totaisMes(ag, m) }));
}

export function porOrigem(ag, mes) {
  const o = (ag.origens && ag.origens[mes]) || {};
  return Object.keys(o).map((k) => ({ origem: k, valor: C.arred(o[k]) })).filter((x) => Math.abs(x.valor) >= 0.01).sort((a, b) => b.valor - a.valor);
}

export function lancamentosDoMes(mes, cat) {
  return visiveis('lancamentos').filter((l) => C.mesDe(l.data) === mes && (!cat || l.categoria === cat))
    .sort((a, b) => String(b.data).localeCompare(String(a.data)) || String(b.lancadoEm).localeCompare(String(a.lancadoEm)));
}

export function ultimosLancamentos(n) {
  // sempre pela data da despesa (melhoria de 10/12/2026); empate: o lançado por último primeiro
  return visiveis('lancamentos').slice().sort((a, b) => String(b.data).localeCompare(String(a.data)) || String(b.lancadoEm).localeCompare(String(a.lancadoEm))).slice(0, n);
}

// ───────────────────────── Preços, compras e inflação (RF-31 a RF-33) ─────────────────────────
// Decisão de 08/12/2026: o mesmo produto é comprado em lojas diferentes, então a comparação de preço usa a MÉDIA DO MÊS
// juntando TODAS as lojas. Duas leituras, conforme a avaliação:
//  • "o que estou vendo agora" (nota sendo lançada): preço de agora × média do mês anterior (se não houve compra no mês anterior,
//    o mês mais recente com compra, até 12 meses, e o app diz qual mês usou);
//  • "mês a mês" (tela Inflação): variação de cada mês contra o anterior, encadeada no acumulado de 3, 6 e 12 meses.

/** Preço comparável de um item: R$/kg, R$/L, R$/un quando a embalagem é conhecida; senão o preço do item na nota (R$/item). */
export function precoComparavel(it) {
  const p = Number(it.valorPadrao);
  if (it.unidadePadrao && isFinite(p) && p > 0) return { u: p, unidade: String(it.unidadePadrao) };
  const u = Number(it.valorUnitario) > 0 ? Number(it.valorUnitario) : Number(it.valorTotal) / (Number(it.quantidade) || 1);
  return isFinite(u) && u > 0 ? { u, unidade: 'R$/item' } : null;
}

/** Média mensal do preço comparável de cada produto, juntando todas as lojas (média simples dos preços pagos no mês).
 *  → Map chave → { produto, unidade, gasto, meses: { 'AAAA-MM': { media, n, lojas } } } */
export function mediasMensais(itens) {
  const out = new Map();
  (itens || []).forEach((it) => {
    if (!it.produto || !C.dataValida(it.data)) return;
    const pc = precoComparavel(it);
    if (!pc) return;
    const k = C.normalizar(it.produto) + '|' + pc.unidade;
    let p = out.get(k);
    if (!p) { p = { chave: k, produto: it.produto, unidade: pc.unidade, gasto: 0, meses: {} }; out.set(k, p); }
    const mes = C.mesDe(it.data);
    const m = p.meses[mes] || (p.meses[mes] = { soma: 0, n: 0, lojasSet: new Set() });
    m.soma += pc.u; m.n++; m.lojasSet.add(C.normalizarEstab(it.estabelecimento) || '?');
    p.gasto += Math.abs(Number(it.valorTotal)) || pc.u;
  });
  out.forEach((p) => Object.keys(p.meses).forEach((mes) => { const m = p.meses[mes]; m.media = m.soma / m.n; m.lojas = m.lojasSet.size; }));
  return out;
}
export function mediasMensaisAtuais() { return mediasMensais(visiveis('itens')); }

// Variação fora desta faixa (−50% a +100% de um mês para outro) quase sempre é embalagem ou produto diferente com o mesmo
// nome genérico — fica fora das contas em vez de distorcer a inflação.
const RELATIVO_MIN = 0.5, RELATIVO_MAX = 2;
const relativoPlausivel = (r) => isFinite(r) && r >= RELATIVO_MIN && r <= RELATIVO_MAX;

/** Mês mais recente com compra do produto, antes de `mes` (até `limite` meses para trás). */
function mesComCompraAntes(p, mes, limite) {
  for (let k = 1; k <= limite; k++) { const mm = C.somarMeses(mes, -k); if (p.meses[mm]) return mm; }
  return null;
}

/** "O que estou vendo agora": preço deste item × média do mês anterior em todas as lojas. null se não há base. */
export function compararComMesAnterior(medias, item, data) {
  const pc = precoComparavel(item);
  if (!pc || !item.produto || !C.dataValida(data)) return null;
  const p = medias.get(C.normalizar(item.produto) + '|' + pc.unidade);
  if (!p) return null;
  const mesRef = C.mesDe(data);
  const mes = mesComCompraAntes(p, mesRef, 12);
  if (!mes) return null;
  const m = p.meses[mes];
  if (!relativoPlausivel(pc.u / m.media)) return null; // provavelmente outra embalagem: melhor não comparar
  return { mes, mesAnterior: mes === C.somarMeses(mesRef, -1), media: m.media, compras: m.n, lojas: m.lojas, unidade: pc.unidade, preco: pc.u,
    variacao: (pc.u / m.media - 1) * 100 };
}

/* "Costuma acabar" só para compra ROTINEIRA (melhoria de 14/12/2026): roupa, item específico de mercado comprado
 * de vez em quando e remédio que não é de uso contínuo ficavam aparecendo e a lista não ajudava. Critérios:
 *  - categoria de compra do dia a dia: Alimentação (menos Restaurante), Moradia › Limpeza e manutenção,
 *    Saúde › Higiene pessoal; Farmácia só remédio de uso contínuo (nome específico, 4+ compras, intervalos regulares);
 *  - pelo menos 3 compras espalhadas por 45+ dias (3 compras na mesma semana não é rotina) e intervalo típico de até 60 dias (arroz, desodorante);
 *  - ainda comprado: some se passou muito do ponto (mais de 3 intervalos e de 75 dias sem comprar);
 *  - o que a pessoa dispensou ("não sugerir") não volta. */
const SUBS_ROTINA = { 'Moradia': ['Limpeza e manutenção'], 'Saúde': ['Higiene pessoal', 'Farmácia'] };
const REMEDIO_GENERICO = /^(MEDICAMENTOS?|REMEDIOS?|FARMACIA|DIVERSOS)$/;

function categoriaDoItem(it, lancs, regras) {
  const l = it.lancamento && lancs ? lancs.get(it.lancamento) : null;
  let cat = it.categoria || (l && l.categoria) || '';
  let sub = (l && l.categoria === cat && l.subcategoria) || '';
  const r = C.classificarGrupo(String(it.descricao || '') + ' ' + String(it.produto || ''), regras || []);
  if (r.regra && r.regra.categoria === cat && r.regra.subcategoria) sub = r.regra.subcategoria;
  return { cat, sub };
}

function rotineiro(cat, sub) {
  if (cat === 'Alimentação') return sub !== 'Restaurante';
  return !!(SUBS_ROTINA[cat] && SUBS_ROTINA[cat].indexOf(sub) >= 0);
}

/** Núcleo puro (testável): itens, data de hoje, lançamentos (Map), regras, nomes dispensados e já na lista. */
export function sugestoesComprasDe(itens, hj, opcoes) {
  opcoes = opcoes || {};
  const ignorar = new Set((opcoes.ignorar || []).map((x) => C.normalizar(x)));
  const naLista = opcoes.naLista || new Set();
  const porProduto = {};
  itens.forEach((it) => {
    if (!it.produto || !C.dataValida(it.data) || it.data > hj) return;
    const k = C.normalizar(it.produto);
    const pp = porProduto[k] || (porProduto[k] = { produto: it.produto, datas: [], marcas: {}, precos: [], ultimaCat: null, ultimaData: '' });
    if (pp.datas.indexOf(it.data) < 0) pp.datas.push(it.data);
    if (it.data >= pp.ultimaData) { pp.ultimaData = it.data; pp.ultimaCat = categoriaDoItem(it, opcoes.lancamentos, opcoes.regras); }
    if (it.marca && C.diffDias(it.data, hj) <= 183) pp.marcas[it.marca] = (pp.marcas[it.marca] || 0) + 1;
    pp.precos.push({ data: it.data, valor: Number(it.valorTotal) / (Number(it.quantidade) || 1) });
  });
  const out = [];
  Object.keys(porProduto).forEach((k) => {
    const pp = porProduto[k];
    if (pp.datas.length < 3 || naLista.has(k) || ignorar.has(k)) return;
    const { cat, sub } = pp.ultimaCat || {};
    if (!rotineiro(cat, sub)) return;
    pp.datas.sort();
    const intervalos = [];
    for (let i = 1; i < pp.datas.length; i++) intervalos.push(C.diffDias(pp.datas[i - 1], pp.datas[i]));
    const intervalo = C.mediana(intervalos);
    const espalhado = C.diffDias(pp.datas[0], pp.datas[pp.datas.length - 1]);
    const desde = C.diffDias(pp.datas[pp.datas.length - 1], hj);
    if (intervalo < 2 || intervalo > 60 || espalhado < 45) return;
    if (desde > Math.max(3 * intervalo, 75)) return; // parou de comprar (ou compra sem nota): não é mais rotina
    if (sub === 'Farmácia') { // só uso contínuo
      const recentes = pp.datas.filter((d) => C.diffDias(d, hj) <= 183).length;
      const media = intervalos.reduce((a, b) => a + b, 0) / intervalos.length;
      const dp = Math.sqrt(intervalos.reduce((a, b) => a + (b - media) * (b - media), 0) / intervalos.length);
      if (REMEDIO_GENERICO.test(k) || recentes < 4 || dp > media * 0.5) return;
    }
    if (desde < intervalo * 0.9) return;
    const marca = Object.keys(pp.marcas).sort((a, b) => pp.marcas[b] - pp.marcas[a])[0] || '';
    const ult = pp.precos.sort((a, b) => b.data.localeCompare(a.data)).slice(0, 3).map((x) => x.valor).filter((x) => isFinite(x) && x > 0);
    out.push({ produto: pp.produto, chave: k, marca, intervalo: Math.round(intervalo), desde, compras: pp.datas.length, preco: ult.length ? C.arred(C.mediana(ult)) : 0 });
  });
  return out.sort((a, b) => (b.desde / b.intervalo) - (a.desde / a.intervalo)).slice(0, 12);
}

/** Produtos de compra rotineira que costumam acabar e ainda não estão na lista (RF-32). */
export function sugestoesCompras() {
  return sugestoesComprasDe(visiveis('itens'), hoje(), {
    lancamentos: estado.t.lancamentos, regras: visiveis('regras'), ignorar: estado.comprasIgnorar || [],
    naLista: new Set(visiveis('compras').map((c) => C.normalizar(c.item)))
  });
}

/** Preço previsto de um item da lista: mediana das últimas 3 compras. */
export function precoPrevisto(item) {
  const k = C.normalizar(item);
  const precos = visiveis('itens').filter((it) => C.normalizar(it.produto) === k)
    .sort((a, b) => b.data.localeCompare(a.data)).slice(0, 3).map((it) => Number(it.valorTotal) / (Number(it.quantidade) || 1)).filter((x) => isFinite(x) && x > 0);
  return precos.length ? C.arred(C.mediana(precos)) : null;
}

const PACOTES = {
  'Mercearia': /ARROZ|FEIJAO|CAFE|ACUCAR|MACARRAO|MASSA|FARINHA|OLEO|AZEITE|LEITE|BISCOITO|TORRADA|MOLHO|SAL\b|MANTEIGA|MARGARINA|QUEIJO|IOGURTE|REQUEIJAO|PAO|AVEIA|GRANOLA|ACHOCOLATADO|CHA\b|FILTRO/,
  'Hortifrúti e proteína': /BANANA|MACA|MAMAO|LARANJA|LIMAO|TOMATE|CEBOLA|ALHO|BATATA|CENOURA|ALFACE|BROCOLIS|OVO|FRANGO|CARNE|PEIXE|LINGUICA|PRESUNTO|PEITO|FRUTA|VERDURA|LEGUME|ABACATE|MORANGO/,
  'Limpeza e higiene': /DETERGENTE|SABAO|AMACIANTE|DESINFETANTE|LIMPADOR|ESPONJA|PAPEL HIG|SABONETE|SHAMPOO|CONDICIONADOR|CREME DENTAL|DESODORANTE|ALCOOL|AGUA SANITARIA|LIMPA/
};
export function pacoteDe(produto) {
  const n = C.normalizar(produto);
  for (const p of Object.keys(PACOTES)) if (PACOTES[p].test(n)) return p;
  return 'Outros';
}

/** Onde comprar a lista: estabelecimento mais barato por pacote e para a lista toda (base: histórico próprio). */
export function ondeComprar(lista) {
  const hj = hoje();
  const itens = visiveis('itens').filter((it) => C.dataValida(it.data) && C.diffDias(it.data, hj) <= 183 && it.estabelecimento);
  const produtos = lista.map((c) => ({ nome: c.item, k: C.normalizar(c.item), pacote: pacoteDe(c.item) }));
  const precoLoja = {};
  itens.forEach((it) => {
    const k = C.normalizar(it.produto);
    const u = Number(it.valorTotal) / (Number(it.quantidade) || 1);
    if (!isFinite(u) || u <= 0) return;
    const loja = String(it.estabelecimento).split(' (')[0];
    const pl = precoLoja[loja] || (precoLoja[loja] = {});
    if (!pl[k] || it.data > pl[k].data) pl[k] = { data: it.data, valor: u };
  });
  const lojas = Object.keys(precoLoja);
  const resultado = { pacotes: [], melhorGeral: null };
  const grupos = {};
  produtos.forEach((p) => { (grupos[p.pacote] = grupos[p.pacote] || []).push(p); });
  Object.keys(grupos).forEach((pac) => {
    const ps = grupos[pac];
    const opcoes = lojas.map((loja) => {
      const com = ps.filter((p) => precoLoja[loja][p.k]);
      if (!com.length || com.length < Math.ceil(ps.length * 0.5)) return null;
      return { loja, total: C.arred(com.reduce((a, p) => a + precoLoja[loja][p.k].valor, 0)), cobertos: com.length, de: ps.length };
    }).filter(Boolean).sort((a, b) => (b.cobertos - a.cobertos) || (a.total - b.total));
    if (opcoes.length) resultado.pacotes.push({ pacote: pac, opcoes: opcoes.slice(0, 3) });
  });
  const geral = lojas.map((loja) => {
    const com = produtos.filter((p) => precoLoja[loja][p.k]);
    return { loja, total: C.arred(com.reduce((a, p) => a + precoLoja[loja][p.k].valor, 0)), cobertos: com.length, de: produtos.length };
  }).filter((x) => x.cobertos > 0).sort((a, b) => (b.cobertos - a.cobertos) || (a.total - b.total));
  resultado.melhorGeral = geral[0] || null;
  resultado.estrategia = estrategiaCompra(produtos, precoLoja, resultado.melhorGeral);
  return resultado;
}

/** Melhoria de 12/12/2026: onde comprar cada item para gastar menos.
 *  Compara, nos MESMOS itens (os que a loja mais completa tem), três caminhos: tudo na melhor loja,
 *  dividir em 2 lojas (o melhor par) e cada item no lugar mais barato. Itens sem preço na loja-base ficam fora da conta. */
function estrategiaCompra(produtos, precoLoja, base) {
  if (!base) return null;
  const lojas = Object.keys(precoLoja);
  const itens = produtos.filter((p) => precoLoja[base.loja][p.k]);
  if (itens.length < 2 || lojas.length < 2) return null;
  const preco = (loja, p) => (precoLoja[loja][p.k] ? precoLoja[loja][p.k].valor : Infinity);
  const montar = (lojasUsadas) => {
    const porLoja = {};
    let total = 0;
    for (const p of itens) {
      let melhor = null;
      for (const l of lojasUsadas) if (preco(l, p) < (melhor ? preco(melhor, p) : Infinity)) melhor = l;
      if (!melhor) return null;
      total += preco(melhor, p);
      (porLoja[melhor] = porLoja[melhor] || []).push({ nome: p.nome, valor: C.arred(preco(melhor, p)) });
    }
    return { total: C.arred(total), lojas: Object.keys(porLoja).map((l) => ({ loja: l, itens: porLoja[l], total: C.arred(porLoja[l].reduce((a, i) => a + i.valor, 0)) })).sort((a, b) => b.total - a.total) };
  };
  const uma = montar([base.loja]);
  let par = null;
  for (let i = 0; i < lojas.length; i++) for (let j = i + 1; j < lojas.length; j++) {
    const r = montar([lojas[i], lojas[j]]);
    if (r && (!par || r.total < par.total)) par = r;
  }
  const todas = montar(lojas);
  const economia = (r) => (r ? C.arred(uma.total - r.total) : 0);
  const parBom = par && par.lojas.length === 2 && economia(par) > 0 ? { ...par, economia: economia(par) } : null;
  return { itens: itens.length, de: produtos.length, uma, par: parBom,
    cadaItem: todas && todas.lojas.length > 2 && todas.total < (parBom ? parBom.total : uma.total) ? { ...todas, economia: economia(todas) } : null };
}

/** Inflação da cesta própria, mês a mês (RF-33). Cada mês: variação de cada produto comprado no mês contra a média do mês anterior
 *  (todas as lojas); se não houve compra no mês anterior, vale a última média dos 3 meses antes ("carrega o preço" — a alta aparece
 *  no mês em que o produto volta a ser comprado, sem contar duas vezes). Variação do mês = média ponderada pelo gasto de cada produto.
 *  Acumulado = encadeamento dos meses. Também devolve, por produto, a comparação com o mês anterior e com 6/12 meses (sempre médias).
 *  Só entram preços comparáveis (R$/kg, R$/L, R$/un com embalagem conhecida) e variações plausíveis (−50% a +100%). */
export function inflacaoDe(itens, mesFinal, nMeses) {
  const todas = itens instanceof Map ? itens : mediasMensais(itens);
  const medias = new Map([...todas].filter(([, p]) => p.unidade !== 'R$/item'));
  let descartados = 0;
  nMeses = nMeses || 13;
  const meses = [];
  for (let k = nMeses - 1; k >= 0; k--) meses.push(C.somarMeses(mesFinal, -k));
  const serie = meses.map((mes) => {
    let peso = 0, soma = 0, produtos = 0;
    medias.forEach((p) => {
      const atual = p.meses[mes];
      if (!atual) return;
      const base = mesComCompraAntes(p, mes, 3);
      if (!base) return;
      const r = atual.media / p.meses[base].media;
      if (!relativoPlausivel(r)) { descartados++; return; }
      const w = p.gasto || 1;
      peso += w; soma += w * (r - 1); produtos++;
    });
    return { mes, variacao: produtos ? (soma / peso) * 100 : null, produtos };
  });
  let indice = 100;
  serie.forEach((s) => { if (s.variacao !== null) indice *= 1 + s.variacao / 100; s.indice = indice; });
  const acumulado = (n) => {
    const com = serie.slice(-n).filter((s) => s.variacao !== null);
    if (!com.length) return null;
    return { variacao: (com.reduce((a, s) => a * (1 + s.variacao / 100), 1) - 1) * 100, mesesComDados: com.length, meses: n };
  };
  const perto = (p, mes, alvo) => { for (const d of [0, -1, 1]) { const mm = C.somarMeses(mes, -alvo + d); if (p.meses[mm]) return mm; } return null; };
  const linhas = [];
  medias.forEach((p) => {
    const ms = Object.keys(p.meses).filter((m) => m <= mesFinal).sort();
    const ult = ms[ms.length - 1];
    if (!ult || ult < C.somarMeses(mesFinal, -2)) return; // só o que foi comprado nos últimos 3 meses
    const agora = p.meses[ult].media;
    const ok = (mm) => (mm && relativoPlausivel(agora / p.meses[mm].media) ? mm : null);
    const ant = ok(mesComCompraAntes(p, ult, 12)), m6 = ok(perto(p, ult, 6)), m12 = ok(perto(p, ult, 12));
    linhas.push({ produto: p.produto, unidade: p.unidade, mes: ult, agora, lojas: p.meses[ult].lojas,
      anterior: ant ? { mes: ant, media: p.meses[ant].media } : null, varAnterior: ant ? (agora / p.meses[ant].media - 1) * 100 : null,
      m6: m6 ? p.meses[m6].media : null, var6: m6 ? (agora / p.meses[m6].media - 1) * 100 : null,
      m12: m12 ? p.meses[m12].media : null, var12: m12 ? (agora / p.meses[m12].media - 1) * 100 : null });
  });
  return { serie, ultimoMes: serie[serie.length - 1], acum3: acumulado(3), acum6: acumulado(6), acum12: acumulado(12), linhas, descartados,
    semTamanho: todas.size - medias.size };
}
export function inflacao() { return inflacaoDe(mediasMensaisAtuais(), C.somarMeses(hoje().slice(0, 7), 0)); }

/** Simulação: a lista de hoje com os preços médios (todas as lojas) de 6 e 12 meses atrás. */
export function simularLista(lista, inf) {
  inf = inf || inflacao();
  const porProd = {};
  inf.linhas.forEach((l) => { const k = C.normalizar(l.produto); if (!porProd[k] || l.unidade !== 'R$/item') porProd[k] = l; });
  let hojeT = 0, m6 = 0, m12 = 0, comparaveis = 0;
  lista.forEach((c) => {
    const l = porProd[C.normalizar(c.item)];
    const p = precoPrevisto(c.item);
    if (p) hojeT += p;
    if (l && l.m6 && l.m12 && p) { comparaveis++; m6 += p * (l.m6 / l.agora); m12 += p * (l.m12 / l.agora); }
  });
  return { hoje: C.arred(hojeT), m6: C.arred(m6), m12: C.arred(m12), comparaveis };
}

/** Possível duplicata (RF-52): mesma data, mesmo valor, mesmo estabelecimento. */
export function possivelDuplicata(l, ignorarId) {
  const est = C.normalizarEstab(l.estabelecimento || l.descricao);
  return visiveis('lancamentos').find((x) => x.id !== ignorarId && x.data === l.data && Math.abs(Number(x.valor) - Number(l.valor)) < 0.01 &&
    (!est || C.normalizarEstab(x.estabelecimento || x.descricao) === est)) || null;
}

/** Aviso no app do mestre (12/12/2026, no lugar do e-mail): a partir do dia 11, extrato e holerite do mês anterior
 *  que ainda não estão em Documentos (enviados pelo app ou salvos direto na pasta do Drive). */
export function documentosFaltando(hj) {
  hj = hj || hoje();
  if (Number(hj.slice(8, 10)) < 11) return { mes: null, faltam: [] };
  const atual = hj.slice(0, 7), ref = C.somarMeses(atual, -1);
  const docs = visiveis('documentos').filter((d) => d.status !== 'apagado');
  const tem = (tipo) => docs.some((d) => d.tipo === tipo && (d.competencia === ref || (!d.competencia && String(d.enviadoEm || '').slice(0, 7) >= atual)));
  return { mes: ref, faltam: ['extrato', 'holerite'].filter((t) => !tem(t)) };
}
