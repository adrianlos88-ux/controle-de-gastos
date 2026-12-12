/* Motor do assistente SEM IA (RF-34, RF-60): entende perguntas comuns por regras e responde com os dados do aparelho.
 * Com IA vinculada, a IA só traduz a pergunta em consulta; o cálculo continua aqui (RF-62). */
import { estado, visiveis, taxIdx } from './dados.js';
import { agregadosAtuais, totaisMes, metas, resumoInicio, categoriasApp } from './calc.js';
import { hoje, moeda, mesNome, dataBR } from './util.js';

const C = window.Comum;
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SINONIMOS = {
  'energia': 'Luz', 'conta de luz': 'Luz', 'celesc': 'Luz', 'agua': 'Água', 'supermercado': 'Mercado', 'mercado': 'Mercado',
  'remedio': 'Farmácia', 'remedios': 'Farmácia', 'farmacia': 'Farmácia', 'gasolina': 'Combustível', 'combustivel': 'Combustível', 'posto': 'Combustível',
  'uber': 'Estacionamento/App', 'estacionamento': 'Estacionamento/App', 'pedagio': 'Pedágios', 'academia': 'Academia', 'condominio': 'Condomínio',
  'internet': 'Internet', 'telefone': 'Telefone/Celular', 'celular': 'Telefone/Celular', 'restaurante': 'Restaurante', 'almoco': 'Restaurante',
  'padaria': 'Padaria', 'plano de saude': 'Plano de Saúde', 'unimed': 'Plano de Saúde', 'cerveja artesanal': 'Cervejaria', 'roupa': 'Vestuário', 'roupas': 'Vestuário',
  'cabelo': 'Beleza/Estética', 'iptu': 'IPTU', 'ipva': 'IPVA/Licenciamento', 'gas': 'Gás', 'viagem': 'Viagens', 'viagens': 'Viagens',
  'lanche': 'Restaurante', 'lanches': 'Restaurante', 'delivery': 'Restaurante', 'ifood': 'Restaurante', 'hamburguer': 'Restaurante', 'pizza': 'Restaurante',
  'sorvete': 'Restaurante', 'cafe': 'Restaurante', 'jantar': 'Restaurante', 'comer fora': 'Restaurante', 'feira': 'Mercado', 'compras do mes': 'Mercado',
  'cosmetico': 'Beleza/Estética', 'cosmeticos': 'Beleza/Estética', 'shampoo': 'Beleza/Estética', 'beleza': 'Beleza/Estética', 'estetica': 'Beleza/Estética',
  'medico': 'Consultas/Tratamentos', 'consulta': 'Consultas/Tratamentos', 'dentista': 'Consultas/Tratamentos', 'exame': 'Consultas/Tratamentos',
  'mecanico': 'Manutenção carro', 'oficina': 'Manutenção carro', 'pneu': 'Manutenção carro', 'presente': 'Diversos', 'presentes': 'Diversos',
  'cerveja': 'Cervejaria', 'malte': 'Cervejaria', 'pesca': 'Hobbies/Entretenimento', 'pescaria': 'Hobbies/Entretenimento', 'streaming': 'Hobbies/Entretenimento',
  'netflix': 'Hobbies/Entretenimento', 'luz': 'Luz', 'aluguel': 'Condomínio', 'manutencao da casa': 'Manutenção/Material', 'material de construcao': 'Manutenção/Material'
};
const CATEGORIA_POR_PALAVRA = { 'casa': 'Moradia', 'moradia': 'Moradia', 'carro': 'Carro', 'comida': 'Alimentação', 'alimentacao': 'Alimentação', 'saude': 'Saúde', 'lazer': 'Lazer' };
const FORMAS = { 'pix': 'Pix', 'credito': 'Crédito', 'cartao': 'Crédito', 'debito': 'Débito', 'dinheiro': 'Dinheiro', 'boleto': 'Boleto', 'transferencia': 'Transferência' };

function norm(s) { return C.semAcentos(String(s || '')).toLowerCase(); }

/** Entende a pergunta; com "anterior" (a consulta da pergunta passada), completa o que a nova não disser:
 * "e em outubro?", "e no mercado?", "quais foram?" (melhoria de 10/12/2026 — conversa mais esperta, sem guardar nada). */
