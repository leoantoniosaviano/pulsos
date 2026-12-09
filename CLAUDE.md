# Pulso — guia do projeto

App pessoal de saúde do Leonardo, em pt-BR. Junta nutrição, treino, sono, recuperação, Oura Ring e InBody. É feito pra iPhone, como web app salvo na tela de início.

Fale com ele em português, de forma casual e direta. Ele quer **custo zero** e **o mínimo de esforço braçal**: faça você mesmo tudo que der e só peça a ele o que for indispensável.

## Onde está

- App: https://leoantoniosaviano.github.io/pulsos/. GitHub Pages publica a branch `main`; o repo é público por escolha dele.
- Worker: https://pulsos.leoantoniosaviano.workers.dev. Faz o deploy automático pelo GitHub (Cloudflare Workers Builds) a partir de `cloudflare/worker.js` e `wrangler.toml`.
- Usuários:
  - O Leonardo, no iPhone dele.
  - A mãe dele, pelo mesmo link no celular dela. Os dados de cada um ficam no próprio aparelho. Ela usa metas da nutricionista com o botão "Cadastrar metas".

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | O app inteiro: HTML, CSS e JS num único arquivo, com a tabela TACO embutida em `<script id="taco">` (597 alimentos com micronutrientes). |
| `sw.js` | Service worker: serve do cache e atualiza em segundo plano. A constante `V` (`pulso-vNN`) precisa subir a cada release. |
| `manifest.json`, `icon-*.png` | PWA. |
| `zxing.min.js` | Leitor de código de barras (ZXing). Os dados vêm do Open Food Facts. |
| `ocr/` | Tesseract.js, que lê o rótulo nutricional no próprio aparelho. |
| `cloudflare/worker.js` | Intermediário do Oura. Rotas: `GET /v2/usercollection/*` (proxy), `GET /oauth/callback`, `POST /oauth/claim`, `POST /oauth/token` (refresh) e `POST /oauth/revoke`. Aceita só as origens do app e do workers.dev. |
| `wrangler.toml` | `name="pulsos"`, `keep_vars=true`. Não tem assets: o app NÃO é servido pelo Cloudflare. |

## Como publicar uma mudança

1. Edite `index.html` e o resto que precisar.
2. **Suba `APPVER`** em `index.html` (`const APPVER='AAAA-MM-DD-x'`). Ao voltar pro app, ele compara com a versão publicada e recarrega sozinho.
3. **Suba `pulso-vNN`** em `sw.js`.
4. Confira a sintaxe do JS:
   ```bash
   python3 -c "import re;s=open('index.html').read();open('/tmp/a.js','w').write(re.findall(r'<script>\n\{(.*)\}\n</script>',s,re.S)[-1])" && node --check /tmp/a.js
   ```
5. Faça commit e push na `main`. Se o iPhone não atualizar, peça pra ele fechar o app por completo e abrir de novo.

## Arquitetura do app

### Dados

- Os dados ficam em `localStorage`, com chaves separadas por perfil via `K()`, e são espelhados no IndexedDB (banco `pulso` v2, stores `ph` e `kv`).
- Os perfis ficam em `pulso_profiles` e `pulso_cur`.
- Não há servidor de dados.
- O backup exporta JSON, mas nunca leva tokens do Oura, chaves de IA nem PIN.

### Abas

Início, Refeição, Dieta, Treino, Rotina (Recuperação, Sono, Água, Hábitos) e Corpo (só InBody). O Perfil abre pelo ícone no topo do Início.

### Metas

- `targets()` calcula as metas.
- Metas personalizadas ficam em `S.prof.cust` e são usadas quando `on` está ligado. Se um de kcal, P, C ou G ficar em branco e os outros três estiverem preenchidos, o app calcula o que falta. Fora desse caso, o campo vazio usa o cálculo do app.
- `T.tmb` vem do InBody mais recente.

### Gasto ao vivo

