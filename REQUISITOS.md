# Controle de Gastos — Requisitos (v1.1, revisados em 08/12/2026)

> Requisitos para qualquer pessoa ou IA que vá construir, revisar ou evoluir o app.
> **DEVE** = obrigatório · **DEVERIA** = desejável · **NÃO DEVE** = proibido. Cada requisito tem um código para ser citado.
> Coluna **Status v1.0**: ✅ feito e testado · ◐ parcial (ver nota) · ⏳ próxima versão.
> Como foi construído: [ARQUITETURA.md](ARQUITETURA.md). Como instalar: [README.md](README.md).

## 0. Resumo

App de celular (iPhone e Android) para registrar e analisar **somente despesas** de uma casa, compartilhado entre pessoas
convidadas, que guarda tudo na **pasta do Google Drive de quem criou a conta (o mestre)**, funciona **offline**,
**não depende de assinatura de IA** e **aprende** com as respostas das pessoas.

## 1. Glossário

| Termo | Significado |
| --- | --- |
| **Mestre** | Quem cria a conta da casa. É dono da planilha e da pasta no Drive. |
| **Convidado** | Pessoa que o mestre convidou. Só existe por convite do mestre. |
| **Banco de dados** | Google Planilha na pasta do mestre, com todos os registros. |
| **Porteiro** | Script do Google (Apps Script) na conta do mestre, ligado à planilha. É o único caminho do app até os dados. |
| **Lançamento** | Uma despesa: data, descrição, grupo, categoria, subcategoria, forma de pagamento, origem, valor, observações. |
| **Documento de origem** | Nota/recibo (foto), extrato, fatura de cartão, holerite. |
| **Previsto** | O que ainda deve entrar no mês, estimado pelo histórico. |

## 2. Conta, nuvem e armazenamento

| Código | Requisito | Status |
| --- | --- | --- |
| RF-01 | A conta é criada por um **mestre**, na conta Google dele. | ✅ |
| RF-02 | Todos os dados ficam na **pasta do Google Drive do mestre**. Nada em servidor de terceiros nem do desenvolvedor. | ✅ |
| RF-03 | A configuração cria a pasta `Controle de gastos/` com `Documentos/{Notas_Fiscais, Extratos_Bancarios, Faturas_Cartao, Holerites, Outros}`, `Processados/` e `Backups/`, e move a planilha para ela. | ✅ |
| RF-04 | Sem servidor pago: tudo roda na conta Google do mestre (planilha, Drive, Apps Script) ou no celular. | ✅ |
| RF-05 | Se o app deixar de existir, o mestre continua com todos os dados utilizáveis na planilha. | ✅ |

## 3. Usuários e acessos

| Código | Requisito | Status |
| --- | --- | --- |
| RF-06 | Só o mestre convida, pelo e-mail da pessoa. Não existe busca de contas, pedido de entrada nem link público. O convite vale para um e-mail, **uma vez e por 7 dias**. | ✅ |
| RF-07 | O mestre define, por pessoa e a qualquer momento, **ver** e **editar** separadamente em cada área (tabela abaixo). Editar liga ver. | ✅ |
| RF-07a | A edição é limitada **de verdade**: o porteiro confere a permissão em toda gravação; o convidado não tem acesso direto à planilha nem ao Drive. | ✅ |
| RF-07b | A tela **Pessoas** do mestre mostra a matriz pessoa × acesso, incluindo documentos originais. | ✅ |
| RF-07c | O convidado só recebe o que pode ver. Categoria restrita some de tudo: lista, totais, previsão, metas, itens, aprendizado e taxonomia. O que não pode ver não fica no celular dele. | ✅ |
| RF-07d | Mudança de permissão vale na próxima sincronização e apaga do aparelho o que deixou de ser visível. | ✅ |
| RF-07e | Toda mudança de permissão fica registrada (aba Registro). | ✅ |
| RF-08 | O mestre remove a pessoa: o acesso acaba no pedido seguinte e o app dela apaga os dados do aparelho. | ✅ |
| RF-09 | Cada registro guarda quem lançou, quando, e quem alterou por último. | ✅ |
| RF-10 | Convidados nunca recebem compartilhamento da planilha ou da pasta no Drive. | ✅ |

