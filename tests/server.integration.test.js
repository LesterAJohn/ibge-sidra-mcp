import assert from "node:assert/strict";
import test from "node:test";

import { createMcpServer } from "../src/mcp/server.js";

function setEnv(updates) {
  const previous = {};
  for (const [key, value] of Object.entries(updates)) {
    previous[key] = process.env[key];
    if (value === undefined || value === null) {
      delete process.env[key];
    } else {
      process.env[key] = String(value);
    }
  }

  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  };
}

function createServiceClientMock() {
  const calls = {
    metadata: 0,
    periods: 0,
    localities: 0,
    variable: 0,
    apiVersions: []
  };

  const client = {
    getConnectionInfo() {
      return {
        baseUrl: "https://servicodados.ibge.gov.br/api/v3",
        apiVersion: "v3",
        authRequired: false
      };
    },
    listKnownEndpoints() {
      return [
        { method: "GET", path: "/agregados", tool: "ibge_list_aggregates" },
        { method: "GET", path: "/agregados/{agregado}/metadados", tool: "ibge_get_aggregate_metadata" }
      ];
    },
    async healthCheck() {
      return { ok: true, status: 200, aggregateId: "1705" };
    },
    async listAggregates({ apiVersion = "v3" } = {}) {
      calls.apiVersions.push(apiVersion);
      return { method: "GET", status: 200, data: { apiVersion } };
    },
    async getAggregateMetadata({ aggregateId, apiVersion = "v3" }) {
      calls.metadata += 1;
      calls.apiVersions.push(apiVersion);
      return { method: "GET", status: 200, data: { id: Number(aggregateId), apiVersion } };
    },
    async getAggregatePeriods({ aggregateId, apiVersion = "v3" }) {
      calls.periods += 1;
      calls.apiVersions.push(apiVersion);
      return { method: "GET", status: 200, data: [{ id: aggregateId, apiVersion }] };
    },
    async getAggregateLocalities({ aggregateId, level, apiVersion = "v3" }) {
      calls.localities += 1;
      calls.apiVersions.push(apiVersion);
      return { method: "GET", status: 200, data: [{ id: aggregateId, level, apiVersion }] };
    },
    async getVariableByPeriods(args) {
      calls.variable += 1;
      return { method: "GET", status: 200, data: args };
    },
    async getVariablesByPeriods(args) {
      return { method: "GET", status: 200, data: args };
    },
    async getRecentVariables(args) {
      return { method: "GET", status: 200, data: args };
    },
    async getRecentVariable(args) {
      return { method: "GET", status: 200, data: args };
    },
    async getLegacyValues(args) {
      calls.apiVersions.push("v2");
      return {
        method: "GET",
        apiVersion: "v2",
        path: "/values/t/1705/n1/all/v/355/p/last",
        status: 200,
        data: args
      };
    }
  };

  return { client, calls };
}

async function invokeTool(server, name, args = {}) {
  const registeredTools = server._registeredTools;
  assert.ok(registeredTools[name], `Expected tool ${name} to be registered`);
  const result = await registeredTools[name].handler(args);
  const payload = JSON.parse(result.content[0].text);
  return { result, payload };
}

test("service_health_check returns ok", async () => {
  const restoreEnv = setEnv({ MCP_ADMIN_AUTH_KEY: "" });

  try {
    const { client } = createServiceClientMock();
    const server = createMcpServer({
      name: "ibge-sidra-mcp",
      version: "0.1.0",
      serviceClient: client
    });

    const { payload } = await invokeTool(server, "service_health_check");

    assert.equal(payload.ok, true);
    assert.equal(payload.status, 200);
    assert.equal(payload.data.status, 200);
  } finally {
    restoreEnv();
  }
});

test("IBGE API tools are read-only and do not expose generic or fictional mutations", async () => {
  const restoreEnv = setEnv({ MCP_ADMIN_AUTH_KEY: "super-secret" });

  try {
    const { client, calls } = createServiceClientMock();
    const server = createMcpServer({
      name: "ibge-sidra-mcp",
      version: "0.1.0",
      serviceClient: client
    });

    const metadata = await invokeTool(server, "ibge_get_aggregate_metadata", {
      aggregateId: "1705"
    });
    assert.equal(metadata.payload.ok, true);
    assert.equal(metadata.payload.data.data.id, 1705);
    assert.equal(calls.metadata, 1);
    assert.equal(server._registeredTools.service_suspend_logging, undefined);
    assert.equal(server._registeredTools.service_api_request, undefined);
  } finally {
    restoreEnv();
  }
});

