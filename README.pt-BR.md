# n8n-nodes-zapclaw

[English](README.md) | Português (Brasil) | [Español](README.es.md)

Um nó da comunidade do [n8n](https://n8n.io) para o [ZapClaw](https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node), um gateway de WhatsApp para empresas na API oficial Cloud da Meta com Coexistência: o número continua no aplicativo WhatsApp Business, e você não precisa de um app da Meta.

O pacote tem dois nós:

- **ZapClaw** envia mensagens de texto, de mídia e de modelo (template) pelo WhatsApp, e lista seus números conectados e seus modelos aprovados.
- **ZapClaw Trigger** inicia um fluxo quando o ZapClaw entrega uma mensagem recebida, um status de entrega ou um evento da conta, depois de conferir a assinatura de cada requisição.

Não tem dependências em tempo de execução, não lê variável de ambiente nem arquivo, e fala somente com `https://api.zapclaw.app`.

## Conteúdo

- [Instalação](#instalação)
- [Credenciais](#credenciais)
- [Nó ZapClaw](#nó-zapclaw)
- [ZapClaw Trigger](#zapclaw-trigger)
- [A janela de 24 horas](#a-janela-de-24-horas)
- [Erros](#erros)
- [Links e suporte](#links-e-suporte)

## Instalação

**n8n Cloud e painel de nós.** Quando o n8n verificar este nó, procure "ZapClaw" no painel de nós do editor e adicione. Até lá, use o caminho do n8n hospedado por você, abaixo.

**n8n hospedado por você.** Abra **Settings, Community Nodes, Install**, digite `n8n-nodes-zapclaw`, aceite o aviso sobre nós da comunidade e instale. O pacote também está no npm: `npm install n8n-nodes-zapclaw` na pasta `~/.n8n/nodes` funciona do mesmo modo (reinicie o n8n depois). Veja o guia do n8n para [instalar nós da comunidade](https://docs.n8n.io/integrations/community-nodes/installation/).

Você precisa de uma conta ZapClaw com um número de WhatsApp conectado. [Cadastre-se em zapclaw.app](https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node).

## Credenciais

### ZapClaw API

Um campo: a **API Key**, enviada no cabeçalho `X-API-Key` em toda requisição. Crie-a no painel do ZapClaw, em **API Keys**; cada chave pertence a um cliente. A URL base é fixa em `https://api.zapclaw.app`, então não há mais nada a preencher. O teste da credencial chama `GET /api/v1/send/numbers`, que apenas lê seus números conectados.

### ZapClaw Webhook Signing Secret API

Usada só pelo ZapClaw Trigger. Um campo: o **Signing Secret**, mostrado na página **Webhook** do painel. Ele nunca é enviado a lugar nenhum; o gatilho o usa para conferir a assinatura das requisições recebidas. Se você gerar um novo segredo no painel, atualize a credencial na hora, ou todas as requisições serão recusadas até que você o faça.

## Nó ZapClaw

Cada operação corresponde a uma requisição da [API do ZapClaw](https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node) e usa o número conectado que você escolhe em **From** (uma lista carregada da sua conta, ou uma expressão com o número em dígitos e o código do país). Os números são escritos em dígitos com o código do país; um sinal de mais no início e os espaços são removidos para você.

A **Idempotency Key** opcional (em Options) é enviada no cabeçalho `Idempotency-Key`: repetir um envio com a mesma chave em até 10 minutos devolve a primeira resposta em vez de enviar uma segunda mensagem. Preencha-a quando ligar o **Retry On Fail**.

Um envio respondido com HTTP 202 e `code: DELIVERY_INDETERMINATE` é devolvido como dado, não como erro: a Meta não aceitou nem recusou, então a mensagem pode ou não ter sido entregue. Confira antes de enviar de novo.

### Message, Send Text

`POST /api/v1/send/text`

| Campo | Campo da API | Observações |
| --- | --- | --- |
| From | `from` | O número conectado que envia. |
| To | `to` | O destinatário: dígitos com o código do país, ou o BSUID do contato (o `user_id` do gatilho) quando a pessoa esconde o número. |
| Text | `text` | Até 4096 caracteres. |
| Link Preview | `previewUrl` | Opção. Mostra a prévia do primeiro link. |
| Reply To | `replyTo` | Opção. Um `wamid` para citar. |

Exemplo: From `5511999990000`, To `5511988887777`, Text `Seu pedido saiu para entrega.` Isso só chega a um contato dentro da [janela de 24 horas](#a-janela-de-24-horas).

### Message, Send Media

`POST /api/v1/send/media`

| Campo | Campo da API | Observações |
| --- | --- | --- |
| Media Type | `type` | `image`, `video`, `document`, `audio` ou `sticker` (WebP, sem legenda). |
| Media URL | `link` | Uma URL https pública. A Meta baixa o arquivo dela. |
| Caption | `caption` | Imagem, vídeo e documento. |
| File Name | `filename` | Somente documento. |

Exemplo: Media Type `document`, Media URL `https://example.com/fatura-1042.pdf`, Caption `Fatura 1042`, File Name `fatura-1042.pdf`. Mídia de formato livre também está sujeita à janela de 24 horas.

### Message, Send Template

`POST /api/v1/send/template`

| Campo | Campo da API | Observações |
| --- | --- | --- |
| Template Name | `templateName` | Um modelo aprovado. |
| Language | `language` | Por exemplo `en_US`, `es_MX` ou `pt_BR`. |
| Body Variables | `variables.body` | Deixe Name vazio para variáveis `{{1}}`, `{{2}}`, na ordem; preencha Name para variáveis nomeadas. |
| Button Variables | `variables.buttons` | Índice do botão (0-9) e valor. |
| Header Variable | `variables.header` | Opção. A única variável de texto de um cabeçalho de texto. |
| Header Media URL | `headerMediaUrl` | Opção. A mídia de um cabeçalho de imagem, vídeo ou documento (https). |

Exemplo: Template Name `order_update`, Language `pt_BR`, Body Variables `Ana` e `#1042` para "Oi {{1}}, o pedido {{2}} foi enviado." Um modelo pode iniciar uma conversa fora da janela de 24 horas. Só modelos aprovados podem ser enviados, e só para quem deu consentimento.

### Number, Get Many

`GET /api/v1/send/numbers`. Devolve um item por número conectado: `from`, `displayPhoneNumber`, `displayName`, `canSend`, `messagingTier`, `coexistence`, os problemas da conta e mais.

### Template, Get Many

`GET /api/v1/send/templates`. Devolve um item por modelo aprovado, com corpo, cabeçalho, rodapé, botões e as variáveis de cada um, para você montar as variáveis do Send Template. Filtros opcionais: Category, From, Language e Name Contains.

## ZapClaw Trigger

Um gatilho de webhook. O ZapClaw envia cada mensagem que seus números recebem, cada status de entrega e cada evento da conta para a URL de webhook que você define no painel, assinada com `X-ZapClaw-Signature`. O gatilho inicia um fluxo com o conteúdo de cada requisição válida como item de saída.

**A conferência da assinatura.** O cabeçalho é `sha256=` seguido do HMAC-SHA256 em hexadecimal do corpo bruto da requisição, com a sua chave de assinatura. O gatilho calcula sobre os bytes exatos que o n8n recebeu (nunca sobre uma cópia do JSON serializada de novo), compara em tempo constante com o `crypto` nativo do Node e responde HTTP 401 sem iniciar o fluxo quando o cabeçalho está ausente, malformado ou errado.

**Eventos.** Escolha quais tipos de evento iniciam o fluxo; o padrão é todos:

| Opção | Evento |
| --- | --- |
| Message Received | `message.received`, uma mensagem que um contato enviou ao seu número |
| Message Status | `message.status`, `sent`, `delivered`, `read` ou `failed` de uma mensagem que você enviou |
| Message Echo | `message.echo`, uma mensagem que a empresa enviou pelo aplicativo WhatsApp Business |
| Account Event | `account.<campo>`, como banimentos, restrições e atualizações de modelos |

Um evento assinado que você não selecionou é confirmado com HTTP 200 e não inicia nada, para o ZapClaw não tentar de novo.

### Configuração do gatilho

As configurações de webhook do ZapClaw ficam no painel de propósito: uma chave de API não pode redirecionar para onde vão as mensagens de uma empresa. Por isso o gatilho não se registra sozinho. Você copia a URL dele no painel uma única vez.

1. Crie a credencial **ZapClaw Webhook Signing Secret API** e cole o segredo de assinatura da página **Webhook** do painel do ZapClaw.
2. Adicione o **ZapClaw Trigger** a um fluxo e selecione essa credencial.
3. Abra o nó e copie a **Production URL** (ela só recebe requisições enquanto o fluxo está ativo).
4. No painel, abra **Webhook**, escolha um endpoint personalizado, cole a URL e salve. Escolha ali também os eventos que você quer.
5. Ative o fluxo. Use o botão **Send test event** do painel para conferir a conexão; o gatilho sempre deixa passar esse evento de teste.

**Testar uma execução.** A **Test URL** do nó só escuta enquanto o editor espera um evento de teste (clique em **Listen for test event** ou **Execute workflow**), e então por uma única requisição. Para experimentar um fluxo com dados reais, cole a Test URL no painel, clique em Listen for test event, envie uma mensagem de WhatsApp ao seu número e a execução aparece no editor. Volte a colar a Production URL antes de ativar o fluxo. Mantenha **All Events** selecionado durante o teste.

Um webhook do ZapClaw recebe os eventos de todos os números conectados à conta; `account.phone_number_id` no conteúdo diz de qual deles é. Veja a [documentação do webhook](https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node#webhook-signature) para os conteúdos, as novas tentativas e a assinatura.

## A janela de 24 horas

O WhatsApp só permite mensagens de formato livre (texto e mídia) até 24 horas depois da última mensagem do contato ao seu número: a janela de atendimento. Fora dela, o ZapClaw responde HTTP 422 com `code: WINDOW_CLOSED` e o nó para com esse erro. Inicie a conversa com um modelo aprovado (Message, Send Template). Envie mensagens só a quem deu consentimento; este pacote é para uso empresarial, como avisos de pedido, atendimento e lembretes de agendamento, não para envio em massa a quem não pediu.

## Erros

Quando o ZapClaw recusa uma requisição, o nó falha com a mensagem da própria API e mostra o `code` (por exemplo `WINDOW_CLOSED`, `MESSAGE_UNDELIVERABLE` ou `message_quota_exceeded`), o `meta_code` da Meta quando houver, o status HTTP e o ID da requisição para citar ao suporte. Trate pelo código, não pelo texto. Com **Continue On Fail**, a mensagem de erro vai para o item de saída.

## Links e suporte

- ZapClaw: https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node
- Documentação da API e do webhook: https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node
- Problemas de conta, plano ou número: https://app.zapclaw.app/support/new
- Bugs e ideias sobre este pacote: [issues do GitHub](https://github.com/zapclaw/n8n-nodes-zapclaw/issues)
- Relatos de segurança: veja o [SECURITY.md](SECURITY.md)

## Licença

[MIT](LICENSE)
