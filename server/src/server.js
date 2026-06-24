import app from "./app.js";
import sequelize from "./db.js";
import DeviceHistory from "./models/deviceHistory.js";
import UnlockAnomaly from "./models/unlockAnomaly.js";
import { config, getMissingHuaweiConfig } from "./config.js";
import { startShadowPolling, stopShadowPolling } from "./services/shadowPoller.js";

async function bootstrap() {
  await sequelize.authenticate();
  await DeviceHistory.sync({ alter: true });
  await UnlockAnomaly.sync({ alter: true });

  const server = app.listen(config.port, () => {
    console.log(`Server listening on http://localhost:${config.port}`);
  });

  const missingHuaweiConfig = getMissingHuaweiConfig();
  if (missingHuaweiConfig.length > 0) {
    console.warn(
      `[huawei] config incomplete, polling disabled. missing: ${missingHuaweiConfig.join(", ")}`
    );
  } else {
    startShadowPolling();
  }

  const shutdown = async () => {
    stopShadowPolling();
    server.close();
    await sequelize.close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((error) => {
  console.error("Bootstrap failed:", error.message);
  process.exit(1);
});
