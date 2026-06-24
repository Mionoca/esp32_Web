import axios from "axios";
import { config } from "../config.js";

const NUMERIC_KEYS = ["temperature", "humidity", "gasRaw", "gasVoltageMv"];
const BOOLEAN_KEYS = ["gasAlarm", "vibrationAlarm", "lockState", "cameraState"];
const RISK_TYPES = [
  ["fire", "火灾风险"],
  ["gas", "燃气泄漏风险"],
  ["vibration", "震动/入侵风险"],
  ["environment", "环境异常风险"],
];

function parseRawProperties(row) {
  let props = row?.rawProperties ?? row?.raw_properties;
  if (typeof props === "string") {
    try {
      props = JSON.parse(props);
    } catch {
      props = null;
    }
  }
  return props && typeof props === "object" && !Array.isArray(props) ? props : {};
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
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
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "on", "open", "enabled", "alarm", "yes"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "off", "close", "closed", "disabled", "normal", "no"].includes(normalized)) {
    return false;
  }
  return null;
}

function normalizeRow(row) {
  const props = parseRawProperties(row);
  return {
    reportTime: row?.reportTime || row?.report_time || null,
    temperature: toNumber(firstDefined(props.temperature, props.temp, row?.temperature)),
    humidity: toNumber(firstDefined(props.humidity, row?.humidity)),
    gasRaw: toNumber(firstDefined(props.gasRaw, props.gasAdc, props.gas, row?.gasRaw)),
    gasVoltageMv: toNumber(firstDefined(props.gasVoltageMv, props.gasMv, row?.gasVoltageMv)),
    gasAlarm: toBool(firstDefined(props.gasAlarm, props.gas_alarm)),
    vibrationAlarm: toBool(firstDefined(props.vibrationAlarm, props.alarm, props.setAlarm, row?.vibrationAlarm)),
    lockState: toBool(firstDefined(props.lockState, props.setLock, props.lock, row?.lockState)),
    cameraState: toBool(firstDefined(props.cameraState, props.camera, props.cameraOnline)),
    lastCardUid: firstDefined(props.lastCardUid, props.cardUid, props.uid, row?.lastCardUid) || null,
  };
}

function summarizeNumbers(rows, key) {
  const values = rows.map((row) => row[key]).filter((value) => Number.isFinite(value));
  if (values.length === 0) {
    return null;
  }
  const sum = values.reduce((acc, value) => acc + value, 0);
  const avg = round(sum / values.length);
  const last = values[values.length - 1];
  const first = values[0];
  return {
    avg,
    min: round(Math.min(...values)),
    max: round(Math.max(...values)),
    first: round(first),
    last: round(last),
    deltaFromAvg: round(last - avg),
    trend: round(last - first),
  };
}

function summarizeBooleans(rows, key) {
  const values = rows.map((row) => row[key]).filter((value) => value !== null);
  const trueCount = values.filter(Boolean).length;
  const falseCount = values.length - trueCount;
  return {
    current: rows.at(-1)?.[key] ?? null,
    trueCount,
    falseCount,
    trueRate: values.length ? round(trueCount / values.length, 3) : 0,
  };
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function clampProbability(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(parsed)));
}

function extractJsonObject(text) {
  if (text && typeof text === "object") {
    return text;
  }
  const raw = String(text || "").trim();
  if (!raw) {
    throw new Error("AI response is empty");
  }
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      throw new Error("AI response does not contain JSON");
    }
    return JSON.parse(raw.slice(start, end + 1));
  }
}

export function buildDisasterRiskFeatures(rows = []) {
  const normalizedRows = rows.map(normalizeRow).filter((row) => row.reportTime || Object.values(row).some(Boolean));
  const current = normalizedRows.at(-1) || {};
  const baselines = {};
  const booleanEventRates = {};

  for (const key of NUMERIC_KEYS) {
    baselines[key] = summarizeNumbers(normalizedRows, key);
  }
  for (const key of BOOLEAN_KEYS) {
    booleanEventRates[key] = summarizeBooleans(normalizedRows, key);
  }

  return {
    sampleCount: normalizedRows.length,
    timeRange: {
      start: normalizedRows[0]?.reportTime || null,
      end: current.reportTime || null,
    },
    current: {
      temperature: current.temperature ?? null,
      humidity: current.humidity ?? null,
      gasRaw: current.gasRaw ?? null,
      gasVoltageMv: current.gasVoltageMv ?? null,
      gasAlarm: current.gasAlarm ?? null,
      vibrationAlarm: current.vibrationAlarm ?? null,
      lockState: current.lockState ?? null,
      cameraState: current.cameraState ?? null,
      lastCardUid: current.lastCardUid ?? null,
    },
    baselines,
    booleanEventRates,
    recentRows: normalizedRows.slice(-12),
  };
}

