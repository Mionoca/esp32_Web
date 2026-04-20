import { Sequelize } from "sequelize";
import { config } from "./config.js";

const sequelize = new Sequelize(config.db.name, config.db.user, config.db.password, {
  host: config.db.host,
  port: config.db.port,
  dialect: "mysql",
  logging: false,
  timezone: "+08:00",
});

export default sequelize;