**Matriz de acesso (RF-07)** — padrão de um convidado novo:

| Área | Ver | Editar | Padrão |
| --- | --- | --- | --- |
| Lançamentos próprios | os que ele lançou | lançar, corrigir, excluir os próprios | ver ✓ · editar ✓ |
| Lançamentos dos outros | item a item | corrigir/excluir dos outros | ✗ · ✗ |
| Totais da casa | totais consolidados | — | ✓ |
| Categorias restritas | o mestre marca categorias/subcategorias que a pessoa não vê nem nos totais | — | nenhuma |
| Metas | ver | alterar | ✓ · ✗ |
| Lista de compras | ver | criar, marcar, remover | ✓ · ✓ |
| Histórico de preços | ver | corrigir | ✓ · ✗ |
| Aprendizado (lojas, produtos) | ver | ensinar e corrigir | ✓ · ✓ |
| Documentos, por tipo (notas, extratos, faturas, holerites, outros) | abrir | enviar | notas ✓ · ✓; demais ✗ |
| **Holerites completos (renda)** — aba Holerites: proventos, descontos, IRRF/INSS, líquido *(08/12/2026)* | ver a tela Holerites | registrar/excluir | ✗ · ✗ (só o mestre) |
| Assistente | usar | — | ✓ |
| Pessoas e permissões · apagar documentos | — | — | só o mestre |

## 4. Instalação e entrada

| Código | Requisito | Status |
| --- | --- | --- |
| RF-11 | Roda em iPhone e Android, com as mesmas telas e funções. | ✅ (web app instalável) |
| RF-12 | Instalação **por link e grátis**: abrir o link → "Adicionar à Tela de Início" (iPhone) ou "Instalar app" (Android). Sem loja. | ✅ |
| RF-13 | Fluxo: o mestre convida → a pessoa recebe e-mail com link e **código** → instala → cola o código → entra na conta da casa. Convite do mestre já é a aprovação. *(Decidido em 07/12/2026: código de uso único por e-mail, sem login Google no app — funciona no app instalado do iPhone e não exige projeto no Google Cloud.)* | ✅ |
| RF-14 | Nome exibido: "Controle de gastos" (ícone: "Gastos"). | ✅ |
| RF-15 | Telas respeitam as áreas seguras (ilha/notch, barra de gestos). | ✅ |

## 5. Banco de dados

| Código | Requisito | Status |
| --- | --- | --- |
| RF-16 | Banco = **Google Planilha** do mestre. O que o mestre editar nela vale no app na próxima sincronização. Cópia `.xlsx` automática em `Backups/` para abrir no Excel (a edição oficial é na planilha). | ✅ (a cópia .xlsx precisa ser conferida na conta real) |
| RF-17 | Abas: Lançamentos, Entrada de Despesas, Holerites, Itens (histórico de preços), Estabelecimentos, Regras_Produto, Metas, Compras, Previsão_Ajustes, Documentos, Taxonomia, Pessoas, Registro e abas ocultas de sessões, convites e configuração. Colunas lidas pelo **nome do cabeçalho**: o mestre pode reordenar e acrescentar colunas próprias. | ✅ |
| RF-17a | Aba **Entrada de Despesas**: lugar simples para digitar despesas no PC (data, descrição, valor, categoria, subcategoria, tipo, forma, estabelecimento, observações). A cada sincronização (ou pelo menu "Lançar o que está em Entrada de Despesas") cada linha válida vai para Lançamentos (Origem = Planilha) e sai da aba; a linha com problema fica, com o motivo na coluna "Situação" — o que foi digitado nunca é apagado. *(08/12/2026)* | ✅ |
| RF-17b | Aba **Holerites** (renda completa): uma linha por holerite (data do crédito, competência, tipo, proventos, descontos, IRRF, INSS, líquido, detalhe). Só vai ao aparelho de quem tem "Holerites completos: ver" (padrão: só o mestre); gravar exige "editar". Colunas extras do mestre (ex.: seguro de vida, previdência privada) são preservadas. *(08/12/2026)* | ✅ |
| RF-17c | O banco inicial é gerado a partir da planilha antiga por `ferramentas/gerar_banco_inicial.py` (mesmas regras do importador; IDs atribuídos pelo porteiro na primeira sincronização). | ✅ (validado: 1.220 lançamentos, totais dos 17 meses idênticos) |
| RF-18 | Documento enviado vira lançamentos. | ◐ Notas: sim (foto → IA/OCR/digitação). Extrato/fatura/holerite: com IA vinculada (revisão antes de gravar, com conciliação). Sem IA no celular, ficam "aguardando leitura" e a rotina do PC (21h) confere e lança só o que falta — vale também para prints da prévia do cartão/extrato, vários de uma vez *(12/12/2026)* |
| RF-19 | Só o mestre apaga documento original (vai para a lixeira do Drive). Os lançamentos permanecem. | ✅ |
| RF-20 | Edições feitas na planilha nunca são sobrescritas por dados velhos do celular (controle de versão por linha). | ✅ |
| RF-21 | Backup automático diário e antes de importações (cópia da planilha + .xlsx, guarda os 14 mais recentes). | ✅ |
| RF-22 | Nada é inventado: o que não for lido com certeza fica marcado "conferir". | ✅ |

