<template>
  <main class="mx-auto min-h-screen max-w-7xl px-4 py-6 md:px-8">
    <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-wide md:text-3xl">ESP32 监控控制台</h1>
        <p class="mt-2 text-sm text-cyan-100/70">
          实时数据每 1 秒刷新，历史图每 10 秒刷新，时间轴按北京时间显示
        </p>
      </div>
      <div class="rounded-xl border border-cyan-200/20 bg-black/20 px-4 py-2 text-sm text-cyan-100/80">
        最近上报：{{ formatBeijingTime(realtime?.reportTime) }}
      </div>
    </header>

    <section class="mb-6 rounded-2xl border border-cyan-200/20 bg-black/25 p-5 shadow-lg shadow-cyan-900/20">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">连接配置</h2>
        <button
          class="rounded-lg border border-cyan-200/20 px-3 py-1.5 text-xs text-cyan-50 transition hover:bg-cyan-300/10 disabled:opacity-60"
          :disabled="connecting"
          @click="connectHuawei"
        >
          {{ connecting ? "连接中..." : "连接华为云" }}
        </button>
      </div>

      <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <label class="block text-xs text-cyan-100/75">
          IAM 域 ID
          <input v-model.trim="connectForm.iamDomainId" class="input" placeholder="优先填写" />
        </label>
        <label class="block text-xs text-cyan-100/75">
          华为云账号
          <input v-model.trim="connectForm.iamUsername" class="input" placeholder="IAM 用户名" />
        </label>
        <label class="block text-xs text-cyan-100/75">
          华为云密码
          <input v-model.trim="connectForm.iamPassword" type="password" class="input" placeholder="IAM 密码" />
        </label>
        <label class="block text-xs text-cyan-100/75">
          项目 ID
          <input v-model.trim="connectForm.projectId" class="input" placeholder="可选，留空自动解析" />
        </label>
        <label class="block text-xs text-cyan-100/75">
          IoTDA Endpoint
          <input v-model.trim="connectForm.iotdaEndpoint" class="input" placeholder="https://xxx.iotda-app..." />
        </label>
        <label class="block text-xs text-cyan-100/75">
          Device ID
          <input v-model.trim="connectForm.deviceId" class="input" placeholder="设备 ID" />
        </label>
      </div>

      <p class="mt-3 text-xs text-cyan-100/75">
        当前状态：<span :class="connected ? 'text-emerald-300' : 'text-amber-300'">{{ connected ? "已连接" : "未连接" }}</span>
      </p>
      <p v-if="missingConfig.length" class="mt-1 text-xs text-amber-200">
        缺失配置：{{ missingConfig.join(", ") }}
      </p>
      <p v-if="errorMsg" class="mt-1 text-sm text-red-300">{{ errorMsg }}</p>
    </section>

    <section class="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
      <article
        v-for="item in cards"
        :key="item.label"
        class="rounded-2xl border border-cyan-200/20 bg-black/25 p-4 shadow-lg shadow-cyan-900/20"
      >
        <div class="text-xs uppercase tracking-wider text-cyan-100/60">{{ item.label }}</div>
        <div class="mt-2 text-xl font-semibold text-cyan-50">{{ item.value }}</div>
      </article>
    </section>

    <section class="mt-4 rounded-2xl border border-cyan-200/20 bg-black/25 p-4 shadow-lg shadow-cyan-900/20">
      <h3 class="mb-2 text-sm font-semibold text-cyan-100/90">原始上报 JSON</h3>
      <pre class="max-h-52 overflow-auto rounded-lg bg-black/30 p-3 text-xs text-cyan-100/80">{{ rawRealtimeJson }}</pre>
    </section>

    <section class="mt-6 grid gap-6 xl:grid-cols-[380px_1fr]">
      <article class="rounded-2xl border border-cyan-200/20 bg-black/25 p-5 shadow-lg shadow-cyan-900/20">
        <h2 class="text-lg font-semibold">快捷控制面板</h2>
        <p class="mt-1 text-sm text-cyan-100/65">未连接前仅可查看历史数据库，不可下发命令</p>

        <div class="mt-5 grid grid-cols-2 gap-3">
          <button
            v-for="action in actions"
            :key="action.label"
            :disabled="sending || !connected"
            class="rounded-xl border px-4 py-3 text-sm transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            :class="action.className"
            @click="sendCommand(action)"
          >
            {{ action.label }}
          </button>
        </div>
      </article>

      <article class="rounded-2xl border border-cyan-200/20 bg-black/25 p-5 shadow-lg shadow-cyan-900/20">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-lg font-semibold">历史数据折线图（北京时间）</h2>
          <div class="flex gap-2">
            <button
              class="rounded-lg border border-cyan-200/20 px-3 py-1.5 text-xs text-cyan-50 transition hover:bg-cyan-300/10"
              @click="manualRefresh"
            >
              刷新
            </button>
            <button
              class="rounded-lg border border-red-300/30 px-3 py-1.5 text-xs text-red-200 transition hover:bg-red-400/10"
              @click="clearHistory"
            >
              清空历史
            </button>
          </div>
        </div>
        <div ref="chartRef" class="h-[240px] w-full"></div>
        <h3 class="mb-2 mt-4 text-sm font-semibold text-cyan-100/90">布尔变量折线图（false=0, true=1）</h3>
        <div ref="boolChartRef" class="h-[220px] w-full"></div>
      </article>
    </section>

    <transition name="fade">
      <div
        v-if="toast.show"
        class="fixed right-6 top-6 rounded-lg border px-4 py-2 text-sm shadow-lg"
        :class="toast.type === 'success' ? 'border-emerald-300/60 bg-emerald-700/70' : 'border-red-300/60 bg-red-700/70'"
      >
        {{ toast.message }}
      </div>
    </transition>
  </main>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import * as echarts from "echarts";