test("service_query_suggestion returns tool schemas and recommended flow", async () => {
  const restoreEnv = setEnv({ MCP_ADMIN_AUTH_KEY: "" });

  try {
    const { client } = createServiceClientMock();
    const server = createMcpServer({
      name: "ibge-sidra-mcp",
      version: "0.1.0",
      serviceClient: client
    });

    const { payload } = await invokeTool(server, "service_query_suggestion", {
      intent: "discover available endpoints and then read car details",
      operationType: "variables"
    });

    assert.equal(payload.ok, true);
    assert.equal(payload.status, 200);
    assert.equal(Array.isArray(payload.data.recommendedOrder), true);
    assert.equal(Array.isArray(payload.data.toolSchemas), true);
    assert.equal(payload.data.summary.operationIsMutating, false);

    const recommendedTools = payload.data.recommendedOrder.map((item) => item.tool);
    assert.ok(recommendedTools.includes("service_connection_info"));
    assert.ok(recommendedTools.includes("service_health_check"));
    assert.ok(recommendedTools.includes("service_list_endpoints"));
    assert.ok(recommendedTools.includes("ibge_get_variable_by_periods"));

    const schemaTools = payload.data.toolSchemas.map((item) => item.name);
    assert.ok(schemaTools.includes("service_connection_info"));
    assert.ok(schemaTools.includes("service_scope_info"));
    assert.ok(schemaTools.includes("service_list_endpoints"));
    assert.ok(schemaTools.includes("service_health_check"));
    assert.ok(schemaTools.includes("ibge_list_aggregates"));
    assert.ok(schemaTools.includes("ibge_get_aggregate_metadata"));
    assert.ok(schemaTools.includes("ibge_get_aggregate_periods"));
    assert.ok(schemaTools.includes("ibge_get_aggregate_localities"));
    assert.ok(schemaTools.includes("ibge_get_variables_by_periods"));
    assert.ok(schemaTools.includes("ibge_get_variable_by_periods"));
    assert.ok(schemaTools.includes("ibge_get_recent_variables"));
    assert.ok(schemaTools.includes("ibge_get_recent_variable"));
    assert.ok(schemaTools.includes("ibge_v2_get_values"));
    assert.ok(!schemaTools.includes("ibge_v2_get_aggregate_metadata"));
  } finally {
    restoreEnv();
  }
});

test("service_query_suggestion explains public read-only API capability", async () => {
  const restoreEnv = setEnv({ MCP_ADMIN_AUTH_KEY: "super-secret" });

  try {
    const { client } = createServiceClientMock();
    const server = createMcpServer({
      name: "skeleton-mcp",
      version: "0.1.0",
      serviceClient: client
    });

    const { payload } = await invokeTool(server, "service_query_suggestion", {
      operationType: "metadata"
    });

    assert.equal(payload.ok, true);
    assert.equal(payload.data.summary.operationIsMutating, false);
    assert.equal(payload.data.summary.adminAuthorizationKeyRequired, false);
    assert.equal(payload.data.recommendedOrder.at(-1).tool, "ibge_get_aggregate_metadata");
  } finally {
    restoreEnv();
  }
});

test("IBGE aggregate tools dispatch only to the scoped service adapter methods", async () => {
  const { client, calls } = createServiceClientMock();
  const server = createMcpServer({
    name: "ibge-sidra-mcp",
    version: "0.1.0",
    serviceClient: client
  });

  const periods = await invokeTool(server, "ibge_get_aggregate_periods", { aggregateId: "1705" });
  const localities = await invokeTool(server, "ibge_get_aggregate_localities", {
    aggregateId: "1705",
    level: "N6"
  });
  const variable = await invokeTool(server, "ibge_get_variable_by_periods", {
    aggregateId: "1705",
    periods: "-6",
    variableIds: "355",
    localities: "BR"
  });

  assert.equal(periods.payload.ok, true);
  assert.equal(localities.payload.data.data[0].level, "N6");
  assert.equal(variable.payload.data.data.variableIds, "355");
  assert.equal(calls.periods, 1);
  assert.equal(calls.localities, 1);
  assert.equal(calls.variable, 1);
});

test("v2 MCP tool selects the legacy values contract while existing v3 tools remain distinct", async () => {
  const { client, calls } = createServiceClientMock();
  const server = createMcpServer({
    name: "ibge-sidra-mcp",
    version: "0.1.0",
    serviceClient: client
  });

  const v2 = await invokeTool(server, "ibge_v2_get_values", {
    aggregateId: "1705",
    level: "N1",
    localities: "all",
    variableIds: "355",
    periods: "last"
  });
  const v3 = await invokeTool(server, "ibge_get_aggregate_metadata", { aggregateId: "1705" });

  assert.equal(v2.payload.data.apiVersion, "v2");
  assert.equal(v2.payload.data.path, "/values/t/1705/n1/all/v/355/p/last");
  assert.equal(v2.payload.data.data.periods, "last");
  assert.equal(v3.payload.data.data.apiVersion, "v3");
  assert.deepEqual(calls.apiVersions, ["v2", "v3"]);
  assert.equal(server._registeredTools.ibge_v2_get_aggregate_metadata, undefined);
});