- Fórmula no Início: **gasto = `T.tmb` (InBody) + calorias ativas do Oura (`o.acal`) + 10% das kcal consumidas no dia**.
- O `total_calories` do Oura é ignorado de propósito: ele acha superestimado.
- O Oura sincroniza ao abrir o app, ao voltar pra ele e a cada 3 min (`ouraLive`, `ouraSync(2,1)` em modo silencioso).
- A API do Oura atrasa horas em relação ao app do Oura. Isso é normal.

### Oura (OAuth)

- O Client ID fica salvo no app.
- O Client Secret fica **só** como Secret `OURA_CLIENT_SECRET` no Worker.
- Redirect URI: `https://pulsos.leoantoniosaviano.workers.dev/oauth/callback`.
- Fluxo:
  1. O app gera um `state` no formato `aleatório.base64(clientId)`.
  2. O Worker troca o code pelo token e guarda o resultado em `caches.default` por até 10 min.
  3. O app resgata o token via `/oauth/claim`.
  4. O refresh passa por `/oauth/token`.
- Se der problema, o Perfil tem "Colar código" como alternativa.

### IA

- É opcional. O padrão é o Google Gemini grátis (`cfg.gkey`, modelos gemini-flash-latest → 2.5-flash → flash-lite); a outra opção é a Anthropic (`cfg.key`).
- Tudo funciona sem IA: o motor local cobre interpretação de refeição, sugestões, substituições, plano semanal, relatórios e assistente.
- A foto do prato precisa da chave do Gemini.

### Alimentos

- As listas são TACO, `EXTRA` e `EXTRA2` (~90 itens do dia a dia, estimados).
- **Bebidas são em ml.**
- Ele pode cadastrar produtos próprios com unidades personalizadas (ex.: scoop de whey), por foto do rótulo ou código de barras.

### Segurança

- Há uma CSP restringindo o `connect-src` a: self, Gemini, Open Food Facts, api.ouraring.com, `*.workers.dev`, `*.vercel.app` e api.anthropic.com.
- O bloqueio usa Face ID (passkey WebAuthn de plataforma) e PIN com PBKDF2. Detalhes:
  - Fica em `lockNow`, `unlockFace` e `unlockPin`.
  - `authBusy` e `graceUntil` evitam bloquear de novo em loop.
  - Abrir a câmera ou o seletor de arquivo não conta como sair do app.
  - O app não procura atualização enquanto está bloqueado.
  - O `sessionStorage` `pulso_unl` evita pedir Face ID de novo num reload logo depois de desbloquear.
  - A folha "Usar chave-senha" do iOS antes do Face ID é do sistema e não dá pra remover.

### Testes

- Use scripts com jsdom + fake-indexeddb.
- Para screenshots, use Playwright com o Chrome, servindo a pasta com `python3 -m http.server`.

## Regras / decisões dele (não desfazer)

- NUNCA coloque o Client Secret do Oura, tokens ou chaves de IA no repo ou no app.
- Manter no GitHub Pages com repo público. Ele testou mover pro Cloudflare com código privado e pediu pra voltar.
- **Removidos de propósito:**
  - a aba Suplementos;
  - humor e energia;
  - tudo de acompanhamento de remédio, que ele prefere fazer fora do app. O código GLP-1 continua no arquivo, mas desligado (`glp1On=()=>false`, `treatPanel` retorna `''`). Não reative.
- Apple Health e app nativo ficaram para depois.
- Treino prioriza superiores, principalmente peito e bíceps. A aba de treino tem um diário: se foi, o que fez, se seguiu o plano e outros esportes.
- Os quadros do Início levam à seção correspondente. O quadro de Água tem o botão "−último copo".
- Ele prefere mudanças pequenas e diretas, publicadas na hora.

