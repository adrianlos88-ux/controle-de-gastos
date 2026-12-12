/* Configurações: período offline (RF-49), IA própria (RF-61/64), bloqueio por PIN, sair, apagar dados. */
import { h, dataHoraBR } from '../util.js';
import { estado, definirPreferencia, desconectar, sincronizar, PERIODOS, souMestre } from '../dados.js';
import { CONFIG } from '../config.js';
import { cartao, confirmar, avisar, campo, entrada, seletor, interruptor, botaoAcao } from '../ui.js';
import { MODELOS_IA, testarChave } from '../ia.js';
import { definirPin, removerPin, temPin } from './bloqueio.js';

export function render(raiz) {
  const rotPeriodo = (p) => (p === 0 ? 'tudo' : p + ' meses');
  raiz.appendChild(cartao('Dados no aparelho (offline)',
    campo('Período guardado no celular', seletor(PERIODOS.map((p) => ({ valor: String(p), rotulo: rotPeriodo(p) })), String(estado.periodo), async (x) => {
      await definirPreferencia('periodo', Number(x));
      await sincronizar();
      avisar('Período alterado para ' + rotPeriodo(Number(x)) + '.');
    }), 'Padrão: 13 meses. Mais meses = mais dados no celular e sincronização mais lenta.'),
    h('div', { class: 'texto-suave pequeno' }, 'Última sincronização: ' + (estado.ultimaSync ? dataHoraBR(estado.ultimaSync) : 'nunca') +
      ' · aguardando envio: ' + (estado.filaN + estado.arquivosN)),
    botaoAcao('Sincronizar agora', () => sincronizar(), 'btn-secundario')));

  const ia = estado.ia || {};
  const inChave = entrada({ type: 'password', autocomplete: 'off', placeholder: ia.chave ? '•••• chave salva (' + ia.chave.slice(-4) + ')' : 'sk-ant-…', 'aria-label': 'Chave da API' });
  let modelo = ia.modelo || 'claude-opus-5-5';
  const iaOutro = !!(estado.pessoa && estado.pessoa.ia) && !ia.chave;
  raiz.appendChild(cartao('IA (opcional)',
    h('p', { class: 'texto-suave' }, 'O app funciona inteiro sem IA (as fotos são lidas por OCR e você confere). Para ler as notas com mais precisão há dois caminhos:'),
    h('p', null, h('strong', null, '1. Pelo computador, sem custo extra. '),
      'Quem usa o Claude Code no PC (incluído na assinatura do Claude) escolhe "Deixar para transcrever" ao fotografar; a foto fica guardada e o Claude Code transcreve quando você pedir lá. Não precisa colar nada aqui.'),
    h('p', null, h('strong', null, '2. Direto neste aparelho, com chave da API. '),
      'A assinatura do claude.ai (Pro/Max) vale só para os apps da Anthropic (site, app, Claude Code) e não pode ser ligada a outros aplicativos. ' +
      'A API é uma conta separada (console.anthropic.com), com créditos pré-pagos e cobrança por uso. Estimativa por nota: Opus 5.5 ≈ US$ 0,05–0,15; Sonnet 5.5 ≈ metade; Haiku 5.5 menos de 1 centavo.'),
    h('p', null, h('strong', null, 'Assistente com IA. '),
      'Com a chave neste aparelho, o Assistente passa a conversar com IA (Claude Haiku 5.5, rápido e barato — cerca de 1 centavo de real por pergunta): ' +
      'ela entende perguntas livres e consulta os lançamentos e os itens das notas; quem soma os valores é o app. A planilha não é enviada inteira, só o resultado de cada consulta.'),
    h('div', { class: 'texto-suave pequeno' }, 'Neste aparelho: ' + (ia.chave ? 'IA vinculada' : 'sem IA') +
      (iaOutro ? ' · sua IA está vinculada em outro aparelho (ex.: computador)' : '')),
    h('p', { class: 'nota' }, 'A chave fica só neste aparelho e vai direto para a Anthropic; ninguém da casa vê. O custo é cobrado na conta da API de quem colou a chave.'),
    campo('Chave da API do Claude', inChave),
    campo('Modelo', seletor(MODELOS_IA.map((m) => ({ valor: m.id, rotulo: m.rotulo })), modelo, (x) => { modelo = x; })),
    h('div', { class: 'linha-botoes' },
      botaoAcao('Salvar e testar', async () => {
        const chave = inChave.value.trim() || ia.chave;
        if (!chave || !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(chave)) throw new Error('Chave inválida (começa com sk-ant-).');
        const anterior = estado.ia;
        await definirPreferencia('ia', { chave, modelo });
        try { await testarChave(); } catch (e) { await definirPreferencia('ia', anterior || null); throw e; }
        sincronizar();
        avisar('IA vinculada.');
      }),
      ia.chave ? botaoAcao('Desvincular', async () => { await definirPreferencia('ia', null); sincronizar(); avisar('IA desvinculada; o app segue funcionando sem ela.'); }, 'btn-secundario') : null)));

  raiz.appendChild(cartao('Privacidade',
    interruptor('Abrir o app com os valores ocultos (olhinho)', !!estado.ocultarAoAbrir, (x) => definirPreferencia('ocultarAoAbrir', x)),
    temPin() ? botaoAcao('Remover bloqueio por PIN', async () => { await removerPin(); avisar('Bloqueio removido.'); location.reload(); }, 'btn-secundario')
      : botaoAcao('Bloquear o app com PIN', async () => { await definirPin(); }, 'btn-secundario'),
    h('p', { class: 'nota' }, 'O PIN impede que alguém abra o app no seu celular desbloqueado. Para perda do aparelho, o mestre pode desconectá-lo em Pessoas.')));

  raiz.appendChild(cartao('Conta',
    h('div', { class: 'texto-suave' }, (estado.pessoa ? estado.pessoa.email : '') + ' · ' + (souMestre() ? 'mestre' : 'convidado') + ' · ' + ((estado.casa && estado.casa.nome) || '')),
    botaoAcao('Sair deste aparelho', async () => {
      const pend = estado.filaN + estado.arquivosN;
      if (!(await confirmar((pend ? 'Há ' + pend + ' itens ainda não enviados que serão PERDIDOS. ' : '') + 'Sair apaga todos os dados deste aparelho. Para entrar de novo será preciso um novo código do mestre.', { ok: 'Sair e apagar', perigo: true }))) return;
      await desconectar('sair', true);
      location.hash = '';
    }, 'btn-perigo'),
    h('p', { class: 'nota' }, 'Versão do app ' + CONFIG.VERSAO_APP + ' · os dados ficam na planilha do mestre no Google Drive.')));
}
