const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RESPONSE_BYTES = 12 * 1024 * 1024;
const DEFAULT_RETRY_ATTEMPTS = 2;
const MAX_RETRY_DELAY_MS = 2_000;
const API_BASE_URLS = Object.freeze({
  v2: "https://apisidra.ibge.gov.br/values",
  v3: "https://servicodados.ibge.gov.br/api/v3"
});

const ROUTES = [
  {
    method: "GET",
    path: "/agregados",
    operationId: "listAggregates",
    toolSuffix: "list_aggregates",
    classification: "read-only",
    description: "Lists SIDRA aggregates grouped by survey."
  },
  {
    method: "GET",
    path: "/agregados/{agregado}/metadados",
    operationId: "getAggregateMetadata",
    toolSuffix: "get_aggregate_metadata",
    classification: "read-only",
    description: "Gets metadata for one aggregate."
  },
  {
    method: "GET",
    path: "/agregados/{agregado}/periodos",
    operationId: "getAggregatePeriods",
    toolSuffix: "get_aggregate_periods",
    classification: "read-only",
    description: "Lists available periods for one aggregate."
  },
  {
    method: "GET",
    path: "/agregados/{agregado}/localidades/{nivel}",
    operationId: "getAggregateLocalities",
    toolSuffix: "get_aggregate_localities",
    classification: "read-only",
    description: "Lists localities for an aggregate and geographic level."
  },
  {
    method: "GET",
    path: "/agregados/{agregado}/periodos/{periodos}/variaveis",
    operationId: "getVariablesByPeriods",
    toolSuffix: "get_variables_by_periods",
    classification: "read-only",
    description: "Gets aggregate results for all variables in selected periods."
  },
  {
    method: "GET",
    path: "/agregados/{agregado}/periodos/{periodos}/variaveis/{variavel}",
    operationId: "getVariableByPeriods",
    toolSuffix: "get_variable_by_periods",
    classification: "read-only",
    description: "Gets selected variable results for selected periods."
  },
  {
    method: "GET",
    path: "/agregados/{agregado}/variaveis",
    operationId: "getRecentVariables",
    toolSuffix: "get_recent_variables",
    classification: "read-only",
    description: "Gets the default recent-period result set for all variables."
  },
  {
    method: "GET",
    path: "/agregados/{agregado}/variaveis/{variavel}",
    operationId: "getRecentVariable",
    toolSuffix: "get_recent_variable",
    classification: "read-only",
    description: "Gets the default recent-period result set for selected variables."
  }
];

const V3_OPERATIONS = ROUTES.map((route) => ({
  ...route,
  apiVersion: "v3",
  basePath: "/api/v3",
  tool: `ibge_${route.toolSuffix}`
}));
const LEGACY_VALUES_OPERATION = {
  method: "GET",
  path: "/t/{aggregateId}/n{level}/{localities}/v/{variableIds}/p/{periods}[/c{classificationId}/{categoryIds}]",
  operationId: "getLegacyValues",
  tool: "ibge_v2_get_values",
  classification: "read-only",
  apiContract: "legacy-values",
  description: "Gets SIDRA values through the legacy Values API."
};
const OPERATIONS = [
  ...V3_OPERATIONS,
  { ...LEGACY_VALUES_OPERATION, apiVersion: "v2", basePath: "/values" }
];

function assertApiVersion(value = "v3") {
  if (!Object.hasOwn(API_BASE_URLS, value)) {
    throw Object.assign(new Error("apiVersion must be either v2 or v3"), { status: 400 });
  }
  return value;
}

function assertAggregateId(value) {
  const normalized = String(value ?? "").trim();
  if (!/^\d+$/.test(normalized)) {
    throw Object.assign(new Error("aggregateId must contain only decimal digits"), { status: 400 });
  }
  return normalized;
}

