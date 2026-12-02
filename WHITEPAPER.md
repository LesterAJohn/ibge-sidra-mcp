# ibge-sidra-mcp: Service Architecture

**Technical overview · Version 0.1.0**

## Summary

`ibge-sidra-mcp` is a multi-user MCP server for selected read-only operations
on the IBGE Aggregates API (SIDRA) v3. It combines dedicated aggregate,
metadata, period, locality, and result-query tools with stdio and authenticated
HTTP transports. The API is public and requires no IBGE credential. The
adapter does not forward inbound MCP credentials to IBGE.

The application retains the source skeleton's optional LangGraph agent, A2A,
pg-boss worker/scheduling, Vault, and Postgres infrastructure. Inference
provider settings are deliberately unset in a fresh deployment; they are
configured after startup with protected MCP tools.

## Architecture

```mermaid
flowchart LR
  Client[MCP client] --> Stdio[stdio] 
  Client --> Http[Authenticated HTTP /mcp]
  Stdio --> Tools[Dedicated MCP tools]
  Http --> Tools
  Tools --> Adapter[IBGE SIDRA v3 adapter]
  Adapter --> IBGE[Public IBGE API]
  Tools --> PG[(Postgres: scoped config and agent state)]
  Tools --> Vault[(Vault: secrets)]
  PG --> Queue[pg-boss]
  Queue --> Worker[Agent worker]
  Worker --> Model[Operator-configured inference endpoint]
```

The adapter exposes only bounded GET operations; it rejects arbitrary URLs,
path traversal, malformed selectors, excessive responses, and unsafe upstream
hosts. HTTP authentication remains independent of upstream API authentication.
MCP server identity is `MCP_SERVER_NAME=ibge-sidra-mcp`; namespace helpers
derive Postgres structures and Vault paths from that single setting.

## Identity and secret custody

Tenant/user and tenant/account identities are derived from authenticated MCP
context. Configuration, agent tasks, memory, schedules, grants, checkpoints,
and inference credential references are scoped by tenant and principal.
Public IBGE result data is not tenant-private.

Vault holds secret values. Postgres holds non-secret configuration and
references. Agent credentials are placed under
`ibge-sidra-mcp/tenants/<tenant>/{users|accounts}/<principal>/credentials/`.
MCP credential tools never return stored values; credential mutations require
admin authorization. Configuration writes reject secret material.

## API coverage status

The normalized inventory maps eight currently implemented v3 operation
families. The supplied API note originally pointed at v2, while tested v2
routes returned 404 and the v3 routes returned responses. The official v3
interactive documentation did not yield a retrievable OpenAPI snapshot during
preparation, so the inventory's completeness status remains **provisional**.
No claim of exhaustive upstream coverage is made. Inventory artifacts and
regeneration instructions are in `inventory/api-inventory.json`,
`docs/api-coverage.md`, and the root README.

## Operations

The server supports stdio, HTTP, or both. HTTP supports static/Vault token
authentication, OAuth2 introspection, or both. Native Node TLS is disabled by
default (`MCP_HTTP_TLS_ENABLED=false`); remote deployments must use native TLS
or a trusted TLS-terminating proxy. Postgres and Vault can be supplied by the
local Compose stack or external services.

The agent worker is a separate process. A healthy fresh deployment can start
without inference configuration; inference-dependent tasks fail with an
actionable not-configured error. Agent configuration, credential lifecycle,
task execution, A2A, and scheduling are separate from the public IBGE query
tools.

Source provenance, detailed tool contracts, environment variables, tests,
known limitations, and TLS deployment instructions are maintained in
`SOURCE-PROVENANCE.md` and `README.md`. The upstream skeleton is MIT-licensed;
the repository retains the MIT license.
