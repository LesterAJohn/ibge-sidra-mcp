const required = ["MCP_AGENT_TEST_DATABASE_URL", "VAULT_TEST_ADDR", "VAULT_TEST_TOKEN"];
const missing = required.filter((name) => !process.env[name]);

if (missing.length) {
  console.error(
    `Required disposable integration services are not configured. Set: ${missing.join(", ")}`
  );
  process.exit(1);
}

console.log("Required Postgres and Vault integration test settings are present.");
