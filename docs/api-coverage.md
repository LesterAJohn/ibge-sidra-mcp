# IBGE SIDRA API coverage inventory

Generated deterministically by `npm run inventory:generate`; verify with `npm run inventory:check`.

- Official documentation: https://servicodados.ibge.gov.br/api/docs/agregados?versao=3
- Service bases (legacy Values, v3): https://apisidra.ibge.gov.br/values, https://servicodados.ibge.gov.br/api/v3
- Local source note: API-DOCS.md
- Evidence reviewed: 2026-12-02
- Status: **provisional** — The legacy v2 Values API returns 200 for the documented sample, but its full formal specification is not locally captured. The separate servicodados v2 route family returned 404 in earlier probes and is not used. The official v3 documentation page returned HTTP 503 during direct retrieval; indexed excerpts confirm selected v3 semantics, but exhaustive operation coverage remains unverified.
- No upstream write operations or credentialed API operations are represented in this inventory.
- The versioned route-family mappings below are implemented and covered by deterministic adapter/tool tests. Their listed coverage is not a claim that either full official specification has been exhaustively enumerated.
- Operations mapped: 9/9.

| API version | Method | Normalized path | MCP tool | Classification | Test mapping |
|---|---|---|---|---|---|
| v3 | GET | `/api/v3/agregados` | `ibge_list_aggregates` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v3 | GET | `/api/v3/agregados/{agregado}/metadados` | `ibge_get_aggregate_metadata` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v3 | GET | `/api/v3/agregados/{agregado}/periodos` | `ibge_get_aggregate_periods` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v3 | GET | `/api/v3/agregados/{agregado}/localidades/{nivel}` | `ibge_get_aggregate_localities` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v3 | GET | `/api/v3/agregados/{agregado}/periodos/{periodos}/variaveis` | `ibge_get_variables_by_periods` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v3 | GET | `/api/v3/agregados/{agregado}/periodos/{periodos}/variaveis/{variavel}` | `ibge_get_variable_by_periods` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v3 | GET | `/api/v3/agregados/{agregado}/variaveis` | `ibge_get_recent_variables` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v3 | GET | `/api/v3/agregados/{agregado}/variaveis/{variavel}` | `ibge_get_recent_variable` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |
| v2 | GET | `/values/t/{aggregateId}/n{level}/{localities}/v/{variableIds}/p/{periods}[/c{classificationId}/{categoryIds}]` | `ibge_v2_get_values` | read-only | tests/ibge-sidra.test.js; tests/server.integration.test.js |

## Version behavior and uncertainty

- The v2 compatibility tool calls only `https://apisidra.ibge.gov.br/values` using the legacy `t/n/v/p` path grammar; it does not call or fall back to `/api/v2`. Existing unprefixed tools continue to call the distinct v3 `/api/v3/agregados` routes.
- The v2 legacy Values contract uses `all` or comma-separated numeric IDs for localities and variables, plus `all`, `first`, `last`, `last N`, or a numeric period code. Optional classifications use `/c{classificationId}/{categoryIds}`. Metadata/catalogue discovery is not exposed as a v2 operation.
- The v3 excerpts document `allxp` behavior and the 100,000-value limit; the adapter preserves that v3-only variable selector instead of accepting it for the legacy v2 tool.
- The full interactive official documentation was not retrievable as a local snapshot. In particular, direct retrieval of the v3 page returned HTTP 503. The inventory includes supported route families evidenced by the official documentation and current tool contract, not every route described by the complete upstream specification.
- The explicit v2 exclusions above reflect limits of the legacy Values endpoint. Other callable methods potentially omitted from either full specification remain unverified.