export function normalizeAiRiskResult(content) {
  const parsed = extractJsonObject(content);
  const rawRisks = Array.isArray(parsed.risks) ? parsed.risks : [];
  const usedTypes = new Set();
  const normalizeRisk = (risk, fallbackType, fallbackLabel) => {
    const type = String(risk?.type || fallbackType).trim() || fallbackType;
    usedTypes.add(type);
    return {
      type,
      label: String(risk.label || fallbackLabel),
      probability: clampProbability(risk.probability),
      level: String(risk.level || "low"),
      reason: String(risk.reason || "暂无明显异常"),
    };
  };
  const risks = rawRisks
    .map((risk) => {
      const type = String(risk?.type || "").trim();
      const fallback = RISK_TYPES.find(([riskType]) => riskType === type) || [type || "unknown", "未知风险"];
      return normalizeRisk(risk, fallback[0], fallback[1]);
    })
    .concat(
      RISK_TYPES.filter(([type]) => !usedTypes.has(type)).map(([type, label]) =>
        normalizeRisk({}, type, label)
      )
    );
  const maxRisk = risks.reduce((max, risk) => Math.max(max, risk.probability), 0);
  const suggestions = Array.isArray(parsed.suggestions)
    ? parsed.suggestions.map((item) => String(item).trim()).filter(Boolean).slice(0, 6)
    : [];

  return {
    overallRisk: clampProbability(parsed.overallRisk ?? maxRisk),
    summary: String(parsed.summary || "AI 未给出摘要"),
    risks,
    suggestions,
  };
}

function buildRiskPrompt(features) {
  return [
    "请基于智能收纳箱/物联网设备的传感器历史特征，评估当前灾情风险。",
    "只输出 JSON，不要输出 Markdown，不要解释 JSON 以外的内容。",
    "概率必须是 0-100 的整数；level 只能是 low、medium、high、critical。",
    "必须包含四类 risks：fire、gas、vibration、environment。",
    "字段格式：",
    JSON.stringify({
      overallRisk: 0,
      summary: "一句话总结",
      risks: [
        { type: "fire", label: "火灾风险", probability: 0, level: "low", reason: "依据" },
        { type: "gas", label: "燃气泄漏风险", probability: 0, level: "low", reason: "依据" },
        { type: "vibration", label: "震动/入侵风险", probability: 0, level: "low", reason: "依据" },
        { type: "environment", label: "环境异常风险", probability: 0, level: "low", reason: "依据" },
      ],
      suggestions: ["建议1", "建议2"],
    }),
    "传感器特征：",
    JSON.stringify(features),
  ].join("\n");
}

export function buildMimoRiskRequest(features, model) {
  return {
    model,
    messages: [
      {
        role: "system",
        content:
          "你是物联网安全风险分析助手。你只能根据给定传感器数据做辅助风险评估，不能夸大确定性。输出必须是合法 JSON 对象。",
      },
      { role: "user", content: buildRiskPrompt(features) },
    ],
    temperature: 0.1,
    max_completion_tokens: 4096,
    response_format: { type: "json_object" },
    thinking: { type: "disabled" },
    stream: false,
  };
}

export async function analyzeDisasterRiskWithAi(rows = []) {
  const features = buildDisasterRiskFeatures(rows);
  const url = `${config.ai.baseUrl}/chat/completions`;
  const response = await axios.post(
    url,
    buildMimoRiskRequest(features, config.ai.model),
    {
      timeout: config.ai.timeoutMs,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.ai.apiKey}`,
        "api-key": config.ai.apiKey,
      },
    }
  );

  const content = response.data?.choices?.[0]?.message?.content;
  return {
    ...normalizeAiRiskResult(content),
    provider: config.ai.provider,
    model: config.ai.model,
    generatedAt: new Date().toISOString(),
    usage: response.data?.usage || null,
    features,
  };
}
