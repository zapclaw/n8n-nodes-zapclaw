# n8n-nodes-zapclaw

An [n8n](https://n8n.io) community node for [ZapClaw](https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node), a WhatsApp gateway for businesses on Meta's official Cloud API with Coexistence: the number stays in the WhatsApp Business app, and you need no Meta app of your own.

The package has two nodes:

- **ZapClaw** sends WhatsApp text, media and template messages, and lists your connected numbers and approved templates.
- **ZapClaw Trigger** starts a workflow when ZapClaw delivers a received message, a delivery status or an account event, after checking the signature of every request.

It has no run-time dependencies, reads no environment variable and no file, and talks only to `https://api.zapclaw.app`, naming itself in the `User-Agent` header (`n8n-nodes-zapclaw/<version>`).

## Contents

- [Install](#install)
- [Credentials](#credentials)
- [ZapClaw node](#zapclaw-node)
- [ZapClaw Trigger](#zapclaw-trigger)
- [The 24 hour window](#the-24-hour-window)
- [Errors](#errors)
- [Related repositories](#related-repositories)
- [Links and support](#links-and-support)

## Install

**n8n Cloud and the nodes panel.** Once n8n has verified this node, search for "ZapClaw" in the nodes panel of the editor and add it. Until then, use the self hosted route below.

**Self hosted n8n.** Open **Settings, Community Nodes, Install**, enter `n8n-nodes-zapclaw`, accept the notice about community nodes and install. The package is also on npm: `npm install n8n-nodes-zapclaw` in the `~/.n8n/nodes` folder works the same way (restart n8n afterwards). See n8n's guide to [installing community nodes](https://docs.n8n.io/integrations/community-nodes/installation/).

n8n 3 and later hide community nodes that n8n has not verified, and the Install button with them. Until n8n verifies this one, set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` in n8n's environment and restart it.

You need a ZapClaw account with a connected WhatsApp number. [Sign up at zapclaw.app](https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node).

## Credentials

### ZapClaw API

One field: the **API Key**, sent as the `X-API-Key` header on every request. Create it in the ZapClaw dashboard under **API Keys**; each key belongs to one client. The base URL is fixed to `https://api.zapclaw.app`, so there is nothing else to fill in. The credential test calls `GET /api/v1/send/numbers`, which only reads your connected numbers.

### ZapClaw Webhook Signing Secret API

Used only by the ZapClaw Trigger. One field: the **Signing Secret** shown on the **Webhook** page of the dashboard. It is never sent anywhere; the trigger uses it to check the signature of incoming requests. If you generate a new secret in the dashboard, update the credential at once, or every request is refused until you do.

## ZapClaw node

Every operation maps to one request of the [ZapClaw API](https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node). A send goes out from the connected number you set in **From**, in one of two modes:

- **From list**: pick one of the numbers connected to your account (the list is loaded from it and can be searched by name or digits).
- **Number**: type the number, or map it from another node, with the country code in any usual format (`15551234567`, `+1 555-123-4567`).

Numbers are written as digits with the country code; a leading plus, spaces, dots, dashes and parentheses are removed for you. To reply from the number that received a message, set From to Number and map the trigger's `{{ $json.account.display_phone_number }}`, and set To to `{{ $json.data.from }}` (or `{{ $json.data.user_id }}` when the contact hides their number and `from` is null).

The optional **Idempotency Key** (in Options) is sent as the `Idempotency-Key` header: repeating a send with the same key within 10 minutes returns the first answer instead of sending a second message. Set it when you turn on **Retry On Fail**.

A send answered with HTTP 202 and `code: DELIVERY_INDETERMINATE` is returned as data, not as an error: Meta neither accepted nor refused it, so the message may or may not have been delivered. Check before you send it again.

### Message, Send Text

`POST /api/v1/send/text`

| Field | API field | Notes |
| --- | --- | --- |
| From | `from` | The connected number that sends. |
| To | `to` | The recipient: digits with the country code, or the contact's BSUID (the trigger's `user_id`) when the person hides their number. |
| Text | `text` | Up to 4096 characters. |
| Link Preview | `previewUrl` | Option. Renders a preview of the first URL. |
| Reply To | `replyTo` | Option. A `wamid` to quote. |

Example: From `15551234567`, To `15557654321`, Text `Your order is on its way.` This only reaches a contact inside the [24 hour window](#the-24-hour-window).

### Message, Send Media

`POST /api/v1/send/media`

| Field | API field | Notes |
| --- | --- | --- |
| Media Type | `type` | `image`, `video`, `document`, `audio` or `sticker` (WebP, no caption). |
| Media URL | `link` | A public https URL. Meta downloads the file from it. |
| Caption | `caption` | Image, video and document. |
| File Name | `filename` | Document only. |

Example: Media Type `document`, Media URL `https://example.com/invoice-1042.pdf`, Caption `Invoice 1042`, File Name `invoice-1042.pdf`. Free form media is also bound to the 24 hour window.

### Message, Send Template

`POST /api/v1/send/template`

| Field | API field | Notes |
| --- | --- | --- |
| Template Name | `templateName` | An approved template. |
| Language | `language` | For example `en_US`, `es_MX` or `pt_BR`. |
| Body Variables | `variables.body` | Leave Name empty for `{{1}}`, `{{2}}` variables, in order; fill Name for named variables. |
| Button Variables | `variables.buttons` | Button index (0-9) and value. |
| Header Variable | `variables.header` | Option. The one text variable of a text header. |
| Header Media URL | `headerMediaUrl` | Option. The media of an image, video or document header (https). |

Example: Template Name `order_update`, Language `en_US`, Body Variables `Ana` and `#1042` for "Hi {{1}}, order {{2}} has shipped." A template can start a conversation outside the 24 hour window. Only approved templates can be sent, and only to people who opted in.

### Number, Get Many

`GET /api/v1/send/numbers`. Returns one item per connected number: `from`, `displayPhoneNumber`, `displayName`, `canSend`, `messagingTier`, `coexistence`, the account problems and more.

### Template, Get Many

`GET /api/v1/send/templates`. Returns one item per approved template, with its body, header, footer, buttons and the variables each one takes, so you can build the variables of Send Template. Optional filters: Category, From, Language and Name Contains.

## ZapClaw Trigger

A webhook trigger. ZapClaw posts every message your numbers receive, every delivery status and every account event to the webhook URL you set in the dashboard, signed with `X-ZapClaw-Signature`. The trigger starts a workflow with the payload of each valid request as the output item.

**The signature check.** The header is `sha256=` followed by the hex HMAC-SHA256 of the raw request body, keyed with your signing secret. The trigger computes it over the exact bytes n8n received (never a re-serialized copy of the JSON), compares in constant time with Node's built in `crypto`, and answers HTTP 401 without starting the workflow when the header is missing, malformed or wrong.

**Events.** Choose which event types start the workflow; the default is all of them:

| Option | Event |
| --- | --- |
| Message Received | `message.received`, a message a contact sent to your number |
| Message Status | `message.status`, `sent`, `delivered`, `read` or `failed` for a message you sent |
| Message Echo | `message.echo`, a message the business sent from the WhatsApp Business app |
| Account Event | `account.<field>`, such as bans, restrictions and template updates |

A signed event you did not select is acknowledged with HTTP 200 and starts nothing, so ZapClaw does not retry it.

**The answer ZapClaw gets.** The trigger answers at once, without waiting for the workflow to finish: HTTP 200 with `{"message":"Workflow was started"}` when the workflow starts, HTTP 200 with `{"ignored":true}` for an event you did not select, and HTTP 401 for a bad signature. The dashboard shows that body under "What your endpoint answered" after **Send test event**.

### Trigger setup

ZapClaw's webhook settings live in the dashboard on purpose: an API key must not be able to redirect where a business's messages go. So the trigger does not register itself. You copy its URL into the dashboard once.

1. Create the credential **ZapClaw Webhook Signing Secret API** and paste the signing secret from the **Webhook** page of the ZapClaw dashboard.
2. Add the **ZapClaw Trigger** to a workflow and select that credential.
3. Open the node and copy the **Production URL** (it only receives requests while the workflow is active).
4. In the dashboard, open **Webhook**, choose a custom endpoint, paste the URL and save. Pick the events you want there too.
5. Activate the workflow. Use the dashboard's **Send test event** button to check the connection; the trigger always lets that test event through.

**Testing a run.** The **Test URL** of the node only listens while the editor is waiting for a test event (click **Listen for test event**, or **Execute workflow**), and then for a single request. To try a workflow with real data, paste the Test URL in the dashboard, click Listen for test event, send a WhatsApp message to your number, and the execution appears in the editor. Paste the Production URL back before you activate the workflow. Keep **All Events** selected while testing.

A ZapClaw webhook receives the events of every number connected to the account; `account.phone_number_id` in the payload says which one. See the [webhook documentation](https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node#webhook-signature) for the payloads, retries and the signature.

## The 24 hour window

WhatsApp only allows free form messages (text and media) within 24 hours of the contact's last message to your number: the customer service window. Outside it, ZapClaw answers HTTP 422 with `code: WINDOW_CLOSED` and the node stops with that error. Start the conversation with an approved template instead (Message, Send Template). Message only people who opted in; this package is for business use such as order updates, support and appointment reminders, not for bulk messaging to people who did not ask.

## Errors

When ZapClaw refuses a request, the node fails with the API's own message, and shows the `code` (for example `WINDOW_CLOSED`, `MESSAGE_UNDELIVERABLE` or `message_quota_exceeded`), Meta's `meta_code` when there is one, the HTTP status and the request ID to quote to support. Branch on the code, not on the text. With **Continue On Fail** the error message goes to the output item instead.

## Related repositories

- [zapclaw/n8n-whatsapp-official-api](https://github.com/zapclaw/n8n-whatsapp-official-api): a ready n8n workflow that answers the WhatsApp messages your number receives through ZapClaw. Import it and follow its README.
- [zapclaw/whatsapp-mcp](https://github.com/zapclaw/whatsapp-mcp): the WhatsApp MCP server, so an AI agent in an MCP client (Claude, Cursor, VS Code and others) can read and send your business's WhatsApp messages, with sends you can limit or hold for a person's approval.
- [zapclaw/whatsapp-ai-agent-kit](https://github.com/zapclaw/whatsapp-ai-agent-kit): a template for an AI agent that answers your business's customers, with a coding agent skill and Node and Python starters.
- [zapclaw/whatsapp-official-stack](https://github.com/zapclaw/whatsapp-official-stack): Chatwoot, n8n and Typebot on the official Cloud API through ZapClaw, as a Docker Compose file and an Easypanel template, for a shared inbox where your team answers.

## Links and support

- ZapClaw: https://zapclaw.app/?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node
- API and webhook documentation: https://zapclaw.app/docs.html?utm_source=n8n&utm_medium=referral&utm_campaign=n8n-node
- Account, plan or number problems: https://app.zapclaw.app/support/new
- Bugs and ideas about this package: [GitHub issues](https://github.com/zapclaw/n8n-nodes-zapclaw/issues)
- Security reports: see [SECURITY.md](SECURITY.md)

## License

[MIT](LICENSE)
