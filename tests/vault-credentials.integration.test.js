import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { VaultService } from "../src/services/vault.js";

const address = process.env.VAULT_TEST_ADDR;
const token = process.env.VAULT_TEST_TOKEN;

test("opt-in real Vault KV v2 credential persistence, metadata, scope isolation, and soft deletion", {
  skip: !address || !token
}, async () => {
  const vault = new VaultService({
    endpoint: address,
    token,
    kvMount: process.env.VAULT_TEST_KV_MOUNT ?? "secret"
  });
  const base = `ibge-sidra-mcp/ci/${randomUUID()}`;
  const userAPath = `${base}/users/user-a/credentials/provider/key`;
  const userBPath = `${base}/users/user-b/credentials/provider/key`;

  try {
    await vault.setSecret(userAPath, { apiKey: "controlled-test-credential" });
    const stored = await vault.getSecret(userAPath);
    assert.deepEqual(stored, { apiKey: "controlled-test-credential" });
    assert.equal(await vault.getSecret(userBPath).catch(() => null), null);

    const metadata = await vault.getSecretMetadata(userAPath);
    assert.equal(metadata.currentVersion, 1);
    assert.equal(metadata.deletedAt, null);
    assert.equal(metadata.destroyed, false);

    await vault.deleteSecret(userAPath);
    const deletedMetadata = await vault.getSecretMetadata(userAPath);
    assert.equal(deletedMetadata.currentVersion, 1);
    assert.ok(deletedMetadata.deletedAt);
    assert.equal(deletedMetadata.destroyed, false);
  } finally {
    // The test uses a unique path and soft-deletes its current KV version.
    await vault.deleteSecret(userAPath).catch(() => undefined);
  }
});
