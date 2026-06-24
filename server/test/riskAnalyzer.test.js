import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildDisasterRiskFeatures,
  buildMimoRiskRequest,
  normalizeAiRiskResult,
} from "../src/services/riskAnalyzer.js";

test("env example points MiMo calls at the official Xiaomi endpoint", () => {
  const envExample = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
  assert.match(envExample, /^AI_BASE_URL=https:\/\/api\.xiaomimimo\.com\/v1$/m);
});

test("buildDisasterRiskFeatures summarizes current sensor values and history baselines", () => {
  const rows = [
    {
      temperature: 24,
      humidity: 62,
      rawProperties: { gasAlarm: false, vibrationAlarm: 0, cameraState: true, lockState: true },
      reportTime: "2026-06-08T10:00:00.000Z",
    },
    {
      temperature: 32,
      humidity: 48,
      rawProperties: { gasAlarm: true, vibrationAlarm: 1, cameraState: true, lockState: false },
      reportTime: "2026-06-08T10:01:00.000Z",
    },
  ];

  const features = buildDisasterRiskFeatures(rows);

  assert.equal(features.sampleCount, 2);
  assert.equal(features.current.temperature, 32);
  assert.equal(features.current.humidity, 48);
  assert.equal(features.current.gasAlarm, true);
  assert.equal(features.current.vibrationAlarm, true);
  assert.equal(features.current.lockState, false);
  assert.equal(features.baselines.temperature.avg, 28);
  assert.equal(features.baselines.humidity.min, 48);
  assert.equal(features.booleanEventRates.gasAlarm.trueCount, 1);
});

test("buildMimoRiskRequest disables thinking and requests JSON output", () => {
  const features = buildDisasterRiskFeatures([
    {
      temperature: 35,
      humidity: 43,
      rawProperties: { gasAlarm: true, vibrationAlarm: 1 },
      reportTime: "2026-06-08T10:01:00.000Z",
    },
  ]);

  const request = buildMimoRiskRequest(features, "mimo-v2.5");

  assert.equal(request.model, "mimo-v2.5");
  assert.deepEqual(request.thinking, { type: "disabled" });
  assert.deepEqual(request.response_format, { type: "json_object" });
  assert.equal(request.stream, false);
  assert.ok(request.max_completion_tokens >= 4096);
});

test("normalizeAiRiskResult extracts JSON and clamps risk probabilities", () => {
  const content = `分析如下：{
    "overallRisk": 120,
    "summary": "燃气与震动同时异常",
    "risks": [
      {"type": "gas", "label": "燃气泄漏", "probability": 88.7, "level": "high", "reason": "gasAlarm 为 true"},
      {"type": "fire", "label": "火灾", "probability": -5, "level": "low", "reason": "温度未持续升高"}
    ],
    "suggestions": ["立即通风", "检查燃气阀门"]
  }`;

  const result = normalizeAiRiskResult(content);

  assert.equal(result.overallRisk, 100);
  assert.equal(result.risks[0].probability, 89);
  assert.equal(result.risks[1].probability, 0);
  assert.deepEqual(result.suggestions, ["立即通风", "检查燃气阀门"]);
});