function assertPeriods(value, apiVersion) {
  const normalized = String(value ?? "").trim();
  const period = "(?:-\\d+|\\d{6})";
  if (!new RegExp(`^${period}(?:\\|\\d{6})*$`).test(normalized)) {
    throw Object.assign(
      new Error(`periods for ${apiVersion} must be a negative recent count or YYYYMM values separated by |`),
      { status: 400 }
    );
  }
  if (normalized.startsWith("-") && normalized.includes("|")) {
    throw Object.assign(new Error("Negative recent-period selectors cannot be combined with other periods"), { status: 400 });
  }
  return normalized;
}

function assertVariableIds(value, apiVersion) {
  const normalized = String(value ?? "").trim();
  const valid = apiVersion === "v3"
    ? /^(?:allxp|\d+(?:\|\d+)*)$/i.test(normalized)
    : /^\d+(?:\|\d+)*$/.test(normalized);
  if (!valid) {
    const supported = apiVersion === "v3" ? "numeric IDs separated by |, or allxp" : "numeric IDs separated by |";
    throw Object.assign(new Error(`variableIds for ${apiVersion} must be ${supported}`), { status: 400 });
  }
  return normalized;
}

function assertLevel(value) {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (!/^N[1-9]$/.test(normalized)) {
    throw Object.assign(new Error("level must be an IBGE geographic level such as N1 or N6"), { status: 400 });
  }
  return normalized;
}

function assertLegacyLocalities(value) {
  const normalized = String(value ?? "").trim();
  if (!/^(?:all|\d+(?:,\d+)*)$/i.test(normalized)) {
    throw Object.assign(
      new Error("localities for the legacy Values API must be all or comma-delimited numeric locality IDs"),
      { status: 400 }
    );
  }
  return normalized.toLowerCase() === "all" ? "all" : normalized;
}

function assertLegacyVariableIds(value) {
  const normalized = String(value ?? "").trim();
  if (!/^(?:all|\d+(?:,\d+)*)$/i.test(normalized)) {
    throw Object.assign(
      new Error("variableIds for the legacy Values API must be all or comma-delimited numeric IDs"),
      { status: 400 }
    );
  }
  return normalized.toLowerCase() === "all" ? "all" : normalized;
}

function assertLegacyPeriods(value) {
  const normalized = String(value ?? "").trim();
  if (!/^(?:all|first|last|last\s+[1-9]\d*|\d{4,8})$/i.test(normalized)) {
    throw Object.assign(
      new Error("periods for the legacy Values API must be all, first, last, last N, or one numeric period code"),
      { status: 400 }
    );
  }
  return normalized.toLowerCase();
}

function assertLegacyClassification(classificationId, categoryIds) {
  const hasClassification = classificationId !== undefined && classificationId !== null && classificationId !== "";
  const hasCategories = categoryIds !== undefined && categoryIds !== null && categoryIds !== "";
  if (hasClassification !== hasCategories) {
    throw Object.assign(
      new Error("classificationId and categoryIds must be provided together"),
      { status: 400 }
    );
  }
  if (!hasClassification) return "";
  const normalizedClassificationId = String(classificationId).trim();
  const normalizedCategoryIds = String(categoryIds).trim();
  if (!/^\d+$/.test(normalizedClassificationId) || !/^\d+(?:,\d+)*$/.test(normalizedCategoryIds)) {
    throw Object.assign(
      new Error("classificationId must be numeric and categoryIds must be comma-delimited numeric IDs"),
      { status: 400 }
    );
  }
  return `/c${normalizedClassificationId}/${normalizedCategoryIds}`;
}

function appendQuery(url, { localities, classification, view } = {}) {
  if (localities) url.searchParams.set("localidades", localities);
  if (classification) url.searchParams.set("classificacao", classification);
  if (view) url.searchParams.set("view", view);
  return url;
}

function retryDelay(response, attempt) {
  const header = response?.headers?.get?.("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds)) return Math.min(Math.max(seconds * 1000, 0), MAX_RETRY_DELAY_MS);
    const dateDelay = Date.parse(header) - Date.now();
    if (Number.isFinite(dateDelay)) return Math.min(Math.max(dateDelay, 0), MAX_RETRY_DELAY_MS);
  }
  return Math.min(100 * 2 ** attempt, MAX_RETRY_DELAY_MS);
}