const apiBase = import.meta.env.VITE_API_BASE || "/api";
const connected = ref(false);
const connecting = ref(false);
const realtime = ref(null);
const historyRows = ref([]);
const sending = ref(false);
const errorMsg = ref("");
const missingConfig = ref([]);

const connectForm = ref({
  iamDomainId: "",
  iamUsername: "",
  iamPassword: "",
  projectId: "",
  iotdaEndpoint: "",
  deviceId: "",
});

const toast = ref({
  show: false,
  type: "success",
  message: "",
});

const actions = [
  {
    label: "开锁",
    cmdName: "lock",
    cmdKey: "setLock",
    cmdVal: true,
    className: "border-cyan-300/40 bg-cyan-500/10 hover:bg-cyan-500/25",
  },
  {
    label: "关锁",
    cmdName: "lock",
    cmdKey: "setLock",
    cmdVal: false,
    className: "border-cyan-300/40 bg-cyan-500/10 hover:bg-cyan-500/25",
  },
  {
    label: "蜂鸣器报警(10s)",
    cmdName: "beep",
    cmdKey: "durationMs",
    cmdVal: 10000,
    className: "border-amber-300/40 bg-amber-500/10 hover:bg-amber-500/25",
  },
  {
    label: "关闭报警(0s)",
    cmdName: "beep",
    cmdKey: "durationMs",
    cmdVal: 0,
    className: "border-amber-300/40 bg-amber-500/10 hover:bg-amber-500/25",
  },
];

function getRowProperties(row) {
  let props = row?.rawProperties;
  if (typeof props === "string") {
    try {
      props = JSON.parse(props);
    } catch {
      props = null;
    }
  }
  if (props && typeof props === "object" && !Array.isArray(props)) {
    return props;
  }
  return {};
}

function shouldHideKey(key) {
  return String(key || "").toLowerCase() === "uptimems";
}

