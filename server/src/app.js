import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import deviceRouter, { handleDeviceCommand } from "./routes/deviceRoutes.js";
import huaweiRouter from "./routes/huaweiRoutes.js";
import aiRouter from "./routes/aiRoutes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.raw({ type: ["image/*", "application/octet-stream"], limit: "5mb" }));

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, "../uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Serve uploaded images
app.use("/uploads", express.static(uploadsDir));
app.use("/api/uploads", express.static(uploadsDir));

const cameraEventClients = new Set();

function getFrameType(req) {
  const rawType =
    req.get("type") ||
    req.get("x-savebox-frame-type") ||
    req.get("x-frame-type") ||
    req.query.type ||
    req.body?.type;
  return String(rawType || "").trim().toLowerCase() === "alarm" ? "alarm" : "normal";
}

function getFrameTypeFromFilename(filename) {
  return filename.startsWith("alarm_") ? "alarm" : "normal";
}

function isLikelyJpeg(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > 100 && buffer[0] === 0xff && buffer[1] === 0xd8;
}

function normalizeFrameTime(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  const raw = String(value).trim();
  if (/^\d+$/.test(raw)) {
    const epoch = Number(raw);
    const millis = raw.length <= 10 ? epoch * 1000 : epoch;
    const date = new Date(millis);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
    ? `${raw.replace(" ", "T")}+08:00`
    : raw;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function getFrameSentAt(req) {
  return normalizeFrameTime(
    req.get("time") ||
      req.get("timestamp") ||
      req.get("x-image-time") ||
      req.get("x-frame-time") ||
      req.get("x-sent-at") ||
      req.query.time ||
      req.query.timestamp ||
      req.body?.time ||
      req.body?.timestamp
  );
}

function getFrameCapturedAtMs(req) {
  const raw =
    req.get("x-savebox-captured-at-ms") ||
    req.get("x-captured-at-ms") ||
    req.query.capturedAtMs ||
    req.body?.capturedAtMs;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function getFrameAlarmType(req) {
  const alarmType = req.get("x-savebox-alarm-type") || req.get("x-alarm-type") || req.query.alarmType || req.body?.alarmType;
  return alarmType ? String(alarmType).trim() : "";
}

function getFrameDeviceId(req) {
  const deviceId = req.get("x-savebox-device-id") || req.get("x-device-id") || req.query.deviceId || req.body?.deviceId;
  return deviceId ? String(deviceId).trim() : "";
}

function getMetaPath(filename) {
  return path.join(uploadsDir, `${filename}.json`);
}

function readFrameMeta(filename) {
  try {
    return JSON.parse(fs.readFileSync(getMetaPath(filename), "utf8"));
  } catch {
    return {};
  }
}

function writeFrameMeta(filename, meta) {
  fs.writeFileSync(getMetaPath(filename), JSON.stringify(meta, null, 2));
}

function getCameraPayload(filename) {
  const filePath = path.join(uploadsDir, filename);
  const stat = fs.statSync(filePath);
  const meta = readFrameMeta(filename);
  const receivedAt = meta.receivedAt || stat.mtime.toISOString();
  const sentAt = meta.sentAt || receivedAt;
  return {
    url: `/uploads/${filename}`,
    filename,
    type: meta.type || getFrameTypeFromFilename(filename),
    alarmType: meta.alarmType || "",
    deviceId: meta.deviceId || "",
    capturedAtMs: meta.capturedAtMs ?? null,
    sentAt,
    receivedAt,
    updatedAt: sentAt,
  };
}

function publishCameraFrame(filename) {
  const payload = getCameraPayload(filename);
  console.log(`[camera] received ${filename} sent=${payload.sentAt} received=${payload.receivedAt}`);
  const message = `event: frame\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of cameraEventClients) {
    client.write(message);
  }
  return payload;
}

function removeOldLatestFrames(frameType, currentFilename) {
  const oldFiles = fs
    .readdirSync(uploadsDir)
    .filter((file) => /\.(jpe?g)$/i.test(file))
    .filter((file) => file.startsWith(`${frameType}_`) && file !== currentFilename);
  for (const old of oldFiles) {
    try {
      fs.unlinkSync(path.join(uploadsDir, old));
      fs.unlinkSync(getMetaPath(old));
    } catch {
      // A locked stale image should not make the current ESP frame upload fail.
    }
  }
}

function saveLatestFrame(buffer, frameType, meta) {
  const filename = `${frameType}_${Date.now()}.jpg`;
  const filePath = path.join(uploadsDir, filename);
  fs.writeFileSync(filePath, buffer);
  writeFrameMeta(filename, {
    type: frameType,
    ...meta,
    sentAt: meta.sentAt || new Date().toISOString(),
    receivedAt: new Date().toISOString(),
  });
  removeOldLatestFrames(frameType, filename);
  return filename;
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() });
});

app.use("/api/huawei", huaweiRouter);
app.use("/api/device", deviceRouter);
app.use("/api/ai", aiRouter);
app.post("/api/command", handleDeviceCommand);

app.get("/api/camera/events", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no",
    Connection: "keep-alive",
  });
  res.flushHeaders?.();
  res.write("retry: 1000\n\n");

  const client = {
    write: (message) => res.write(message),
    heartbeat: setInterval(() => {
      res.write(": heartbeat\n\n");
    }, 15000),
  };

  cameraEventClients.add(client);
  req.on("close", () => {
    clearInterval(client.heartbeat);
    cameraEventClients.delete(client);
  });
});

function handleRawCameraFrame(req, res, forcedFrameType = null) {
  const frameType = forcedFrameType || getFrameType(req);
  const frameMeta = {
    sentAt: getFrameSentAt(req) || new Date().toISOString(),
    capturedAtMs: getFrameCapturedAtMs(req),
    alarmType: getFrameAlarmType(req),
    deviceId: getFrameDeviceId(req),
  };
  if (!isLikelyJpeg(req.body)) {
    return res.status(400).json({ message: "Invalid JPEG image data" });
  }

  const filename = saveLatestFrame(req.body, frameType, frameMeta);
  return res.json({ ok: true, ...publishCameraFrame(filename) });
}

// ESP32 camera: raw JPEG binary body, metadata in HTTP headers.
app.post("/api/camera/latest-frame", (req, res) => {
  handleRawCameraFrame(req, res);
});

app.post("/api/camera/alarm-frame", (req, res) => {
  handleRawCameraFrame(req, res, "alarm");
});

//为前端获取最新摄像头图像
app.get("/api/camera/latest", (req, res) => {
  if (!fs.existsSync(uploadsDir)) {
    return res.json({ url: null });
  }
  const requestedType = req.query.type === "alarm" ? "alarm" : req.query.type === "normal" ? "normal" : null;
  const files = fs
    .readdirSync(uploadsDir)
    .filter((file) => /\.(jpe?g)$/i.test(file))
    .filter((file) => file.startsWith("normal_") || file.startsWith("alarm_") || file.startsWith("latest_") || file.startsWith("camera_"))
    .filter((file) => !requestedType || getFrameTypeFromFilename(file) === requestedType)
    .map((file) => ({
      file,
      sortTime: new Date(readFrameMeta(file).sentAt || fs.statSync(path.join(uploadsDir, file)).mtime).getTime(),
    }))
    .sort((a, b) => b.sortTime - a.sortTime);
  if (files.length === 0) {
    return res.json({ url: null });
  }
  res.json(getCameraPayload(files[0].file));
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = error?.response?.status || error?.status || 500;
  const details = error?.response?.data || null;
  res.status(status).json({
    message: error.message || "Internal Server Error",
    details,
  });
});

export default app;
