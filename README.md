# Pulso

App pessoal de saúde, dieta e treino. Os dados ficam só no aparelho.
Servido pelo Cloudflare Worker (pasta public/) em https://pulsos.leoantoniosaviano.workers.dev/
Dados nutricionais: TACO 4ª edição (NEPA/Unicamp).

## Segurança
- Nenhum segredo neste repositório. O Client Secret do Oura fica só como variável secreta do Worker no Cloudflare (`OURA_CLIENT_SECRET`).
- Tokens do Oura, chave da IA e PIN ficam só no aparelho e não entram no backup.
- O app só consegue se conectar ao Oura, ao Worker e à API da IA (Content-Security-Policy).
- O Worker (`cloudflare/worker.js`) só aceita o app como origem, só lê dados e não registra nada.

## Créditos
- Leitura de código de barras: ZXing (zxing-js/library, licença MIT), arquivo zxing.min.js.
- Dados de produtos: Open Food Facts (licença ODbL).
