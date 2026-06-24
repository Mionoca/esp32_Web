import { Router } from "express";
import DeviceHistory from "../models/deviceHistory.js";
import UnlockAnomaly from "../models/unlockAnomaly.js";
import { config, getAiConfigPublic, getMissingAiConfig } from "../config.js";
import { analyzeDisasterRiskWithAi } from "../services/riskAnalyzer.js";
import {
  analyzeUnlockHabitWithAi,
  buildNightUnlockAnomalies,
  detectUnlockEvents,
} from "../services/unlockAnomalyAnalyzer.js";

const router = Router();

function getDeviceWhere() {
  return config.huawei.deviceId ? { deviceId: config.huawei.deviceId } : undefined;
}

async function loadHistoryRows(limit = 500) {
  const where = getDeviceWhere();
  const rows = await DeviceHistory.findAll({
    where,
    order: [["reportTime", "DESC"]],
    limit,
  });
  return rows.reverse();
}

async function recordUnlockAnomalies(anomalies = [], aiSummary = "") {
  let created = 0;
  let updated = 0;

  for (const anomaly of anomalies) {
    const deviceId = anomaly.deviceId || config.huawei.deviceId || "unknown";
    const unlockTime = new Date(anomaly.unlockTime);
    if (Number.isNaN(unlockTime.getTime())) {
      continue;
    }

    const [row, wasCreated] = await UnlockAnomaly.findOrCreate({
      where: {
        deviceId,
        unlockTime,
        anomalyType: anomaly.anomalyType,
      },
      defaults: {
        deviceId,
        unlockTime,
        cardUid: anomaly.cardUid || "",
        anomalyType: anomaly.anomalyType,
        level: anomaly.level || "medium",
        reason: anomaly.reason,
        aiSummary,
        evidence: anomaly.evidence || {},
        isRead: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    if (wasCreated) {
      created += 1;
      continue;
    }

    await row.update({
      cardUid: anomaly.cardUid || row.cardUid,
      level: anomaly.level || row.level,
      reason: anomaly.reason || row.reason,
      aiSummary: aiSummary || row.aiSummary,
      evidence: anomaly.evidence || row.evidence,
      updatedAt: new Date(),
    });
    updated += 1;
  }

  return { created, updated };
}

async function getUnlockAnomalySummary(limit = 20) {
  const where = config.huawei.deviceId ? { deviceId: config.huawei.deviceId } : undefined;
  const [items, unreadCount] = await Promise.all([
    UnlockAnomaly.findAll({
      where,
      order: [["unlockTime", "DESC"]],
      limit,
    }),
    UnlockAnomaly.count({
      where: {
        ...(where || {}),
        isRead: false,
      },
    }),
  ]);
  return { items, unreadCount };
}

async function scanNightUnlockAnomalies() {
  const rows = await loadHistoryRows(500);
  const events = detectUnlockEvents(rows);
  const ruleAnomalies = buildNightUnlockAnomalies(events);
  const recordStats = await recordUnlockAnomalies(ruleAnomalies);
  return { rows, events, ruleAnomalies, recordStats };
}

router.get("/config", (req, res) => {
  res.json({ config: getAiConfigPublic(), missing: getMissingAiConfig() });
});

router.get("/disaster-risk", async (req, res, next) => {
  try {
    const missing = getMissingAiConfig();
    if (missing.length > 0) {
      res.status(503).json({
        message: "AI config incomplete",
        missing,
      });
      return;
    }

    const requested = Number(req.query.limit || config.ai.maxHistory);
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : config.ai.maxHistory, 10), 500);
    const where = config.huawei.deviceId ? { deviceId: config.huawei.deviceId } : undefined;
    const rows = await DeviceHistory.findAll({
      where,
      order: [["reportTime", "DESC"]],
      limit,
    });

    if (rows.length === 0) {
      res.status(404).json({ message: "No device history data available for AI analysis" });
      return;
    }

    const data = await analyzeDisasterRiskWithAi(rows.reverse());
    res.json({ data });
  } catch (error) {
    next(error);
  }
});

router.get("/unlock-anomalies", async (req, res, next) => {
  try {
    await scanNightUnlockAnomalies();
    const data = await getUnlockAnomalySummary(Number(req.query.limit || 20));
    res.json({ data });
  } catch (error) {
    next(error);
  }
});

router.post("/unlock-anomalies/analyze", async (req, res, next) => {
  try {
    const { events, ruleAnomalies, recordStats } = await scanNightUnlockAnomalies();
    let aiResult = null;
    let aiRecordStats = { created: 0, updated: 0 };
    const missing = getMissingAiConfig();

    if (missing.length === 0 && events.length >= 2) {
      aiResult = await analyzeUnlockHabitWithAi(events);
      const anomaliesByEvent = new Map(aiResult.anomalies.map((item) => [item.eventId, item]));
      const aiAnomalies = events
        .filter((event) => anomaliesByEvent.has(event.eventId))
        .map((event) => {
          const aiAnomaly = anomaliesByEvent.get(event.eventId);
          return {
            ...event,
            anomalyType: "ai_habit",
            level: aiAnomaly.level,
            reason: aiAnomaly.reason,
            aiSummary: aiResult.summary,
            evidence: {
              rule: "ai_habit",
              model: config.ai.model,
              timeZone: "Asia/Shanghai",
            },
          };
        });
      aiRecordStats = await recordUnlockAnomalies(aiAnomalies, aiResult.summary);
    }

    const data = await getUnlockAnomalySummary(Number(req.query.limit || 20));
    res.json({
      data: {
        ...data,
        analyzedEvents: events.length,
        ruleAnomalies: ruleAnomalies.length,
        recordStats,
        aiRecordStats,
        aiSummary: aiResult?.summary || "",
        aiSkippedReason: missing.length
          ? `AI 配置缺失：${missing.join(", ")}`
          : events.length < 2
            ? "开锁历史不足，暂不进行 AI 习惯分析"
            : "",
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post("/unlock-anomalies/:id/read", async (req, res, next) => {
  try {
    const row = await UnlockAnomaly.findByPk(req.params.id);
    if (!row) {
      res.status(404).json({ message: "Unlock anomaly not found" });
      return;
    }
    await row.update({ isRead: true, updatedAt: new Date() });
    res.json({ ok: true, data: row });
  } catch (error) {
    next(error);
  }
});

export default router;
