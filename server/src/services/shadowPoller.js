import DeviceHistory from "../models/deviceHistory.js";
import { config, getMissingHuaweiConfig } from "../config.js";
import { getDeviceShadow } from "./iotdaService.js";

const TRACKED_FIELDS = [
  "lockState",
  "vibrationAlarm",
  "gasRaw",
  "gasVoltageMv",
  "temperature",
  "humidity",
];

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null);
}

function toBool(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  const normalized = String(value).toLowerCase();
  if (["1", "true", "on", "open", "enabled", "alarm"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "off", "close", "closed", "disabled"].includes(normalized)) {
    return false;
  }
  return null;
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function parseHuaweiTime(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.getTime() : null;
  }

  if (typeof value === "number") {
    return value < 1_000_000_000_000 ? value * 1000 : value;
  }

  const raw = String(value).trim();
  if (!raw) {
    return null;
  }

  // IoTDA common compact UTC format: 20260413T162224Z
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (compact) {
    return Date.UTC(
      Number(compact[1]),
      Number(compact[2]) - 1,
      Number(compact[3]),
      Number(compact[4]),
      Number(compact[5]),
      Number(compact[6])
    );
  }

  const numeric = Number(raw);
  if (Number.isFinite(numeric)) {
    return numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
  }

  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function pickFirstValidTime(...candidates) {
  for (const candidate of candidates) {
    const ms = parseHuaweiTime(candidate);
    if (Number.isFinite(ms)) {
      return ms;
    }
  }
  return null;
}

function getMetadataReportedTime(item) {
  const metaReported = item?.metadata?.reported;
  if (!metaReported || typeof metaReported !== "object") {
    return null;
  }
  for (const value of Object.values(metaReported)) {
    const ms = pickFirstValidTime(value?.timestamp, value?.ts, value?.last_modified_time);
    if (ms) {
      return ms;
    }
  }
  return null;
}

function parseShadowPayload(shadowData) {
  const shadowList = Array.isArray(shadowData?.shadow) ? shadowData.shadow : [];
  const mergedProperties = {};
  let latestTime = null;

  for (const item of shadowList) {
    const reported = item?.reported || {};
    const properties = reported?.properties && typeof reported.properties === "object" ? reported.properties : reported;
    if (properties && typeof properties === "object") {
      Object.assign(mergedProperties, properties);
    }

    const candidateMs = pickFirstValidTime(
      reported?.event_time,
      reported?.eventTime,
      item?.event_time,
      item?.eventTime,
      item?.last_modified_time,
      getMetadataReportedTime(item)
    );
    if (candidateMs && (!latestTime || candidateMs > latestTime)) {
      latestTime = candidateMs;
    }
  }

  if (!latestTime) {
    latestTime = pickFirstValidTime(shadowData?.event_time, shadowData?.eventTime);
  }

  const row = {
    deviceId: config.huawei.deviceId,
    lockState: toBool(firstDefined(mergedProperties.lockState, mergedProperties.setLock, mergedProperties.lock)),
    vibrationAlarm: toBool(
      firstDefined(mergedProperties.vibrationAlarm, mergedProperties.alarm, mergedProperties.setAlarm)
    ),
    gasRaw: toNumber(firstDefined(mergedProperties.gasRaw, mergedProperties.gasAdc, mergedProperties.gas)),
    gasVoltageMv: toNumber(firstDefined(mergedProperties.gasVoltageMv, mergedProperties.gasMv)),
    temperature: toNumber(firstDefined(mergedProperties.temperature, mergedProperties.temp)),
    humidity: toNumber(mergedProperties.humidity),
    rawProperties: mergedProperties,
    reportTime: latestTime ? new Date(latestTime) : null,
  };

  const hasAnyMetric = TRACKED_FIELDS.some((field) => row[field] !== null);
  return hasAnyMetric ? row : null;
}

function isSameTrackedFields(a, b) {
  return TRACKED_FIELDS.every((field) => {
    const left = a?.[field];
    const right = b?.[field];
    if (left === null || left === undefined) {
      return right === null || right === undefined;
    }
    return left === right;
  });
}

function isSameRawProperties(a, b) {
  const left = a?.rawProperties || {};
  const right = b?.rawProperties || {};
  return JSON.stringify(left) === JSON.stringify(right);
}

async function saveLatestShadowToDb() {
  const missing = getMissingHuaweiConfig();
  if (missing.length > 0) {
    return;
  }

  const shadowData = await getDeviceShadow();
  const parsed = parseShadowPayload(shadowData);
  if (!parsed) {
    return;
  }

  const latest = await DeviceHistory.findOne({
    where: { deviceId: config.huawei.deviceId },
    order: [["reportTime", "DESC"]],
  });

  if (latest) {
    const sameValues = isSameTrackedFields(parsed, latest);
    const sameRaw = isSameRawProperties(parsed, latest);
    const hasCloudTime = Boolean(parsed.reportTime);
    const latestMs = latest.reportTime ? Date.parse(latest.reportTime) : 0;
    const parsedMs = parsed.reportTime ? parsed.reportTime.getTime() : 0;

    if (hasCloudTime && parsedMs === latestMs) {
      return;
    }
    if (!hasCloudTime && sameValues && sameRaw) {
      return;
    }
    if (hasCloudTime && parsedMs < latestMs && sameValues && sameRaw) {
      return;
    }
  }

  if (!parsed.reportTime) {
    parsed.reportTime = new Date();
  }

  await DeviceHistory.create(parsed);
}

let pollTimer = null;

export function startShadowPolling() {
  if (!config.polling.enabled) {
    return false;
  }
  if (pollTimer) {
    return true;
  }
  const missing = getMissingHuaweiConfig();
  if (missing.length > 0) {
    return false;
  }

  saveLatestShadowToDb().catch((error) => {
    console.error("[shadow-poller] first fetch failed:", error.message);
  });

  pollTimer = setInterval(() => {
    saveLatestShadowToDb().catch((error) => {
      console.error("[shadow-poller] polling failed:", error.message);
    });
  }, config.polling.intervalMs);
  return true;
}

export function stopShadowPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function restartShadowPolling() {
  stopShadowPolling();
  return startShadowPolling();
}
