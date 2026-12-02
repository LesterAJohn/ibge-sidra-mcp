import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { IBGE_SIDRA_OPERATIONS } from "../src/services/ibgeSidra.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const inventoryPath = resolve(root, "inventory/api-inventory.json");
const coveragePath = resolve(root, "docs/api-coverage.md");
const testMapping = "tests/ibge-sidra.test.js; tests/server.integration.test.js";
const provenance = {
  api: "IBGE API de dados agregados (SIDRA)",
  versions: [
    {
      version: "v2",
      contract: "legacy-values",
      baseUrl: "https://apisidra.ibge.gov.br/values",
      source: "API-DOCS.md#legacy-values-contract"
    },
    {
      version: "v3",
      baseUrl: "https://servicodados.ibge.gov.br/api/v3",
      officialDocumentation: "https://servicodados.ibge.gov.br/api/docs/agregados?versao=3"
    }
  ],
  officialDocumentation: [
    "https://servicodados.ibge.gov.br/api/docs/agregados?versao=3"
  ],
  serviceBases: [
    "https://apisidra.ibge.gov.br/values",
    "https://servicodados.ibge.gov.br/api/v3"
  ],
  localReference: "API-DOCS.md",
  inventoryBasis: "Legacy v2 Values route verified with a public GET sample; v3 route families follow the versioned official documentation excerpts. No complete OpenAPI file was available.",
  checkedAt: "2026-12-02",
  limitation: "The legacy v2 Values API returns 200 for the documented sample, but its full formal specification is not locally captured. The separate servicodados v2 route family returned 404 in earlier probes and is not used. The official v3 documentation page returned HTTP 503 during direct retrieval; indexed excerpts confirm selected v3 semantics, but exhaustive operation coverage remains unverified."
};

function requestSchema(path, apiVersion) {
  if (apiVersion === "v2") {
    return {
      path: {
        aggregateId: "numeric SIDRA table ID",
        level: "geographic level such as N1 or N6",
        localities: "all or comma-delimited numeric locality IDs",
        variableIds: "all or comma-delimited numeric variable IDs",
        periods: "all, first, last, last N, or one numeric period code",
        classificationId: "optional numeric classification ID",
        categoryIds: "optional comma-delimited numeric categories; required with classificationId"
      },
      query: {},
      body: null,
      requestHeaders: null
    };
  }
  const parameters = {};
  if (path.includes("{agregado}")) parameters.aggregateId = "numeric string";
  if (path.includes("{periodos}")) parameters.periods = "negative recent count or one or more YYYYMM values separated by |";
  if (path.includes("{nivel}")) parameters.level = "geographic level such as N1 or N6";
  if (path.includes("{variavel}")) {
    parameters.variableIds = apiVersion === "v2"
      ? "one or more numeric variable IDs separated by |"
      : "one or more numeric variable IDs separated by |, or the v3 allxp selector";
  }
  const query = path.includes("/variaveis")
    ? {
        localities: "localidades selector (for example BR or N6[3550308])",
        classification: "classificacao selector as documented by IBGE",
        view: "OLAP or flat"
      }
    : {};
  return { path: parameters, query, body: null, requestHeaders: null };
}

function responseSchema(path) {
  if (path.startsWith("/t/")) {
    return "array with a header object (NC, NN, MC, MN, DnC/DnN) followed by SIDRA value rows (V and dimension codes/names)";
  }
  if (path === "/agregados") return "array of survey groups, each containing aggregate IDs and names";
  if (path.endsWith("/metadados")) return "aggregate metadata object including variables, classifications, periodicity, and territorial levels";
  if (path.endsWith("/periodos")) return "array of period objects";
  if (path.includes("/localidades/")) return "array of locality objects";
  return "array of variable result objects containing variable metadata and result groups";
}