## 6. Funcionalidades

### 6.1 Escopo: só despesas
| Código | Requisito | Status |
| --- | --- | --- |
| RF-23 | Só saídas nas telas de gastos, totais, previsão e assistente. Saldo, patrimônio, investimentos e reserva não aparecem para ninguém. **Exceção (08/12/2026):** a tela **Holerites** mostra a renda completa só para quem o mestre liberou "Holerites completos" (RF-17b); ela nunca entra nos totais de gastos. | ✅ |
| RF-24 | Extratos: só saídas viram lançamento. | ✅ (na leitura por IA) |
| RF-25 | Holerite: só descontos que são despesa viram lançamento. Impostos ficam fora dos totais. Quem tem "Holerites completos: editar" pode, na mesma revisão, registrar o holerite na aba Holerites (totais somados do que a IA leu; data do crédito para conferir). | ✅ (na leitura por IA) |
| RF-26 | Fatura: conciliação com o que já foi lançado (mesmo valor, data ±4 dias) para não duplicar. | ✅ (na leitura por IA) |
| RF-27 | Parcela entra no mês da fatura. | ✅ |

### 6.2 Telas
| Código | Tela | Status |
| --- | --- | --- |
| RF-28 | **Início**: gasto do mês, previsto até fechar, mês passado (tracejado), meta (linha vermelha), dias que faltam, sobra real, essencial × não essencial, "ainda deve entrar" (Lançar agora / Não vem este mês), "costuma vir e não veio", categorias clicáveis, últimos lançamentos com autor, atalho do assistente. | ✅ |
| RF-29 | **Detalhe da categoria**: subcategorias com realizado, previsto e variação, e lançamentos. | ✅ |
| RF-30 | **Mensal**: seletor de mês, categorias, origem do gasto, gráfico de 13 meses empilhado com escala a cada 5k, meta de cada mês em linha pontilhada ligada e previsto; tocar num pedaço mostra categoria/valor/meta e o segundo toque abre os itens; "ampliar" (paisagem) com comparação ao ano anterior. | ✅ |
| RF-31a | **Escrever o gasto** *(12/12/2026)*: no "+", texto livre (ex.: "pix 113,29 pro Diogo dia 03/11, carona") vai como nota "aguardando transcrição" (arquivo .txt, só tipo nota, sem caracteres de controle, até 2 KB) para o computador (Claude Code, rotina das 20h) ou quem tem IA interpretar; se o gasto já veio do extrato, o lançamento existente é reclassificado (`pc.py reclassificar`) em vez de duplicado. | ✅ |
| RF-31 | **Lançar**: uma foto só — o app acha o QR code na própria foto *(12/12/2026)* — → chave → IA / transcrição por quem tem IA / OCR → digitação; várias fotos por nota; itens com essencial/não essencial automático e troca manual; preço comparado com a **média do mês anterior em todas as lojas** (se não houve compra no mês anterior, o último mês com compra, indicado na tela); nota dividida por grupo/categoria somando o total pago. *(Mudança de 07/12/2026: o app **não** busca os itens no site da SEFAZ — os portais têm verificação anti-robô e o app não a contorna. O QR dá a chave da nota, o CNPJ (reconhece a loja), evita lançar a mesma nota duas vezes e abre a nota oficial com um toque.)* | ✅ |
| RF-32 | **Compras**: lista com marca mais comprada e preço previsto, sugestões "costuma acabar" só de compra rotineira, com ✕ "não sugerir" *(14/12/2026)*, onde comprar por pacote e **estratégia** (tudo numa loja × dividir em 2 lojas × cada item no mais barato, com a economia em R$ e %). | ✅ · Foto da geladeira com IA ⏳ |
| RF-33 | **Inflação** *(método revisto em 08/12/2026)*: o mesmo produto é comprado em lojas diferentes, então o preço de cada mês é a **média de todas as lojas**. Duas leituras, conforme a avaliação: (a) **o que estou vendo agora** — preço atual × média do mês anterior (RF-31); (b) **mês a mês** — variação de cada mês contra o anterior, ponderada pelo gasto com cada produto, encadeada no acumulado de 3, 6 e 12 meses (produto não comprado no mês anterior usa a última média dos 3 meses antes). Por produto, a pessoa escolhe comparar com o mês anterior, 6 ou 12 meses. Só entram preços comparáveis (R$/kg, R$/L, R$/un com embalagem conhecida); variação fora de −50%…+100% num mês é tratada como embalagem diferente e fica fora. Simulação da lista com as médias de 6 e 12 meses atrás. | ✅ |
| RF-34 | **Assistente**: texto e voz, só despesas, sem sugestões na tela, recusa de renda/saldo/investimentos. Sem IA: entende perguntas por regras — inclusive produtos das notas ("tem produto de limpeza em Alimentação?", preço, última compra), agrupamento, média e contagem; o que não entende ele procura nos dados ou diz que não achou *(v1.4, 12/12/2026)*. Com IA no aparelho: a IA (Haiku 5.5) conversa e consulta os dados por ferramentas locais; os números vêm dos dados. | ✅ |
| RF-35 | **Metas**: por categoria, meta do mês = soma, sugestão pela média de 6 meses. O mês novo herda a meta do anterior; ajustar vale daquele mês em diante e os meses passados mantêm o valor *(12/12/2026)*. Barras mostram a previsão; tocar na parte prevista (em Início, Mês, Categoria e Metas) lista o que ainda deve entrar, com "Não vem este mês" e desfazer *(14/12/2026)*. | ✅ |
| RF-35a | **Documentos** *(12/12/2026)*: cada tipo mostra o último mês recebido; ao enviar extrato/fatura/holerite o app pergunta o mês de referência e o arquivo fica no Drive como `AA,MM` (+ complemento). A partir do dia 11, aviso no Início do mestre (sem e-mail) enquanto faltar o extrato ou o holerite do mês anterior. Arquivo salvo **direto na pasta do Drive** também vale: o porteiro registra (rotina diária ou `pc.py pendentes`) e tira o "Cópia de" do nome. | ✅ |
| RF-36 | **Pessoas** (só mestre): convidar, matriz de acessos, categorias restritas, aparelhos conectados, remover. | ✅ |
| RF-37 | **Olhinho**: esconde todos os valores; opção de abrir sempre oculto. | ✅ |
| RF-37a | **Melhorias do app** *(08/12/2026)*: qualquer pessoa anota ideias (texto + tela, opcional) em Mais → Melhorias do app; ficam na aba **Melhorias** da planilha do mestre. Convidado vê só as próprias e corrige/apaga enquanto "nova"; o mestre vê todas, muda o status (nova, em análise, feita, descartada), responde e copia as abertas. No PC, `python ferramentas/pc.py melhorias` extrai a lista para o Claude Code. | ✅ |

