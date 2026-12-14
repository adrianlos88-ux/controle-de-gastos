/* Compras (RF-32, RF-33): lista com preço previsto e marca mais comprada, sugestões por recorrência,
 * onde comprar (por pacote), inflação da própria cesta e simulação 6/12 meses. */
import { h, v, moeda, limpar, mesCurto } from '../util.js';
import { visiveis, salvar, excluir, pode, estado, definirPreferencia } from '../dados.js';
import { sugestoesCompras, precoPrevisto, ondeComprar, inflacao, simularLista } from '../calc.js';
import { cartao, vazio, entrada, avisar, botaoAcao, abrirFolha } from '../ui.js';
import { cabecalhoSecao } from './partes.js';
import { iaDisponivel } from '../ia.js';

const C = window.Comum;
let aba = 'lista';

export function render(raiz) {
  if (!pode('compras_ver') && !pode('precos_ver')) { raiz.appendChild(vazio('Seu acesso não inclui a lista de compras.')); return; }
  const seg = h('div', { class: 'seg', role: 'tablist' });
  [['lista', 'Lista'], ['onde', 'Onde comprar'], ['inflacao', 'Inflação']].forEach(([id, rot]) => {
    seg.appendChild(h('button', { class: 'seg-opcao' + (aba === id ? ' ativa' : ''), type: 'button', role: 'tab', 'aria-selected': aba === id ? 'true' : 'false',
      onclick: () => { aba = id; const t = document.getElementById('conteudo'); limpar(t); render(t); } }, rot));
  });
  raiz.appendChild(seg);
  if (aba === 'lista') lista(raiz);
  else if (aba === 'onde') onde(raiz);
  else inflacaoTela(raiz);
}

