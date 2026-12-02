# IBGE SIDRA API contract notes

This file records the upstream routes actually used by this MCP adapter. It
keeps the legacy SIDRA Values API and the newer IBGE Aggregates API v3
separate; the v2 MCP tool name is a compatibility label for the legacy Values
service, not a claim that `/api/v2` and `/values` are the same API.

Checked: 2026-12-02

## Legacy Values API (v2 compatibility)

- Base URL: <https://apisidra.ibge.gov.br/values>
- Route shape:
  `/t/{table}/n{level}/{localities}/v/{variables}/p/{periods}`
- Optional classification suffix:
  `/c{classificationId}/{categoryIds}`
- Example:
  `https://apisidra.ibge.gov.br/values/t/1705/n1/all/v/355/p/202001/c315/7169`
- The example above returned HTTP 200 on 2026-12-02. Its response is an array
  whose first object labels columns (`NC`, `NN`, `MC`, `MN`, `D1C`, `D1N`,
  etc.); following objects contain values (`V`) and dimension codes/names.

The adapter exposes the following validated subset of the path parameters:

- `table`: numeric SIDRA table/aggregate ID.
- `n{level}/{localities}`: level `N1` through `N9`; locality selector is `all`
  or comma-delimited numeric locality IDs (for example `n6/3550308`).
- `v/{variables}`: `all` or comma-delimited numeric variable IDs.
- `p/{periods}`: `all`, `first`, `last`, `last N`, or one numeric period code.
  Spaces in selectors such as `last 6` are URL-encoded. Unsupported forms are
  rejected rather than being translated into the v3 syntax.
- Optional `c{classificationId}/{categoryIds}`: numeric classification ID and
  one or more comma-delimited numeric category IDs; both values must be given
  together.

This Values contract returns table data. It does not expose the v3 aggregate
catalogue, metadata, period-discovery, or locality-discovery routes; those
operations are available only through the v3 tools.

## IBGE Aggregates API v3

- Official interactive documentation:
  <https://servicodados.ibge.gov.br/api/docs/agregados?versao=3>
- Base URL: `https://servicodados.ibge.gov.br/api/v3`
- Existing unprefixed `ibge_*` tools use the documented
  `/agregados/{aggregateId}/...` route families.

The interactive v3 documentation returned HTTP 503 during direct retrieval.
Official indexed excerpts confirm selected route and selector semantics,
including pipe-delimited selectors, `allxp`, and the 100,000-value limit, but
do not establish exhaustive operation coverage.

## Distinct `/api/v2` documentation

The original workspace reference was
<https://servicodados.ibge.gov.br/api/docs/agregados?versao=2>. Its indexed
examples refer to `/api/v2/agregados/...`, a separate contract from the legacy
`https://apisidra.ibge.gov.br/values` service above. Earlier direct probes of
the `/api/v2` route family returned HTTP 404. This MCP's v2 compatibility tool
therefore targets the live-tested legacy Values route and does not silently
fall back between `/values`, `/api/v2`, and `/api/v3`.

No complete OpenAPI/specification snapshot for the legacy Values service or
the v3 API was retrieved. See [docs/api-coverage.md](docs/api-coverage.md) for
the reproducible operation inventory and remaining coverage limits.