function getAllPropertiesFromRow(row) {
  const props = getRowProperties(row);
  if (Object.keys(props).length > 0) {
    return Object.fromEntries(Object.entries(props).filter(([key]) => !shouldHideKey(key)));
  }
  const data = row || {};
  const fallback = {};
  for (const [key, value] of Object.entries(data)) {
    if (["id", "deviceId", "reportTime", "createdAt", "rawProperties"].includes(key) || shouldHideKey(key)) {
      continue;
    }
    fallback[key] = value;
  }
  return fallback;
}

function getRealtimeProperties() {
  return getAllPropertiesFromRow(realtime.value);
}

function formatPropertyValue(key, value) {
  if (value === null || value === undefined || value === "") {
    return "--";
  }
  if (typeof value === "boolean") {
    return String(value);
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return formatValue(value);
}

const cards = computed(() => {
  const props = getRealtimeProperties();
  return Object.keys(props).map((key) => ({
    label: key,
    value: formatPropertyValue(key, props[key]),
  }));
});

const rawRealtimeJson = computed(() => {
  const props = getRealtimeProperties();
  if (!props || Object.keys(props).length === 0) {
    return "--";
  }
  return JSON.stringify(props, null, 2);
});

const beijingFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function formatBeijingTime(value) {
  if (!value) {
    return "--";
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return "--";
  }
  return beijingFormatter.format(d).replace(/\//g, "-");
}

function formatBeijingShort(value) {
  const full = formatBeijingTime(value);
  if (full === "--") {
    return full;
  }
  const parts = full.split(" ");
  return parts[1] || full;
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const text = await response.text();
  const parsed = text ? safeJson(text) : {};
  if (!response.ok) {
    const err = new Error(parsed?.message || "请求失败");
    err.data = parsed;
    throw err;
  }
  return parsed;
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

function formatValue(value) {
  if (value === null || value === undefined || value === "") {
    return "--";
  }
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2).replace(/\.00$/, "") : String(value);
}

function toBool(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  const normalized = String(value).toLowerCase();
  if (["1", "true", "on", "open", "enabled", "alarm"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "off", "close", "closed", "disabled"].includes(normalized)) {
    return false;
  }
  return null;
}

function showToast(type, message) {
  toast.value = { show: true, type, message };
  setTimeout(() => {
    toast.value.show = false;
  }, 1800);
}

async function fetchHuaweiStatus() {
  const data = await apiRequest("/huawei/config");
  const conf = data.config || {};
  connectForm.value.iamDomainId = conf.iamDomainId || connectForm.value.iamDomainId;
  connectForm.value.iamUsername = conf.iamUsername || connectForm.value.iamUsername;
  connectForm.value.projectId = conf.projectId || connectForm.value.projectId;
  connectForm.value.iotdaEndpoint = conf.iotdaEndpoint || connectForm.value.iotdaEndpoint;
  connectForm.value.deviceId = conf.deviceId || connectForm.value.deviceId;
  missingConfig.value = Array.isArray(data.missing) ? data.missing : [];
  connected.value = Boolean(data.connected);
}

async function connectHuawei() {
  connecting.value = true;
  errorMsg.value = "";
  try {
    const data = await apiRequest("/huawei/connect", {
      method: "POST",
      body: JSON.stringify(connectForm.value),
    });
    missingConfig.value = Array.isArray(data.missing) ? data.missing : [];
    connected.value = true;
    showToast("success", "连接成功");
    await manualRefresh();
    restartPolling();
  } catch (error) {
    connected.value = false;
    clearPolling();
    if (Array.isArray(error?.data?.missing)) {
      missingConfig.value = error.data.missing;
    }
    errorMsg.value = error.message;
    showToast("error", "连接失败");
  } finally {
    connecting.value = false;
  }
}

async function fetchRealtime() {
  const data = await apiRequest("/device/realtime");
  realtime.value = data.data;
}

async function fetchHistory() {
  const data = await apiRequest("/device/history?limit=100");
  historyRows.value = Array.isArray(data.items) ? data.items : [];
}

async function manualRefresh() {
  errorMsg.value = "";
  try {
    await Promise.all([fetchRealtime(), fetchHistory()]);
  } catch (error) {
    errorMsg.value = error.message;
  }
}

async function sendCommand(action) {
  if (!connected.value) {
    showToast("error", "请先连接");
    return;
  }
  sending.value = true;
  errorMsg.value = "";
  try {
    await apiRequest("/device/command", {
      method: "POST",
      body: JSON.stringify({
        cmdName: action.cmdName,
        cmdKey: action.cmdKey,
        cmdVal: action.cmdVal,
      }),
    });
    showToast("success", `${action.label} 已发送`);
    await fetchRealtime();
  } catch (error) {
    errorMsg.value = error.message;
    showToast("error", `${action.label} 发送失败`);
  } finally {
    sending.value = false;
  }
}

async function clearHistory() {
  errorMsg.value = "";
  try {
    await apiRequest("/device/history", { method: "DELETE" });
    historyRows.value = [];
    showToast("success", "历史已清空");
  } catch {
    try {
      await apiRequest("/device/history/clear", { method: "POST" });
      historyRows.value = [];
      showToast("success", "历史已清空");
    } catch (error) {
      errorMsg.value = error.message;
      showToast("error", "清空历史失败");
    }
  }
}

const chartRef = ref(null);
const boolChartRef = ref(null);
let chart = null;
let boolChart = null;

const BOOLEAN_KEY_HINTS = new Set(["lockstate", "setlock", "lock", "vibrationalarm", "alarm"]);

function isBooleanLikeField(key, raw) {
  if (raw === null || raw === undefined || raw === "") {
    return false;
  }
  if (typeof raw === "boolean") {
    return true;
  }
  const normalizedKey = String(key || "").toLowerCase();
  const normalizedVal = String(raw).trim().toLowerCase();
  const strongBoolText = ["true", "false", "on", "off", "open", "close", "closed", "enabled", "disabled"];
  if (strongBoolText.includes(normalizedVal)) {
    return true;
  }
  if (BOOLEAN_KEY_HINTS.has(normalizedKey) && ["0", "1"].includes(normalizedVal)) {
    return true;
  }
  return false;
}

function collectHistorySeries() {
  const x = historyRows.value.map((row) => formatBeijingShort(row.reportTime));
  const xFull = historyRows.value.map((row) => formatBeijingTime(row.reportTime));
  const numericKeySet = new Set();
  const booleanKeySet = new Set();

  for (const row of historyRows.value) {
    const props = getAllPropertiesFromRow(row);
    for (const [key, raw] of Object.entries(props)) {
      if (isBooleanLikeField(key, raw)) {
        booleanKeySet.add(key);
        continue;
      }
      const n = Number(raw);
      if (Number.isFinite(n)) {
        numericKeySet.add(key);
      }
    }
  }

  const numericKeys = Array.from(numericKeySet);
  const booleanKeys = Array.from(booleanKeySet);

  const numericSeries = numericKeys.map((key) => ({
    name: key,
    type: "line",
    smooth: true,
    data: historyRows.value.map((row) => {
      const props = getAllPropertiesFromRow(row);
      const v = props[key];
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }),
  }));

  const booleanSeries = booleanKeys.map((key) => ({
    name: key,
    type: "line",
    smooth: false,
    step: "end",
    data: historyRows.value.map((row) => {
      const props = getAllPropertiesFromRow(row);
      const b = toBool(props[key]);
      if (b === null) {
        return null;
      }
      return b ? 1 : 0;
    }),
  }));

  return { x, xFull, numericKeys, numericSeries, booleanKeys, booleanSeries };
}

function renderChart() {
  if (!chart) {
    return;
  }

  const { x, xFull, numericKeys, numericSeries } = collectHistorySeries();

  chart.setOption({
    tooltip: {
      trigger: "axis",
      formatter(params) {
        const idx = params?.[0]?.dataIndex ?? 0;
        const lines = params.map((item) => `${item.marker}${item.seriesName}: ${item.value ?? "--"}`);
        return [`北京时间: ${xFull[idx] || "--"}`, ...lines].join("<br/>");
      },
    },
    legend: {
      data: numericKeys,
      textStyle: { color: "#d5edf2" },
    },
    grid: { left: 42, right: 18, top: 42, bottom: 36 },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: x,
      axisLabel: { color: "#b4d9e1", fontSize: 11 },
      axisLine: { lineStyle: { color: "#4a7a8a" } },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: "#b4d9e1" },
      splitLine: { lineStyle: { color: "rgba(144, 214, 232, 0.12)" } },
    },
    series: numericSeries,
  });
}

