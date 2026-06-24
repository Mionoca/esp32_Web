import dotenv from "dotenv";

dotenv.config();

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function parseNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

const region = process.env.HUAWEI_REGION || "cn-north-4";
const iamEndpointFromRegion = `https://iam.${region}.myhuaweicloud.com`;

export const config = {
  port: parseNumber(process.env.PORT, 3000),
  db: {
    host: process.env.DB_HOST || "127.0.0.1",
    port: parseNumber(process.env.DB_PORT, 3306),
    name: process.env.DB_NAME || "iot_monitor",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  },
  polling: {
    enabled: parseBoolean(process.env.ENABLE_SHADOW_POLLING, true),
    intervalMs: parseNumber(process.env.POLL_INTERVAL_MS, 1000),
  },
  huawei: {
    region,
    iamEndpoint: normalizeUrl(process.env.HUAWEI_IAM_ENDPOINT || iamEndpointFromRegion),
    iamUsername: process.env.HUAWEI_IAM_USERNAME || "",
    iamPassword: process.env.HUAWEI_IAM_PASSWORD || "",
    iamDomainId: process.env.HUAWEI_IAM_DOMAIN_ID || "",
    iamDomainName: process.env.HUAWEI_IAM_DOMAIN_NAME || "",
    iotdaEndpoint: normalizeUrl(process.env.HUAWEI_IOTDA_ENDPOINT),
    projectId: process.env.HUAWEI_PROJECT_ID || "",
    deviceId: process.env.HUAWEI_DEVICE_ID || "",
    serviceId: process.env.HUAWEI_SERVICE_ID || "savebox_state",
  },
  ai: {
    provider: process.env.AI_PROVIDER || "mimo",
    baseUrl: normalizeUrl(process.env.AI_BASE_URL || "https://api.xiaomimimo.com/v1"),
    apiKey: process.env.AI_API_KEY || "",
    model: process.env.AI_MODEL || "mimo-v2.5",
    timeoutMs: parseNumber(process.env.AI_TIMEOUT_MS, 20000),
    maxHistory: parseNumber(process.env.AI_MAX_HISTORY, 120),
  },
};

export function getMissingHuaweiConfig() {
  const requiredEntries = [
    ["HUAWEI_IAM_USERNAME", config.huawei.iamUsername],
    ["HUAWEI_IAM_PASSWORD", config.huawei.iamPassword],
    ["HUAWEI_IOTDA_ENDPOINT", config.huawei.iotdaEndpoint],
    ["HUAWEI_DEVICE_ID", config.huawei.deviceId],
  ];

  const missing = requiredEntries.filter(([, value]) => !value).map(([key]) => key);
  if (!config.huawei.iamDomainId && !config.huawei.iamDomainName) {
    missing.push("HUAWEI_IAM_DOMAIN_ID or HUAWEI_IAM_DOMAIN_NAME");
  }
  return missing;
}

export function hasHuaweiConfig() {
  return getMissingHuaweiConfig().length === 0;
}

export function getMissingAiConfig() {
  const requiredEntries = [
    ["AI_API_KEY", config.ai.apiKey],
    ["AI_BASE_URL", config.ai.baseUrl],
    ["AI_MODEL", config.ai.model],
  ];
  return requiredEntries.filter(([, value]) => !value).map(([key]) => key);
}

export function hasAiConfig() {
  return getMissingAiConfig().length === 0;
}

export function assertRequiredHuaweiConfig() {
  const missing = getMissingHuaweiConfig();
  if (missing.length > 0) {
    throw new Error(`Missing required Huawei env vars: ${missing.join(", ")}`);
  }
}

export function updateHuaweiConfig(next = {}) {
  const updates = Object.fromEntries(
    Object.entries(next).filter(([, value]) => value !== undefined)
  );
  if (Object.prototype.hasOwnProperty.call(updates, "iamEndpoint")) {
    updates.iamEndpoint = normalizeUrl(updates.iamEndpoint);
  }
  if (Object.prototype.hasOwnProperty.call(updates, "iotdaEndpoint")) {
    updates.iotdaEndpoint = normalizeUrl(updates.iotdaEndpoint);
  }

  Object.assign(config.huawei, updates);

  if (!config.huawei.iamEndpoint) {
    const effectiveRegion = config.huawei.region || "cn-north-4";
    config.huawei.iamEndpoint = `https://iam.${effectiveRegion}.myhuaweicloud.com`;
  }

  return config.huawei;
}

export function getHuaweiConfigPublic() {
  return {
    region: config.huawei.region,
    iamEndpoint: config.huawei.iamEndpoint,
    iamUsername: config.huawei.iamUsername,
    iamDomainId: config.huawei.iamDomainId,
    iamDomainName: config.huawei.iamDomainName,
    iotdaEndpoint: config.huawei.iotdaEndpoint,
    projectId: config.huawei.projectId,
    deviceId: config.huawei.deviceId,
    serviceId: config.huawei.serviceId,
    hasPassword: Boolean(config.huawei.iamPassword),
  };
}

export function getAiConfigPublic() {
  return {
    provider: config.ai.provider,
    baseUrl: config.ai.baseUrl,
    model: config.ai.model,
    configured: hasAiConfig(),
  };
}
