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
