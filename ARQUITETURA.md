# Controle de Gastos — Arquitetura (v1.1)

## 1. Visão geral

```
 Celular (PWA)                         Conta Google do MESTRE
 ┌──────────────────────┐   HTTPS     ┌────────────────────────────────────────────┐
 │ app (web/)           │  POST JSON  │ Porteiro (Apps Script, "App da Web",       │
 │  · IndexedDB (offline)│ ──────────▶ │   executa como o mestre, acesso anônimo)   │
 │  · fila de envio      │ ◀────────── │  · confere sessão + permissão a cada pedido│
 │  · service worker     │             │  · lê/grava a planilha, filtra o que volta │
 └──────────────────────┘             │ Google Planilha (banco de dados)            │
        │ (opcional, chave própria)    │ Pasta no Drive (documentos, backups)        │
        ▼                              └────────────────────────────────────────────┘
 api.anthropic.com (IA vinculada)
```

- **Não há servidor do desenvolvedor.** O site (pasta `web/`) é estático e não guarda dados de ninguém.
- **Cada casa tem o próprio porteiro** dentro da conta Google do mestre. O app só fala com ele (e, se a pessoa quiser, com a IA dela).
- **Uma lógica só para todos**: o mestre também passa pelo porteiro (com acesso total).

## 2. Pastas do repositório

| Pasta | Conteúdo |
| --- | --- |
| `comum/comum.js` | Regras compartilhadas (porteiro e app): permissões, taxonomia padrão, validação, normalização de nomes, classificação essencial/não essencial, chave NFC-e, marca/unidade, **previsão**, bloqueio de escopo. |
| `porteiro/src/*.js` | Código do porteiro. `porteiro/Porteiro.gs` é o arquivo único gerado para colar no Apps Script. `porteiro/appsscript.json` = manifesto. |
| `web/` | O app (PWA). Publicado como site estático. `web/js/comum.js` é gerado. |
| `ferramentas/` | `montar.py` (gera Porteiro.gs, web/js/comum.js e a versão do cache), `gerar_banco_inicial.py` (Excel inicial a partir da planilha antiga, lendo o esquema do próprio porteiro), `pc.py` (o computador com Claude Code como aparelho: transcreve notas pendentes e extrai melhorias — só biblioteca padrão), `servidor_teste.py`, `icones.py`. |
| `tests/` | Testes automáticos e emulador do Google (rodam no navegador). |

## 3. Banco de dados (Google Planilha)

Abas criadas pelo menu **Controle de gastos → 1. Configurar a conta** (repetir é seguro):

