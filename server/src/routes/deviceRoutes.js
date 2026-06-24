import { Router } from "express";
import DeviceHistory from "../models/deviceHistory.js";
import { config, getMissingHuaweiConfig } from "../config.js";
import { sendDeviceCommand } from "../services/iotdaService.js";

const router = Router();

router.get("/realtime", async (req, res, next) => {
  try {
    const where = config.huawei.deviceId ? { deviceId: config.huawei.deviceId } : undefined;
    const latest = await DeviceHistory.findOne({
      where,
      order: [["reportTime", "DESC"]],
    });
    res.json({ data: latest });
  } catch (error) {
    next(error);
  }
});

router.get("/history", async (req, res, next) => {
  try {
    const requested = Number(req.query.limit || 50);
    const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 50, 1), 500);
    const where = config.huawei.deviceId ? { deviceId: config.huawei.deviceId } : undefined;
    const rows = await DeviceHistory.findAll({
      where,
      order: [["reportTime", "DESC"]],
      limit,
    });
    res.json({ items: rows.reverse() });
  } catch (error) {
    next(error);
  }
});

async function clearHistory(req, res, next) {
  try {
    const where = config.huawei.deviceId ? { deviceId: config.huawei.deviceId } : {};
    const deleted = await DeviceHistory.destroy({ where });
    res.json({ ok: true, deleted });
  } catch (error) {
    next(error);
  }
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toBoolOrNull(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "on", "open", "enabled", "alarm"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "off", "close", "closed", "disabled"].includes(normalized)) {
    return false;
  }
  return null;
}

router.post("/status", async (req, res, next) => {
  try {
    const body = req.body || {};
    const deviceId = String(body.deviceId || config.huawei.deviceId || "esp32").trim();
    if (!deviceId) {
      res.status(400).json({ message: "deviceId is required" });
      return;
    }

    const row = await DeviceHistory.create({
      deviceId,
      lockState: toBoolOrNull(body.lockState),
      vibrationAlarm: toBoolOrNull(body.vibrationAlarm),
      gasRaw: toNumber(body.gasRaw),
      gasVoltageMv: toNumber(body.gasVoltageMv),
      temperature: toNumber(body.temperature),
      humidity: toNumber(body.humidity),
      rawProperties: body,
      reportTime: new Date(),
    });

    res.json({ ok: true, data: row });
  } catch (error) {
    next(error);
  }
});

export async function handleDeviceCommand(req, res, next) {
  try {
    const missingHuaweiConfig = getMissingHuaweiConfig();
    if (missingHuaweiConfig.length > 0) {
      res.status(503).json({
        message: "Huawei IoTDA config incomplete",
        missing: missingHuaweiConfig,
      });
      return;
    }

    const { cmdName, cmdKey, cmdVal, serviceId } = req.body || {};
    if (!cmdName || !cmdKey) {
      res.status(400).json({ message: "cmdName and cmdKey are required" });
      return;
    }

    const payload = {
      service_id: serviceId || config.huawei.serviceId,
      command_name: cmdName,
      paras: {
        [cmdKey]: cmdVal,
      },
    };

    const result = await sendDeviceCommand(payload);
    res.json({ ok: true, payload, result });
  } catch (error) {
    next(error);
  }
}

router.post("/command", handleDeviceCommand);
router.delete("/history", clearHistory);
router.post("/history/clear", clearHistory);

export default router;
