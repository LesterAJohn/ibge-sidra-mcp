import { normalizeVaultNamespace } from "./namespace.js";
import {
  normalizePrincipalIdForPath,
  normalizePrincipalType,
  normalizeTenantIdForPath
} from "./scope.js";

export function validateCredentialRef(value) {
  const reference = String(value ?? "").trim();
  if (!reference || reference.startsWith("/") || reference.split("/").some((part) =>
    !part || part === "." || part === ".."
  ) || !/^[a-zA-Z0-9._/-]+$/.test(reference)) {
    throw Object.assign(new Error("credentialRef must be a safe relative Vault path"), { status: 400 });
  }
  return reference;
}

export function getVaultCredentialPath(mcpServerName, scope, credentialRef) {
  const tenantId = normalizeTenantIdForPath(scope?.tenantId);
  const principalType = normalizePrincipalType(scope?.principalType);
  const principalId = normalizePrincipalIdForPath(scope?.principalId);
  const principalCollection = principalType === "account" ? "accounts" : "users";
  return `${normalizeVaultNamespace(mcpServerName)}/tenants/${tenantId}/${principalCollection}/${principalId}/credentials/${validateCredentialRef(credentialRef)}`;
}