| Aba | Colunas principais (lidas pelo nome do cabeçalho) |
| --- | --- |
| Lançamentos | Data, Descrição, Grupo, Categoria, Subcategoria, Forma de Pagamento, Origem, Valor (R$), Observações, Estabelecimento, ID, Lançado por/em, Alterado por/em, Versão, Documento, Conferir, Seq, Assinatura |
| Itens | histórico de preços: Data, Produto, Descrição, Categoria, Estabelecimento, Quantidade, Valores, Lançamento, Marca, Unidade/Volume, Valor por unidade padrão, Unidade padrão, Grupo + controle |
| Entrada de Despesas | digitação simples no PC (Data, Descrição, Valor, Categoria, Subcategoria, Tipo, Forma, Estabelecimento, Observações, Situação). Sem controle de versão: a cada sincronização o porteiro valida cada linha, grava as válidas em Lançamentos (Origem = Planilha) e apaga a linha; nas inválidas escreve só a coluna Situação |
| Holerites | renda completa: Data do crédito, Competência, Tipo, Proventos, Descontos, IRRF, INSS, Líquido, Detalhe, Observações + controle. Sincronizada só para `holerites_ver`; gravação só com `holerites_editar`. Colunas extras do mestre à direita são preservadas |
| Melhorias | ideias do app: Melhoria, Onde no app, Status (nova/em análise/feita/descartada), Resposta, Sugerido por/em, Alterado por/em + controle. Convidado vê as próprias; mestre vê todas |
| Estabelecimentos / Regras_Produto | o que o app aprendeu (lojas → categoria; produto → essencial/não essencial). Populadas em 12/12/2026 com as regras confirmadas pelo Adrian no `Regras_e_Instrucoes.md` e as lojas de classificação constante no histórico; a tela fica fora do menu (rota `#/aprendizado` continua) |
| Metas | uma linha por categoria/subcategoria **e mês de início** (`Vale desde`, AAAA-MM; vazio = sempre). Vale a de maior "desde" ≤ mês; ajustar a meta grava uma linha nova a partir do mês aberto e os meses anteriores mantêm o valor antigo |
| Documentos | inclui `Mês de referência` (extrato = período, fatura = vencimento, holerite = competência); com ele o arquivo é salvo no Drive como `AA,MM` (+ complemento, ex. `26,03 - plr.pdf`), o mesmo padrão das pastas do PC |
| Compras, Previsão_Ajustes | auto-explicativas |
| Taxonomia | Categoria, Subcategoria, Mostrar no app, Fora dos totais, Ordem — editável pelo mestre |
| Pessoas | e-mail, nome, papel, status, IA vinculada (calculada: algum aparelho ativo com IA), uma coluna sim/não por permissão, categorias restritas |
| Registro | histórico de gravações, exclusões (com o conteúdo excluído), recusas e mudanças de permissão |
| _Sessões, _Convites, _Config | ocultas; só **hash** de sessões/convites; _Sessões guarda "IA vinculada" **por aparelho** |

**Atualização de esquema**: `ESQUEMA_VERSAO` (hoje 3). Se o porteiro novo encontra a planilha numa versão anterior, ele mesmo cria
as abas e colunas que faltam no primeiro pedido (nunca apaga nada) e registra em *Registro* — não é preciso rodar "Configurar" de novo.

**Colunas de controle**: `ID` (único), `Versão` (sobe a cada alteração), `Seq` (contador global para sincronização incremental),
`Assinatura` (hash das colunas de conteúdo). A cada sincronização o porteiro **concilia edições manuais**: linha sem ID ganha ID;
linha cujo conteúdo mudou (assinatura diferente) ganha versão nova, `Alterado por = planilha` e novo Seq; ID duplicado é refeito;
linha apagada some dos aparelhos (o app recebe a lista de IDs visíveis).

## 4. Porteiro — API

Pedido: `POST` com corpo texto `{"v":1, "acao": "...", "sessao": "<64 hex>", "dados": {...}}`.
Resposta: `{"ok":true,"dados":...}` ou `{"ok":false,"erro":{"codigo","mensagem"}}` (nunca vaza detalhe técnico).

| Ação | Quem | Faz |
| --- | --- | --- |
| `ping` | qualquer um | versão |
| `resgatar_convite` | qualquer um com código | troca o código (uso único, 7 dias) por uma sessão (90 dias, renovada no uso) |
| `sincronizar` | sessão | aplica operações da fila (com permissão e controle de versão) e devolve o que mudou + totais + previsão |
| `documento_enviar` / `documento_obter` / `documento_status` | permissão por tipo | arquivo no Drive (conteúdo conferido pela assinatura binária) |
| `documento_apagar` | mestre | manda para a lixeira do Drive |
| `transcricao_concluir` | quem tem IA e vê notas | cria os lançamentos da nota (de outra pessoa ou do próprio celular) no nome de quem fotografou |
| `pessoas_listar`, `pessoa_convidar`, `pessoa_atualizar`, `pessoa_remover` | mestre | gestão de pessoas e permissões |
| `sessao_revogar` | mestre (qualquer) / pessoa (as próprias) | desconecta aparelho |
| `sair` | sessão | encerra a sessão deste aparelho |

**Operação da fila** (`sincronizar.ops[]`): `{op_id, tabela, acao: criar|alterar|excluir, id, versao, dados}`.
Resultado por operação: `ok` · `conflito` (devolve a versão atual) · `recusado` (motivo) · `erro` (tenta de novo).
Reenviar a mesma operação nunca duplica (o ID do registro é gerado no aparelho).

