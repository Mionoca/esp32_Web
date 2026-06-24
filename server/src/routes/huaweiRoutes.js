import { Router } from "express";
import {
  config,
  getHuaweiConfigPublic,
  getMissingHuaweiConfig,
  updateHuaweiConfig,
} from "../config.js";
import tokenManager from "../services/tokenManager.js";
import { restartShadowPolling, stopShadowPolling } from "../services/shadowPoller.js";

const router = Router();

function cleanValue(value) {
  if (typeof value === "string") {
    return value.trim();
  }
  return value;
}

function normalizePayload(body = {}) {
  const payload = {};
  if (Object.prototype.hasOwnProperty.call(body, "region")) payload.region = cleanValue(body.region);
  if (Object.prototype.hasOwnProperty.call(body, "iamEndpoint")) payload.iamEndpoint = cleanValue(body.iamEndpoint);
  if (Object.prototype.hasOwnProperty.call(body, "iamDomainId")) payload.iamDomainId = cleanValue(body.iamDomainId);
  if (Object.prototype.hasOwnProperty.call(body, "iamDomainName")) payload.iamDomainName = cleanValue(body.iamDomainName);
  if (Object.prototype.hasOwnProperty.call(body, "iamUsername")) payload.iamUsername = cleanValue(body.iamUsername);
  else if (Object.prototype.hasOwnProperty.call(body, "iamName")) payload.iamUsername = cleanValue(body.iamName);
  if (Object.prototype.hasOwnProperty.call(body, "iamPassword")) payload.iamPassword = cleanValue(body.iamPassword);
  else if (Object.prototype.hasOwnProperty.call(body, "iamPwd")) payload.iamPassword = cleanValue(body.iamPwd);
  if (Object.prototype.hasOwnProperty.call(body, "projectId")) payload.projectId = cleanValue(body.projectId);
  if (Object.prototype.hasOwnProperty.call(body, "iotdaEndpoint")) payload.iotdaEndpoint = cleanValue(body.iotdaEndpoint);
  if (Object.prototype.hasOwnProperty.call(body, "deviceId")) payload.deviceId = cleanValue(body.deviceId);
  if (Object.prototype.hasOwnProperty.call(body, "serviceId")) payload.serviceId = cleanValue(body.serviceId);
  return payload;
}

router.get("/config", (req, res) => {
  const missing = getMissingHuaweiConfig();
  res.json({
    config: getHuaweiConfigPublic(),
    missing,
    connected: Boolean(tokenManager.token) || missing.length === 0,
  });
});

router.post("/connect", async (req, res, next) => {
  try {
    const payload = normalizePayload(req.body || {});
    updateHuaweiConfig(payload);
    tokenManager.reset({ projectId: config.huawei.projectId || "" });

    const missing = getMissingHuaweiConfig();
    if (missing.length > 0) {
      stopShadowPolling();
      res.status(400).json({
        ok: false,
        message: "Huawei config incomplete",
        missing,
      });
      return;
    }

    await tokenManager.getToken();
    const resolvedProjectId = await tokenManager.getProjectId();
    if (resolvedProjectId !== config.huawei.projectId) {
      updateHuaweiConfig({ projectId: resolvedProjectId });
    }
    restartShadowPolling();

    res.json({
      ok: true,
      projectId: resolvedProjectId,
      config: getHuaweiConfigPublic(),
      missing: [],
    });
  } catch (error) {
    stopShadowPolling();
    next(error);
  }
});

export default router;
