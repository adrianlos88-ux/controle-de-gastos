/* Motor do assistente SEM IA (RF-34, RF-60): entende perguntas comuns por regras e responde com os dados do aparelho.
 * v1.4 (12/12/2026): entende PRODUTOS das notas ("tem produto de limpeza em Alimentação?", "preço do leite", "quando comprei
 * detergente"), agrupa ("em que gastei mais"), média, contagem, última vez — e, quando sobra palavra que ele não entende,
 * procura essa palavra nos lançamentos/itens em vez de responder um total que não foi perguntado.
 * Com IA vinculada, a IA consulta estes mesmos dados por ferramentas (ferramentasIA); o cálculo continua aqui (RF-62). */
import { estado, visiveis, taxIdx } from './dados.js';
import { agregadosAtuais, totaisMes, metas, resumoInicio, categoriasApp } from './calc.js';
import { hoje, moeda, mesNome, dataBR } from './util.js';

const C = window.Comum;
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SINONIMOS = {
  'energia': 'Luz', 'conta de luz': 'Luz', 'celesc': 'Luz', 'agua': 'Água', 'supermercado': 'Mercado', 'mercado': 'Mercado',
  'remedio': 'Farmácia', 'remedios': 'Farmácia', 'farmacia': 'Farmácia', 'gasolina': 'Combustível', 'combustivel': 'Combustível', 'posto': 'Combustível', 'abasteci': 'Combustível', 'abastecer': 'Combustível', 'abastecimento': 'Combustível', 'etanol': 'Combustível',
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
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** Grupos de produto (testados no texto do item em MAIÚSCULAS sem acento). */
export const GRUPOS_PRODUTO = {
  limpeza: { rotulo: 'produtos de limpeza', nao: /PALHETA|FILTRO|PARA-?BRISA/,
    re: /\b(DETERGENTE|DETERG|SABAO|AMACIANTE|DESINFETANTE|LIMPADOR|LIMPA|LIMPEZA|MULTIUSO|MULTI USO|ESPONJA|AGUA SANITARIA|ALVEJANTE|CLORO|LUSTRA ?MOVEIS|SACOS? (DE |P\/ ?)?LIXO|PANO DE CHAO|PANO MULTIUSO|FLANELA|FLOTADOR|VASSOURA|RODO|LAVA ?ROUPAS?|LAVA ?LOUCAS?|TIRA ?MANCHAS?|INSETICIDA|REPELENTE|ODORIZADOR|BOMBRIL|PALHA DE ACO|LA DE ACO|LUVA)\b/ },
  higiene: { rotulo: 'produtos de higiene',
    re: /\b(SABONETE|SHAMPOO|XAMPU|CONDICIONADOR|CREME DENTAL|PASTA DE DENTES?|ESCOVA (DE DENTES?|DENTAL)|FIO DENTAL|ENXAGUANTE|DESODORANTE|ANTITRANSPIRANTE|PAPEL HIG\w*|ABSORVENTE|FRALDA|LAMINA|APARELHO DE BARBEAR|ESPUMA DE BARBEAR|COTONETE|HASTE FLEXIVEL|ALGODAO|LENCOS? UMEDECIDOS?)\b/ },
  hortifruti: { rotulo: 'frutas, verduras e legumes',
    re: /\b(BANANA|MACA|MAMAO|LARANJA|LIMAO|TOMATE|CEBOLA|ALHO|BATATA|CENOURA|ALFACE|BROCOLIS|COUVE|REPOLHO|PEPINO|PIMENTAO|ABOBRINHA|ABOBORA|MANDIOCA|AIPIM|BETERRABA|CHUCHU|MORANGO|UVA|ABACAXI|MELANCIA|MELAO|MANGA|KIWI|PERA|ABACATE|FRUTAS?|VERDURAS?|LEGUMES?|CHEIRO VERDE|SALSA|CEBOLINHA|RUCULA|AGRIAO)\b/ },
  carnes: { rotulo: 'carnes, ovos e frios',
    re: /\b(CARNES?|FRANGO|PEIXE|LINGUICA|BACON|PRESUNTO|PEITO|COXA|SOBRECOXA|PICANHA|ALCATRA|PATINHO|COSTELA|FILE|MAMINHA|CUPIM|ACEM|MUSCULO|BOVINO|SUINO|CARNE MOIDA|SALSICHA|MORTADELA|SALAME|TILAPIA|SALMAO|CAMARAO|OVOS?|HAMBURGUER)\b/ },
  laticinios: { rotulo: 'laticínios',
    re: /\b(LEITE|QUEIJO|IOGURTE|REQUEIJAO|MANTEIGA|NATA|CREME DE LEITE|MUSSARELA|MUCARELA|PARMESAO|RICOTA)\b/ },
  bebidas: { rotulo: 'bebidas',
    re: /\b(REFRIGERANTE|REFRI|SUCO|CERVEJA|AGUA MINERAL|AGUA COM GAS|AGUA SEM GAS|ENERGETICO|VINHO|ISOTONICO|CHA GELADO|COCA|GUARANA|KOMBUCHA)\b/ },
  doces: { rotulo: 'doces e guloseimas',
    re: /\b(CHOCOLATES?|BOMBONS?|BALAS?|CHICLETES?|PIRULITOS?|SORVETES?|PICOLES?|DOCES?|BISCOITO RECHEADO|WAFER|BOLOS?|PUDIM|GOMAS?|BRIGADEIROS?|PACOCA|TRUFAS?)\b/ }
};
const PALAVRAS_GRUPO = [
  [/ (produtos? de )?limpeza e (de )?higiene /, ['limpeza', 'higiene']], [/ produtos? de limpeza | limpeza /, ['limpeza']],
  [/ (produtos? de )?higiene( pessoal)? /, ['higiene']], [/ hortifruti | hortifrutti | frutas? | verduras? | legumes? | feira livre /, ['hortifruti']],
  [/ carnes? | acougue | proteinas? | frios /, ['carnes']], [/ laticinios? | derivados de leite /, ['laticinios']],
  [/ bebidas? /, ['bebidas']], [/ doces | guloseimas? | besteiras? /, ['doces']]
];
export function gruposDoItem(it) {
  const t = C.normalizar((it.produto || '') + ' ' + (it.descricao || ''));
  return Object.keys(GRUPOS_PRODUTO).filter((g) => GRUPOS_PRODUTO[g].re.test(t) && !(GRUPOS_PRODUTO[g].nao && GRUPOS_PRODUTO[g].nao.test(t)));
}
function palavraDeCategoria(w) {
  if (SINONIMOS[w] || CATEGORIA_POR_PALAVRA[w] || VAZIAS.has(w)) return true;
  const { categorias, subs } = categoriasApp();
  return categorias.some((c) => norm(c) === w || (subs[c] || []).some((x) => norm(x).split(/[ /]/).indexOf(w) >= 0));
}
function vocabularioProdutos() {
  const m = new Map();
  visiveis('itens').forEach((it) => {
    const n = norm(it.produto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (n.length >= 3 && !/^(produto|produtos|item|itens|outros?|diversos)\b/.test(n)) m.set(n, it.produto);
  });
  return m;
}
const SINONIMO_SERVICO = new Set(['cafe', 'pizza', 'hamburguer', 'sorvete', 'lanche', 'lanches', 'almoco', 'jantar', 'delivery', 'cerveja', 'gasolina', 'combustivel',
  'remedio', 'remedios', 'gas', 'agua', 'luz', 'internet', 'telefone', 'celular', 'estacionamento', 'pedagio', 'uber', 'consulta', 'exame']);
const PALAVRAS_DE_ITEM = / (produto|produtos|item|itens|preco|precos|custa|custou|custando|barato|barata|caro|cara|kg|quilo|litro|pacote|marca|comprei|compro|comprado|comprados|compramos|nota|notas) /;
const VAZIAS = new Set(('a o e as os um uma uns umas de do da dos das no na nos nas em num numa por pelo pela pelos pelas para pra pro pros pras com sem que qual quais ' +
  'quanto quanta quantos quantas quando onde como meu minha meus minhas nosso nossa eu voce gente se ja ainda ate agora so apenas tambem mais menos muito pouco ' +
  'gastei gastou gastamos gasto gastos gasta gastando gastar gastamo saiu sairam foi foram teve tem tinha tiveram ha houve existe existem aparece aparecem consta constam entrou entraram ' +
  'paguei pagou pagamos pago paga pagar pagando caiu veio vieram valor valores total soma somar despesa despesas conta contas compra compras comprei compro comprado comprados compramos ' +
  'este esse esta essa isto isso neste nesse nesta nessa deste desse desta dessa aqui mes meses ano anos semana dia dias hoje ontem passado passada anterior ultimo ultima ultimos ultimas atual ' +
  'categoria categorias subcategoria dentro tipo tipos produto produtos item itens lancamento lancamentos registro registros coisa coisas algum alguma algo nenhum nenhuma ' +
  'liste listar lista mostre mostra mostrar detalha detalhe detalhar quero saber diga diz fala me sobre favor por+favor ' +
  'maior maiores top menor menores comparar compara comparado comparacao relacao versus aumentou diminuiu media medio vezes vez ' +
  'meta metas teto falta faltam previsao previsto vai deve entrar sim nao ok preco precos custa custou custando barato barata caro cara qual mais ' +
  'kg quilo litro pacote marca nota notas loja lojas estabelecimento estabelecimentos lugar lugares dividido divididos distribuido separado agrupado ' +
  'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro ' +
  'fui fomos foi vou vai ir indo ido fiz fez fizemos tive teve tivemos tenho temos tem ter estou esta estava estamos ficou fica ficaram usei usou usamos ' +
  'gastar comprar comprou compraram pagar abasteci abastecer sai saimos sei saber acha acho pode poderia consegue me mim ele ela eles elas dele dela ' +
  'certo certeza aproximadamente cerca mais+ou+menos tudo todo toda todos todas cada outro outra outros outras mesmo mesma vezes ai la ali entao porque pois ' +
  'geral inteiro inteira oi ola bom boa dia tarde noite obrigado obrigada valeu tchau qualquer mostrar ver veja olha olhar dados planilha app').split(/\s+/));

/** Entende a pergunta; com "anterior" (a consulta da pergunta passada), completa o que a nova não disser:
 * "e em outubro?", "e no mercado?", "quais foram?" (melhoria de 10/12/2026 — conversa mais esperta, sem guardar nada). */
export function interpretar(pergunta, anterior) {
  const q = interpretarSozinha(pergunta);
  if (!anterior || q.intencao === 'fora_do_escopo' || anterior.intencao === 'fora_do_escopo' || anterior.intencao === 'nao_entendi') return q;
  const p = ' ' + norm(pergunta).replace(/[?!.,;]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const propria = ['agrupar_sub', 'agrupar_loja', 'maiores', 'media', 'contar', 'ultima', 'meta', 'previsao'].indexOf(q.intencao) >= 0 || q.intencao.indexOf('itens_') === 0;
  const continuacao = /^ (e|e no|e na|e em|e o|e a|e os|e as|e no mes|e esse|e essa|e quanto|e de|so|apenas) /.test(p) ||
    (!propria && ((p.trim().split(' ').length <= 4 && !/^ (quanto|quanta|qual|tem|tinha|existe|quando|como) /.test(p)) ||
      /^ (quais|quais foram|lista|liste|mostra|mostre|detalha|detalhe) /.test(p)));
  if (!continuacao) return q;
  const r = Object.assign({}, q);
  const herdar = (campo) => { if (!q._explicito[campo]) r[campo] = anterior[campo]; };
  ['categoria', 'subcategoria', 'estabelecimento', 'forma', 'texto_busca'].forEach(herdar);
  const aceitaProduto = ['nao_entendi', 'total', 'listar'].indexOf(q.intencao) >= 0 || q.intencao.indexOf('itens_') === 0;
  if (!q._explicito.produto && aceitaProduto) { r.produto = anterior.produto || ''; r.grupos = anterior.grupos || []; }
  if (q._explicito.categoria && !q._explicito.subcategoria) r.subcategoria = '';
  if (!q._explicito.periodo) { r.mes_inicio = anterior.mes_inicio; r.mes_fim = anterior.mes_fim; r.dia_inicio = anterior.dia_inicio; r.dia_fim = anterior.dia_fim; r.todoPeriodo = anterior.todoPeriodo; }
  else r.todoPeriodo = false;
  if (q.intencao === 'nao_entendi' || (q.intencao === 'total' && !/quanto|total|gastei|soma/.test(p))) r.intencao = /quais|lista|liste|mostr|detalh|onde|em que/.test(p) ? 'listar' : anterior.intencao === 'nao_entendi' ? 'total' : anterior.intencao;
  if (r.intencao === 'meta' || r.intencao === 'previsao') r.intencao = 'total';
  if ((r.produto || (r.grupos && r.grupos.length)) && aceitaProduto) {
    if (r.intencao === 'listar') r.intencao = 'itens_listar';
    else if (r.intencao.indexOf('itens_') !== 0) r.intencao = 'itens_total';
  }
  r.sobras = q.sobras || [];
  return r;
}

function interpretarSozinha(pergunta) {
  const p = ' ' + norm(pergunta).replace(/[?!.,;:()"']/g, ' ').replace(/\s+/g, ' ') + ' ';
  if (C.foraDoEscopo(pergunta)) return { intencao: 'fora_do_escopo' };
  const usadas = []; // trechos da pergunta que foram entendidos (o resto vira "sobras")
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
  else if (/este ano|esse ano|neste ano|no ano|ano todo/.test(p)) { mesIni = atual.slice(0, 4) + '-01'; periodo = true; }
  else if (/ (sempre|todo o periodo|todo periodo|historico|desde o inicio|ja (gastei|comprei|paguei)|alguma vez) /.test(p)) { mesIni = '2000-01'; periodo = true; }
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
  let categoria = '', subcategoria = '', sinonimo = '';
  Object.keys(SINONIMOS).sort((a, b) => b.length - a.length).some((k) => {
    if (p.indexOf(' ' + k + ' ') >= 0) {
      const sub = SINONIMOS[k];
      const cat = categorias.find((c) => (subs[c] || []).indexOf(sub) >= 0);
      if (cat) { categoria = cat; subcategoria = sub; sinonimo = k; usadas.push(k); return true; }
    }
    return false;
  });
  if (!subcategoria) {
    categorias.some((c) => (subs[c] || []).some((s) => { if (p.indexOf(' ' + norm(s) + ' ') >= 0) { categoria = c; subcategoria = s; usadas.push(norm(s)); return true; } return false; }));
  }
  if (!categoria) categorias.some((c) => { if (p.indexOf(' ' + norm(c) + ' ') >= 0) { categoria = c; usadas.push(norm(c)); return true; } return false; });
  if (!categoria) Object.keys(CATEGORIA_POR_PALAVRA).some((k) => { if (p.indexOf(' ' + k + ' ') >= 0 && categorias.indexOf(CATEGORIA_POR_PALAVRA[k]) >= 0) { categoria = CATEGORIA_POR_PALAVRA[k]; usadas.push(k); return true; } return false; });
  if (categoria && subcategoria) categorias.forEach((c) => { if (p.indexOf(' ' + norm(c) + ' ') >= 0) usadas.push(norm(c)); });
  if (/ (imposto|impostos|irrf|inss|investimento|investimentos|aplicacao) /.test(p)) return { intencao: 'fora_do_escopo' };
  let forma = '';
  Object.keys(FORMAS).some((k) => { if (p.indexOf(' ' + k + ' ') >= 0) { forma = FORMAS[k]; usadas.push(k); return true; } return false; });
  let estabelecimento = '';
  const nomes = new Set();
  visiveis('estabelecimentos').forEach((e) => nomes.add(e.nome));
  visiveis('lancamentos').forEach((l) => { if (l.estabelecimento) nomes.add(l.estabelecimento); });
  [...nomes].filter((n) => norm(n).length >= 4).sort((a, b) => b.length - a.length).some((n) => {
    const nn = norm(n), w0 = nn.split(' ')[0];
    if (p.indexOf(' ' + nn + ' ') >= 0) {
      estabelecimento = n; usadas.push(nn);
      if (sinonimo && (' ' + nn + ' ').indexOf(' ' + sinonimo + ' ') >= 0) { categoria = ''; subcategoria = ''; sinonimo = ''; } // "mercado livre" é loja, não Mercado
      return true;
    }
    if (w0.length >= 5 && p.indexOf(' ' + w0 + ' ') >= 0 && !palavraDeCategoria(w0)) { estabelecimento = n; usadas.push(w0); return true; }
    return false;
  });
  const paraPessoa = (p.match(/ (?:para|pro|pra) (?:o |a )?([a-z]{3,}) /) || [])[1] || '';
  const texto_busca = paraPessoa && !VAZIAS.has(paraPessoa) && usadas.indexOf(paraPessoa) < 0 ? paraPessoa : '';
  if (texto_busca) usadas.push(texto_busca);

  // produtos das notas: grupo ("limpeza", "higiene", "carnes"...) ou nome de produto já comprado ("detergente", "leite")
  let grupos = [];
  PALAVRAS_GRUPO.some(([re, gs]) => { const m = p.match(re); if (m) { grupos = gs; m[0].trim().split(' ').forEach((w) => usadas.push(w)); return true; } return false; });
  let produto = '';
  if (!grupos.length) {
    const voc = vocabularioProdutos();
    for (const n of voc.keys()) {
      if (n.length > produto.length && new RegExp(' ' + escRe(n) + '(s|es)? ').test(p)) produto = n;
    }
  }
  const deItem = PALAVRAS_DE_ITEM.test(p);
  if (!produto && !grupos.length && deItem && sinonimo && !SINONIMO_SERVICO.has(sinonimo) || !produto && !grupos.length && / (notas?|produtos?|itens?) /.test(p) && sinonimo) {
    produto = sinonimo; categoria = ''; subcategoria = ''; sinonimo = ''; // "tem cerveja nas notas?" = produto, não a subcategoria
  }
  if (produto && sinonimo && (produto.indexOf(sinonimo) >= 0 || sinonimo.indexOf(produto) >= 0)) {
    // "quanto gastei com café" = Restaurante; "preço do café" e "quanto gastei com shampoo" = produto das notas
    if (deItem || !SINONIMO_SERVICO.has(sinonimo)) { categoria = ''; subcategoria = ''; } else produto = '';
  }
  if (produto) usadas.push(produto);
  if (!categoria) { // o sinônimo virou produto/loja: a categoria dita por extenso ainda vale ("tem shampoo em alimentação?")
    categorias.some((c) => { if (p.indexOf(' ' + norm(c) + ' ') >= 0) { categoria = c; usadas.push(norm(c)); return true; } return false; });
    if (!categoria) Object.keys(CATEGORIA_POR_PALAVRA).some((k) => { if (p.indexOf(' ' + k + ' ') >= 0 && categorias.indexOf(CATEGORIA_POR_PALAVRA[k]) >= 0) { categoria = CATEGORIA_POR_PALAVRA[k]; usadas.push(k); return true; } return false; });
  }

  let intencao = 'total';
  const temFiltro = !!(categoria || estabelecimento || forma || texto_busca);
  let todoPeriodo = false;
  if (produto || grupos.length) {
    if (/ (tem|tinha|tiveram|existe|existem|ha|houve|aparece|aparecem|entrou|entraram|consta|constam|inclui|incluem) /.test(p)) intencao = 'itens_existe';
    else if (/ultima vez|quando (foi que )?(eu )?(comprei|compramos|comprou)/.test(p)) intencao = 'itens_ultima';
    else if (/ (preco|precos|custa|custou|custando|barato|barata|caro|cara) |quanto (paguei|pago|pagamos|esta|ta) (o|a|no|na|pelo|pela|nos|nas) /.test(p)) intencao = 'itens_preco';
    else if (/ (onde|que loja|qual loja|qual mercado) /.test(p)) intencao = 'itens_preco';
    else if (/ (liste|listar|mostre|mostra|quais|lista) /.test(p)) intencao = 'itens_listar';
    else intencao = 'itens_total';
    if (!periodo && intencao !== 'itens_total') { mesIni = '2000-01'; todoPeriodo = true; }
  }
  else if (/ultima vez|quando (foi que )?(eu )?(paguei|fui|gastei|abasteci|comprei)/.test(p) && temFiltro) { intencao = 'ultima'; if (!periodo) { mesIni = '2000-01'; todoPeriodo = true; } }
  else if (/ (paguei|pagou|pago|foi paga|ja paguei|caiu|veio) /.test(p) && !/ quanto /.test(p)) intencao = temFiltro ? 'pagou' : 'nao_entendi';
  else if (/quantas vezes|quantos lancamentos|quantas compras|quantos pix|quantas contas/.test(p)) intencao = 'contar';
  else if (/ (media|medio|em media|por mes) /.test(p)) intencao = 'media';
  else if (/(em que|com o que|com que|no que) (eu )?(mais )?gastei|gastei mais (em|com) (que|o que)|por categoria|por subcategoria|divid|distribu|separad/.test(p)) intencao = 'agrupar_sub';
  else if (/onde (eu )?(mais )?gastei|onde gastei mais|por loja|por estabelecimento|qual loja|que loja|quais lojas|em que lojas?/.test(p)) intencao = 'agrupar_loja';
  else if (/maior(es)? (gasto|gastos|despesa|despesas|compra|compras)|top /.test(p)) intencao = 'maiores';
  else if (/compar|em relacao|versus| vs |mais que o mes|menos que o mes|aumentou|diminuiu/.test(p)) intencao = 'comparar';
  else if (/ meta | metas | teto | falta (para|pra) /.test(p)) intencao = 'meta';
  else if (/previs|ainda (vai|deve)|deve entrar|vai entrar|falta entrar/.test(p)) intencao = 'previsao';
  else if (/ (liste|listar|mostre|mostra|quais|lista) /.test(p)) intencao = 'listar';
  else if (!/quanto|total|gastei|gasto|soma/.test(p) && !categoria && !estabelecimento && !forma) intencao = 'nao_entendi';
  if (intencao === 'comparar' && /(que|do que|em relacao ao|comparado ao|comparado com o) (o )?mes (passado|anterior)/.test(p) && !/ (em|de) (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) /.test(p)) {
    mesIni = mesFim = atual; // "gastei mais que o mês passado?" = este mês contra o anterior
  }
  if (intencao === 'media' && !periodo) { mesIni = C.somarMeses(atual, -6); mesFim = C.somarMeses(atual, -1); }

  // o que sobrou da pergunta sem ser entendido (para não responder outra coisa)
  let resto = p;
  usadas.filter(Boolean).sort((a, b) => b.length - a.length).forEach((u) => { resto = resto.split(' ' + u + ' ').join(' ').split(' ' + u + 's ').join(' '); });
  const sobras = resto.trim().split(' ').filter((w) => w.length >= 3 && !/\d/.test(w) && !VAZIAS.has(w) && !VAZIAS.has(w.replace(/s$/, '')));

  return { intencao, mes_inicio: mesIni, mes_fim: mesFim, dia_inicio: diaIni, dia_fim: diaFim, categoria, subcategoria, estabelecimento, forma, texto_busca,
    produto, grupos, todoPeriodo, sobras,
    _explicito: { periodo, categoria: !!categoria, subcategoria: !!subcategoria, estabelecimento: !!estabelecimento, forma: !!forma, texto_busca: !!texto_busca,
      produto: !!(produto || grupos.length) } };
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

/** Itens das notas com o lançamento ligado (para filtrar por categoria/subcategoria do lançamento). */
export function buscarItens(f) {
  const lancs = estado.t.lancamentos || new Map();
  const termo = f.produto ? norm(f.produto).replace(/(es|s)$/, '') : '';
  const termos = f.texto ? norm(f.texto).split(/\s+/).filter((w) => w.length >= 3) : [];
  return visiveis('itens').map((it) => {
    const l = it.lancamento ? lancs.get(it.lancamento) : null;
    return { it, l: l && l._local !== 'excluido' ? l : null };
  }).filter(({ it, l }) => {
    if (!C.dataValida(it.data)) return false;
    if (f.de && it.data < f.de) return false;
    if (f.ate && it.data > f.ate) return false;
    const cat = (l && l.categoria) || it.categoria || '';
    if (f.categoria && norm(cat) !== norm(f.categoria)) return false;
    if (f.subcategoria && l && norm(l.subcategoria) !== norm(f.subcategoria)) return false;
    if (f.estabelecimento && norm((it.estabelecimento || '') + ' ' + ((l && l.estabelecimento) || '')).indexOf(norm(f.estabelecimento)) < 0) return false;
    const txt = norm(it.produto + ' ' + it.descricao + ' ' + (it.marca || ''));
    if (termo && txt.indexOf(termo) < 0) return false;
    if (termos.length && !termos.every((w) => txt.indexOf(w) >= 0)) return false;
    if (f.grupos && f.grupos.length) { const g = gruposDoItem(it); if (!f.grupos.some((x) => g.indexOf(x) >= 0)) return false; }
    return true;
  }).map(({ it, l }) => ({ data: it.data, produto: it.produto || it.descricao, descricao: it.descricao || '', estabelecimento: it.estabelecimento || (l && l.estabelecimento) || '',
    categoria: (l && l.categoria) || it.categoria || '', subcategoria: (l && l.subcategoria) || '', quantidade: Number(it.quantidade) || 1,
    valorTotal: Number(it.valorTotal) || 0, valorPadrao: Number(it.valorPadrao) || 0, unidadePadrao: it.unidadePadrao || '', unidade: it.unidade || '' }))
    .sort((a, b) => a.data.localeCompare(b.data));
}

function agrupar(linhas, chave, valor) {
  const m = new Map();
  linhas.forEach((x) => { const k = chave(x) || '(sem nome)'; const g = m.get(k) || { chave: k, total: 0, n: 0 }; g.total += valor(x); g.n += 1; m.set(k, g); });
  return [...m.values()].map((g) => Object.assign(g, { total: C.arred(g.total) })).sort((a, b) => b.total - a.total);
}

function rotuloItens(q) {
  if (q.grupos && q.grupos.length) return q.grupos.map((g) => GRUPOS_PRODUTO[g].rotulo).join(' e ');
  return q.produto ? '"' + (vocabularioProdutos().get(q.produto) || q.produto) + '"' : 'itens';
}
function filtroItensDe(q) {
  return { de: q.dia_inicio || (q.todoPeriodo ? '' : q.mes_inicio + '-01'), ate: q.dia_fim || (q.mes_fim + '-31'), produto: q.produto, grupos: q.grupos,
    categoria: q.categoria, subcategoria: q.subcategoria, estabelecimento: q.estabelecimento };
}
function periodoItens(q, itens) {
  if (q.todoPeriodo) return itens.length ? 'de ' + dataBR(itens[0].data) + ' a ' + dataBR(itens[itens.length - 1].data) : 'em todo o histórico do aparelho';
  return 'em ' + periodoTexto(q);
}
function ondeTexto(q) { return [q.subcategoria || q.categoria, q.estabelecimento].filter(Boolean).join(' · '); }

function executarItens(q) {
  const itens = buscarItens(filtroItensDe(q));
  const rot = rotuloItens(q);
  const onde = ondeTexto(q);
  const notaSemNota = ' (Só conto os itens das notas transcritas — compras sem nota detalhada não entram.)';
  if (!itens.length) {
    const outros = buscarItens(Object.assign(filtroItensDe(q), { categoria: '', subcategoria: '' }));
    const porCat = agrupar(outros, (x) => x.categoria, (x) => x.valorTotal);
    const todos = q.todoPeriodo ? null : buscarItens(Object.assign(filtroItensDe(q), { de: '', ate: '' }));
    const ultimo = todos && todos.length ? todos[todos.length - 1] : null;
    return { tipo: 'texto', texto: (q.intencao === 'itens_existe' ? 'Não. ' : '') + 'Nenhum item de ' + rot + (onde ? ' em ' + onde : '') + ' ' + periodoItens(q, itens) + '.' +
      (onde && porCat.length ? ' Fora dessa categoria há ' + porCat.map((g) => g.n + ' em ' + g.chave).join(', ') + '.' : '') +
      (ultimo ? ' Última compra: ' + dataBR(ultimo.data) + (ultimo.estabelecimento ? ' no ' + ultimo.estabelecimento : '') + ', ' + moeda(ultimo.valorTotal) + '.' : '') +
      (!q.todoPeriodo || onde ? '' : notaSemNota) };
  }
  const total = C.arred(itens.reduce((a, x) => a + x.valorTotal, 0));
  const porProduto = agrupar(itens, (x) => x.produto, (x) => x.valorTotal);
  if (q.intencao === 'itens_ultima') {
    const u = itens[itens.length - 1];
    const ant = itens.slice(0, -1).reverse().slice(0, 4);
    return { tipo: 'lista', texto: 'Última compra de ' + rot + ': ' + dataBR(u.data) + (u.estabelecimento ? ' no ' + u.estabelecimento : '') + ' — ' + u.produto + ', ' + moeda(u.valorTotal) +
      (u.quantidade > 1 ? ' (' + u.quantidade + ' ' + (u.unidade || 'un') + ')' : '') + '.', linhas: ant.length ? ant.map((x) => 'antes: ' + dataBR(x.data) + ' · ' + x.produto + ' · ' + (x.estabelecimento || '—') + ' · ' + moeda(x.valorTotal)) : null };
  }
  if (q.intencao === 'itens_preco') {
    const porLoja = new Map(); // último preço de cada loja (por unidade padrão quando houver: R$/L, R$/kg…)
    itens.forEach((x) => { const unit = x.valorPadrao || x.valorTotal / (x.quantidade || 1); porLoja.set(x.estabelecimento || '(sem loja)', { x, unit, un: x.valorPadrao && x.unidadePadrao ? x.unidadePadrao : 'R$/un' }); });
    const lista = [...porLoja.entries()];
    const contagem = {};
    lista.forEach(([, v]) => { contagem[v.un] = (contagem[v.un] || 0) + 1; });
    const unPrincipal = Object.keys(contagem).sort((a, b) => contagem[b] - contagem[a])[0];
    lista.sort((a, b) => (a[1].un === unPrincipal ? 0 : 1) - (b[1].un === unPrincipal ? 0 : 1) || a[1].unit - b[1].unit);
    const fmt = (v) => moeda(v.unit) + (v.un !== 'R$/un' ? ' ' + v.un.replace(/^R\$\//, 'por ') : ' por unidade');
    const comparaveis = lista.filter(([, v]) => v.un === unPrincipal);
    const barato = comparaveis[0];
    return { tipo: 'lista', texto: 'Preço de ' + rot + ' — última compra em cada loja' + (comparaveis.length > 1 ? '; mais barato: ' + barato[0] + ', ' + fmt(barato[1]) : '') + ':',
      linhas: lista.slice(0, 10).map(([loja, v]) => loja + ' · ' + fmt(v) + ' · ' + v.x.produto + ' em ' + dataBR(v.x.data)) };
  }
  if (q.intencao === 'itens_listar') {
    return { tipo: 'lista', texto: itens.length + ' item(ns) de ' + rot + (onde ? ' em ' + onde : '') + ' ' + periodoItens(q, itens) + ', total ' + moeda(total) + ':',
      linhas: itens.slice(-30).reverse().map((x) => dataBR(x.data) + ' · ' + x.produto + ' · ' + (x.estabelecimento || '—') + ' · ' + moeda(x.valorTotal)) };
  }
  const linhasProd = porProduto.slice(0, 12).map((g) => g.chave + ' — ' + g.n + 'x · ' + moeda(g.total));
  if (q.intencao === 'itens_existe') {
    const cats = agrupar(itens, (x) => x.subcategoria ? x.categoria + ' > ' + x.subcategoria : x.categoria + ' (notas antigas, sem subcategoria)', (x) => x.valorTotal);
    const mesAtual = hoje().slice(0, 7);
    const noMes = itens.filter((x) => C.mesDe(x.data) === mesAtual);
    return { tipo: 'lista', texto: 'Sim. ' + itens.length + ' item(ns) de ' + rot + (onde ? ' em ' + onde : '') + ' ' + periodoItens(q, itens) + ', total ' + moeda(total) +
      (cats.length > 1 || (!onde && cats.length) ? ' (' + cats.map((c) => c.chave + ' ' + moeda(c.total)).join('; ') + ')' : '') +
      (q.todoPeriodo ? '. Em ' + mesNome(mesAtual) + ': ' + (noMes.length ? noMes.length + ' item(ns), ' + moeda(noMes.reduce((a, x) => a + x.valorTotal, 0)) : 'nenhum') : '') + '.',
      linhas: linhasProd };
  }
  return { tipo: 'lista', texto: 'Gasto com ' + rot + (onde ? ' em ' + onde : '') + ' ' + periodoItens(q, itens) + ': ' + moeda(total) + ' (' + itens.length + ' item(ns) das notas).', linhas: linhasProd };
}

/** Palavras que o motor não entendeu: procura nos lançamentos e nos itens antes de responder qualquer coisa. */
function tratarSobras(q) {
  if (!q.sobras || !q.sobras.length || q.texto_busca || q.produto || (q.grupos && q.grupos.length)) return null;
  if (['total', 'listar', 'maiores', 'pagou', 'agrupar_sub', 'agrupar_loja', 'contar', 'media', 'ultima', 'comparar', 'nao_entendi'].indexOf(q.intencao) < 0) return null;
  const texto = q.sobras.join(' ');
  const todo = Object.assign({}, q, { mes_inicio: '2000-01', mes_fim: hoje().slice(0, 7), dia_inicio: '', dia_fim: '' });
  const nosLanc = filtrarLinhas(Object.assign({}, todo, { texto_busca: texto }));
  if (nosLanc.length) return { q: Object.assign({}, q, { texto_busca: texto, intencao: q.intencao === 'nao_entendi' ? 'total' : q.intencao }) };
  const nosItens = buscarItens({ texto, categoria: q.categoria, subcategoria: q.subcategoria, estabelecimento: q.estabelecimento });
  if (nosItens.length) {
    const qi = Object.assign({}, q, { produto: texto, intencao: q.intencao === 'listar' ? 'itens_listar' : q.intencao === 'ultima' ? 'itens_ultima' : 'itens_total' });
    if (!q._explicito || !q._explicito.periodo) { qi.mes_inicio = '2000-01'; qi.todoPeriodo = true; qi.intencao = q.intencao === 'listar' ? 'itens_listar' : 'itens_existe'; }
    return { q: qi };
  }
  const curtas = q.sobras.every((w) => w.length <= 4);
  if (q.intencao === 'nao_entendi' || (!filtroTexto(q) && !curtas)) {
    return { resposta: { tipo: 'texto', texto: 'Não encontrei "' + texto + '" nos lançamentos nem nos itens das notas. ' +
      'Tente com outras palavras — por exemplo: "tem detergente em Alimentação?", "preço do leite", "em que gastei mais em novembro?", "quanto foi de mercado este mês?".' } };
  }
  if (curtas) return null; // palavrinha solta: responde o que entendeu
  return { q, aviso: 'Não encontrei "' + texto + '" nos lançamentos nem nos itens das notas; considerei só ' + (filtroTexto(q) || 'o total') + '. ' };
}

/** Executa uma consulta estruturada → {tipo, texto, linhas?} */
export function executar(q) {
  if (!q || q.intencao === 'fora_do_escopo') return { tipo: 'recusa', texto: 'Não tenho essa informação. Eu só leio as despesas — salário, rendimentos, saldo e patrimônio não entram no app para nenhum login.' };
  const s = tratarSobras(q);
  if (s && s.resposta) return s.resposta;
  if (s) q = s.q;
  if (s && s.aviso) { const r0 = executar(Object.assign({}, q, { sobras: [] })); return Object.assign({}, r0, { texto: s.aviso + r0.texto }); }
  if (q.intencao === 'nao_entendi') return { tipo: 'texto', texto: 'Não entendi. Pergunte, por exemplo: quanto foi gasto em uma categoria ou loja num mês; "em que gastei mais em novembro?"; "tem produto de limpeza em Alimentação?"; "preço do leite"; se uma conta foi paga; ou quanto falta para a meta.' };
  if (q.intencao.indexOf('itens_') === 0) return executarItens(q);
  const atual = hoje().slice(0, 7);
  const ag = agregadosAtuais();
  if (q.intencao === 'ultima') {
    const l = filtrarLinhas(Object.assign({}, q, { mes_inicio: q.todoPeriodo ? '2000-01' : q.mes_inicio })).sort((a, b) => a.data.localeCompare(b.data));
    if (!l.length) return { tipo: 'texto', texto: 'Não encontrei lançamento de ' + (filtroTexto(q) || 'isso') + (q.todoPeriodo ? ' nos dados do aparelho.' : ' em ' + periodoTexto(q) + '.') };
    const u = l[l.length - 1];
    return { tipo: 'lista', texto: 'Último lançamento de ' + filtroTexto(q) + ': ' + dataBR(u.data) + ' · ' + u.descricao + ' · ' + moeda(u.valor) + '.',
      linhas: l.slice(-5, -1).reverse().map((x) => 'antes: ' + dataBR(x.data) + ' · ' + x.descricao + ' · ' + moeda(x.valor)) };
  }
  if (q.intencao === 'contar') {
    const l = filtrarLinhas(q);
    return { tipo: 'lista', texto: l.length + ' lançamento(s) de ' + (filtroTexto(q) || 'despesas') + ' em ' + periodoTexto(q) + ', total ' + moeda(l.reduce((a, x) => a + x.valor, 0)) + '.',
      linhas: l.length && l.length <= 15 ? l.map((x) => dataBR(x.data) + ' · ' + x.descricao + ' · ' + moeda(x.valor)) : null };
  }
  if (q.intencao === 'agrupar_sub' || q.intencao === 'agrupar_loja') {
    const l = filtrarLinhas(q);
    if (!l.length) return { tipo: 'texto', texto: 'Sem lançamentos de ' + (filtroTexto(q) || 'despesas') + ' em ' + periodoTexto(q) + '.' };
    const porLoja = q.intencao === 'agrupar_loja';
    const g = agrupar(l, (x) => porLoja ? (x.estabelecimento || x.descricao) : (q.categoria ? x.subcategoria : x.categoria), (x) => x.valor);
    const total = l.reduce((a, x) => a + x.valor, 0);
    return { tipo: 'lista', texto: (porLoja ? 'Onde foi o gasto' : 'Em que foi o gasto') + (filtroTexto(q) ? ' de ' + filtroTexto(q) : '') + ' em ' + periodoTexto(q) + ' (total ' + moeda(total) + '):',
      linhas: g.slice(0, 12).map((x) => x.chave + ' — ' + moeda(x.total) + ' (' + Math.round((x.total / (total || 1)) * 100) + '%, ' + x.n + 'x)') };
  }
  if (q.intencao === 'media') {
    let soma = 0, n = 0;
    for (let m = q.mes_inicio; m <= q.mes_fim; m = C.somarMeses(m, 1)) {
      n += 1;
      if (q.estabelecimento || q.forma || q.texto_busca) soma += filtrarLinhas(Object.assign({}, q, { mes_inicio: m, mes_fim: m, dia_inicio: '', dia_fim: '' })).reduce((a, x) => a + x.valor, 0);
      else { const t = totaisMes(ag, m); soma += q.subcategoria ? ((t.porCat[q.categoria] && t.porCat[q.categoria].subs[q.subcategoria]) || 0) : q.categoria ? ((t.porCat[q.categoria] && t.porCat[q.categoria].valor) || 0) : t.total; }
    }
    return { tipo: 'texto', texto: 'Média mensal de ' + (filtroTexto(q) || 'gasto total') + ' de ' + mesNome(q.mes_inicio) + ' a ' + mesNome(q.mes_fim) + ': ' + moeda(n ? soma / n : 0) + ' (' + n + ' meses, soma ' + moeda(soma) + ').' };
  }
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

// ───────────────────────── Ferramentas para a IA (v1.4) ─────────────────────────
// A IA não recebe a planilha: ela pede consultas e o app calcula com os mesmos filtros de permissão (visiveis, foraTotais).
function acharNaTaxonomia(cat, sub) {
  const { categorias, subs } = categoriasApp();
  let c = cat ? categorias.find((x) => norm(x) === norm(cat)) || '' : '';
  let s = '';
  if (sub) {
    const donos = c ? [c] : categorias;
    donos.some((cc) => (subs[cc] || []).some((x) => { if (norm(x) === norm(sub)) { c = cc; s = x; return true; } return false; }));
    if (!s) throw new Error('subcategoria desconhecida: ' + sub + ' (use listar_nomes tipo "categorias")');
  }
  if (cat && !c) throw new Error('categoria desconhecida: ' + cat + ' (use listar_nomes tipo "categorias")');
  return { c, s };
}
function dataOk(d, padrao) { return C.dataValida(d) ? d : padrao; }
const AGRUPAR_LANC = { categoria: (x) => x.categoria, subcategoria: (x) => x.categoria + ' > ' + x.subcategoria, estabelecimento: (x) => x.estabelecimento || x.descricao,
  mes: (x) => C.mesDe(x.data), forma: (x) => x.forma || '—', grupo: (x) => x.grupo || '—' };
const AGRUPAR_ITEM = { produto: (x) => x.produto, estabelecimento: (x) => x.estabelecimento, mes: (x) => C.mesDe(x.data), categoria: (x) => x.subcategoria ? x.categoria + ' > ' + x.subcategoria : x.categoria };

function ferrLancamentos(e) {
  const { c, s } = acharNaTaxonomia(e.categoria, e.subcategoria);
  const de = dataOk(e.de, '2000-01-01'), ate = dataOk(e.ate, '2999-12-31');
  const q = { mes_inicio: de.slice(0, 7), mes_fim: ate.slice(0, 7), dia_inicio: de, dia_fim: ate, categoria: c, subcategoria: s,
    estabelecimento: e.estabelecimento || '', forma: e.forma || '', texto_busca: e.texto || '' };
  let l = filtrarLinhas(q);
  if (e.grupo) l = l.filter((x) => norm(x.grupo) === norm(e.grupo));
  const total = C.arred(l.reduce((a, x) => a + x.valor, 0));
  const r = { total, quantidade: l.length };
  if (e.agrupar_por && AGRUPAR_LANC[e.agrupar_por]) r.grupos = agrupar(l, AGRUPAR_LANC[e.agrupar_por], (x) => x.valor).slice(0, 60);
  const ord = e.ordenar === 'valor' ? (a, b) => b.valor - a.valor : (a, b) => b.data.localeCompare(a.data);
  const lim = Math.max(0, Math.min(100, Number(e.limite == null ? 25 : e.limite)));
  r.lancamentos = l.slice().sort(ord).slice(0, lim).map((x) => ({ data: x.data, descricao: x.descricao, estabelecimento: x.estabelecimento || '', categoria: x.categoria,
    subcategoria: x.subcategoria, grupo: x.grupo, forma: x.forma, valor: x.valor, observacoes: x.observacoes || '' }));
  if (l.length > lim) r.aviso = 'Mostrando ' + lim + ' de ' + l.length + ' lançamentos; total e grupos consideram todos.';
  return r;
}
function ferrItens(e) {
  const { c, s } = acharNaTaxonomia(e.categoria, e.subcategoria);
  const grupos = (e.grupos_produto || []).filter((g) => GRUPOS_PRODUTO[g]);
  const it = buscarItens({ de: dataOk(e.de, ''), ate: dataOk(e.ate, ''), texto: e.produto || '', grupos, categoria: c, subcategoria: s, estabelecimento: e.estabelecimento || '' });
  const r = { total: C.arred(it.reduce((a, x) => a + x.valorTotal, 0)), quantidade: it.length };
  if (e.agrupar_por && AGRUPAR_ITEM[e.agrupar_por]) r.grupos = agrupar(it, AGRUPAR_ITEM[e.agrupar_por], (x) => x.valorTotal).slice(0, 60);
  const lim = Math.max(0, Math.min(150, Number(e.limite == null ? 40 : e.limite)));
  r.itens = it.slice().reverse().slice(0, lim).map((x) => ({ data: x.data, produto: x.produto, descricao: x.descricao, estabelecimento: x.estabelecimento, categoria: x.categoria,
    subcategoria: x.subcategoria, quantidade: x.quantidade, unidade: x.unidade, valor_total: x.valorTotal, preco_unidade_padrao: x.valorPadrao || null, unidade_padrao: x.unidadePadrao || null }));
  if (it.length > lim) r.aviso = 'Mostrando os ' + lim + ' mais recentes de ' + it.length + '; total e grupos consideram todos.';
  return r;
}
function ferrResumoMes(e) {
  const atual = hoje().slice(0, 7);
  const mes = /^\d{4}-\d{2}$/.test(e.mes || '') ? e.mes : atual;
  const t = totaisMes(agregadosAtuais(), mes);
  const m = metas(mes);
  const r = { mes, total: t.total, essencial: t.essencial, nao_essencial: t.naoEssencial, meta_total: m.total || null,
    por_categoria: Object.keys(t.porCat).map((cat) => ({ categoria: cat, total: t.porCat[cat].valor, meta: (m.porCat && m.porCat[cat]) || null,
      subcategorias: t.porCat[cat].subs })) };
  if (mes === atual) {
    const ri = resumoInicio();
    r.previsto_ate_fechar = ri.previsto;
    r.contas_que_ainda_devem_entrar = ri.pendentes.map((p) => ({ subcategoria: p.subcategoria, valor: p.valor, dia: p.dia || null, atrasada: !!p.atrasada }));
  }
  return r;
}
function ferrNomes(e) {
  if (e.tipo === 'categorias') { const { categorias, subs } = categoriasApp(); return { categorias: categorias.map((c) => ({ categoria: c, subcategorias: subs[c] || [] })) }; }
  const set = new Set();
  if (e.tipo === 'produtos') visiveis('itens').forEach((it) => it.produto && set.add(it.produto));
  else { visiveis('estabelecimentos').forEach((x) => x.nome && set.add(x.nome)); visiveis('lancamentos').forEach((l) => l.estabelecimento && set.add(l.estabelecimento)); }
  const f = e.contem ? norm(e.contem) : '';
  const lista = [...set].filter((n) => !f || norm(n).indexOf(f) >= 0).sort();
  return { nomes: lista.slice(0, 400), quantidade: lista.length };
}

const P_DATA = { type: 'string', description: 'AAAA-MM-DD (opcional)' };
const P_CAT = { type: 'string', description: 'Categoria exata da taxonomia (opcional)' };
const P_SUB = { type: 'string', description: 'Subcategoria exata da taxonomia (opcional)' };

/** Definições + executor das ferramentas e o texto de sistema do assistente com IA. */
export function ferramentasIA() {
  const { categorias, subs } = categoriasApp();
  const tax = categorias.map((c) => c + ': ' + (subs[c] || []).join(', ')).join('\n');
  const sistema = 'Você é o assistente do app "Controle de gastos" de uma casa no Brasil. Hoje é ' + hoje() + '. Responda em português, direto e curto ' +
    '(no máximo uns 8 itens de lista), sem markdown pesado (sem tabelas, sem títulos), valores como R$ 1.234,56 e datas como dd/mm/aaaa.\n' +
    'REGRAS: (1) Todo número vem das ferramentas — nunca invente nem estime valores; para somar use o "total"/"grupos" que a ferramenta devolve. ' +
    'Pode fazer conta simples (diferença, porcentagem) com números que as ferramentas devolveram. (2) Se os dados não respondem, diga isso. ' +
    '(3) Só despesas: salário, renda, rendimentos, saldo bancário, patrimônio, impostos e investimentos não estão disponíveis — recuse em uma frase. ' +
    '(4) Os itens (produtos) só existem para compras com nota transcrita; lançamentos sem nota não têm itens. ' +
    '(5) "Produtos de limpeza", "higiene" etc.: use grupos_produto em consultar_itens; para um produto específico use o campo produto. ' +
    '(6) Pergunta sem período: para totais use o mês atual; para "tem/existe/quando/preço" use todo o histórico. Diga o período usado. ' +
    '(7) Não dê conselhos nem sugestões que não foram pedidos.\n' +
    'Grupos: Essencial, Não essencial, Reembolsável (reembolsáveis ficam fora dos totais). Taxonomia (categoria: subcategorias):\n' + tax;
  const definicoes = [
    { name: 'consultar_lancamentos', description: 'Lançamentos de despesa (extrato, fatura, notas, manuais) visíveis neste aparelho. Devolve total, quantidade, grupos (se agrupar_por) e a lista.',
      input_schema: { type: 'object', additionalProperties: false, properties: {
        de: P_DATA, ate: P_DATA, categoria: P_CAT, subcategoria: P_SUB,
        estabelecimento: { type: 'string', description: 'Trecho do nome da loja (opcional)' },
        forma: { type: 'string', enum: ['Crédito', 'Débito', 'Pix', 'Dinheiro', 'Transferência', 'Boleto', 'Desconto em Folha', 'Outro'] },
        grupo: { type: 'string', enum: ['Essencial', 'Não essencial', 'Reembolsável'] },
        texto: { type: 'string', description: 'Trecho procurado na descrição/observações/loja (opcional)' },
        agrupar_por: { type: 'string', enum: ['categoria', 'subcategoria', 'estabelecimento', 'mes', 'forma', 'grupo'] },
        ordenar: { type: 'string', enum: ['data', 'valor'] }, limite: { type: 'integer', description: 'Máx. de linhas na lista (padrão 25, máx. 100; 0 = só totais)' } } } },
    { name: 'consultar_itens', description: 'Itens (produtos) das notas fiscais transcritas, com a categoria do lançamento. Devolve total, quantidade, grupos e a lista (mais recentes primeiro).',
      input_schema: { type: 'object', additionalProperties: false, properties: {
        de: P_DATA, ate: P_DATA, categoria: P_CAT, subcategoria: P_SUB,
        produto: { type: 'string', description: 'Palavras do produto (todas precisam aparecer), ex.: "detergente", "leite"' },
        grupos_produto: { type: 'array', items: { type: 'string', enum: Object.keys(GRUPOS_PRODUTO) } },
        estabelecimento: { type: 'string' }, agrupar_por: { type: 'string', enum: ['produto', 'estabelecimento', 'mes', 'categoria'] },
        limite: { type: 'integer', description: 'Máx. de itens na lista (padrão 40, máx. 150; 0 = só totais)' } } } },
    { name: 'resumo_do_mes', description: 'Totais de um mês por categoria/subcategoria, meta e (mês atual) previsão até fechar e contas que ainda devem entrar.',
      input_schema: { type: 'object', additionalProperties: false, properties: { mes: { type: 'string', description: 'AAAA-MM (padrão: mês atual)' } } } },
    { name: 'listar_nomes', description: 'Nomes conhecidos: categorias (com subcategorias), estabelecimentos ou produtos. Use para acertar a grafia antes de filtrar.',
      input_schema: { type: 'object', additionalProperties: false, required: ['tipo'], properties: {
        tipo: { type: 'string', enum: ['categorias', 'estabelecimentos', 'produtos'] }, contem: { type: 'string', description: 'Filtro opcional' } } } }
  ];
  const executarFerr = (nome, e) => {
    if (nome === 'consultar_lancamentos') return ferrLancamentos(e);
    if (nome === 'consultar_itens') return ferrItens(e);
    if (nome === 'resumo_do_mes') return ferrResumoMes(e);
    if (nome === 'listar_nomes') return ferrNomes(e);
    throw new Error('ferramenta desconhecida: ' + nome);
  };
  return { sistema, definicoes, executar: executarFerr };
}
