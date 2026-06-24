import assert from "node:assert/strict";
import test from "node:test";
import {
  buildNightUnlockAnomalies,
  detectUnlockEvents,
  normalizeAiUnlockAnomalyResult,
} from "../src/services/unlockAnomalyAnalyzer.js";

test("detectUnlockEvents detects lockState transition from locked to unlocked", () => {
  const rows = [
    {
      id: 1,
      lockState: true,
      rawProperties: { lastCardUid: "A001" },
      reportTime: "2026-06-08T13:00:00.000Z",
    },
    {
      id: 2,
      lockState: false,
      rawProperties: { lastCardUid: "A001" },
      reportTime: "2026-06-08T13:01:00.000Z",
    },
    {
      id: 3,
      lockState: false,
      rawProperties: { lastCardUid: "A001" },
      reportTime: "2026-06-08T13:02:00.000Z",
    },
  ];

  const events = detectUnlockEvents(rows);

  assert.equal(events.length, 1);
  assert.equal(events[0].historyId, 2);
  assert.equal(events[0].cardUid, "A001");
  assert.equal(events[0].unlockTime, "2026-06-08T13:01:00.000Z");
});

test("buildNightUnlockAnomalies flags unlocks from 23:00 through before 06:00 Beijing time", () => {
  const events = [
    { eventId: "a", unlockTime: "2026-06-08T14:59:00.000Z", cardUid: "A" }, // 22:59
    { eventId: "b", unlockTime: "2026-06-08T15:00:00.000Z", cardUid: "B" }, // 23:00
    { eventId: "c", unlockTime: "2026-06-08T21:59:00.000Z", cardUid: "C" }, // 05:59
    { eventId: "d", unlockTime: "2026-06-08T22:00:00.000Z", cardUid: "D" }, // 06:00
  ];

  const anomalies = buildNightUnlockAnomalies(events);

  assert.deepEqual(
    anomalies.map((item) => item.eventId),
    ["b", "c"]
  );
  assert.equal(anomalies[0].anomalyType, "night_rule");
  assert.equal(anomalies[0].level, "high");
});

test("normalizeAiUnlockAnomalyResult keeps only anomalous events and normalizes levels", () => {
  const result = normalizeAiUnlockAnomalyResult(`{
    "summary": "发现 1 次偏离常用开锁习惯的事件",
    "anomalies": [
      {"eventId": "1", "isAnomaly": true, "level": "critical", "reason": "凌晨开锁且该卡号不常见"},
      {"eventId": "2", "isAnomaly": false, "level": "low", "reason": "常用时段"}
    ]
  }`);

  assert.equal(result.summary, "发现 1 次偏离常用开锁习惯的事件");
  assert.equal(result.anomalies.length, 1);
  assert.equal(result.anomalies[0].eventId, "1");
  assert.equal(result.anomalies[0].level, "critical");
});