### 6.3 Previsão do mês
| Código | Requisito | Status |
| --- | --- | --- |
| RF-38 | Três camadas: contas fixas (1 lançamento/mês em ≥ 75% dos meses, valor estável), variáveis (pela média), anuais (mesmo mês do ano passado). | ✅ |
| RF-39 | Parcelas conhecidas ("parcela 3/12") previstas com certeza. | ✅ |
| RF-40 | Compras únicas não entram; meses fechados não têm previsão. | ✅ |
| RF-41 | Lançado de verdade → a previsão some; "Não vem este mês" tira só do mês atual. Conta que vem pela fatura do cartão não é dada como "não veio". | ✅ |
| RF-42 | Estornos abatem a própria subcategoria; totais nunca negativos na tela. | ✅ |

### 6.4 Taxonomia
| Código | Requisito | Status |
| --- | --- | --- |
| RF-43 | Mesma taxonomia da planilha (aba Taxonomia). Alimentação, Moradia (inclui Telefone/Celular), Saúde (inclui Academia), Carro, Lazer, Diversos (inclui Vestuário), Estudos (aparece quando houver lançamento). | ✅ |
| RF-44 | Impostos e Investimentos ficam só na planilha: fora dos totais e **nunca enviados a nenhum aparelho**. Reembolsável fora dos totais. | ✅ |
| RF-45 | Essencial/não essencial automático (regras padrão + aprendidas), com troca manual. | ✅ |
| RF-46 | Editar taxonomia pelo app. | ◐ pela aba Taxonomia da planilha; tela no app ⏳ |

