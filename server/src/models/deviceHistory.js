import { DataTypes } from "sequelize";
import sequelize from "../db.js";

const DeviceHistory = sequelize.define(
  "DeviceHistory",
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      primaryKey: true,
      autoIncrement: true,
    },
    deviceId: {
      type: DataTypes.STRING(128),
      allowNull: false,
      field: "device_id",
    },
    lockState: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      field: "lockState",
    },
    vibrationAlarm: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      field: "vibrationAlarm",
    },
    gasRaw: {
      type: DataTypes.DOUBLE,
      allowNull: true,
      field: "gasRaw",
    },
    gasVoltageMv: {
      type: DataTypes.DOUBLE,
      allowNull: true,
      field: "gasVoltageMv",
    },
    temperature: {
      type: DataTypes.DOUBLE,
      allowNull: true,
      field: "temperature",
    },
    humidity: {
      type: DataTypes.DOUBLE,
      allowNull: true,
      field: "humidity",
    },
    rawProperties: {
      type: DataTypes.JSON,
      allowNull: true,
      field: "raw_properties",
    },
    reportTime: {
      type: DataTypes.DATE(3),
      allowNull: false,
      field: "report_time",
    },
    createdAt: {
      type: DataTypes.DATE(3),
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: "created_at",
    },
  },
  {
    tableName: "device_history",
    timestamps: false,
  }
);

export default DeviceHistory;