## Como trabalhar com ele (leia antes de tudo)
- Ele manda pedidos curtos pelo celular, às vezes com print ou gravação de tela. Entenda pelo contexto deste arquivo e resolva sem perguntar, salvo quando for impossível adivinhar.
- Sempre faça o ciclo completo sem pedir nada a ele: editar → subir `APPVER` e `pulso-vNN` → checar a sintaxe → commit → push. Se der, publique direto na `main`. Se só der pra abrir PR, diga em uma linha: "toque em Merge pra publicar".
- A resposta final deve ser curta, em português, dizendo o que mudou e onde ver no app. Avise que, se não aparecer, é só fechar o app por completo e abrir de novo.
- Nunca peça segredos no chat.
- Este repo é **público**: não escreva aqui dados pessoais ou de saúde dele (peso, exames, condições). Os dados dele ficam só no aparelho.
- Ao terminar algo relevante, atualize a seção Histórico.

## Histórico (em ordem)
1. App base:
   - TACO;
   - refeição por texto com peso;
   - dieta;
   - treino com fichas e diário;
   - rotina;
   - relatórios;
   - assistente local;
   - IA opcional.
2. GitHub Pages + Worker Cloudflare para o Oura, com OAuth e refresh automáticos.
3. Perfis separados (ele e a mãe), auto-update por `APPVER`, bloqueio com Face ID e PIN.
4. OCR de rótulo, código de barras e produtos próprios com unidade (ex.: scoop).
5. Aba Corpo com InBody (CSV) e efetividade entre exames.
6. Início redesenhado: cartão de calorias, anéis de macros e quadros clicáveis.
7. Metas da nutri, com o campo em branco calculado.
8. Bebidas em ml, ~90 alimentos novos e foto do prato via Gemini.
9. Gasto ao vivo: basal + ativas do Oura + 10% do consumido, com sync a cada 10 min.
10. Removidos: Suplementos, humor/energia e acompanhamento de remédio.
11. Água com desfazer e botão −último copo. Face ID sem pedir duas vezes.
12. Velocidade: abre pelo cache na hora (atualiza em 2º plano), fonte sem travar a abertura, Oura com timeout, sync rápido ao abrir, erros silenciosos no sync automático e refresh token preservado.
13. Oura "ao vivo": sync a cada 3 min com o app aberto e ao voltar (após 1 min), FC mais recente (heartrate, últimas 6 h) e botão ↻ no card do Oura.
14. Calorias ativas com o horário até onde o Oura já mandou dado (`o.at`, do `met` do daily_activity), no Início e no card do Oura.
15. Quadro "Gasto de hoje" no Início: basal inteiro + 10% do comido + ativas do Oura, com a soma discriminada. Topo do Início mostra "Oura: última conexão HH:MM · dados até HH:MM" (toque = sincroniza).
16. Fotos mais rápidas: leitor do rótulo fica carregado e reaproveitado (pré-carrega ao abrir "Adicionar produto" sem IA); Gemini sem "pensar" no rótulo (imagem 1600px nítida) e com raciocínio curto no prato (1024px), timeout de 60 s.
17. Repetir refeição em 1 toque (card na Refeição, últimos 21 dias, com desfazer); treino já preenche a carga sugerida quando bateu as reps (`progKg`) e mostra a última sessão; revisão semanal da meta no Início (`adjSug`, uma vez por semana, Aplicar ou Agora não).
18. Início: dica de proteína que falta (após 13h, com alimentos que ele costuma comer) e resumo da semana anterior (fecha no ✕). Recuperação: "O que afeta sua recuperação" (HRV e sono da noite seguinte, com × sem). Sono: "Hora ideal de deitar" com latência e tempo acordado do Oura.
19. Dieta → Diário: editar a quantidade de um item já lançado (toque no "70 g ✎", recalcula kcal, macros e micros).
20. `seedFoods()`: produtos pré-cadastrados uma única vez por perfil (flag em `S.seed`). Hoje: Whey Dux neutro (porção 28 g = 1 scoop).
21. "Cadastrar alimento": escolhe a porção dos valores (padrão 100 g) e medida caseira opcional; o app converte pra 100 g.

## Pendências
- Do lado dele:
  - trocar o Client Secret do Oura e atualizar no Cloudflare;
  - pôr a chave do Gemini no Perfil pra usar a foto do prato.
- Ideias oferecidas e ainda sem resposta dele:
  - cardápio com substituições, a partir de um plano alimentar de referência;
  - alerta geral de "comendo pouco".
