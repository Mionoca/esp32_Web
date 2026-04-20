import express from "express";
import cors from "cors";
import deviceRouter, { handleDeviceCommand } from "./routes/deviceRoutes.js";
import huaweiRouter from "./routes/huaweiRoutes.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() });
});

app.use("/api/huawei", huaweiRouter);
app.use("/api/device", deviceRouter);
app.post("/api/command", handleDeviceCommand);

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