**Resposta de `sincronizar`**: tabelas (`alterados` desde o cursor + `ids` visíveis), `agregados` (somas por mês × categoria|subcategoria
× essencial/não essencial e por origem, 25 meses, **já sem** restritas, impostos, investimentos e reembolsáveis), `padroes`
(previsão), taxonomia visível, permissões, pessoa e casa. Mudou permissão/período → `reset` (o app apaga e recarrega).

## 5. App (PWA)

- Sem framework e sem etapa de build: módulos ES em `web/js/`. Telas em `web/js/telas/`.
- `dados.js`: estado, IndexedDB, fila de envio (otimista; junta alterações do mesmo registro), sincronização, conflitos e recusas (viram "avisos").
- `calc.js`: totais do mês (agregados da nuvem + mudanças locais ainda não enviadas), previsão, metas, compras, onde comprar, inflação.
  Inflação: preço comparável por item (R$/kg, R$/L, R$/un pela embalagem; senão R$/item, que fica fora do índice) → **média mensal
  de todas as lojas** por produto → (a) comparação com a média do mês anterior na hora de lançar; (b) série mês a mês ponderada pelo
  gasto, com "carrega o preço" de até 3 meses e corte de variações fora de 0,5×…2× (embalagem diferente), encadeada em 3/6/12 meses.
- `assistente-motor.js`: perguntas por regras (período — hoje, ontem, esta semana, últimos N dias, mês —, categoria, loja, forma de pagamento, comparação com o mês anterior); lembra a pergunta anterior só na memória da tela ("e em novembro?"), nada é gravado; recusa renda/saldo/investimentos.
  **v1.4 (12/12/2026)** — o motor sem IA também entende **produtos das notas** (aba Itens, ligados ao lançamento): grupos (limpeza, higiene,
  hortifrúti, carnes, laticínios, bebidas, doces) ou nome de produto já comprado; intenções "tem/existe", preço por loja (última compra, por
  unidade padrão), última compra, total e lista; e nos lançamentos: agrupar por categoria/loja ("em que/onde gastei mais"), média mensal,
  contagem, última vez. Palavra que ele não entende vira busca nos lançamentos/itens; se não achar, ele diz que não achou (em vez de
  responder um total que não foi perguntado). **Com IA no aparelho** (`ia.js → responderComFerramentas`, Claude Haiku 5.5, ~1 centavo
  de real por pergunta): a IA conversa e chama 4 ferramentas locais (`consultar_lancamentos`, `consultar_itens`, `resumo_do_mes`,
  `listar_nomes` — `ferramentasIA()` no motor) com os mesmos filtros de permissão; a planilha não vai inteira, só o resultado de cada
  consulta; a soma é do app (RF-62); falhou → volta ao motor por regras (RF-63).
  **v1.5 (13/12/2026) — Gemini gratuito**: `ia.js` tem dois provedores. `comProvedor()` usa o Claude se houver chave; sem Claude, ou se
  ele falhar com chave/limite/pedido/servidor, usa o Gemini (`generativelanguage.googleapis.com/v1beta`, chave no cabeçalho
  `x-goog-api-key`, liberado na CSP). Modelo: `escolherModeloGemini()` lê `GET models` e pega o `gemini-N-flash` estável mais novo
  (senão flash-lite). Ferramentas do assistente em `functionDeclarations` (esquema sem `additionalProperties`; a volta do modelo é
  devolvida intacta por causa do `thoughtSignature`; `functionResponse` com o mesmo `id`). Leitura em JSON: tenta `responseJsonSchema`,
  depois `responseSchema`, depois só `responseMimeType` com o esquema no texto.
  **v1.6 (14/12/2026)**: `iaPara(uso)` ('assistente' | 'notas' | 'documentos', preferência `iaUsos` do aparelho) decide onde a IA
  entra; com 'notas' desligado o aparelho não se anuncia como "IA vinculada" e a foto fica para o computador. `registrarUso()` guarda
  por mês (preferência `iaUso`) chamadas, tokens e custo estimado (tabela `PRECOS` em `ia.js`; Gemini gratuito = 0).