export function interpretar(pergunta, anterior) {
  const q = interpretarSozinha(pergunta);
  if (!anterior || q.intencao === 'fora_do_escopo' || anterior.intencao === 'fora_do_escopo' || anterior.intencao === 'nao_entendi') return q;
  const p = ' ' + norm(pergunta).replace(/[?!.,;]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const continuacao = /^ (e|e no|e na|e em|e o|e a|e os|e as|e no mes|e esse|e essa|e quanto|e de|so|apenas) /.test(p) || p.trim().split(' ').length <= 4 ||
    /^ (quais|quais foram|lista|liste|mostra|mostre|detalha|detalhe|onde|em que) /.test(p);
  if (!continuacao) return q;
  const r = Object.assign({}, q);
  const herdar = (campo) => { if (!q._explicito[campo]) r[campo] = anterior[campo]; };
  ['categoria', 'subcategoria', 'estabelecimento', 'forma', 'texto_busca'].forEach(herdar);
  if (q._explicito.categoria && !q._explicito.subcategoria) r.subcategoria = '';
  if (!q._explicito.periodo) { r.mes_inicio = anterior.mes_inicio; r.mes_fim = anterior.mes_fim; r.dia_inicio = anterior.dia_inicio; r.dia_fim = anterior.dia_fim; }
  if (q.intencao === 'nao_entendi' || (q.intencao === 'total' && !/quanto|total|gastei|soma/.test(p))) r.intencao = /quais|lista|liste|mostr|detalh|onde|em que/.test(p) ? 'listar' : anterior.intencao === 'nao_entendi' ? 'total' : anterior.intencao;
  if (r.intencao === 'meta' || r.intencao === 'previsao') r.intencao = 'total';
  return r;
}

function interpretarSozinha(pergunta) {
  const p = ' ' + norm(pergunta).replace(/[?!.,;]/g, ' ').replace(/\s+/g, ' ') + ' ';
  if (C.foraDoEscopo(pergunta)) return { intencao: 'fora_do_escopo' };
  const atual = hoje().slice(0, 7);
  let mesIni = atual, mesFim = atual, diaIni = '', diaFim = '', periodo = false;
  const hj = hoje();
  const ult = p.match(/ultimos (\d{1,2}) meses/);
  const ultDias = p.match(/ultimos (\d{1,2}) dias/);
  if (/ hoje /.test(p)) { diaIni = diaFim = hj; periodo = true; }
  else if (/ ontem /.test(p)) { diaIni = diaFim = C.somarDias(hj, -1); periodo = true; }
  else if (/esta semana|essa semana|nesta semana|nessa semana/.test(p)) { const d = new Date(hj + 'T12:00:00'); diaIni = C.somarDias(hj, -((d.getDay() + 6) % 7)); diaFim = hj; periodo = true; }
  else if (ultDias) { diaIni = C.somarDias(hj, -(Number(ultDias[1]) - 1)); diaFim = hj; periodo = true; }
  if (diaIni) { mesIni = diaIni.slice(0, 7); mesFim = diaFim.slice(0, 7); }
  else if (/mes passado|mes anterior/.test(p)) { mesIni = mesFim = C.somarMeses(atual, -1); periodo = true; }
  else if (/este mes|esse mes|neste mes|nesse mes/.test(p)) { periodo = true; }
  else if (ult) { mesIni = C.somarMeses(atual, -(Number(ult[1]) - 1)); periodo = true; }
  else if (/este ano|esse ano|no ano|ano todo/.test(p)) { mesIni = atual.slice(0, 4) + '-01'; periodo = true; }
  else {
    MESES.forEach((m, i) => {
      const re = new RegExp(' ' + m + '(?: de (\\d{4}))? ');
      const mm = p.match(re);
      if (mm) {
        let ano = mm[1] ? Number(mm[1]) : Number(atual.slice(0, 4));
        const chave = ano + '-' + String(i + 1).padStart(2, '0');
        if (!mm[1] && chave > atual) ano -= 1;
        mesIni = mesFim = ano + '-' + String(i + 1).padStart(2, '0');
        periodo = true;
      }
    });
  }
  const { categorias, subs } = categoriasApp();
  let categoria = '', subcategoria = '';
  Object.keys(SINONIMOS).sort((a, b) => b.length - a.length).some((k) => {
    if (p.indexOf(' ' + k + ' ') >= 0) {
      const sub = SINONIMOS[k];
      const cat = categorias.find((c) => (subs[c] || []).indexOf(sub) >= 0);
      if (cat) { categoria = cat; subcategoria = sub; return true; }
    }
    return false;
  });
  if (!subcategoria) {
    categorias.some((c) => (subs[c] || []).some((s) => { if (p.indexOf(' ' + norm(s) + ' ') >= 0) { categoria = c; subcategoria = s; return true; } return false; }));
  }
  if (!categoria) categorias.some((c) => { if (p.indexOf(' ' + norm(c) + ' ') >= 0) { categoria = c; return true; } return false; });
  if (!categoria) Object.keys(CATEGORIA_POR_PALAVRA).some((k) => { if (p.indexOf(' ' + k + ' ') >= 0 && categorias.indexOf(CATEGORIA_POR_PALAVRA[k]) >= 0) { categoria = CATEGORIA_POR_PALAVRA[k]; return true; } return false; });
  if (!subcategoria && categoria) { const s = SINONIMOS[Object.keys(SINONIMOS).find((k) => p.indexOf(' ' + k + ' ') >= 0)]; if (s === categoria) subcategoria = ''; }
  if (/ (imposto|impostos|irrf|inss|investimento|investimentos|aplicacao) /.test(p)) return { intencao: 'fora_do_escopo' };
  let forma = '';
  Object.keys(FORMAS).some((k) => { if (p.indexOf(' ' + k + ' ') >= 0) { forma = FORMAS[k]; return true; } return false; });
  let estabelecimento = '';
  const nomes = new Set();
  visiveis('estabelecimentos').forEach((e) => nomes.add(e.nome));
  visiveis('lancamentos').forEach((l) => { if (l.estabelecimento) nomes.add(l.estabelecimento); });
  [...nomes].filter((n) => norm(n).length >= 4).sort((a, b) => b.length - a.length).some((n) => {
    if (p.indexOf(' ' + norm(n) + ' ') >= 0 || p.indexOf(' ' + norm(n).split(' ')[0] + ' ') >= 0 && norm(n).split(' ')[0].length >= 5) { estabelecimento = n; return true; }
    return false;
  });
  const paraPessoa = (p.match(/ (?:para|pro|pra) (?:o |a )?([a-z]{3,}) /) || [])[1] || '';
  let intencao = 'total';
  const temFiltro = !!(categoria || estabelecimento || forma || paraPessoa);
  if (/ (paguei|pagou|pago|foi paga|ja paguei|caiu|veio) /.test(p) && !/ quanto /.test(p)) intencao = temFiltro ? 'pagou' : 'nao_entendi';
  else if (/maior(es)? (gasto|gastos|despesa)|onde (mais )?gastei mais|top /.test(p)) intencao = 'maiores';
  else if (/compar|em relacao|versus| vs |mais que o mes|menos que o mes|aumentou|diminuiu/.test(p)) intencao = 'comparar';
  else if (/ meta | teto | falta (para|pra) /.test(p)) intencao = 'meta';
  else if (/previs|ainda (vai|deve)|deve entrar|vai entrar|falta entrar/.test(p)) intencao = 'previsao';
  else if (/ (liste|listar|mostre|mostra|quais|lista) /.test(p)) intencao = 'listar';
  else if (!/quanto|total|gastei|gasto|soma/.test(p) && !categoria && !estabelecimento && !forma) intencao = 'nao_entendi';
  return { intencao, mes_inicio: mesIni, mes_fim: mesFim, dia_inicio: diaIni, dia_fim: diaFim, categoria, subcategoria, estabelecimento, forma, texto_busca: paraPessoa,
    _explicito: { periodo, categoria: !!categoria, subcategoria: !!subcategoria, estabelecimento: !!estabelecimento, forma: !!forma, texto_busca: !!paraPessoa } };
}

function filtrarLinhas(q) {
  const tidx = taxIdx();
  return visiveis('lancamentos').filter((l) => {
    const m = C.mesDe(l.data);
    if (m < q.mes_inicio || m > q.mes_fim) return false;
    if (q.dia_inicio && (l.data < q.dia_inicio || l.data > q.dia_fim)) return false;
    const t = tidx[l.categoria + '|' + l.subcategoria];
    if (!q.categoria && (!t || t.foraTotais || l.grupo === 'Reembolsável')) return false; // impostos, investimentos e reembolsáveis só se pedidos
    if (q.categoria && l.categoria !== q.categoria) return false;
    if (q.subcategoria && l.subcategoria !== q.subcategoria) return false;
    if (q.forma && l.forma !== q.forma) return false;
    if (q.estabelecimento && norm(l.estabelecimento + ' ' + l.descricao).indexOf(norm(q.estabelecimento)) < 0) return false;
    if (q.texto_busca && norm(l.descricao + ' ' + l.observacoes + ' ' + l.estabelecimento).indexOf(norm(q.texto_busca)) < 0) return false;
    return true;
  });
}

function periodoTexto(q) {
  if (q.dia_inicio) return q.dia_inicio === q.dia_fim ? (q.dia_inicio === hoje() ? 'hoje' : dataBR(q.dia_inicio)) : dataBR(q.dia_inicio) + ' a ' + dataBR(q.dia_fim);
  return q.mes_inicio === q.mes_fim ? mesNome(q.mes_inicio) : mesNome(q.mes_inicio) + ' a ' + mesNome(q.mes_fim);
}
function filtroTexto(q) { return [q.subcategoria || q.categoria, q.estabelecimento, q.forma ? 'pagamentos via ' + q.forma : '', q.texto_busca ? '"' + q.texto_busca + '"' : ''].filter(Boolean).join(' · '); }

/** Executa uma consulta estruturada → {tipo, texto, linhas?} */
export function executar(q) {
  if (!q || q.intencao === 'fora_do_escopo') return { tipo: 'recusa', texto: 'Não tenho essa informação. Eu só leio as despesas — salário, rendimentos, saldo e patrimônio não entram no app para nenhum login.' };
  if (q.intencao === 'nao_entendi') return { tipo: 'texto', texto: 'Não entendi. Pergunte, por exemplo, quanto foi gasto em uma categoria ou loja num mês, se uma conta foi paga, ou quanto falta para a meta.' };
  const atual = hoje().slice(0, 7);
  const ag = agregadosAtuais();
  if (q.intencao === 'meta') {
    const r = resumoInicio();
    if (!r.meta) return { tipo: 'texto', texto: 'Ainda não há meta definida. Defina em Mais → Metas.' };
    const sobra = r.meta - r.previsto;
    return { tipo: 'texto', texto: 'Meta do mês: ' + moeda(r.meta) + '. Gasto até agora: ' + moeda(r.total) + ', previsto até fechar: ' + moeda(r.previsto) + '. ' +
      (sobra >= 0 ? 'Sobra real: ' + moeda(sobra) + '.' : 'A previsão passa da meta em ' + moeda(-sobra) + '.') };
  }
  if (q.intencao === 'previsao') {
    const r = resumoInicio();
    if (!r.pendentes.length) return { tipo: 'texto', texto: 'Nada de rotina pendente previsto para ' + mesNome(atual) + '.' };
    return { tipo: 'lista', texto: 'Ainda deve entrar em ' + mesNome(atual) + ': ' + moeda(r.pendTotal) + '.',
      linhas: r.pendentes.map((p) => p.subcategoria + ' — ' + moeda(p.valor) + (p.atrasada ? ' (costuma vir até o dia ' + p.dia + ' e não veio)' : '')) };
  }
  const linhas = filtrarLinhas(q);
  if (q.intencao === 'comparar') {
    const soma = (qq) => {
      if (qq.estabelecimento || qq.forma || qq.texto_busca || qq.dia_inicio) return filtrarLinhas(qq).reduce((a, l) => a + l.valor, 0);
      let t = 0;
      for (let m = qq.mes_inicio; m <= qq.mes_fim; m = C.somarMeses(m, 1)) {
        const tt = totaisMes(ag, m);
        t += qq.subcategoria ? ((tt.porCat[qq.categoria] && tt.porCat[qq.categoria].subs[qq.subcategoria]) || 0) : qq.categoria ? ((tt.porCat[qq.categoria] && tt.porCat[qq.categoria].valor) || 0) : tt.total;
      }
      return t;
    };
    const n = q.mes_fim === q.mes_inicio ? 1 : 0;
    const antes = Object.assign({}, q, { mes_inicio: C.somarMeses(q.mes_inicio, -1 - (n ? 0 : 0)), mes_fim: C.somarMeses(q.mes_inicio, -1), dia_inicio: '', dia_fim: '' });
    const a = soma(q), b = soma(antes);
    const dif = a - b;
    return { tipo: 'texto', texto: (filtroTexto(q) || 'Gasto total') + ': ' + moeda(a) + ' em ' + periodoTexto(q) + ' contra ' + moeda(b) + ' em ' + mesNome(antes.mes_inicio) + ' — ' +
      (Math.abs(dif) < 0.01 ? 'igual.' : (dif > 0 ? 'mais ' : 'menos ') + moeda(Math.abs(dif)) + (b > 0 ? ' (' + (dif > 0 ? '+' : '') + Math.round((dif / b) * 100) + '%).' : '.')) };
  }
  if (q.intencao === 'pagou') {
    if (linhas.length) {
      return { tipo: 'lista', texto: 'Sim — ' + linhas.length + ' lançamento(s) de ' + filtroTexto(q) + ' em ' + periodoTexto(q) + ':',
        linhas: linhas.map((l) => dataBR(l.data) + ' · ' + l.descricao + ' · ' + moeda(l.valor)) };
    }
    const pend = q.mes_inicio === atual ? resumoInicio().pendentes.find((p) => p.subcategoria === q.subcategoria) : null;
    return { tipo: 'texto', texto: 'Não encontrei lançamento de ' + (filtroTexto(q) || 'isso') + ' em ' + periodoTexto(q) + '.' +
      (pend ? ' A previsão é de ' + moeda(pend.valor) + (pend.dia ? ', costuma vir até o dia ' + pend.dia : '') + '.' : '') +
      (estado.permissoes.lanc_outros_ver ? '' : ' (Você só vê os lançamentos que você mesmo fez.)') };
  }
  if (q.intencao === 'maiores') {
    const top = linhas.slice().sort((a, b) => b.valor - a.valor).slice(0, 5);
    if (!top.length) return { tipo: 'texto', texto: 'Sem lançamentos em ' + periodoTexto(q) + '.' };
    return { tipo: 'lista', texto: 'Maiores gastos em ' + periodoTexto(q) + ':', linhas: top.map((l) => moeda(l.valor) + ' · ' + l.descricao + ' · ' + dataBR(l.data)) };
  }
  if (q.intencao === 'listar') {
    if (!linhas.length) return { tipo: 'texto', texto: 'Nenhum lançamento de ' + (filtroTexto(q) || 'despesas') + ' em ' + periodoTexto(q) + '.' };
    return { tipo: 'lista', texto: linhas.length + ' lançamento(s), total ' + moeda(linhas.reduce((a, l) => a + l.valor, 0)) + ':',
      linhas: linhas.slice(0, 30).map((l) => dataBR(l.data) + ' · ' + l.descricao + ' · ' + moeda(l.valor)) };
  }
  // total: por categoria/subcategoria usa os totais da casa (respeitando permissões); com loja/forma, soma os lançamentos visíveis
  let total = 0;
  const foraDosTotais = q.categoria && estado.taxonomia.some((t) => t.categoria === q.categoria && t.foraTotais);
  if (!q.estabelecimento && !q.forma && !q.texto_busca && !foraDosTotais && !q.dia_inicio) {
    for (let m = q.mes_inicio; m <= q.mes_fim; m = C.somarMeses(m, 1)) {
      const t = totaisMes(ag, m);
      if (q.subcategoria) total += (t.porCat[q.categoria] && t.porCat[q.categoria].subs[q.subcategoria]) || 0;
      else if (q.categoria) total += (t.porCat[q.categoria] && t.porCat[q.categoria].valor) || 0;
      else total += t.total;
    }
    return { tipo: 'texto', texto: 'Gasto ' + (filtroTexto(q) ? 'com ' + filtroTexto(q) + ' ' : '') + 'em ' + periodoTexto(q) + ': ' + moeda(total) + '.' };
  }
  total = linhas.reduce((a, l) => a + l.valor, 0);
  return { tipo: 'lista', texto: 'Gasto com ' + filtroTexto(q) + ' em ' + periodoTexto(q) + ': ' + moeda(total) + ' (' + linhas.length + ' lançamento(s)).',
    linhas: linhas.slice(0, 10).map((l) => dataBR(l.data) + ' · ' + l.descricao + ' · ' + moeda(l.valor)) };
  void metas;
}