function buildInventory() {
  const seenPaths = new Set();
  const seenTools = new Set();
  const operations = IBGE_SIDRA_OPERATIONS.map((operation) => {
    const key = `${operation.apiVersion} ${operation.method} ${operation.path}`;
    if (seenPaths.has(key)) throw new Error(`Duplicate API operation mapping: ${key}`);
    if (seenTools.has(operation.tool)) throw new Error(`Duplicate MCP tool mapping: ${operation.tool}`);
    if (!/^ibge_[a-z0-9_]+$/.test(operation.tool)) throw new Error(`Invalid MCP tool name: ${operation.tool}`);
    seenPaths.add(key);
    seenTools.add(operation.tool);
    return {
      apiVersion: operation.apiVersion,
      ...(operation.apiContract ? { apiContract: operation.apiContract } : {}),
      basePath: operation.basePath,
      method: operation.method,
      path: operation.path,
      operationId: operation.operationId,
      toolName: operation.tool,
      classification: operation.classification,
      permissions: "Public upstream GET; MCP transport authentication still applies for HTTP.",
      requestSchema: requestSchema(operation.path, operation.apiVersion),
      responseSchema: responseSchema(operation.path),
      implementationStatus: "implemented",
      testMapping
    };
  });

  return {
    provenance,
    coverageStatus: "provisional",
    requiredCallableOperationCoverage: {
      mapped: operations.length,
      implemented: operations.filter((operation) => operation.implementationStatus === "implemented").length,
      percentage: 100,
      completenessVerifiedAgainstFullOfficialSpecification: false,
      note: "100% refers only to the route families currently included in this reviewed inventory, not a verified exhaustive enumeration of the upstream API."
    },
    exclusions: [{
      apiVersion: "v2",
      capabilities: ["aggregate catalogue", "metadata", "period discovery", "locality discovery"],
      reason: "The legacy /values service contract returns table values; no equivalent operations are represented by this compatibility route."
    }],
    operations
  };
}

function renderCoverage(inventory) {
  const rows = inventory.operations.map((operation) =>
    `| ${operation.apiVersion} | ${operation.method} | \`${operation.basePath}${operation.path}\` | \`${operation.toolName}\` | ${operation.classification} | ${operation.testMapping} |`
  );
  return `# IBGE SIDRA API coverage inventory

Generated deterministically by \`npm run inventory:generate\`; verify with \`npm run inventory:check\`.

- Official documentation: ${inventory.provenance.officialDocumentation.join(", ")}
- Service bases (legacy Values, v3): ${inventory.provenance.serviceBases.join(", ")}
- Local source note: ${inventory.provenance.localReference}
- Evidence reviewed: ${inventory.provenance.checkedAt}
- Status: **${inventory.coverageStatus}** — ${inventory.provenance.limitation}
- No upstream write operations or credentialed API operations are represented in this inventory.
- The versioned route-family mappings below are implemented and covered by deterministic adapter/tool tests. Their listed coverage is not a claim that either full official specification has been exhaustively enumerated.
- Operations mapped: ${inventory.requiredCallableOperationCoverage.implemented}/${inventory.requiredCallableOperationCoverage.mapped}.

| API version | Method | Normalized path | MCP tool | Classification | Test mapping |
|---|---|---|---|---|---|
${rows.join("\n")}

## Version behavior and uncertainty

- The v2 compatibility tool calls only \`https://apisidra.ibge.gov.br/values\` using the legacy \`t/n/v/p\` path grammar; it does not call or fall back to \`/api/v2\`. Existing unprefixed tools continue to call the distinct v3 \`/api/v3/agregados\` routes.
- The v2 legacy Values contract uses \`all\` or comma-separated numeric IDs for localities and variables, plus \`all\`, \`first\`, \`last\`, \`last N\`, or a numeric period code. Optional classifications use \`/c{classificationId}/{categoryIds}\`. Metadata/catalogue discovery is not exposed as a v2 operation.
- The v3 excerpts document \`allxp\` behavior and the 100,000-value limit; the adapter preserves that v3-only variable selector instead of accepting it for the legacy v2 tool.
- The full interactive official documentation was not retrievable as a local snapshot. In particular, direct retrieval of the v3 page returned HTTP 503. The inventory includes supported route families evidenced by the official documentation and current tool contract, not every route described by the complete upstream specification.
- The explicit v2 exclusions above reflect limits of the legacy Values endpoint. Other callable methods potentially omitted from either full specification remain unverified.
`;
}

async function writeOrCheck(path, content, check) {
  if (!check) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    return;
  }
  let existing = "";
  try {
    existing = await readFile(path, "utf8");
  } catch {
    // Missing generated artifacts are reported as stale below.
  }
  if (existing !== content) throw new Error(`${path.slice(root.length + 1)} is stale; run npm run inventory:generate`);
}

const mode = process.argv[2];
if (!["generate", "check"].includes(mode)) {
  throw new Error("Usage: node scripts/api-inventory.js <generate|check>");
}

const inventory = buildInventory();
await writeOrCheck(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`, mode === "check");
await writeOrCheck(coveragePath, renderCoverage(inventory), mode === "check");
console.log(`API inventory ${mode === "check" ? "verified" : "generated"} (${inventory.operations.length} mapped operations; completeness remains provisional).`);