- `leitura/`: QR (BarcodeDetector ou jsQR), OCR e compressão de foto. **OCR desde 12/12/2026 = PaddleOCR** (ppu-paddle-ocr 6.11.0
  + onnxruntime-web 1.26.0 só WASM, 1 thread + modelos PP-OCRv6 tiny), servido do próprio site em `web/vendor/ocr/` (~20 MB, baixado
  uma vez e guardado no cache `cglib-…`; funciona offline depois). `python ferramentas/vendor_ocr.py` baixa/atualiza com manifesto sha256;
  `--checar` confere. A leitura do cupom usa as **posições** das caixas (código + descrição + qtd/unidade à esquerda, valores na coluna
  da direita, "desconto item" abate do item anterior) e o total pelo valor mais próximo de "VALOR A PAGAR"; item sem valor legível
  não é lançado e vai para "conferir". A foto da nota também procura o QR code sozinha (chave, link SEFAZ, duplicata).
- `ia.js`: IA opcional com a chave da própria pessoa (Claude). Chamada HTTP direta com os mesmos cabeçalhos do SDK oficial
  (`anthropic-version: 2026-10-21`, `anthropic-dangerous-direct-browser-access: true`); saída estruturada por JSON Schema
  (`output_config.format`), `fallbacks: "default"` para recusas de segurança. O SDK não é carregado porque, sem etapa de build,
  só existiria como pacote gerado na hora pela CDN, que não aceita verificação de integridade.
- `sw.js`: guarda o app para abrir offline; nunca guarda conversa com o porteiro ou com a IA.
  **v1.7 (14/12/2026)**: "costuma acabar" só para compra de rotina (`sugestoesComprasDe` em calc.js: Alimentação sem Restaurante,
  Limpeza e manutenção, Higiene pessoal, Farmácia só uso contínuo; 3+ compras espalhadas por 45+ dias, intervalo ≤ 60 dias,
  some se parou de comprar; ✕ "não sugerir" na preferência `comprasIgnorar` do aparelho). Previsão tocável: barra com
  `aoTocar` e `botaoPrevisao` (partes.js) abrem a folha "Ainda deve entrar" com "Não vem este mês" e "Voltar para a previsão"
  (`previsoesTiradas`); Metas passou a mostrar a previsão. Bloqueio por Face ID/digital (WebAuthn, autenticador da
  plataforma com UV; meta `biometria` guarda só o id da credencial) além do PIN, e retrava após 5 min em segundo plano.
  Foto da nota com "Comentário" → fim das observações do documento (`Comentário: …`); `pc.py pendentes` exporta `comentario`;
  partes de nota longa só se agrupam pelo prefixo `nota N…`.

**Fluxo de leitura de nota**: QR (chave, CNPJ, link oficial) → IA da própria pessoa → *ou* foto enviada para quem tem IA
transcrever (inclusive o próprio computador da pessoa) → *ou* OCR no aparelho → digitação. Itens: grupo automático, último preço,
divisão por grupo somando o total pago.

**"IA vinculada" por aparelho**: cada `sincronizar` manda `ia: true|false` (tem chave neste aparelho?). O porteiro grava na linha da
sessão e recalcula a pessoa (`Pessoas.IA vinculada` = algum aparelho ativo com IA); também recalcula em `sair`/`sessao_revogar`.
A resposta traz `pessoa.ia` e `pessoa.iaNesteAparelho`; `casa.comIa` lista quem tem IA (destinatários das fotos e do e-mail).