function lista(raiz) {
  if (!pode('compras_ver')) { raiz.appendChild(vazio('Seu acesso não inclui a lista de compras.')); return; }
  const editar = pode('compras_editar');
  const itens = visiveis('compras').sort((a, b) => Number(a.marcado) - Number(b.marcado) || String(a.item).localeCompare(String(b.item)));
  const totalPrev = itens.filter((c) => !c.marcado).reduce((a, c) => a + (precoPrevisto(c.item) || 0) * (C.parseValor(c.quantidade) || 1), 0);

  if (editar) {
    // Lista suspensa própria (melhoria de 14/12/2026): o <datalist> quase não aparece no iPhone.
    // Mostra produtos do histórico parecidos com o que foi digitado (sem acento, começo de palavra primeiro, mais comprados antes) e "adicionar como novo".
    const inp = entrada({ placeholder: 'Adicionar item (ex.: leite)', maxlength: '80', autocomplete: 'off', autocapitalize: 'sentences', 'aria-label': 'Novo item',
      role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false' });
    const historico = produtosDoHistorico();
    const caixa = h('div', { class: 'sugestoes-compra', role: 'listbox', hidden: true });
    const naLista = new Set(itens.filter((c) => !c.marcado).map((c) => C.normalizar(c.item)));
    const adicionar = async (nomeEscolhido) => {
      const nome = String(nomeEscolhido || inp.value).trim();
      if (!nome) return;
      if (naLista.has(C.normalizar(nome))) { avisar('"' + nome + '" já está na lista.'); inp.value = ''; fechar(); return; }
      const marca = marcaMaisComprada(nome);
      inp.value = '';
      fechar();
      inp.blur(); // a tela só redesenha sem campo em foco (main.js); depois volta o cursor para o campo novo
      await salvar('compras', { item: nome, marca, quantidade: '', marcado: false, observacoes: '' });
      requestAnimationFrame(() => requestAnimationFrame(() => { const novo = document.querySelector('.campo-com-sugestoes input'); if (novo) novo.focus(); }));
    };
    const fechar = () => { caixa.hidden = true; inp.setAttribute('aria-expanded', 'false'); limpar(caixa); };
    const opcao = (rotulo, detalhe, valor, novo) => h('button', { class: 'sugestao-compra' + (novo ? ' nova' : ''), type: 'button', role: 'option',
      onpointerdown: (e) => e.preventDefault(), onclick: () => adicionar(valor) },
      h('span', { class: 'sugestao-nome' }, rotulo), detalhe ? h('span', { class: 'texto-suave pequeno' }, detalhe) : null);
    const desenhar = () => {
      const t = inp.value.trim();
      limpar(caixa);
      if (t.length < 2) { fechar(); return; }
      const achados = parecidos(historico, t).slice(0, 8);
      achados.forEach((p) => caixa.appendChild(opcao(p.nome, p.n + 'x' + (p.preco ? ' · ' + moeda(p.preco) + (p.loja ? ' no ' + p.loja : '') : '') + (naLista.has(p.chave) ? ' · já na lista' : ''), p.nome)));
      if (!achados.some((p) => p.chave === C.normalizar(t))) caixa.appendChild(opcao('+ Adicionar "' + t + '"', 'item novo, fora do histórico', t, true));
      caixa.hidden = false;
      inp.setAttribute('aria-expanded', 'true');
    };
    inp.addEventListener('input', desenhar);
    inp.addEventListener('focus', desenhar);
    inp.addEventListener('blur', () => setTimeout(fechar, 150));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') adicionar(); else if (e.key === 'Escape') fechar(); });
    raiz.appendChild(h('div', { class: 'linha-adicionar com-sugestoes' }, h('div', { class: 'campo-com-sugestoes' }, inp, caixa),
      h('button', { class: 'btn btn-primario', type: 'button', onclick: () => adicionar() }, 'Adicionar')));
  }

  raiz.appendChild(cartao(null, cabecalhoSecao('Lista', h('span', { class: 'texto-suave' }, 'previsto ', v(totalPrev))),
    itens.length ? itens.map((c) => {
      const p = precoPrevisto(c.item);
      return h('div', { class: 'item-compra' + (c.marcado ? ' marcado' : '') },
        h('label', { class: 'item-compra-check' },
          h('input', { type: 'checkbox', checked: !!c.marcado, disabled: !editar, onchange: (e) => salvar('compras', { marcado: e.target.checked }, c.id) }),
          h('span', null, h('span', { class: 'item-nome' }, c.item), c.marca ? h('span', { class: 'texto-suave' }, ' · ' + c.marca) : null, c.quantidade ? h('span', { class: 'texto-suave' }, ' · ' + c.quantidade) : null)),
        p ? h('span', { class: 'texto-suave' }, v(p)) : h('span', { class: 'texto-suave pequeno' }, 'sem histórico'),
        editar ? h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': 'Remover ' + c.item, onclick: () => excluir('compras', c.id) }, '✕') : null);
    }) : h('p', { class: 'texto-suave' }, 'Lista vazia.'),
    editar && itens.some((c) => c.marcado) ? botaoAcao('Limpar itens marcados', async () => { for (const c of itens.filter((x) => x.marcado)) await excluir('compras', c.id); }, 'btn-secundario') : null));

  if (pode('precos_ver')) {
    const sug = sugestoesCompras();
    const dispensados = estado.comprasIgnorar || [];
    const dispensar = (s) => definirPreferencia('comprasIgnorar', dispensados.concat([s.produto]));
    if (sug.length || dispensados.length) {
      raiz.appendChild(cartao(null, cabecalhoSecao('Costuma acabar agora', h('span', { class: 'texto-suave' }, 'compras de rotina')),
        sug.length ? sug.map((s) => h('div', { class: 'item-sugestao' },
          h('span', null, h('strong', null, s.produto), s.marca ? ' · ' + s.marca : '', h('br'), h('span', { class: 'texto-suave pequeno' }, 'compra a cada ' + s.intervalo + ' dias · última há ' + s.desde + ' dias · ', v(s.preco))),
          h('span', { class: 'item-sugestao-acoes' },
            editar ? h('button', { class: 'btn btn-fantasma', type: 'button', onclick: () => salvar('compras', { item: s.produto, marca: s.marca, quantidade: '', marcado: false, observacoes: '' }) }, '+ lista') : null,
            h('button', { class: 'btn btn-icone', type: 'button', title: 'Não sugerir mais', 'aria-label': 'Não sugerir mais ' + s.produto, onclick: () => { dispensar(s); avisar(s.produto + ' não será mais sugerido.'); } }, '✕'))))
          : h('p', { class: 'texto-suave' }, 'Nada de rotina acabando agora.'),
        h('p', { class: 'nota' }, 'Só entra o que você compra com frequência no mercado (alimentos, limpeza, higiene) e remédio de uso contínuo. Roupas, compras de vez em quando e remédio avulso ficam de fora. Toque em ✕ para não sugerir um item.'),
        dispensados.length ? h('details', { class: 'dispensados' }, h('summary', null, 'Não sugerir (' + dispensados.length + ')'),
          dispensados.map((nome) => h('div', { class: 'linha-valor' }, h('span', null, nome),
            h('button', { class: 'btn btn-fantasma', type: 'button', onclick: () => definirPreferencia('comprasIgnorar', dispensados.filter((x) => x !== nome)) }, 'voltar a sugerir')))) : null));
    }
  }
  if (iaDisponivel() && editar) {
    raiz.appendChild(h('p', { class: 'nota' }, 'Dica: com a IA vinculada, a leitura de foto da geladeira entra numa próxima versão. As sugestões acima já funcionam sem foto.'));
  }
}

function marcaMaisComprada(nome) {
  const k = C.normalizar(nome), cont = {};
  visiveis('itens').forEach((i) => { if (C.normalizar(i.produto) === k && i.marca) cont[i.marca] = (cont[i.marca] || 0) + 1; });
  return Object.keys(cont).sort((a, b) => cont[b] - cont[a])[0] || '';
}

function onde(raiz) {
  if (!pode('precos_ver')) { raiz.appendChild(vazio('Seu acesso não inclui o histórico de preços.')); return; }
  const lista = visiveis('compras').filter((c) => !c.marcado);
  if (!lista.length) { raiz.appendChild(vazio('Monte a lista primeiro: a comparação usa os itens dela e os preços que vocês já pagaram.')); return; }
  const r = ondeComprar(lista);
  if (r.melhorGeral) {
    raiz.appendChild(h('section', { class: 'cartao destaque' }, h('div', { class: 'rotulo-peq' }, 'Melhor para a lista toda'), h('div', { class: 'valor-medio' }, r.melhorGeral.loja),
      h('div', null, v(r.melhorGeral.total), ' · tem preço de ' + r.melhorGeral.cobertos + ' de ' + r.melhorGeral.de + ' itens')));
  }
  const e = r.estrategia;
  if (e) {
    const pct = (x) => (e.uma.total ? ' (' + (x / e.uma.total * 100).toFixed(1).replace('.', ',') + '%)' : '');
    const detalhe = (cam) => cam.lojas.map((l) => h('div', { class: 'estrategia-loja' },
      h('div', { class: 'linha-valor' }, h('strong', null, l.loja), v(l.total)),
      h('div', { class: 'texto-suave pequeno' }, l.itens.map((i) => i.nome).join(', '))));
    raiz.appendChild(cartao('Estratégia de compra', h('p', { class: 'texto-suave pequeno' }, 'Comparando os mesmos ' + e.itens + ' de ' + e.de + ' itens (os que têm preço em ' + e.uma.lojas[0].loja + ').'),
      h('div', { class: 'linha-valor' }, h('span', null, 'Tudo em ' + e.uma.lojas[0].loja), v(e.uma.total)),
      e.par ? h('div', { class: 'linha-valor melhor' }, h('span', null, 'Dividir em 2 lojas (' + e.par.lojas.map((l) => l.loja).join(' + ') + ')'), h('span', null, v(e.par.total), h('span', { class: 'texto-suave pequeno' }, ' −' + moeda(e.par.economia) + pct(e.par.economia)))) : null,
      e.cadaItem ? h('div', { class: 'linha-valor' }, h('span', null, 'Cada item no mais barato (' + e.cadaItem.lojas.length + ' lojas)'), h('span', null, v(e.cadaItem.total), h('span', { class: 'texto-suave pequeno' }, ' −' + moeda(e.cadaItem.economia) + pct(e.cadaItem.economia)))) : null,
      !e.par && !e.cadaItem ? h('p', { class: 'texto-suave' }, 'Dividir a compra não sai mais barato: compre tudo em ' + e.uma.lojas[0].loja + '.') : null,
      e.par ? h('details', null, h('summary', null, 'O que comprar em cada loja (2 lojas)'), detalhe(e.par)) : null,
      e.cadaItem ? h('details', null, h('summary', null, 'Cada item no mais barato'), detalhe(e.cadaItem)) : null,
      h('p', { class: 'nota' }, 'Último preço pago em cada loja nos últimos 6 meses. Não conta o deslocamento até a segunda loja.')));
  }
  if (!r.pacotes.length) raiz.appendChild(vazio('Ainda não há preços suficientes dos itens desta lista em mais de um lugar.'));
  r.pacotes.forEach((p) => {
    raiz.appendChild(cartao(p.pacote, p.opcoes.map((o, i) => h('div', { class: 'linha-valor' + (i === 0 ? ' melhor' : '') },
      h('span', null, (i === 0 ? '★ ' : '') + o.loja, h('span', { class: 'texto-suave pequeno' }, ' · ' + o.cobertos + '/' + o.de + ' itens')), v(o.total)))));
  });
  raiz.appendChild(h('p', { class: 'nota' }, 'Base: últimos 6 meses do histórico de preços da casa. Pesquisa de preço na internet não é usada.'));
}

let comparacaoProduto = 'anterior'; // 'anterior' | '6' | '12' — o que a pessoa está avaliando no momento

function fmtPct(x) { return x === null || x === undefined ? '—' : (x >= 0 ? '+' : '') + x.toFixed(1).replace('.', ',') + '%'; }

function inflacaoTela(raiz) {
  if (!pode('precos_ver')) { raiz.appendChild(vazio('Seu acesso não inclui o histórico de preços.')); return; }
  const inf = inflacao();
  const sim = simularLista(visiveis('compras').filter((c) => !c.marcado), inf);
  const a12 = inf.acum12, a6 = inf.acum6, ult = inf.ultimoMes;
  raiz.appendChild(h('section', { class: 'cartao destaque' },
    h('div', { class: 'rotulo-peq' }, 'Inflação da sua cesta — acumulado de 12 meses'),
    h('div', { class: 'valor-grande' }, a12 ? fmtPct(a12.variacao) : '—'),
    h('div', { class: 'texto-suave' }, a12 ? 'encadeando mês a mês (' + a12.mesesComDados + ' de 12 meses com produtos repetidos)' : 'Precisa do mesmo produto comprado em meses seguidos.'),
    h('div', { class: 'tres-colunas' },
      h('div', null, h('div', { class: 'rotulo-peq' }, mesCurto(ult.mes) + ' × anterior'), fmtPct(ult.variacao)),
      h('div', null, h('div', { class: 'rotulo-peq' }, '3 meses'), fmtPct(inf.acum3 && inf.acum3.variacao)),
      h('div', null, h('div', { class: 'rotulo-peq' }, '6 meses'), fmtPct(a6 && a6.variacao)))));
  // mês a mês
  const comDados = inf.serie.filter((s) => s.variacao !== null);
  const maxAbs = Math.max(1, ...comDados.map((s) => Math.abs(s.variacao)));
  raiz.appendChild(cartao('Mês a mês (média de todas as lojas)', inf.serie.slice(-12).reverse().map((s) => h('div', { class: 'linha-mes-inflacao' },
    h('span', { class: 'mes' }, mesCurto(s.mes)),
    h('span', { class: 'trilho-inflacao' }, s.variacao === null ? null : h('span', { class: 'barra-inflacao ' + (s.variacao > 0 ? 'sobe' : 'desce'),
      style: { width: Math.max(2, Math.abs(s.variacao) / maxAbs * 50) + '%', [s.variacao > 0 ? 'left' : 'right']: '50%' } })),
    h('span', { class: 'variacao ' + (s.variacao > 0 ? 'sobe' : s.variacao < 0 ? 'desce' : '') }, s.variacao === null ? 'sem base' : fmtPct(s.variacao)),
    h('span', { class: 'texto-suave pequeno' }, s.produtos ? s.produtos + ' prod.' : ''))),
    h('p', { class: 'nota' }, 'Cada mês compara a média do preço pago (todas as lojas juntas) com a média do mês anterior. Produto que não foi comprado no mês anterior usa a última média dos 3 meses antes. O peso de cada produto é o quanto você gasta com ele. ' +
      'Só entram preços por kg, litro ou unidade com embalagem conhecida' + (inf.semTamanho ? ' (' + inf.semTamanho + ' produtos sem tamanho ficaram de fora)' : '') +
      '; variações abaixo de −50% ou acima de +100% num mês são tratadas como embalagem diferente' + (inf.descartados ? ' (' + inf.descartados + ' descartadas)' : '') + '.')));
  if (sim.comparaveis) {
    raiz.appendChild(cartao('Sua lista de hoje em outros tempos',
      h('div', { class: 'linha-valor' }, h('span', null, 'Hoje'), v(sim.hoje)),
      h('div', { class: 'linha-valor' }, h('span', null, 'Com as médias de 6 meses atrás'), v(sim.m6)),
      h('div', { class: 'linha-valor' }, h('span', null, 'Com as médias de 12 meses atrás'), v(sim.m12)),
      h('p', { class: 'nota' }, sim.comparaveis + ' itens da lista têm preço nos três períodos.')));
  }
  // por produto: a pessoa escolhe contra o quê compara
  const campoVar = { anterior: 'varAnterior', 6: 'var6', 12: 'var12' }[comparacaoProduto];
  const seg = h('div', { class: 'seg', role: 'tablist' });
  [['anterior', 'vs. mês anterior'], ['6', '6 meses'], ['12', '12 meses']].forEach(([id, rot]) => {
    seg.appendChild(h('button', { class: 'seg-opcao' + (comparacaoProduto === id ? ' ativa' : ''), type: 'button', role: 'tab', 'aria-selected': comparacaoProduto === id ? 'true' : 'false',
      onclick: () => { comparacaoProduto = id; const t = document.getElementById('conteudo'); limpar(t); render(t); } }, rot));
  });
  const top = inf.linhas.filter((l) => l[campoVar] !== null).sort((a, b) => b[campoVar] - a[campoVar]).slice(0, 20);
  const unidade = (l) => l.unidade === 'R$/item' ? '' : '/' + String(l.unidade).replace('R$/', '');
  raiz.appendChild(cartao('Por produto', seg, top.length ? top.map((l) => h('div', { class: 'linha-valor' },
    h('span', null, l.produto, h('br'), h('span', { class: 'texto-suave pequeno' }, mesCurto(l.mes) + ': ' + moeda(l.agora) + unidade(l) +
      (comparacaoProduto === 'anterior' && l.anterior ? ' · ' + mesCurto(l.anterior.mes) + ': ' + moeda(l.anterior.media) : ''))),
    h('span', { class: 'variacao ' + (l[campoVar] > 0 ? 'sobe' : 'desce') }, (l[campoVar] > 0 ? '+' : '') + Math.round(l[campoVar]) + '%')))
    : h('p', { class: 'texto-suave' }, 'Sem dados suficientes para esta comparação.')));
  void abrirFolha; void avisar;
}

/** Produtos já comprados (aba Itens), com quantas vezes, último preço e loja. */
function produtosDoHistorico() {
  const m = new Map();
  visiveis('itens').forEach((it) => {
    const nome = String(it.produto || '').trim();
    if (nome.length < 2) return;
    const chave = C.normalizar(nome);
    const p = m.get(chave) || { chave, nome, n: 0, data: '', preco: 0, loja: '' };
    p.n += 1;
    if (String(it.data || '') >= p.data) {
      p.data = String(it.data || ''); p.nome = nome; p.loja = it.estabelecimento || '';
      p.preco = Number(it.valorTotal) / (Number(it.quantidade) || 1) || 0;
    }
    m.set(chave, p);
  });
  return [...m.values()];
}

/** Parecidos com o texto: começo do nome > começo de palavra > contém; depois os mais comprados. */
export function parecidos(lista, texto) {
  const t = C.normalizar(texto);
  const palavras = t.split(' ').filter(Boolean);
  return lista.map((p) => {
    const ws = p.chave.split(/[^A-Z0-9]+/).filter(Boolean);
    let nota = 0;
    if (p.chave.indexOf(t) === 0) nota = 3;
    else if (ws.some((w) => w.indexOf(t) === 0)) nota = 2;
    else if (p.chave.indexOf(t) >= 0) nota = 1;
    else if (palavras.length > 1 && palavras.every((w) => ws.some((x) => x.indexOf(w) === 0))) nota = 1;
    return { p, nota };
  }).filter((x) => x.nota > 0).sort((a, b) => b.nota - a.nota || b.p.n - a.p.n || a.p.nome.localeCompare(b.p.nome)).map((x) => x.p);
}