function renderBoolChart() {
  if (!boolChart) {
    return;
  }

  const { x, xFull, booleanKeys, booleanSeries } = collectHistorySeries();
  boolChart.setOption({
    tooltip: {
      trigger: "axis",
      formatter(params) {
        const idx = params?.[0]?.dataIndex ?? 0;
        const lines = params.map((item) => {
          const label = item.value === 1 ? "true" : item.value === 0 ? "false" : "--";
          return `${item.marker}${item.seriesName}: ${label}`;
        });
        return [`北京时间: ${xFull[idx] || "--"}`, ...lines].join("<br/>");
      },
    },
    legend: {
      data: booleanKeys,
      textStyle: { color: "#d5edf2" },
    },
    grid: { left: 42, right: 18, top: 42, bottom: 36 },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: x,
      axisLabel: { color: "#b4d9e1", fontSize: 11 },
      axisLine: { lineStyle: { color: "#4a7a8a" } },
    },
    yAxis: {
      type: "value",
      min: 0,
      max: 1,
      interval: 1,
      axisLabel: {
        color: "#b4d9e1",
        formatter(value) {
          return value === 1 ? "true" : "false";
        },
      },
      splitLine: { lineStyle: { color: "rgba(144, 214, 232, 0.12)" } },
    },
    series: booleanSeries,
  });
}