async function readBoundedBody(response, maxBytes) {
  const declaredBytes = Number(response.headers.get("content-length") ?? 0);
  if (declaredBytes > maxBytes) {
    throw Object.assign(new Error("IBGE response exceeds IBGE_SIDRA_MAX_RESPONSE_BYTES"), { status: 502 });
  }

  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw Object.assign(new Error("IBGE response exceeds IBGE_SIDRA_MAX_RESPONSE_BYTES"), { status: 502 });
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseResponse(text, contentType) {
  if (!text) return null;
  if (contentType.includes("application/json")) {
    try {
      return JSON.parse(text);
    } catch {
      throw Object.assign(new Error("IBGE returned malformed JSON"), { status: 502 });
    }
  }
  return text;
}

function validateBaseUrl(value, apiVersion = "v3") {
  const version = assertApiVersion(apiVersion);
  const officialBaseUrl = new URL(API_BASE_URLS[version]);
  const url = new URL(String(value ?? API_BASE_URLS[version]));
  const localHttp = url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  const official = url.protocol === "https:" &&
    url.hostname === officialBaseUrl.hostname &&
    (url.pathname === officialBaseUrl.pathname || url.pathname === `${officialBaseUrl.pathname}/`);
  if ((!official && !localHttp) || url.username || url.password || url.search || url.hash) {
    throw new Error(`IBGE SIDRA ${version} API base must use ${API_BASE_URLS[version]} or an HTTP loopback URL for controlled tests`);
  }
  return url.toString().replace(/\/+$/, "");
}

export class IbgeSidraClient {
  constructor({
    baseUrl = API_BASE_URLS.v3,
    legacyBaseUrl = API_BASE_URLS.v2,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES,
    retryAttempts = DEFAULT_RETRY_ATTEMPTS,
    fetchImpl = fetch
  } = {}) {
    this.baseUrl = validateBaseUrl(baseUrl, "v3");
    this.baseUrls = {
      v2: validateBaseUrl(legacyBaseUrl, "v2"),
      v3: this.baseUrl
    };
    this.timeoutMs = Number(timeoutMs);
    this.maxResponseBytes = Number(maxResponseBytes);
    this.retryAttempts = Number(retryAttempts);
    this.fetchImpl = fetchImpl;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1) {
      throw new Error("IBGE_SIDRA_API_TIMEOUT_MS must be a positive integer");
    }
    if (!Number.isInteger(this.maxResponseBytes) || this.maxResponseBytes < 1024) {
      throw new Error("IBGE_SIDRA_MAX_RESPONSE_BYTES must be an integer of at least 1024");
    }
    if (!Number.isInteger(this.retryAttempts) || this.retryAttempts < 1 || this.retryAttempts > 3) {
      throw new Error("IBGE_SIDRA_RETRY_ATTEMPTS must be an integer between 1 and 3");
    }
  }

  getConnectionInfo() {
    return {
      baseUrl: this.baseUrl,
      apiVersion: "v3",
      supportedApiVersions: ["v2", "v3"],
      apiContracts: { v2: "legacy SIDRA Values API", v3: "IBGE Aggregates API" },
      baseUrls: { ...this.baseUrls },
      authRequired: false,
      timeoutMs: this.timeoutMs,
      maxResponseBytes: this.maxResponseBytes,
      retryAttempts: this.retryAttempts
    };
  }

  listKnownEndpoints() {
    return OPERATIONS.map((operation) => ({ ...operation }));
  }

  async request(path, queryOptions = {}, apiVersion = "v3") {
    const version = assertApiVersion(apiVersion);
    const url = appendQuery(new URL(path.replace(/^\/+/, ""), `${this.baseUrls[version]}/`), queryOptions);
    let lastError;

    for (let attempt = 0; attempt < this.retryAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);
      let response;
      try {
        response = await this.fetchImpl(url, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal
        });
        if (response.ok) {
          const text = await readBoundedBody(response, this.maxResponseBytes);
          const contentType = String(response.headers.get("content-type") ?? "");
          return {
            method: "GET",
            apiVersion: version,
            path: url.pathname,
            status: response.status,
            contentType,
            data: parseResponse(text, contentType)
          };
        }

        const contentType = String(response.headers.get("content-type") ?? "");
        const errorBody = await readBoundedBody(response, Math.min(this.maxResponseBytes, 64 * 1024));
        const details = parseResponse(errorBody, contentType);
        const error = Object.assign(
          new Error(`IBGE API request failed: GET ${url.pathname} -> ${response.status}`),
          { status: response.status, response: details }
        );
        if (attempt + 1 < this.retryAttempts && (response.status === 429 || response.status >= 500)) {
          await new Promise((resolve) => setTimeout(resolve, retryDelay(response, attempt)));
          lastError = error;
          continue;
        }
        throw error;
      } catch (error) {
        lastError = error;
        if (error?.name === "AbortError") {
          lastError = Object.assign(new Error("IBGE API request timed out"), { status: 504 });
        }
        if (attempt + 1 < this.retryAttempts && (error?.name === "AbortError" || !response)) {
          await new Promise((resolve) => setTimeout(resolve, retryDelay(response, attempt)));
          continue;
        }
        throw lastError;
      } finally {
        clearTimeout(timeoutId);
      }
    }
    throw lastError ?? new Error("IBGE API request failed");
  }

  async healthCheck() {
    const response = await this.getAggregateMetadata({ aggregateId: "1705" });
    return {
      ok: true,
      status: response.status,
      endpoint: response.path,
      aggregateId: response.data?.id ?? "1705"
    };
  }

  listAggregates() {
    return this.request("agregados", {}, "v3");
  }

  getAggregateMetadata({ aggregateId }) {
    return this.request(`agregados/${assertAggregateId(aggregateId)}/metadados`, {}, "v3");
  }

  getAggregatePeriods({ aggregateId }) {
    return this.request(`agregados/${assertAggregateId(aggregateId)}/periodos`, {}, "v3");
  }

  getAggregateLocalities({ aggregateId, level }) {
    return this.request(`agregados/${assertAggregateId(aggregateId)}/localidades/${assertLevel(level)}`, {}, "v3");
  }

  getVariablesByPeriods({ aggregateId, periods, ...query }) {
    return this.request(
      `agregados/${assertAggregateId(aggregateId)}/periodos/${encodeURIComponent(assertPeriods(periods, "v3"))}/variaveis`,
      query,
      "v3"
    );
  }

  getVariableByPeriods({ aggregateId, periods, variableIds, ...query }) {
    return this.request(
      `agregados/${assertAggregateId(aggregateId)}/periodos/${encodeURIComponent(assertPeriods(periods, "v3"))}/variaveis/${encodeURIComponent(assertVariableIds(variableIds, "v3"))}`,
      query,
      "v3"
    );
  }

  getRecentVariables({ aggregateId, ...query }) {
    return this.request(`agregados/${assertAggregateId(aggregateId)}/variaveis`, query, "v3");
  }

  getRecentVariable({ aggregateId, variableIds, ...query }) {
    return this.request(
      `agregados/${assertAggregateId(aggregateId)}/variaveis/${encodeURIComponent(assertVariableIds(variableIds, "v3"))}`,
      query,
      "v3"
    );
  }

  getLegacyValues({ aggregateId, level, localities, variableIds, periods, classificationId, categoryIds }) {
    const table = assertAggregateId(aggregateId);
    const normalizedLevel = assertLevel(level).slice(1);
    const localitySelector = assertLegacyLocalities(localities);
    const variableSelector = assertLegacyVariableIds(variableIds);
    const periodSelector = assertLegacyPeriods(periods);
    const classification = assertLegacyClassification(classificationId, categoryIds);
    const path = [
      "t", table,
      `n${normalizedLevel}`, localitySelector,
      "v", variableSelector,
      "p", periodSelector
    ].join("/") + classification;
    return this.request(path, {}, "v2");
  }
}

export const IBGE_SIDRA_OPERATIONS = OPERATIONS;
