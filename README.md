# Controle de gastos

App de celular (iPhone e Android) para controlar **as despesas da casa**, compartilhado com quem você convidar.
Tudo fica **na sua conta Google** (uma planilha e uma pasta no seu Drive). Funciona sem internet, não depende de IA
(mas usa a sua, se você quiser) e aprende com o uso.

- Requisitos e o que está pronto: [REQUISITOS.md](REQUISITOS.md)
- Como funciona por dentro e segurança: [ARQUITETURA.md](ARQUITETURA.md)

---

## Como instalar

São três partes: **(A)** publicar o app (uma vez, por quem mantém este projeto), **(B)** o mestre cria a conta da casa no PC,
**(C)** o mestre convida as pessoas pelo app.

### A. Publicar o app (grátis, GitHub Pages)

1. Crie um repositório **público** no GitHub (no plano grátis o Pages só funciona em repositório público; ele guarda só o
   código — nenhum dado da casa, nenhuma senha) e envie este código para a branch `main`.
2. No repositório: **Settings → Pages → Build and deployment → Source: GitHub Actions**. O fluxo
   [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publica a pasta `web/` a cada `git push`.
3. Anote o endereço, por exemplo `https://SEU-USUARIO.github.io/controle-de-gastos/`.

> O GitHub Pages não deixa configurar cabeçalhos HTTP. A política de segurança de conteúdo (CSP) vale assim mesmo, porque está
> no `index.html`; contra "embutir o app em outro site" o próprio app se recusa a abrir dentro de moldura (`RECUSAR_MOLDURA`).
> O arquivo `web/_headers` só tem efeito se um dia o app for para o Cloudflare Pages (alternativa grátis com repositório privado).

### B. Criar a conta da casa (mestre, no computador, ~10 minutos)

1. Entre na conta Google que será a dona dos dados. **Começando do zero:** abra **sheets.new** (planilha nova).
   **Com histórico:** gere o Excel inicial no PC (`python ferramentas/gerar_banco_inicial.py Controle_Gastos.xlsx Banco.xlsx`),
   envie o `Banco.xlsx` ao Google Drive, abra com **Planilhas Google** e use **Arquivo → Salvar como Planilhas Google**; siga daqui
   nessa planilha (o passo 8 não é necessário).
2. Na planilha: **Extensões → Apps Script**. Apague o conteúdo de `Código.gs` e cole **todo** o conteúdo de
   [`porteiro/Porteiro.gs`](porteiro/Porteiro.gs). Salve (Ctrl+S).
3. No Apps Script: **Configurações do projeto** (engrenagem) → marque **"Mostrar o arquivo de manifesto appsscript.json"**.
   Volte ao **Editor**, abra `appsscript.json`, troque o conteúdo pelo de [`porteiro/appsscript.json`](porteiro/appsscript.json) e salve.
4. Volte à planilha e recarregue a página. Aparece o menu **Controle de gastos** → **1. Configurar a conta**.
   O Google pede autorização e mostra **"O Google não verificou este app"**: é o seu próprio script. Toque em
   **Avançado → Acessar (não seguro)** e permita. Ao final aparece "Conta configurada".
5. No Apps Script: **Implantar → Nova implantação** → tipo **App da Web** →
   *Executar como*: **Eu** · *Quem pode acessar*: **Qualquer pessoa** → **Implantar** → copie o endereço que termina em `/exec`.
   ("Qualquer pessoa" é necessário para o app conseguir falar com o script; **sem um código de convite ninguém acessa nada**.)
6. Na planilha: **Controle de gastos → 2. Endereços do app e do porteiro**: cole o endereço do app (passo A.3) e, se pedir, o do porteiro (só é salvo se responder de verdade).
7. **Controle de gastos → 3. Conectar meu celular**: abra o link no celular, instale (iPhone: Compartilhar → *Adicionar à Tela de Início*;
   Android: *Instalar app*), abra o app pelo ícone e cole o código.
8. (Opcional) **Importar planilha antiga…**: abra a planilha antiga no Google Planilhas e cole o endereço dela. Importa as abas
   *Lançamentos* e *Historico_Precos_Produto* (com backup antes).

**No PC, para digitar despesas:** use a aba **Entrada de Despesas** (uma linha por despesa, com listas de categoria, tipo e forma).
Na próxima sincronização — ou pelo menu **Lançar o que está em "Entrada de Despesas"** — cada linha válida vai para *Lançamentos*;
se faltar algo, a linha fica e o motivo aparece em *Situação*. A aba **Holerites** guarda a renda completa e só aparece no app de
quem você liberar em "Holerites completos".

> **Nunca compartilhe a planilha nem a pasta "Controle de gastos" com outras pessoas.** Quem usa o app entra só pelo convite,
> e o porteiro mostra a cada um apenas o que você permitiu.

### C. Convidar pessoas

No app: **Mais → Pessoas e acessos → Convidar pessoa**. Escolha o que ela pode ver e editar e as categorias restritas.
Ela recebe um e-mail com o link de instalação e um **código de uso único** (vale 7 dias). Você pode mudar os acessos,
desconectar um aparelho ou remover a pessoa a qualquer momento.

### Atualizar o porteiro (quando houver versão nova)

Cole o novo `Porteiro.gs` no Apps Script → **Implantar → Gerenciar implantações** → editar (lápis) → *Versão*: **Nova versão** → **Implantar**.
Abas e colunas novas da versão são criadas sozinhas no primeiro uso (rodar **1. Configurar a conta** de novo também funciona
e é seguro). O endereço continua o mesmo e os celulares não precisam fazer nada.

### Conferir na conta real (primeira instalação)

- [ ] Menu "1. Configurar" criou as abas e a pasta *Controle de gastos* no Drive.
- [ ] Celular conectado pelo menu "3" mostra o Início.
- [ ] Um lançamento feito no celular aparece na aba *Lançamentos*; uma edição feita na planilha aparece no celular.
- [ ] Convite por e-mail chega e a pessoa consegue entrar.
- [ ] **Fazer backup agora** cria a cópia e o `.xlsx` em *Backups*.
- [ ] Em Apps Script → *Acionadores* existe `rotinaDiaria` (backup diário).

---

## Usar a IA (opcional)

**A assinatura do Claude (claude.ai Pro/Max) não pode ser ligada a outros apps** — ela vale para o site, o app do Claude e o
Claude Code. Por isso há dois caminhos:

1. **Pelo computador, sem custo extra (recomendado para o mestre).** O Claude Code no PC transcreve as fotos usando a assinatura:
   - uma vez: no app, **Pessoas → Conectar outro aparelho meu** → copie o código e rode
     `python ferramentas/pc.py conectar <código>` (o computador aparece como "Computador (Claude Code)" e fica com "IA vinculada");
   - no celular, ao fotografar, toque **Deixar para transcrever no seu computador (IA)** (fotos de outras pessoas também chegam);
   - no PC, peça ao Claude Code "transcreva as notas pendentes do app": ele roda `pc.py pendentes`, lê as fotos, escreve um JSON
     por nota e grava com `pc.py concluir <arquivo>` (o lançamento sai no nome de quem fotografou).
2. **Direto no celular, com chave da API** (Configurações → IA). A API é uma conta separada em console.anthropic.com, com créditos
   pré-pagos e cobrança por uso (estimativa por nota: Opus 5.5 ≈ US$ 0,05–0,15; Sonnet 5.5 ≈ metade; Haiku 5.5 < 1 centavo).
   A chave fica só no aparelho e o custo é de quem colou.

Sem IA na casa, as notas são lidas por OCR no próprio celular.

## Melhorias do app

Qualquer pessoa anota ideias em **Mais → Melhorias do app**; elas ficam na aba **Melhorias** da planilha. Para levar ao Claude Code:
`python ferramentas/pc.py melhorias` (lista as abertas) ou, no app do mestre, **Copiar as abertas**. Depois da atualização:
`python ferramentas/pc.py marcar-melhoria <id> feita --resposta "saiu na versão X"`.

## Desenvolvimento

```bash
python ferramentas/montar.py          # gera porteiro/Porteiro.gs, web/js/comum.js e a versão do cache do app
python ferramentas/servidor_teste.py  # http://127.0.0.1:8790
```

- Testes automáticos: `http://127.0.0.1:8790/tests/unit.html` (devem dar 100%) e `python tests/pc_test.py`.
- Dois aparelhos simulados lado a lado: `http://127.0.0.1:8790/tests/painel.html`.
- Antes de cada commit: `python ferramentas/montar.py --checar`.
- `tests/dados_locais/` é ignorada pelo git (use para testar com dados reais sem publicá-los).

Edite `comum/comum.js` e `porteiro/src/*.js` — nunca os arquivos gerados.

## Licença

Uso privado. Todos os direitos reservados.
