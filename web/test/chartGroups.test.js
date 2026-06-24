import test from "node:test";
import assert from "node:assert/strict";

import { buildMagnitudeGroups } from "../src/chartGroups.js";

test("buildMagnitudeGroups keeps similar magnitude metrics together and splits large gaps", () => {
  const groups = buildMagnitudeGroups([
    { name: "气体原始值", data: [132, 2800, 560] },
    { name: "温度", data: [26.6, 26.7] },
    { name: "气体变化值", data: [0, 900, -120] },
    { name: "湿度", data: [45, 46] },
    { name: "气体电压(mV)", data: [145, 2300] },
    { name: "震动强度", data: [0, 0] },
    { name: "气体预热剩余时间(s)", data: [38, 39] },
  ]);

  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].labels, ["温度", "湿度", "震动强度", "气体预热剩余时间(s)"]);
  assert.deepEqual(groups[1].labels, ["气体原始值", "气体变化值", "气体电压(mV)"]);
});

test("buildMagnitudeGroups puts zero-only metrics with the smallest non-zero group", () => {
  const groups = buildMagnitudeGroups([
    { name: "零值", data: [0, null, 0] },
    { name: "温度", data: [25, 26] },
  ]);

  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].labels, ["零值", "温度"]);
});
