/* Assistente (RF-34): texto e voz, só despesas, sem sugestões na tela; IA opcional só para entender a pergunta. */
import { h, adicionar, limpar, hoje } from '../util.js';
import { pode, estado } from '../dados.js';
import { interpretar, executar } from '../assistente-motor.js';
import { iaDisponivel, interpretarPerguntaComIA } from '../ia.js';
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
    let q = interpretar(texto, ultimaConsulta), fonte = 'resposta calculada pelos lançamentos';
    if (q.intencao === 'nao_entendi' && iaDisponivel()) {
      try {
        const tax = estado.taxonomia.filter((t) => t.mostrar && !t.foraTotais).map((t) => t.categoria + '/' + t.subcategoria).join('; ');
        q = await interpretarPerguntaComIA(texto, { hoje: hoje(), taxonomia: tax });
        fonte = 'pergunta interpretada pela IA · números calculados pelos lançamentos';
      } catch (e) { fonte = 'IA indisponível (' + e.message + ')'; }
    }
    const r = executar(q);
    if (q.intencao !== 'nao_entendi' && q.intencao !== 'fora_do_escopo') ultimaConsulta = q; // só na memória desta tela; nada é gravado
    conversa.push({ de: 'app', texto: r.texto, linhas: r.linhas, recusa: r.tipo === 'recusa', fonte: r.tipo === 'recusa' || q.intencao === 'nao_entendi' ? '' : fonte });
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
