/* Configurações: período offline (RF-49), IA própria (RF-61/64), bloqueio por PIN, sair, apagar dados. */
import { h, dataHoraBR } from '../util.js';
import { estado, definirPreferencia, desconectar, sincronizar, PERIODOS, souMestre } from '../dados.js';
import { CONFIG } from '../config.js';
import { cartao, confirmar, avisar, campo, entrada, seletor, interruptor, botaoAcao } from '../ui.js';
import { MODELOS_IA, testarChave, testarGemini, iaDisponivel, USOS_IA, USOS_PADRAO, usoLigado, resumoUso, saldoEstimado, acumuladoUSD } from '../ia.js';
import { definirPin, removerPin, temPin, temBiometria, biometriaDisponivel, ativarBiometria, removerBiometria, nomeBiometria } from './bloqueio.js';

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

  // Onde usar a IA e quanto já gastou (14/12/2026) — sempre visível, antes das chaves
  {
    const usos = Object.assign({}, USOS_PADRAO, estado.iaUsos || {});
    const r = resumoUso();
    const ROT = { assistente: 'Assistente', notas: 'Notas', documentos: 'Documentos' };
    const usd = (x) => 'US$ ' + (x < 0.01 && x > 0 ? x.toFixed(4) : x.toFixed(2)).replace('.', ',');
    raiz.appendChild(cartao('Onde usar a IA deste aparelho',
      USOS_IA.map((u) => h('div', null,
        interruptor(u.rotulo, usoLigado(u.id), async (x) => {
          usos[u.id] = x;
          await definirPreferencia('iaUsos', Object.assign({}, usos));
          sincronizar();
          avisar(u.rotulo + (x ? ': com IA neste aparelho.' : ': sem IA neste aparelho.'));
        }),
        u.dica ? h('div', { class: 'texto-suave pequeno' }, u.dica) : null)),
      h('p', { class: 'nota' }, 'Padrão: só o Assistente usa a IA externa; notas e documentos ficam para o computador transcrever na rotina, sem custo de API. ' +
        (iaDisponivel() ? 'IA vinculada neste aparelho: ' + (estado.ia && estado.ia.chave ? 'Claude' : 'Gemini') + '.' : 'Nenhuma IA vinculada ainda — cole a chave do Claude ou do Gemini nos cartões abaixo.'))));
    const sd = saldoEstimado();
    const inCredito = entrada({ type: 'text', inputmode: 'decimal', placeholder: 'ex.: 5,00', 'aria-label': 'Créditos comprados em dólar' });
    raiz.appendChild(cartao('Gasto da IA neste aparelho',
      sd ? h('div', { class: 'linha-valor' }, h('strong', null, 'Saldo estimado dos créditos'), h('strong', null, usd(Math.max(0, sd.saldo)) + ' de ' + usd(sd.comprado))) : null,
      sd ? h('div', { class: 'texto-suave pequeno' }, 'gasto estimado desde ' + String(sd.desde || '').slice(8, 10) + '/' + String(sd.desde || '').slice(5, 7) + ': ' + usd(sd.gasto) +
        (sd.saldo < 0.5 ? ' · está acabando — confira no Console' : '')) : null,
      h('div', { class: 'linha-valor' }, h('strong', null, 'Este mês (' + r.mes.slice(5) + '/' + r.mes.slice(0, 4) + ')'), h('strong', null, usd(r.usd))),
      r.porUso.length ? h('ul', { class: 'lista-simples' }, r.porUso.map((x) => h('li', null,
        ROT[x.uso] + ' · ' + (x.provedor === 'gemini' ? 'Gemini' : 'Claude') + ': ' + x.n + (x.uso === 'assistente' ? ' pergunta' : ' leitura') + (x.n === 1 ? '' : 's') +
        ' · ' + (x.provedor === 'gemini' ? 'grátis' : usd(x.usd)) + ' (' + Math.round((x.entrada + x.saida) / 1000) + ' mil tokens)'))) : h('p', { class: 'texto-suave' }, 'Nenhum uso ainda este mês.'),
      r.anterior ? h('div', { class: 'texto-suave pequeno' }, 'Mês anterior (' + r.anterior.mes.slice(5) + '/' + r.anterior.mes.slice(0, 4) + '): ' + usd(r.anterior.usd) + ' em ' + r.anterior.n + ' usos.') : null,
      campo(sd ? 'Comprei mais créditos? Informe o novo saldo total (US$)' : 'Créditos comprados no Claude (US$), para calcular o saldo', inCredito),
      botaoAcao(sd ? 'Atualizar saldo' : 'Guardar créditos', async () => {
        const n = window.Comum.parseValor(inCredito.value);
        if (!(n > 0) || n > 10000) throw new Error('Informe o valor em dólar (ex.: 5,00).');
        await definirPreferencia('iaCredito', { usd: n, base: acumuladoUSD(), desde: new Date().toISOString().slice(0, 10) });
        avisar('Saldo guardado: ' + usd(n) + '. O app desconta o gasto estimado a partir de agora.');
      }, 'btn-secundario'),
      h('p', { class: 'nota' }, 'Estimativa feita pelo app com os tokens de cada chamada e a tabela de preços do Claude (só deste aparelho). ' +
        'O valor oficial e o saldo de créditos ficam em platform.claude.com → Settings → Billing. Gemini no plano gratuito não cobra.')));
  }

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

  // Gemini gratuito (13/12/2026): usado quando não há Claude neste aparelho (ou se o Claude falhar)
  const gm = estado.iaGemini || {};
  const inGemini = entrada({ type: 'password', autocomplete: 'off', placeholder: gm.chave ? '•••• chave salva (' + gm.chave.slice(-4) + ')' : 'AIza…', 'aria-label': 'Chave do Gemini' });
  raiz.appendChild(cartao('IA gratuita: Gemini (Google)',
    h('p', { class: 'texto-suave' }, 'Sem o Claude vinculado (ou se ele falhar), o app usa o Gemini para ler notas, ler documentos e responder no Assistente. ' +
      'A chave é gratuita, sem cartão: entre em aistudio.google.com com sua conta Google → "Get API key" → "Create API key" e cole aqui.'),
    h('p', { class: 'nota' }, 'Atenção: no plano gratuito o Google pode usar o que você envia (fotos de notas, perguntas e os resultados das consultas) para melhorar os produtos dele, ' +
      'e pessoas podem revisar. Há limite diário de uso; passando dele, espere o dia seguinte. A chave fica só neste aparelho.'),
    h('div', { class: 'texto-suave pequeno' }, 'Neste aparelho: ' + (gm.chave ? 'Gemini vinculado' + (gm.modelo ? ' (' + gm.modelo + ')' : '') : 'sem Gemini') +
      (ia.chave ? ' · o Claude tem prioridade' : '')),
    campo('Chave do Gemini', inGemini),
    h('div', { class: 'linha-botoes' },
      botaoAcao('Salvar e testar', async () => {
        const chave = inGemini.value.trim() || gm.chave;
        if (!chave || !/^[A-Za-z0-9_\-.]{20,200}$/.test(chave)) throw new Error('Cole a chave do Gemini (começa com AIza…).');
        const modeloG = await testarGemini(chave);
        await definirPreferencia('iaGemini', { chave, modelo: modeloG });
        sincronizar();
        avisar('Gemini vinculado (' + modeloG + ').');
      }),
      gm.chave ? botaoAcao('Desvincular', async () => { await definirPreferencia('iaGemini', null); sincronizar(); avisar('Gemini desvinculado.'); }, 'btn-secundario') : null)));

  // Face ID / digital (melhoria de 14/12/2026): só aparece se o aparelho oferece biometria para apps da web
  const caixaBio = h('div', { class: 'caixa-bio' });
  const desenharBio = () => {
    while (caixaBio.firstChild) caixaBio.removeChild(caixaBio.firstChild);
    if (temBiometria()) {
      caixaBio.appendChild(botaoAcao('Desligar o bloqueio com ' + nomeBiometria(), async () => { await removerBiometria(); avisar(nomeBiometria() + ' desligado.'); desenharBio(); }, 'btn-secundario'));
      return;
    }
    biometriaDisponivel().then((tem) => {
      if (!tem || temBiometria()) { if (!tem) caixaBio.appendChild(h('p', { class: 'texto-suave pequeno' }, 'Bloqueio com ' + nomeBiometria() + ': este navegador não oferece. No iPhone, use o app instalado pelo Safari (iOS 16 ou mais novo).')); return; }
      caixaBio.appendChild(botaoAcao('Bloquear o app com ' + nomeBiometria(), async () => { await ativarBiometria(); avisar('Bloqueio com ' + nomeBiometria() + ' ativado.'); desenharBio(); }, 'btn-secundario'));
    });
  };
  desenharBio();
  raiz.appendChild(cartao('Privacidade',
    interruptor('Abrir o app com os valores ocultos (olhinho)', !!estado.ocultarAoAbrir, (x) => definirPreferencia('ocultarAoAbrir', x)),
    temPin() ? botaoAcao('Remover bloqueio por PIN', async () => { await removerPin(); avisar('Bloqueio removido.'); location.reload(); }, 'btn-secundario')
      : botaoAcao('Bloquear o app com PIN', async () => { await definirPin(); }, 'btn-secundario'),
    caixaBio,
    h('p', { class: 'nota' }, 'O bloqueio (PIN ou ' + nomeBiometria() + ') impede que alguém abra o app no seu celular desbloqueado e pede de novo quando você volta depois de 5 minutos fora do app. Para perda do aparelho, o mestre pode desconectá-lo em Pessoas.')));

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
