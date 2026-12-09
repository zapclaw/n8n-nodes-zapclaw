# Changelog

All notable changes to this package are listed here. The format follows Keep a Changelog and the project follows semantic versioning.

## 1.0.3 (2026-12-09)

- Message, Send Media sends the **Caption** and the **File Name** of the form. Before, the node read them from Options, where they are not, so neither ever reached ZapClaw (found in n8n's review).
- ZapClaw Trigger: the setup notice is gone, as n8n's review asked. The setup step is now in the Events description and, in full, in the README's Trigger setup.
- Every request to ZapClaw, the credential test included, sends `User-Agent: n8n-nodes-zapclaw/<version>`, with the version of the installed package. ZapClaw can now tell the calls of this node apart from any other integration. Before, n8n sent its own default User-Agent. Nothing else in the requests changes.
- README: a "Related repositories" section links the ready workflow (zapclaw/n8n-whatsapp-official-api), the WhatsApp MCP server, the AI agent kit and the official stack.

## 1.0.2 (2026-12-08)

- ZapClaw Trigger: a request that starts the workflow is answered with HTTP 200 and n8n's standard `{"message":"Workflow was started"}`. Before, n8n 3 answered the literal text `firstEntryJson`, which the ZapClaw dashboard showed after Send test event. Ignored events (`{"ignored":true}`) and refused signatures (HTTP 401) answer as before.
- ZapClaw node: **From** of the three send operations has two modes, From list (your connected numbers, now searchable) and Number (a number with the country code in any usual format). Mapping the trigger's `account.display_phone_number`, such as "+55 51 8205-3893", no longer marks the field with "The value is not supported". A From saved with 1.0.0 or 1.0.1 keeps its value and sends as before.
- Node form, as n8n's verification review asked: notices are kept for short warnings. The ZapClaw node has none now: the 24 hour window is in the descriptions of Send Text, Send Media and Send Template, the opt-in rule in the description of To, and where to find the approved templates in the description of Template Name. The ZapClaw Trigger keeps a one line reminder to set its URL in the ZapClaw dashboard, with a link to the setup steps in the README.

## 1.0.1 (2026-12-04)

- README: n8n 3 and later hide community nodes that n8n has not verified, and the Install button with them. Until n8n verifies this node, set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` in n8n's environment and restart it. No code change.

## 1.0.0 (2026-12-04)

First release.

- Credential "ZapClaw API": one field, the API key, sent in the `X-API-Key` header. The base URL is fixed to `https://api.zapclaw.app`. The credential test calls `GET /api/v1/send/numbers`.
- Node "ZapClaw": Message (send text, send media by link, send template with its language, body, header and button variables), Number (get many) and Template (get many, with filters). Errors carry the API's own message and code, the Meta code and the request ID. An optional Idempotency Key makes retries safe.
- Node "ZapClaw Trigger": a webhook trigger that verifies `X-ZapClaw-Signature` (HMAC-SHA256 of the raw body, constant time comparison, Node's built-in crypto) and answers HTTP 401 without starting the workflow when it is missing, malformed or wrong. Filters by event type: message received, message status, message echo and account events.
- Credential "ZapClaw Webhook Signing Secret API" for the trigger.
- No run-time dependencies. Published from GitHub Actions with npm provenance.