**Computador com Claude Code (`ferramentas/pc.py`)**: um aparelho como os outros (sessão própria, revogável em Pessoas), que sempre
sincroniza com `ia: true`. `lancar` grava notas que chegaram sem foto no app (ex.: transcritas na conversa do claude.ai) como lançamentos + itens, com a mesma
conferência; `pendentes` baixa as fotos "aguardando transcrição" (`documento_obter`, partes agrupadas pela observação
"nota N · parte i/n") e grava `pendentes.json` com taxonomia, lojas e regras aprendidas; o Claude Code escreve um JSON por nota e
`concluir` gera os IDs (prefixo + 20 hex), confere categoria/forma/grupo e duplicata (mesma data e valor) e chama
`transcricao_concluir`. A sessão fica em `%USERPROFILE%\.controle-gastos\pc.json` (fora do git e de pastas sincronizadas). Custo zero
de API: quem lê as fotos é o Claude Code, dentro da assinatura.

## 6. Previsão (comum.js → `calcularPadroes` / `calcularPendentes`)

- Usa os últimos 12 meses fechados (precisa de ≥ 3). Parcelas ("parcela n/N") só pela série de parcelas.
- **Fixa**: presente em ≥ 75% dos meses, 1 lançamento/mês, desvio típico ≤ 35% → valor = mediana dos 3 últimos, no dia habitual.
  Se costuma vir pela fatura do cartão, não é marcada como "não veio".
- **Variável**: presente em ≥ 75% dos meses → pendente = média de 6 meses − já gasto.
- **Anual**: apareceu no mesmo mês do ano passado e não nos outros meses.

## 7. Segurança

**Modelo de ameaça**: quem descobre o endereço do porteiro, convidado tentando ver/alterar o que não pode, aparelho perdido,
texto malicioso digitado (XSS, fórmula), arquivo disfarçado, site/biblioteca de terceiros comprometidos.

| Proteção | Onde |
| --- | --- |
| Toda ação, exceto `ping` e `resgatar_convite`, exige sessão válida; sessão e convite são segredos aleatórios (244/122 bits) guardados **só como hash SHA-256** | porteiro `04_acesso.js` |
| Convite: uso único, 7 dias, um e-mail; novo convite invalida o anterior; 30 tentativas erradas em 10 min bloqueiam novos resgates (quem já tem sessão continua) | porteiro |
| Pessoa removida: sessões revogadas, convites cancelados; o app apaga os dados locais | porteiro + `dados.js` |
| Permissão conferida em **cada** operação, no porteiro; resposta filtrada (restritas fora de lista, totais, previsão, itens, aprendizado e taxonomia; impostos/investimentos nunca saem da planilha) | `05_sincronizar.js` |
| Texto começando com `= + - @` é gravado como texto literal (sem injeção de fórmula); colunas de texto com formato "@" (sem conversão automática) | `03_planilha.js` |
| Validação de tudo que chega (tipos, tamanhos, categorias existentes, datas, valores, IDs) | `comum.js` + porteiro |
| Arquivos: só JPEG/PNG/WEBP/HEIC/PDF, até 10 MB, conteúdo conferido pela assinatura binária, nome higienizado, nunca compartilhado | `06_documentos.js` |
| Concorrência: toda gravação sob cadeado do script; sequência reservada em blocos | porteiro |
| App: nenhum `innerHTML`/`eval` (texto sempre como texto — teste automático), links `javascript:` bloqueados | `util.js` |
| Política de segurança de conteúdo (CSP) restrita: só o próprio site, o porteiro do Google, a API da IA e a CDN fixa | `web/index.html`, `web/_headers` |
| Bibliotecas de terceiros com versão fixa e **SRI** (o navegador recusa se o arquivo mudar) | `leitura/bibliotecas.js` |
| Publicação no GitHub Pages (sem cabeçalhos próprios): CSP no `index.html`; o app se recusa a abrir dentro de moldura de outro site (`RECUSAR_MOLDURA`); `github.io` já força HTTPS. Se for para o Cloudflare Pages, `web/_headers` acrescenta `frame-ancestors 'none'`, `nosniff`, HSTS e Permissions-Policy | `web/index.html`, `main.js`, `.github/workflows/pages.yml` |
| Chave da IA só no aparelho de quem vinculou; vai só para `api.anthropic.com` | `ia.js` |
| Computador (pc.py): só aceita porteiro em `script.google.com`; sessão em arquivo do perfil do usuário, nunca no repositório | `ferramentas/pc.py` |
| Bloqueio opcional por PIN (PBKDF2 210 mil iterações, sal aleatório, espera após 5 erros) | `telas/bloqueio.js` |
| O site não usa cookies nem guarda nada no servidor; o código que roda no celular não tem segredo | — |