function initChart() {
  if (!chartRef.value) {
    return;
  }
  chart = echarts.init(chartRef.value);
  if (boolChartRef.value) {
    boolChart = echarts.init(boolChartRef.value);
  }
  renderChart();
  renderBoolChart();
}

function resizeChart() {
  if (chart) {
    chart.resize();
  }
  if (boolChart) {
    boolChart.resize();
  }
}

watch(historyRows, () => {
  renderChart();
  renderBoolChart();
});

const REALTIME_INTERVAL_MS = 1000;
const HISTORY_INTERVAL_MS = 1000;
let realtimeTimer = null;
let historyTimer = null;

function clearPolling() {
  if (realtimeTimer) {
    clearInterval(realtimeTimer);
    realtimeTimer = null;
  }
  if (historyTimer) {
    clearInterval(historyTimer);
    historyTimer = null;
  }
}

function restartPolling() {
  clearPolling();
  if (!connected.value) {
    return;
  }
  realtimeTimer = setInterval(() => {
    fetchRealtime().catch((error) => {
      errorMsg.value = error.message;
    });
  }, REALTIME_INTERVAL_MS);
  historyTimer = setInterval(() => {
    fetchHistory().catch((error) => {
      errorMsg.value = error.message;
    });
  }, HISTORY_INTERVAL_MS);
}

onMounted(async () => {
  initChart();
  window.addEventListener("resize", resizeChart);
  await fetchHuaweiStatus();
  if (connected.value) {
    await manualRefresh();
    restartPolling();
  }
});

onUnmounted(() => {
  clearPolling();
  window.removeEventListener("resize", resizeChart);
  if (chart) {
    chart.dispose();
    chart = null;
  }
  if (boolChart) {
    boolChart.dispose();
    boolChart = null;
  }
});
</script>

<style scoped>
.input {
  width: 100%;
  margin-top: 6px;
  border: 1px solid rgba(173, 236, 255, 0.2);
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.2);
  color: #eaf8fc;
  padding: 8px 10px;
  outline: none;
}

.input:focus {
  border-color: rgba(136, 218, 245, 0.55);
}

.fade-enter-active,
.fade-leave-active {
  transition: all 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
