# Source provenance and build inputs

- Source repository: https://github.com/LesterAJohn/skeleton-mcp
- Exact source skeleton commit used: `bfbf26a6939a3c3c387a34bd2461f1bb5d0b8eec`
- Repository creation mode requested: `new` (standalone with fresh git history)
- GitHub destination: `https://github.com/LesterAJohn/ibge-sidra-mcp`
- Local destination: `/Users/lesterjohn/Documents/GitHub/ibge-sidra-mcp`
- MCP server identity: `ibge-sidra-mcp`
- API source: `API-DOCS.md`, with the current official v3 documentation at <https://servicodados.ibge.gov.br/api/docs/agregados?versao=3>
- HTTP native TLS default: `MCP_HTTP_TLS_ENABLED=false`

The skeleton was copied as source content without copying its `.git` directory or `node_modules`. The existing target `API-DOCS.md` was retained and augmented with the API version finding. No Git repository was initialized, no commit was created, and no GitHub repository or remote was created by this preparation task. The parent/publishing operator is expected to create the fresh Git history after reviewing the working tree.

No GitHub token or API credential was supplied or persisted. The IBGE aggregate API is public and the adapter does not send an upstream bearer token, Basic credential, or caller authorization header.