**Limites conhecidos (aceitos)**: o endereço do porteiro é público para quem tem um código (não dá acesso sem sessão);
a CDN entrega o núcleo do OCR e o idioma sem SRI (versões fixas e imutáveis no npm); os dados ficam no celular até a próxima
conexão depois de uma remoção (use o PIN); o Google mostra o aviso "app não verificado" ao autorizar o porteiro (é o seu próprio script).

## 7b. Rotinas automáticas

- **Porteiro (gatilho diário do Apps Script)**: `varrerPastasDocumentos` (arquivos colocados **direto nas pastas do Drive**
  entram em Documentos: tira o "Cópia de " do nome, completa ".pdf", mês pelo nome "AA,MM"; extrato/holerite antes do mês anterior
  e fatura com vencimento antes do mês atual entram como "lido", o resto "aguardando leitura" — também roda quando o PC pede,
  ação `documentos_varrer`, só mestre), backup e poda do Registro. O aviso de extrato/holerite faltando (a partir do dia 11) é **só no app do mestre** (faixa no Início, `calc.documentosFaltando`), sem e-mail *(12/12/2026)*.
- **PC (tarefa agendada "transcrever-notas-do-app", 20h)**: `pc.py pendentes` baixa notas "aguardando transcrição" e
  extratos/faturas/holerites "aguardando leitura" (inclusive prints da prévia). Notas → `pc.py concluir`; documentos → conferir com
  `pc.py lancamentos --de --ate`, lançar só o que falta com `pc.py lancar` (campo `documento` liga ao arquivo) e `pc.py marcar-lido`. Gasto escrito (nota `.txt`, campo `texto` no manifesto) → `pc.py concluir` ou, se já existe, `pc.py reclassificar <id>`. Pix para pessoa física nunca é classificado pelo nome: sem motivo informado, vai para Diversos "conferir" e vira pergunta.

## 8. Testes

`python ferramentas/servidor_teste.py` e abrir:

- `http://127.0.0.1:8790/tests/unit.html` — **86 testes**: regras comuns, porteiro no emulador (configuração, atualização
  automática de esquema, convites, sessões, permissões e categorias restritas, injeção de fórmula, conversão automática, conflitos,
  reenvio, edição manual da planilha, documentos, transcrição e aviso por e-mail, IA por aparelho, melhorias, holerites com
  permissão, aba Entrada de Despesas, importação, desempenho
  com 1.500 lançamentos) e app (XSS, código de convite, OCR, divisão de nota, totais, metas, duplicata, previsão, inflação por
  média de todas as lojas, assistente, service worker).
- `http://127.0.0.1:8790/tests/painel.html` — dois aparelhos lado a lado (mestre e convidada) numa "nuvem" emulada com dados
  fictícios: sem internet, edição na planilha pelo PC, conflitos, permissões, remoção.
- `python tests/pc_test.py` — **8 testes** da ferramenta do computador contra um porteiro falso local (código de convite,
  sessão fora do repositório, IA ligada, download das partes, transcrição com IDs/itens/duplicata, melhorias).
- `python ferramentas/montar.py --checar` — confere se os arquivos gerados estão em dia.

O emulador (`tests/emulador/apps-script.js`) imita o Google Planilhas/Drive, inclusive as armadilhas reais (fórmula, conversão
de texto em número/data, limites de intervalo). **O que só se valida na conta real**: implantação do App da Web, autorização,
envio de e-mail, exportação .xlsx do backup e o gatilho diário — roteiro no README.