## 7. Offline e sincronização
| Código | Requisito | Status |
| --- | --- | --- |
| RF-47 | Lançar sem internet (fila no aparelho). | ✅ |
| RF-48 | Envio automático quando a conexão volta; contador de pendentes visível. | ✅ |
| RF-49 | Histórico offline: padrão **13 meses**, escolha de 3, 6, 13, 24, 36 meses ou tudo nas configurações. | ✅ |
| RF-50 | Aviso discreto de desde quando os dados estão desatualizados. | ✅ |
| RF-51 | Conflito (mesmo registro alterado em dois lugares) nunca é sobrescrito: o app mostra as duas versões e a pessoa escolhe. | ✅ |
| RF-52 | Possível duplicata (mesma data, valor e estabelecimento, ou mesma chave de nota) é confirmada antes de gravar. | ✅ |
| RF-53 | Leituras que precisam de internet (IA) avisam quando não há conexão. OCR funciona offline depois do primeiro uso. | ✅ |

## 8. Aprendizado
| Código | Requisito | Status |
| --- | --- | --- |
| RF-54 | Loja desconhecida → o app pergunta a categoria (e já sugere salvar). | ✅ |
| RF-55 | A resposta fica na planilha e vale dali em diante; mesma loja não é perguntada de novo (casamento por nome normalizado e por CNPJ). | ✅ |
| RF-56 | O aprendizado vale para a casa toda. | ✅ |
| RF-57 | Ver e corrigir o que foi aprendido; corrigir uma loja oferece reclassificar os lançamentos antigos. | ✅ |
| RF-58 | Trocou a classificação → "sempre assim?" (lojas e produtos). | ✅ |
| RF-59 | Aprende nomes de maquininha ("MP*SHELLBOX", "FULANO COMERCIO" → loja real). | ✅ |

