# @sotasync/contracts

OpenAPI 3.1 contracts are the source of truth for the SotaSync API (ADR-002 rev 2).

- `openapi/*.yaml`: copied unchanged from `sally-s412/KimKim-ERP` `contracts/openapi` at commit 8c952be. These are the same files the KimKim-ERP-API backend serves as Swagger and validates requests against (verified identical on 10/12/2026). `examples/` comes from the backend's contract snapshot.
- `src/generated/*.ts`: generated with `npm run generate -w @sotasync/contracts`. CI runs `npm run check -w @sotasync/contracts` and fails on stale output.

Changing a contract: edit the YAML here in a PR reviewed by the backend and frontend owners, regenerate, and note breaking changes. Contract gaps found while integrating SotaSync screens are listed in `docs/architecture/first-crm-integration-contract.md`.
