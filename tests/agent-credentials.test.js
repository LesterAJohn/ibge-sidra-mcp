import assert from "node:assert/strict";
import test from "node:test";

import { getVaultCredentialPath } from "../src/config/vaultCredentialPath.js";
import { createMcpServer } from "../src/mcp/server.js";
import { VaultService } from "../src/services/vault.js";

function setEnv(updates) {
  const previous = {};
  for (const [key, value] of Object.entries(updates)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = String(value);
  }
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

async function invokeTool(server, name, args = {}) {
  const result = await server._registeredTools[name].handler(args);
  return { result, payload: JSON.parse(result.content[0].text) };
}

test("inference credential Vault paths are isolated by MCP namespace, tenant, principal type, and principal ID", () => {
  const userA = getVaultCredentialPath("ibge-sidra-mcp", {
    tenantId: "tenant-a",
    principalType: "user",
    principalId: "user-a"
  }, "inference/provider");
  const userB = getVaultCredentialPath("ibge-sidra-mcp", {
    tenantId: "tenant-a",
    principalType: "user",
    principalId: "user-b"
  }, "inference/provider");
  const accountA = getVaultCredentialPath("ibge-sidra-mcp", {
    tenantId: "tenant-a",
    principalType: "account",
    principalId: "user-a"
  }, "inference/provider");

  assert.equal(userA, "ibge-sidra-mcp/tenants/tenant-a/users/user-a/credentials/inference/provider");
  assert.notEqual(userA, userB);
  assert.notEqual(userA, accountA);
  assert.throws(() => getVaultCredentialPath("ibge-sidra-mcp", {
    tenantId: "tenant-a",
    principalType: "user",
    principalId: "user-a"
  }, "../other"), /safe relative Vault path/);
});

test("credential create, inspect, rotate, and delete require admin auth and redact stored values", async () => {
  const restoreEnv = setEnv({ MCP_ADMIN_AUTH_KEY: "local-admin-key", MCP_AUTHZ_MODE: "admin-key" });
  const values = new Map();
  const versions = new Map();
  const deletedAt = new Map();
  const vaultService = {
    async getSecretMetadata(path) {
      return versions.has(path) ? {
        currentVersion: versions.get(path),
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-02T00:00:00Z",
        deletedAt: deletedAt.get(path) ?? null,
        destroyed: false
      } : null;
    },
    async setSecret(path, value) {
      values.set(path, value);
      versions.set(path, (versions.get(path) ?? 0) + 1);
      deletedAt.delete(path);
      return { ok: true };
    },
    async deleteSecret(path) {
      values.delete(path);
      deletedAt.set(path, "2026-12-03T00:00:00Z");
      return { ok: true };
    }
  };
  const serviceClient = {
    getConnectionInfo: () => ({ apiVersion: "v3", authRequired: false }),
    listKnownEndpoints: () => [],
    healthCheck: async () => ({ ok: true, status: 200 }),
    listAggregates: async () => ({ status: 200, data: [] }),
    getAggregateMetadata: async () => ({ status: 200, data: {} }),
    getAggregatePeriods: async () => ({ status: 200, data: [] }),
    getAggregateLocalities: async () => ({ status: 200, data: [] }),
    getVariablesByPeriods: async () => ({ status: 200, data: [] }),
    getVariableByPeriods: async () => ({ status: 200, data: [] }),
    getRecentVariables: async () => ({ status: 200, data: [] }),
    getRecentVariable: async () => ({ status: 200, data: [] })
  };

  try {
    const server = createMcpServer({
      name: "ibge-sidra-mcp",
      version: "0.1.0",
      serviceClient,
      vaultService
    });

    const denied = await invokeTool(server, "agent_credential_put", {
      credentialRef: "inference/provider",
      credential: "secret-value"
    });
    assert.equal(denied.result.isError, true);
    assert.equal(denied.payload.status, 401);

    const invalidRef = await invokeTool(server, "agent_credential_put", {
      credentialRef: "../outside",
      credential: "secret-value",
      authorizationKey: "local-admin-key"
    });
    assert.equal(invalidRef.result.isError, true);
    assert.equal(invalidRef.payload.status, 400);

    const created = await invokeTool(server, "agent_credential_put", {
      credentialRef: "inference/provider",
      credential: "secret-value",
      authorizationKey: "local-admin-key"
    });
    assert.equal(created.payload.data.operation, "created");
    assert.equal(JSON.stringify(created.payload).includes("secret-value"), false);
    assert.equal(values.size, 1);

    const updated = await invokeTool(server, "agent_credential_put", {
      credentialRef: "inference/provider",
      credential: "updated-secret-value",
      authorizationKey: "local-admin-key"
    });
    assert.equal(updated.payload.data.operation, "updated");
    assert.equal(updated.payload.data.version, 2);
    assert.equal(JSON.stringify(updated.payload).includes("updated-secret-value"), false);

    const deniedRotation = await invokeTool(server, "agent_credential_rotate", {
      credentialRef: "inference/provider",
      credential: "unauthorized-secret"
    });
    assert.equal(deniedRotation.result.isError, true);
    assert.equal(deniedRotation.payload.status, 401);

    const deniedDeletion = await invokeTool(server, "agent_credential_delete", {
      credentialRef: "inference/provider"
    });
    assert.equal(deniedDeletion.result.isError, true);
    assert.equal(deniedDeletion.payload.status, 401);

    const inspected = await invokeTool(server, "agent_credential_inspect", {
      credentialRef: "inference/provider"
    });
    assert.equal(inspected.payload.data.exists, true);
    assert.equal(inspected.payload.data.version, 2);
    assert.equal(JSON.stringify(inspected.payload).includes("updated-secret-value"), false);

    const rotated = await invokeTool(server, "agent_credential_rotate", {
      credentialRef: "inference/provider",
      credential: "new-secret-value",
      authorizationKey: "local-admin-key"
    });
    assert.equal(rotated.payload.data.rotated, true);
    assert.equal(rotated.payload.data.version, 3);
    assert.equal(JSON.stringify(rotated.payload).includes("new-secret-value"), false);

    const deleted = await invokeTool(server, "agent_credential_delete", {
      credentialRef: "inference/provider",
      authorizationKey: "local-admin-key"
    });
    assert.equal(deleted.payload.data.deleted, true);
    assert.equal(values.size, 0);

    const inspectedAfterDelete = await invokeTool(server, "agent_credential_inspect", {
      credentialRef: "inference/provider"
    });
    assert.equal(inspectedAfterDelete.payload.data.exists, false);
    assert.equal(inspectedAfterDelete.payload.data.deletedAt, "2026-12-03T00:00:00Z");

    const rotationAfterDelete = await invokeTool(server, "agent_credential_rotate", {
      credentialRef: "inference/provider",
      credential: "another-secret",
      authorizationKey: "local-admin-key"
    });
    assert.equal(rotationAfterDelete.result.isError, true);
    assert.equal(rotationAfterDelete.payload.status, 404);
  } finally {
    restoreEnv();
  }
});

test("Vault KV v2 metadata identifies the current version and soft-delete state without reading secret data", async () => {
  const service = new VaultService({
    endpoint: "http://127.0.0.1:8200",
    token: "",
    kvMount: "secret"
  });
  service.client = {
    async read(path) {
      assert.equal(path, "secret/metadata/tenant-a/users/user-a/credentials/provider/key");
      return {
        data: {
          current_version: 3,
          created_time: "2026-12-01T00:00:00Z",
          updated_time: "2026-12-03T00:00:00Z",
          versions: {
            "3": {
              created_time: "2026-12-03T00:00:00Z",
              deletion_time: "2026-12-04T00:00:00Z",
              destroyed: false
            }
          }
        }
      };
    }
  };

  const metadata = await service.getSecretMetadata("tenant-a/users/user-a/credentials/provider/key");
  assert.equal(metadata.currentVersion, 3);
  assert.equal(metadata.deletedAt, "2026-12-04T00:00:00Z");
  assert.equal(metadata.destroyed, false);
  assert.equal(Object.hasOwn(metadata, "data"), false);
});
