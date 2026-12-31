# Changelog

## 2.0.0 (unreleased)

- Fixed: requests go to `https://api.cpfhub.io` with the `x-api-key` header. 1.0.0 called `/v1` with a Bearer token and every call failed.
- New operations: **Real-Time Lookup (Receita Federal)** (`POST /cpf/realtime`: `situation`, `deathYear`, proof fields; 60 s timeout, no automatic retry) and **Get Quota** (`GET /quota`). **Simple Lookup** stays the default, so 1.x workflows keep working.
- Credential uses n8n generic auth (`x-api-key`) and tests with `GET /quota` (free).
- Fixed: the node class is now `CpfHub`, the name n8n looks up from the file name.
- Added the missing icon (light and dark), codex file, `usableAsTool`, unit tests and CI. Built with `@n8n/node-cli`; no runtime dependencies.
- Publishing from GitHub Actions with npm provenance (required for n8n verification).

## 1.0.0

- Initial release (broken: wrong base URL and auth header).
