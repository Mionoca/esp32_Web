import { DataTypes } from "sequelize";
import sequelize from "../db.js";

const UnlockAnomaly = sequelize.define(
  "UnlockAnomaly",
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
    unlockTime: {
      type: DataTypes.DATE(3),
      allowNull: false,
      field: "unlock_time",
    },
    cardUid: {
      type: DataTypes.STRING(128),
      allowNull: true,
      field: "card_uid",
    },
    anomalyType: {
      type: DataTypes.STRING(32),
      allowNull: false,
      field: "anomaly_type",
    },
    level: {
      type: DataTypes.STRING(16),
      allowNull: false,
      defaultValue: "medium",
      field: "level",
    },
    reason: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: "reason",
    },
    aiSummary: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "ai_summary",
    },
    evidence: {
      type: DataTypes.JSON,
      allowNull: true,
      field: "evidence",
    },
    isRead: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: "is_read",
    },
    createdAt: {
      type: DataTypes.DATE(3),
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: "created_at",
    },
    updatedAt: {
      type: DataTypes.DATE(3),
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: "updated_at",
    },
  },
  {
    tableName: "unlock_anomalies",
    timestamps: false,
    indexes: [
      {
        unique: true,
        fields: ["device_id", "unlock_time", "anomaly_type"],
        name: "uk_unlock_anomaly_event",
      },
      {
        fields: ["device_id", "is_read", "unlock_time"],
        name: "idx_unlock_anomaly_unread",
      },
    ],
  }
);

export default UnlockAnomaly;
