# n8n-nodes-cpfhub: Brazilian CPF lookup for n8n

🇺🇸 English · [🇧🇷 Português](#-português)

[![npm](https://img.shields.io/npm/v/n8n-nodes-cpfhub)](https://www.npmjs.com/package/n8n-nodes-cpfhub)
[![CI](https://github.com/CPFHub-io/n8n-nodes-cpfhub/actions/workflows/ci.yml/badge.svg)](https://github.com/CPFHub-io/n8n-nodes-cpfhub/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Official [n8n](https://n8n.io) community node for [CPFHub.io](https://www.cpfhub.io). Look up a Brazilian CPF or check its **situação cadastral at Receita Federal in real time**, inside any n8n workflow. The node can also be used as a tool by n8n AI Agents.

**10,000+ companies · 50M+ validations · Free plan: 50 credits/month, no credit card**

## Operations

| Operation | Endpoint | Output | Cost |
|---|---|---|---|
| **Simple Lookup** | `GET /cpf/{cpf}` | name, gender, birth date | 1 credit per CPF found; not found is free |
| **Real-Time Lookup (Receita Federal)** | `POST /cpf/realtime` | name, birth date, `situation`, `deathYear`, proof fields when available | 1.5 credits, success only |
| **Get Quota** | `GET /quota` | plan, remaining and used credits | free |

- `situation`: `REGULAR`, `PENDENTE DE REGULARIZAÇÃO`, `SUSPENSA`, `CANCELADA`, `NULA` or `TITULAR FALECIDO`.
- `deathYear` is always present, as an integer or `null`. `null` is **not** proof of life.
- Optional proof fields: `emissionDate`, `emissionTime`, `controlCode`, `validationUrl`, `validationHtmlUrl`.

## Install

n8n → **Settings → Community Nodes → Install** → `n8n-nodes-cpfhub`.

> **The fixed version is not on npm yet.** The published 1.0.0 does not work. Until the release, use the n8n HTTP Request node with `GET https://api.cpfhub.io/cpf/{cpf}` and the `x-api-key` header.

## Credentials

Create a free account at [app.cpfhub.io](https://app.cpfhub.io) (50 credits/month, no card), copy your API key and paste it into the **CPFHub API** credential. The node sends it in the `x-api-key` header. The credential test calls `GET /quota`, which costs nothing.

## Example workflows

- **Sign-up check:** Webhook → CPFHub *Simple Lookup* → IF name matches → continue / flag.
- **Payout guard:** CPFHub *Real-Time Lookup* → IF `situation` is not `REGULAR` → hold and notify.
- **Spreadsheet clean-up:** Google Sheets → Loop → CPFHub *Simple Lookup* → write name and birth date back. For more than a few hundred CPFs, use the REST bulk endpoint (`POST /cpf/bulk`, up to 10,000 CPFs) with the HTTP Request node.

## Notes

- On real-time lookups, the node waits up to 60 s. Default rate limits per key: 5/min for real time, 30/min for the simple lookup. On `429` the error shows the `Retry-After` seconds.
- The node never retries a call by itself. `422` (e.g. birth date mismatch), `429`, `502` and `503` are not billed. A real-time call that times out may already have been billed, so don't loop it blindly.
- Errors show the HTTP status, the API message (in Portuguese) and whether the call was billed. With **Continue On Fail**, failed items output `error`, `status` and `description`.
- Upgrading from 1.x: existing workflows keep working (the default operation is Simple Lookup). Version 1.0.0 called a wrong URL and never worked.

## Pricing

Free: 50 credits/month, no card (SLA 95%). Pro: monthly credit tiers, e.g. R$ 149/month for 1,000 credits (SLA 99%). Enterprise: custom (SLA 99.9%). Simple lookup = 1 credit, real time = 1.5 credits. [cpfhub.io/precos](https://www.cpfhub.io/precos)

## Development

```bash
npm install
npm run lint
npm test     # builds and runs unit tests with mocked HTTP (no credits)
npm run dev  # starts a local n8n with the node loaded
```

[Docs](https://www.cpfhub.io/documentacao) · [Real-time docs](https://www.cpfhub.io/documentacao/referencia/cpf-tempo-real) · [Pricing](https://www.cpfhub.io/precos) · [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/) · [Changelog](CHANGELOG.md) · suporte@cpfhub.io

This package covers CPF only. For CNPJ lookup and identity verification, use the [REST API](https://www.cpfhub.io/en/documentation/getting-started) with the same key.

## License

MIT

---

## 🇧🇷 Português

Node oficial da CPFHub.io para o n8n:

- **Consulta Simples:** nome, gênero e data de nascimento. 1 crédito por CPF encontrado.
- **Consulta em Tempo Real na Receita Federal:** situação cadastral, ano do óbito e comprovante. 1,5 crédito, só quando dá certo. Exige a data de nascimento.
- **Saldo:** plano e créditos (não consome crédito).

Instale em *Settings → Community Nodes* com o nome `n8n-nodes-cpfhub`. Plano grátis com 50 créditos por mês, sem cartão: [app.cpfhub.io](https://app.cpfhub.io).
