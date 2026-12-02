import assert from "node:assert/strict";
import test from "node:test";

import { env } from "../src/config/env.js";
import { IBGE_SIDRA_OPERATIONS, IbgeSidraClient } from "../src/services/ibgeSidra.js";

function jsonResponse(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...headers }
  });
}

test("service defaults to IBGE server identity and native TLS off", () => {
  assert.equal(env.mcpServerName, "ibge-sidra-mcp");
  assert.equal(env.namespace.mcpName, "ibge-sidra-mcp");
  assert.equal(env.namespace.postgres, "ibge_sidra_mcp");
  assert.equal(env.transport.http.tls.enabled, false);
  assert.equal(env.ibgeSidra.baseUrl, "https://servicodados.ibge.gov.br/api/v3");
  const client = new IbgeSidraClient();
  assert.deepEqual(client.getConnectionInfo().baseUrls, {
    v2: "https://apisidra.ibge.gov.br/values",
    v3: "https://servicodados.ibge.gov.br/api/v3"
  });
});

test("adapter maps all inventoried v3 read route families to GET without forwarding credentials", async () => {
  const seen = [];
  const client = new IbgeSidraClient({
    fetchImpl: async (url, options) => {
      seen.push({ url: new URL(url), options });
      return jsonResponse([{ id: "355" }]);
    }
  });

  await client.listAggregates();
  await client.getAggregateMetadata({ aggregateId: "1705" });
  await client.getAggregatePeriods({ aggregateId: "1705" });
  await client.getAggregateLocalities({ aggregateId: "1705", level: "N6" });
  await client.getVariablesByPeriods({
    aggregateId: "1705",
    periods: "202001|202002|202003",
    localities: "BR",
    classification: "315[0]",
    view: "flat"
  });
  await client.getVariableByPeriods({
    aggregateId: "1705",
    periods: "-6",
    variableIds: "355|356",
    localities: "N6[3550308]"
  });
  await client.getRecentVariables({ aggregateId: "1705" });
  await client.getRecentVariable({ aggregateId: "1705", variableIds: "355" });

  assert.equal(seen.length, IBGE_SIDRA_OPERATIONS.filter(({ apiVersion }) => apiVersion === "v3").length);
  assert.deepEqual(seen.map(({ url }) => url.pathname), [
    "/api/v3/agregados",
    "/api/v3/agregados/1705/metadados",
    "/api/v3/agregados/1705/periodos",
    "/api/v3/agregados/1705/localidades/N6",
    "/api/v3/agregados/1705/periodos/202001%7C202002%7C202003/variaveis",
    "/api/v3/agregados/1705/periodos/-6/variaveis/355%7C356",
    "/api/v3/agregados/1705/variaveis",
    "/api/v3/agregados/1705/variaveis/355"
  ]);
  assert.equal(seen[4].url.searchParams.get("localidades"), "BR");
  assert.equal(seen[4].url.searchParams.get("classificacao"), "315[0]");
  assert.ok(seen.every(({ options }) => options.method === "GET"));
  assert.ok(seen.every(({ options }) => !Object.hasOwn(options.headers, "Authorization")));
});

test("adapter builds the legacy v2 Values API path and its path selectors", async () => {
  const seen = [];
  const client = new IbgeSidraClient({
    fetchImpl: async (url, options) => {
      seen.push({ url: new URL(url), options });
      return jsonResponse([]);
    }
  });

  await client.getLegacyValues({
    aggregateId: "1705",
    level: "N1",
    localities: "all",
    variableIds: "355",
    periods: "202001",
    classificationId: "315",
    categoryIds: "7169"
  });
  await client.getLegacyValues({
    aggregateId: "1705",
    level: "N6",
    localities: "3550308",
    variableIds: "355,356",
    periods: "last 6"
  });

  assert.deepEqual(seen.map(({ url }) => `${url.origin}${url.pathname}`), [
    "https://apisidra.ibge.gov.br/values/t/1705/n1/all/v/355/p/202001/c315/7169",
    "https://apisidra.ibge.gov.br/values/t/1705/n6/3550308/v/355,356/p/last%206"
  ]);
  assert.equal(seen[0].url.search, "");
  assert.equal(seen[1].url.search, "");
  assert.ok(seen.every(({ options }) => options.method === "GET"));
  assert.throws(() => client.getLegacyValues({
    aggregateId: "1705", level: "N1", localities: "BR", variableIds: "355", periods: "last"
  }), /localities for the legacy Values API/);
  assert.throws(() => client.getLegacyValues({
    aggregateId: "1705", level: "N1", localities: "all", variableIds: "355", periods: "-6"
  }), /periods for the legacy Values API/);
  assert.throws(() => client.getLegacyValues({
    aggregateId: "1705", level: "N1", localities: "all", variableIds: "allxp", periods: "last"
  }), /variableIds for the legacy Values API/);
  assert.throws(() => client.getLegacyValues({
    aggregateId: "1705", level: "N1", localities: "all", variableIds: "355",
    periods: "last", classificationId: "315"
  }), /must be provided together/);
  assert.throws(() => client.getLegacyValues({
    aggregateId: "1705", level: "N1", localities: "all", variableIds: "355",
    periods: "last", classificationId: "../315", categoryIds: "7169"
  }), /classificationId must be numeric/);

  const unavailableCalls = [];
  const unavailableV2 = new IbgeSidraClient({
    retryAttempts: 1,
    fetchImpl: async (url) => {
      unavailableCalls.push(new URL(url).pathname);
      return jsonResponse({ error: "not found" }, 404);
    }
  });
  await assert.rejects(
    unavailableV2.getLegacyValues({
      aggregateId: "1705", level: "N1", localities: "all",
      variableIds: "355", periods: "last"
    }),
    (error) => error.status === 404
  );
  assert.deepEqual(unavailableCalls, ["/values/t/1705/n1/all/v/355/p/last"]);
});

