/* Assistente (RF-34): texto e voz, só despesas, sem sugestões na tela.
 * Sem IA: motor por regras (assistente-motor.js). Com IA vinculada neste aparelho (v1.4): a IA conversa e consulta os dados
 * por ferramentas — quem calcula é o app (RF-62); se a IA falhar, cai no motor por regras (RF-63). */
import { h, adicionar, limpar } from '../util.js';
import { pode } from '../dados.js';
import { interpretar, executar, ferramentasIA } from '../assistente-motor.js';
import { iaPara, responderComFerramentas } from '../ia.js';
import { vazio } from '../ui.js';
import { icone } from '../icones.js';

const conversa = [];
let ultimaConsulta = null;

export function render(raiz) {
  if (!pode('assistente_usar')) { raiz.appendChild(vazio('Seu acesso não inclui o assistente.')); return; }
  const lista = h('div', { class: 'conversa', 'aria-live': 'polite' });
  const desenhar = () => {
    limpar(lista);
    if (!conversa.length) lista.appendChild(h('p', { class: 'texto-suave centro' }, 'Pergunte sobre os gastos da casa. Eu respondo só com o que está registrado.'));
    conversa.forEach((m) => {
      lista.appendChild(h('div', { class: 'balao ' + m.de + (m.recusa ? ' recusa' : '') },
        m.recusa ? h('div', { class: 'etiqueta alerta' }, 'Fora do escopo do app') : null,
        h('div', null, m.texto),
        m.linhas ? h('ul', null, m.linhas.map((l) => h('li', null, l))) : null,
        m.fonte ? h('div', { class: 'texto-suave pequeno' }, m.fonte) : null));
    });
    lista.scrollTop = lista.scrollHeight;
  };
  const campo = h('input', { class: 'entrada', type: 'text', placeholder: 'Pergunte algo…', maxlength: '300', enterkeyhint: 'send', 'aria-label': 'Pergunta' });
  const enviar = async () => {
    const texto = campo.value.trim();
    if (!texto) return;
    campo.value = '';
    conversa.push({ de: 'eu', texto });
    desenhar();
    const historico = conversa.slice(0, -1);
    let avisoIA = '';
    if (iaPara('assistente')) {
      const pensando = { de: 'app', texto: 'Consultando…', fonte: '' };
      conversa.push(pensando);
      desenhar();
      try {
        const r = await responderComFerramentas(texto, historico.filter((m) => !m.recusa || m.de === 'eu'), ferramentasIA());
        conversa.splice(conversa.indexOf(pensando), 1);
        conversa.push({ de: 'app', texto: r.texto, fonte: 'resposta da IA (' + (r.provedor === 'gemini' ? 'Gemini' : 'Claude') + ') · números calculados pelo app (' + r.consultas + ' consulta' + (r.consultas === 1 ? '' : 's') + ')' });
        ultimaConsulta = null;
        desenhar();
        return;
      } catch (e) {
        conversa.splice(conversa.indexOf(pensando), 1);
        avisoIA = 'IA indisponível (' + e.message + ') — ';
      }
    }
    const q = interpretar(texto, ultimaConsulta);
    const r = executar(q);
    if (q.intencao !== 'nao_entendi' && q.intencao !== 'fora_do_escopo') ultimaConsulta = q; // só na memória desta tela; nada é gravado
    const semFonte = r.tipo === 'recusa' || q.intencao === 'nao_entendi';
    conversa.push({ de: 'app', texto: r.texto, linhas: r.linhas, recusa: r.tipo === 'recusa',
      fonte: avisoIA + (semFonte ? '' : 'resposta calculada pelos lançamentos') });
    desenhar();
  };
  campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') enviar(); });
  const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = Reconhecimento ? h('button', { class: 'btn btn-icone', type: 'button', 'aria-label': 'Falar a pergunta', onclick: () => {
    const rec = new Reconhecimento();
    rec.lang = 'pt-BR'; rec.interimResults = false; rec.maxAlternatives = 1;
    mic.classList.add('ouvindo');
    rec.onresult = (ev) => { campo.value = ev.results[0][0].transcript; enviar(); };
    rec.onend = () => mic.classList.remove('ouvindo');
    rec.onerror = () => mic.classList.remove('ouvindo');
    rec.start();
  } }, icone('mic')) : null;
  adicionar(raiz, lista, h('div', { class: 'compositor' }, campo, mic, h('button', { class: 'btn btn-primario btn-icone', type: 'button', 'aria-label': 'Enviar', onclick: enviar }, icone('enviar'))),
    Reconhecimento ? null : h('p', { class: 'nota centro' }, 'Para falar, use o microfone do teclado do celular.'));
  desenhar();
}
