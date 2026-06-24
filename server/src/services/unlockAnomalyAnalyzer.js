import axios from "axios";
import { config } from "../config.js";

const BEIJING_TIME_ZONE = "Asia/Shanghai";
const NIGHT_START_HOUR = 23;
const NIGHT_END_HOUR = 6;
const VALID_LEVELS = new Set(["low", "medium", "high", "critical"]);

const beijingPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: BEIJING_TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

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
  if (["1", "true", "on", "open", "enabled", "locked", "yes"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "off", "close", "closed", "disabled", "unlocked", "no"].includes(normalized)) {
    return false;
  }
  return null;
}

function normalizeRow(row) {
  const props = parseRawProperties(row);
  return {
    id: row?.id ?? null,
    deviceId: row?.deviceId || row?.device_id || "",
    reportTime: row?.reportTime || row?.report_time || null,
    lockState: toBool(firstDefined(props.lockState, props.setLock, props.lock, row?.lockState)),
    cardUid: firstDefined(props.lastCardUid, props.cardUid, props.uid, row?.lastCardUid) || "",
  };
}

function toIsoString(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

function getBeijingTimeParts(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const parts = Object.fromEntries(beijingPartsFormatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: parts.weekday || "",
  };
}

function isNightUnlockTime(value) {
  const parts = getBeijingTimeParts(value);
  if (!parts) {
    return false;
  }
  return parts.hour >= NIGHT_START_HOUR || parts.hour < NIGHT_END_HOUR;
}

function normalizeLevel(level, fallback = "medium") {
  const normalized = String(level || "").trim().toLowerCase();
  return VALID_LEVELS.has(normalized) ? normalized : fallback;
}

function extractJsonObject(text) {
  if (text && typeof text === "object") {
    return text;
  }
  const raw = String(text || "").trim();
  if (!raw) {
    throw new Error("AI unlock anomaly response is empty");
  }
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) {
      throw new Error("AI unlock anomaly response does not contain JSON");
    }
    return JSON.parse(raw.slice(start, end + 1));
  }
}

export function detectUnlockEvents(rows = []) {
  const normalizedRows = rows
    .map(normalizeRow)
    .filter((row) => row.reportTime)
    .sort((a, b) => new Date(a.reportTime).getTime() - new Date(b.reportTime).getTime());
  const events = [];

  for (let index = 1; index < normalizedRows.length; index += 1) {
    const previous = normalizedRows[index - 1];
    const current = normalizedRows[index];
    if (previous.lockState === true && current.lockState === false) {
      const unlockTime = toIsoString(current.reportTime);
      if (!unlockTime) {
        continue;
      }
      const beijingParts = getBeijingTimeParts(unlockTime);
      events.push({
        eventId: String(current.id || unlockTime),
        historyId: current.id,
        deviceId: current.deviceId,
        unlockTime,
        cardUid: current.cardUid,
        hour: beijingParts?.hour ?? null,
        minute: beijingParts?.minute ?? null,
        weekday: beijingParts?.weekday || "",
      });
    }
  }

  return events;
}

export function buildNightUnlockAnomalies(events = []) {
  return events
    .filter((event) => isNightUnlockTime(event.unlockTime))
    .map((event) => ({
      ...event,
      anomalyType: "night_rule",
      level: "high",
      reason: "开锁时间处于 23:00 至次日 06:00 的夜间异常时段",
      aiSummary: "",
      evidence: {
        rule: "night_window",
        window: "23:00-06:00",
        timeZone: BEIJING_TIME_ZONE,
      },
    }));
}

export function normalizeAiUnlockAnomalyResult(content) {
  const parsed = extractJsonObject(content);
  const anomalies = Array.isArray(parsed.anomalies)
    ? parsed.anomalies
        .filter((item) => item?.isAnomaly === true)
        .map((item) => ({
          eventId: String(item.eventId || "").trim(),
          anomalyType: "ai_habit",
          level: normalizeLevel(item.level),
          reason: String(item.reason || "开锁时间偏离历史习惯").trim(),
        }))
        .filter((item) => item.eventId)
    : [];

  return {
    summary: String(parsed.summary || "AI 未给出开锁习惯分析摘要").trim(),
    anomalies,
  };
}

function countBy(values) {
  const counts = {};
  for (const value of values) {
    const key = String(value ?? "");
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function buildUnlockHabitFeatures(events) {
  const recentEvents = events.slice(-80);
  return {
    sampleCount: events.length,
    nightWindow: "23:00-06:00",
    timeZone: BEIJING_TIME_ZONE,
    hourCounts: countBy(events.map((event) => event.hour)),
    weekdayCounts: countBy(events.map((event) => event.weekday)),
    cardCounts: countBy(events.map((event) => event.cardUid || "unknown")),
    recentEvents,
  };
}

function buildUnlockHabitPrompt(features) {
  return [
    "请根据智能收纳箱历史开锁事件，判断哪些开锁事件偏离用户的常用开锁时间习惯。",
    "只输出合法 JSON 对象，不要 Markdown，不要代码块。",
    "只把明显偏离历史习惯的事件标为异常；样本少时要保守。",
    "level 只能是 low、medium、high、critical。",
    "输出格式：",
    JSON.stringify({
      summary: "一句话总结用户开锁习惯和异常情况",
      anomalies: [
        {
          eventId: "事件ID",
          isAnomaly: true,
          level: "medium",
          reason: "为什么该开锁时间偏离习惯",
        },
      ],
    }),
    "历史开锁特征：",
    JSON.stringify(features),
  ].join("\n");
}

export function buildMimoUnlockHabitRequest(features, model) {
  return {
    model,
    messages: [
      {
        role: "system",
        content: "你是物联网门锁开锁习惯分析助手。输出必须是合法 JSON 对象。",
      },
      { role: "user", content: buildUnlockHabitPrompt(features) },
    ],
    temperature: 0.1,
    max_completion_tokens: 2048,
    response_format: { type: "json_object" },
    thinking: { type: "disabled" },
    stream: false,
  };
}

export async function analyzeUnlockHabitWithAi(events = []) {
  const features = buildUnlockHabitFeatures(events);
  const response = await axios.post(
    `${config.ai.baseUrl}/chat/completions`,
    buildMimoUnlockHabitRequest(features, config.ai.model),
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
    ...normalizeAiUnlockAnomalyResult(content),
    usage: response.data?.usage || null,
    features,
  };
}