test("v3 allxp selector remains distinct and does not fall back to v2", async () => {
  const seen = [];
  const client = new IbgeSidraClient({
    fetchImpl: async (url) => {
      seen.push(new URL(url));
      return jsonResponse([]);
    }
  });
  await client.getVariableByPeriods({
    aggregateId: "1705",
    periods: "202001",
    variableIds: "allxp",
    apiVersion: "v3"
  });
  assert.equal(seen[0].pathname, "/api/v3/agregados/1705/periodos/202001/variaveis/allxp");
});

test("adapter retries bounded transient GET failures and returns parsed data", async () => {
  let attempts = 0;
  const client = new IbgeSidraClient({
    retryAttempts: 2,
    fetchImpl: async () => {
      attempts += 1;
      return attempts === 1
        ? jsonResponse({ message: "rate limited" }, 429, { "retry-after": "0" })
        : jsonResponse([{ id: "ok" }]);
    }
  });

  const result = await client.listAggregates();
  assert.equal(attempts, 2);
  assert.equal(result.status, 200);
  assert.equal(result.data[0].id, "ok");
});

test("adapter rejects unsafe destinations and path/query injection", async () => {
  assert.throws(() => new IbgeSidraClient({ baseUrl: "https://example.com/api/v3" }), /must use https/);
  assert.throws(() => new IbgeSidraClient({ baseUrl: "https://user:pass@servicodados.ibge.gov.br/api/v3" }), /must use https/);
  const client = new IbgeSidraClient({ fetchImpl: async () => jsonResponse([]) });
  assert.throws(() => client.getAggregateMetadata({ aggregateId: "../other" }), /decimal digits/);
  assert.throws(() => client.getAggregateLocalities({ aggregateId: "1705", level: "N6/../../x" }), /geographic level/);
  assert.throws(() => client.getVariableByPeriods({
    aggregateId: "1705",
    periods: "-6|202001",
    variableIds: "355"
  }), /Negative recent-period selectors cannot be combined/);
  assert.throws(() => client.getRecentVariable({ aggregateId: "1705", variableIds: "../../secret" }), /variableIds/);
});

test("adapter reports upstream errors, timeouts, malformed JSON, and bounded response overflow", async () => {
  const unavailable = new IbgeSidraClient({
    retryAttempts: 1,
    fetchImpl: async () => jsonResponse({ error: "unavailable" }, 503)
  });
  await assert.rejects(unavailable.listAggregates(), (error) => error.status === 503);

  const timeout = new IbgeSidraClient({
    retryAttempts: 1,
    fetchImpl: async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    }
  });
  await assert.rejects(timeout.listAggregates(), (error) => error.status === 504);

  const malformed = new IbgeSidraClient({
    retryAttempts: 1,
    fetchImpl: async () => new Response("{", { status: 200, headers: { "content-type": "application/json" } })
  });
  await assert.rejects(malformed.listAggregates(), /malformed JSON/);

  const tooLarge = new IbgeSidraClient({
    retryAttempts: 1,
    maxResponseBytes: 1024,
    fetchImpl: async () => new Response("x".repeat(1025), { status: 200, headers: { "content-type": "text/plain" } })
  });
  await assert.rejects(tooLarge.listAggregates(), /exceeds IBGE_SIDRA_MAX_RESPONSE_BYTES/);
});
