# Changelog

All notable changes to this package are listed here. The format follows Keep a Changelog and the project follows semantic versioning.

## 1.0.1 (2026-12-04)

- README: n8n 3 and later hide community nodes that n8n has not verified, and the Install button with them. Until n8n verifies this node, set `N8N_UNVERIFIED_PACKAGES_ENABLED=true` in n8n's environment and restart it. No code change.

## 1.0.0 (2026-12-04)

First release.

- Credential "ZapClaw API": one field, the API key, sent in the `X-API-Key` header. The base URL is fixed to `https://api.zapclaw.app`. The credential test calls `GET /api/v1/send/numbers`.
- Node "ZapClaw": Message (send text, send media by link, send template with its language, body, header and button variables), Number (get many) and Template (get many, with filters). Errors carry the API's own message and code, the Meta code and the request ID. An optional Idempotency Key makes retries safe.
- Node "ZapClaw Trigger": a webhook trigger that verifies `X-ZapClaw-Signature` (HMAC-SHA256 of the raw body, constant time comparison, Node's built-in crypto) and answers HTTP 401 without starting the workflow when it is missing, malformed or wrong. Filters by event type: message received, message status, message echo and account events.
- Credential "ZapClaw Webhook Signing Secret API" for the trigger.
- No run-time dependencies. Published from GitHub Actions with npm provenance.
