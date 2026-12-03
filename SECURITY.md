# Security policy

## Reporting a vulnerability

If you find a security issue, write to [contato@zapclaw.app](mailto:contato@zapclaw.app) with what you found and how to reproduce it. The same instructions are on https://zapclaw.app/security.html#report.

Please do not access, change or delete data that is not yours, and give us time to fix the issue before you make it public. Do not open a public GitHub issue for a vulnerability.

We look into every report.

## Scope

In scope:

- The npm package `n8n-nodes-zapclaw`, including the signature check of the ZapClaw Trigger.
- The workflows of this repository that build and publish it.

The ZapClaw REST API, dashboard and website are covered by the same address and the policy on https://zapclaw.app/security.html.

## Keys and secrets

Never include a real ZapClaw API key or webhook signing secret in a report, an issue or a log you share. If you think one was exposed, revoke the API key in the dashboard at https://app.zapclaw.app/api-keys and create a new one, and generate a new signing secret on the Webhook page.

The package sends no telemetry, reads no environment variable and no file, and talks only to `https://api.zapclaw.app`. The ZapClaw Trigger refuses, with HTTP 401 and without starting a workflow, any request whose `X-ZapClaw-Signature` is missing, malformed or wrong.