## 9. Independência de IA
| Código | Requisito | Status |
| --- | --- | --- |
| RF-60 | Tudo funciona sem IA. | ✅ (exceto leitura automática de extrato/fatura/holerite — RF-18) |
| RF-61 | Cada pessoa pode vincular a **própria** conta de IA para melhorar leitura de notas/documentos e perguntas livres. | ✅ Claude (Anthropic, pago por uso) e, desde a v1.5.0 (13/12/2026), **Gemini gratuito** (Google AI Studio): sem Claude no aparelho — ou se o Claude falhar por chave/limite/crédito — o app usa o Gemini (modelo Flash estável mais novo, escolhido pela lista de modelos da chave). Aviso na tela: no plano gratuito o Google pode usar o conteúdo. |
| RF-62 | Com IA, os números continuam vindo dos dados. | ✅ |
| RF-63 | Sem IA ou com falha, o app volta ao modo sem IA. | ✅ |
| RF-64 | A chave fica só no aparelho de quem vinculou e vai direto para a API da IA. | ✅ |
| RF-65 | Sem IA própria mas com alguém da casa com IA: a foto da nota fica salva no Drive do mestre ("aguardando transcrição") para essa pessoa transcrever; quem tem IA recebe **e-mail de aviso** e vê a nota em Mais → Notas para transcrever (com contador); a transcrição usa a chave de quem transcreve e o lançamento sai no nome de quem fotografou. Sem IA na casa: OCR no aparelho. *(Decidido em 07/12/2026; e-mail em 08/12/2026.)* | ✅ |
| RF-66 | **"IA vinculada" é por aparelho** *(08/12/2026)*: a pessoa "tem IA" se algum aparelho ativo dela tem. O celular sem chave não desliga a IA do computador; desconectar o aparelho desliga. Quem tem IA só no computador vê, ao fotografar, **"Deixar para transcrever no seu computador (IA)"**. | ✅ |
| RF-67 | **Transcrição pelo computador, sem custo de API** *(08/12/2026)*: o computador do mestre com Claude Code conecta como um aparelho ("Computador (Claude Code)", código de "Conectar outro aparelho meu") pela ferramenta `ferramentas/pc.py` (`conectar`, `pendentes`, `concluir`, `melhorias`, `marcar-melhoria`). O Claude Code baixa as fotos pendentes, transcreve usando a assinatura do Claude e grava pelo mesmo `transcricao_concluir` (mesmas validações, conferência de duplicata por data + valor). | ✅ |
| RF-68 | A tela de IA explica que a **assinatura do claude.ai não pode ser ligada a outros apps** e que a chave da API é uma conta separada, paga por uso (estimativa por nota: Opus 5.5 ≈ US$ 0,05–0,15; Sonnet 5.5 ≈ metade; Haiku 5.5 < 1 centavo). | ✅ |

## 10. Requisitos não funcionais
| Código | Requisito | Status |
| --- | --- | --- |
| RNF-01 | Privacidade: dados só no Drive do mestre e nos aparelhos autorizados; nada vai a terceiros, exceto a IA vinculada pela própria pessoa. | ✅ |
| RNF-02 | Custo zero além da conta Google do mestre (a IA é opcional, paga por quem vincular). | ✅ |
| RNF-03 | Abre em ≤ 2 s com dados do aparelho, mesmo offline. | ✅ |
| RNF-04 | Nenhuma gravação corrompe a planilha (cadeado, validação, proteção contra fórmula e conversão automática do Planilhas). | ✅ |
| RNF-05 | Todo valor é rastreável até o lançamento e o documento. | ✅ |
| RNF-06 | Português do Brasil, R$, dd/mm/aaaa. | ✅ |
| RNF-07 | Segurança: ver [ARQUITETURA.md → Segurança](ARQUITETURA.md#7-segurança). | ✅ |

## 11. Fora do escopo (v1)
Saldo, patrimônio e investimentos no app (renda só na tela Holerites, com permissão) · rendimentos de poupança/aluguel · Open Finance · pagamentos pelo app · busca automática de itens no site da SEFAZ.

## 12. Próxima versão (pendências conhecidas)
1. Leitura de extrato/fatura/holerite **sem IA** (PDF por texto, layouts mais usados primeiro).
2. Foto da geladeira/armário com IA na lista de compras.
3. Outros provedores de IA (OpenAI, Gemini).
4. Tela de taxonomia no app.
