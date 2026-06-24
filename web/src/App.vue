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
        :key="item.key"
        class="min-w-0 rounded-2xl border border-cyan-200/20 bg-black/25 p-4 shadow-lg shadow-cyan-900/20"
      >
        <div class="break-words text-xs font-medium tracking-wide text-cyan-100/60">{{ item.label }}</div>
        <div class="mt-2 break-all text-xl font-semibold leading-tight text-cyan-50" :title="String(item.value)">
          {{ item.value }}
        </div>
      </article>
    </section>

    <section class="mt-4 rounded-2xl border border-cyan-200/20 bg-black/25 p-5 shadow-lg shadow-cyan-900/20">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">AI 灾情风险预测</h2>
          <p class="mt-1 text-xs text-cyan-100/60">
            模型：{{ riskAnalysis?.model || aiConfig.model || "mimo-v2.5" }}，结果仅作辅助判断
          </p>
        </div>
        <button
          class="rounded-lg border border-cyan-200/20 px-3 py-1.5 text-xs text-cyan-50 transition hover:bg-cyan-300/10 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="riskLoading || historyRows.length === 0"
          @click="fetchRiskAnalysis"
        >
          {{ riskLoading ? "分析中..." : "生成风险预测" }}
        </button>
      </div>

      <div v-if="riskError" class="rounded-xl border border-red-300/30 bg-red-500/10 p-3 text-sm text-red-100">
        {{ riskError }}
      </div>

      <div v-else-if="riskAnalysis" class="grid gap-4 xl:grid-cols-[220px_1fr]">
        <div class="rounded-xl border border-cyan-200/20 bg-black/20 p-4">
          <p class="text-xs text-cyan-100/60">综合风险概率</p>
          <div class="mt-2 text-4xl font-semibold text-cyan-50">{{ riskAnalysis.overallRisk }}%</div>
          <div class="mt-3 h-2 overflow-hidden rounded-full bg-cyan-950/80">
            <div
              class="h-full rounded-full transition-all"
              :class="riskBarClass(riskAnalysis.overallRisk)"
              :style="{ width: `${riskAnalysis.overallRisk}%` }"
            ></div>
          </div>
          <p class="mt-3 text-xs text-cyan-100/65">
            {{ formatBeijingTime(riskAnalysis.generatedAt) }}
          </p>
        </div>

        <div class="space-y-4">
          <p class="rounded-xl border border-cyan-200/15 bg-cyan-500/5 p-3 text-sm text-cyan-50">
            {{ riskAnalysis.summary }}
          </p>
          <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <article
              v-for="risk in riskAnalysis.risks"
              :key="risk.type"
              class="rounded-xl border border-cyan-200/15 bg-black/15 p-3"
            >
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-semibold text-cyan-50">{{ risk.label }}</h3>
                <span class="rounded-full px-2 py-0.5 text-xs" :class="riskLevelClass(risk.level)">
                  {{ risk.level }}
                </span>
              </div>
              <div class="mt-2 text-2xl font-semibold">{{ risk.probability }}%</div>
              <p class="mt-2 text-xs leading-5 text-cyan-100/65">{{ risk.reason }}</p>
            </article>
          </div>
          <div v-if="riskAnalysis.suggestions?.length" class="rounded-xl border border-amber-200/20 bg-amber-500/10 p-3">
            <h3 class="mb-2 text-sm font-semibold text-amber-100">处置建议</h3>
            <ul class="grid gap-1 text-sm text-amber-50/90 md:grid-cols-2">
              <li v-for="item in riskAnalysis.suggestions" :key="item">- {{ item }}</li>
            </ul>
          </div>
        </div>
      </div>

      <div v-else class="rounded-xl border border-dashed border-cyan-200/20 p-4 text-sm text-cyan-100/55">
        点击“生成风险预测”后，后端会把最近历史数据整理后发送给 MiMo 模型，并返回各类风险概率。
      </div>
    </section>

    <section class="mt-4 rounded-2xl border border-cyan-200/20 bg-black/25 p-5 shadow-lg shadow-cyan-900/20">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold">异常开锁提醒</h2>
          <p class="mt-1 text-xs text-cyan-100/60">
            夜间规则：23:00-06:00；AI 会结合历史开锁习惯判断偏离情况
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            class="rounded-lg border border-cyan-200/20 px-3 py-1.5 text-xs text-cyan-50 transition hover:bg-cyan-300/10 disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="unlockLoading"
            @click="fetchUnlockAnomalies"
          >
            刷新提醒
          </button>
          <button
            class="rounded-lg border border-amber-200/30 px-3 py-1.5 text-xs text-amber-50 transition hover:bg-amber-300/10 disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="unlockAnalyzing || historyRows.length === 0"
            @click="analyzeUnlockAnomalies"
          >
            {{ unlockAnalyzing ? "分析中..." : "AI 分析开锁习惯" }}
          </button>
        </div>
      </div>

      <div
        v-if="unlockUnreadCount > 0"
        class="mb-4 rounded-xl border border-red-300/35 bg-red-500/10 p-3 text-sm text-red-50"
      >
        发现 {{ unlockUnreadCount }} 条未读异常开锁记录，请及时核对开锁时间和刷卡卡号。
      </div>

      <div v-if="unlockError" class="rounded-xl border border-red-300/30 bg-red-500/10 p-3 text-sm text-red-100">
        {{ unlockError }}
      </div>

      <div
        v-if="!unlockError && unlockHabitSummary"
        class="mb-4 rounded-xl border border-amber-200/25 bg-amber-300/10 p-3 text-sm text-amber-50"
      >
        <div class="mb-1 font-semibold">最近 AI 开锁习惯分析</div>
        <p class="leading-6">{{ unlockHabitSummary }}</p>
        <p v-if="unlockHabitAnalyzedEvents" class="mt-1 text-xs text-amber-50/70">
          基于 {{ unlockHabitAnalyzedEvents }} 次历史开锁事件分析
        </p>
      </div>

      <div v-if="!unlockError && unlockAnomalies.length" class="grid gap-3">
        <article
          v-for="item in unlockAnomalies"
          :key="item.id"
          class="rounded-xl border p-4"
          :class="item.isRead ? 'border-cyan-200/15 bg-black/10' : 'border-red-300/30 bg-red-500/10'"
        >
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-semibold text-cyan-50">{{ unlockAnomalyTypeLabel(item.anomalyType) }}</h3>
                <span class="rounded-full px-2 py-0.5 text-xs" :class="riskLevelClass(item.level)">
                  {{ riskLevelText(item.level) }}
                </span>
                <span v-if="!item.isRead" class="rounded-full bg-red-400/20 px-2 py-0.5 text-xs text-red-100">
                  未读
                </span>
              </div>
              <p class="mt-2 text-sm text-cyan-100/75">
                开锁时间：{{ formatBeijingTime(item.unlockTime) }}
                <span class="ml-3">卡号：{{ item.cardUid || "--" }}</span>
              </p>
              <p class="mt-2 text-sm leading-6 text-cyan-50">{{ item.reason }}</p>
              <p v-if="item.aiSummary" class="mt-1 text-xs text-cyan-100/55">AI 摘要：{{ item.aiSummary }}</p>
            </div>
            <button
              v-if="!item.isRead"
              class="rounded-lg border border-cyan-200/20 px-3 py-1.5 text-xs text-cyan-50 transition hover:bg-cyan-300/10"
              @click="markUnlockAnomalyRead(item.id)"
            >
              标记已读
            </button>
          </div>
        </article>
      </div>

      <div v-else-if="!unlockError" class="rounded-xl border border-dashed border-cyan-200/20 p-4 text-sm text-cyan-100/55">
        暂无异常开锁记录。页面刷新会自动扫描夜间开锁，点击 AI 分析可识别偏离历史习惯的开锁时间。
      </div>
    </section>

    <section class="mt-4 rounded-2xl border border-cyan-200/20 bg-black/25 p-4 shadow-lg shadow-cyan-900/20">
      <h3 class="mb-2 text-sm font-semibold text-cyan-100/90">原始上报 JSON</h3>
      <pre class="max-h-52 overflow-auto rounded-lg bg-black/30 p-3 text-xs text-cyan-100/80">{{ rawRealtimeJson }}</pre>
    </section>

    <section class="mt-6 rounded-2xl border border-cyan-200/20 bg-black/25 p-5 shadow-lg shadow-cyan-900/20">
      <div class="mb-4 flex items-center justify-between">
        <h2 class="text-lg font-semibold">摄像头画面</h2>
        <button
          class="rounded-lg border border-cyan-200/20 px-3 py-1.5 text-xs text-cyan-50 transition hover:bg-cyan-300/10"
          @click="refreshCamera"
        >
          刷新画面
        </button>
      </div>

      <div class="grid gap-4 xl:grid-cols-2">
        <article
          v-for="panel in cameraPanels"
          :key="panel.type"
          class="rounded-xl border p-4"
          :class="panel.type === 'alarm' ? 'border-red-300/35 bg-red-500/5' : 'border-cyan-200/20 bg-black/10'"
        >
          <div class="mb-3 flex items-center justify-between gap-3">
            <h3 class="text-base font-semibold" :class="panel.type === 'alarm' ? 'text-red-100' : 'text-cyan-50'">
              {{ panel.title }}
            </h3>
            <span class="rounded-full border px-2 py-0.5 text-xs" :class="panel.type === 'alarm' ? 'border-red-300/40 text-red-100' : 'border-cyan-200/30 text-cyan-100/80'">
              {{ panel.badge }}
            </span>
          </div>

          <div class="flex justify-center">
            <div v-if="panel.frame.url" class="overflow-hidden rounded-lg border border-cyan-200/20">
              <img
                :src="panel.frame.url"
                :alt="panel.title"
                class="max-h-[420px] w-auto object-contain"
                @error="panel.frame.error = true"
              />
            </div>
            <div v-else class="flex h-[300px] w-full items-center justify-center rounded-lg border border-dashed border-cyan-200/20">
              <p class="text-sm text-cyan-100/50">{{ panel.frame.error ? "摄像头连接失败" : panel.emptyText }}</p>
            </div>
          </div>

          <div v-if="panel.frame.time" class="mt-2 grid gap-1 text-center text-xs text-cyan-100/60">
            <p>接收时间：{{ formatBeijingTime(panel.frame.time) }}</p>
            <p v-if="panel.frame.capturedAtMs !== null">ESP32拍摄时间：{{ formatDuration(panel.frame.capturedAtMs) }}</p>
            <p v-if="panel.frame.alarmType">报警类型：{{ panel.frame.alarmType }}</p>
          </div>
        </article>
      </div>
    </section>

    <section class="mt-6 grid gap-6 xl:grid-cols-[380px_1fr]">
      <article class="rounded-2xl border border-cyan-200/20 bg-black/25 p-5 shadow-lg shadow-cyan-900/20">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="text-lg font-semibold">快捷控制面板</h2>
            <p class="mt-1 text-sm text-cyan-100/65">未连接前仅可查看历史数据库，不可下发命令</p>
          </div>
          <span
            class="shrink-0 rounded-full border px-2.5 py-1 text-xs"
            :class="connected ? 'border-emerald-300/35 text-emerald-200' : 'border-amber-300/35 text-amber-200'"
          >
            {{ connected ? "在线" : "离线" }}
          </span>
        </div>

        <div class="mt-5 grid gap-4">
          <section
            v-for="group in controlGroups"
            :key="group.title"
            class="rounded-xl border border-cyan-200/10 bg-cyan-950/20 p-3"
          >
            <div class="mb-3 flex items-center justify-between">
              <h3 class="text-sm font-semibold text-cyan-50">{{ group.title }}</h3>
              <span class="text-xs text-cyan-100/45">{{ group.badge }}</span>
            </div>
            <div class="grid gap-3" :class="group.gridClass">
              <button
                v-for="action in group.actions"
                :key="action.label"
                :disabled="sending || !connected"
                class="group min-h-[72px] rounded-xl border px-4 py-3 text-left transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                :class="action.className"
                @click="sendCommand(action)"
              >
                <span class="flex items-center justify-between gap-3">
                  <span class="text-base font-semibold text-cyan-50">{{ action.label }}</span>
                  <span
                    class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold"
                    :class="action.markClass"
                  >
                    {{ action.mark }}
                  </span>
                </span>
              </button>
            </div>
          </section>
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
        <div v-if="numericChartGroups.length" class="space-y-5">
          <section
            v-for="group in numericChartGroups"
            :key="group.id"
            class="border-t border-cyan-200/10 pt-3 first:border-t-0 first:pt-0"
          >
            <h3 class="mb-2 text-sm font-semibold text-cyan-100/90">{{ group.title }}</h3>
            <div ref="numericChartRefs" class="h-[240px] w-full"></div>
          </section>
        </div>
        <div v-else class="rounded-xl border border-dashed border-cyan-200/20 px-4 py-8 text-center text-sm text-cyan-100/60">
          暂无数值历史数据
        </div>
        <h3 class="mb-2 mt-4 text-sm font-semibold text-cyan-100/90">开关状态折线图（否=0，是=1）</h3>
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
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import * as echarts from "echarts";
import { buildMagnitudeGroups } from "./chartGroups.js";

const apiBase = import.meta.env.VITE_API_BASE || "/api";
const connected = ref(false);
const connecting = ref(false);
const realtime = ref(null);
const historyRows = ref([]);
const sending = ref(false);
const errorMsg = ref("");
const missingConfig = ref([]);
const aiConfig = ref({ model: "mimo-v2.5", configured: false });
const riskAnalysis = ref(null);
const riskLoading = ref(false);
const riskError = ref("");
const unlockAnomalies = ref([]);
const unlockUnreadCount = ref(0);
const unlockHabitSummary = ref("");
const unlockHabitAnalyzedEvents = ref(0);
const unlockLoading = ref(false);
const unlockAnalyzing = ref(false);
const unlockError = ref("");
const cameraFrames = ref({
  normal: { url: null, time: null, capturedAtMs: null, alarmType: "", error: false, key: "" },
  alarm: { url: null, time: null, capturedAtMs: null, alarmType: "", error: false, key: "" },
});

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

const controlGroups = [
  {
    title: "门锁控制",
    badge: "LOCK",
    gridClass: "grid-cols-2",
    actions: [
      {
        label: "开锁",
        mark: "开",
        cmdName: "lock",
        cmdKey: "setLock",
        cmdVal: true,
        className: "border-cyan-300/35 bg-cyan-500/10 hover:border-cyan-200/60 hover:bg-cyan-500/20",
        markClass: "border-cyan-200/25 bg-cyan-300/10 text-cyan-100",
      },
      {
        label: "关锁",
        mark: "关",
        cmdName: "lock",
        cmdKey: "setLock",
        cmdVal: false,
        className: "border-cyan-300/35 bg-cyan-500/10 hover:border-cyan-200/60 hover:bg-cyan-500/20",
        markClass: "border-cyan-200/25 bg-cyan-300/10 text-cyan-100",
      },
    ],
  },
  {
    title: "蜂鸣器控制",
    badge: "BEEP",
    gridClass: "grid-cols-1",
    actions: [
      {
        label: "蜂鸣器报警",
        mark: "1s",
        cmdName: "beep",
        cmdKey: "durationMs",
        cmdVal: 1000,
        className: "border-amber-300/35 bg-amber-500/10 hover:border-amber-200/60 hover:bg-amber-500/20",
        markClass: "border-amber-200/25 bg-amber-300/10 text-amber-100",
      },
    ],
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

const PROPERTY_LABELS = {
  deviceId: "设备ID",
  deviceid: "设备ID",
  gasRaw: "气体原始值",
  gasAdc: "气体ADC值",
  gas: "气体浓度",
  gasAlarm: "气体报警",
  gasDeltaRaw: "气体变化值",
  gasVoltageMv: "气体电压(mV)",
  gasMv: "气体电压(mV)",
  gasWarmupActive: "气体传感器预热中",
  gasWarmupRemainingMs: "气体预热剩余时间(ms)",
  humidity: "湿度",
  hum: "湿度",
  temperature: "温度",
  temp: "温度",
  lockState: "门锁状态",
  setLock: "门锁状态",
  lock: "门锁状态",
  cardDetected: "检测到卡片",
  lastCardUid: "最近刷卡卡号",
  cardUid: "刷卡卡号",
  vibrationAlarm: "震动报警",
  vibrationLevel: "震动强度",
  alarm: "报警状态",
  setAlarm: "报警状态",
  cameraState: "摄像头状态",
  camera: "摄像头状态",
  cameraOnline: "摄像头在线状态",
  cameraLastUploadMs: "摄像头最近上传耗时(ms)",
  cameraLastCaptureMs: "摄像头最近拍摄耗时(ms)",
};

const HISTORY_CHART_EXCLUDED_KEYS = new Set([
  "cameraLastUploadMs",
  "cameraLastCaptureMs",
  "vibrationLevel",
]);

const HISTORY_CHART_NUMERIC_FORMATTERS = {
  gasWarmupRemainingMs: {
    label: "气体预热剩余时间(s)",
    value: (raw) => {
      const n = Number(raw);
      return Number.isFinite(n) ? Math.round((n / 1000) * 10) / 10 : null;
    },
  },
};

function formatPropertyLabel(key) {
  return PROPERTY_LABELS[key] || key;
}

function formatHistoryChartLabel(key) {
  return HISTORY_CHART_NUMERIC_FORMATTERS[key]?.label || formatPropertyLabel(key);
}

function formatHistoryChartNumericValue(key, raw) {
  const formatter = HISTORY_CHART_NUMERIC_FORMATTERS[key];
  if (formatter) {
    return formatter.value(raw);
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function formatBooleanValue(value) {
  return value ? "是" : "否";
}

function formatPropertyValue(key, value) {
  if (value === null || value === undefined || value === "") {
    return "--";
  }
  if (typeof value === "boolean") {
    return formatBooleanValue(value);
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return formatValue(value);
}

const cards = computed(() => {
  const props = getRealtimeProperties();
  return Object.keys(props).map((key) => ({
    key,
    label: formatPropertyLabel(key),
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

const cameraPanels = computed(() => [
  {
    type: "normal",
    title: "正常实时图像",
    badge: "normal",
    emptyText: "等待正常实时图像...",
    frame: cameraFrames.value.normal,
  },
  {
    type: "alarm",
    title: "报警图像",
    badge: "alarm",
    emptyText: "暂无报警图像",
    frame: cameraFrames.value.alarm,
  },
]);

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

function formatDuration(ms) {
  const totalMs = Number(ms);
  if (!Number.isFinite(totalMs) || totalMs < 0) {
    return "--";
  }
  const seconds = Math.floor(totalMs / 1000);
  const millis = Math.floor(totalMs % 1000);
  const minutes = Math.floor(seconds / 60);
  const remainSeconds = seconds % 60;
  if (minutes > 0) {
    return `${minutes}分${remainSeconds}秒`;
  }
  return `${remainSeconds}.${String(millis).padStart(3, "0")}秒`;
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

function buildAssetUrl(url) {
  if (!url) {
    return null;
  }
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  if (apiBase.endsWith("/api") && url.startsWith("/uploads/")) {
    return `${apiBase}${url}`;
  }
  return url;
}

function updateCameraFrame(frame) {
  if (!frame?.url) {
    return;
  }
  const frameType = frame.type === "alarm" ? "alarm" : "normal";
  const target = cameraFrames.value[frameType];
  const frameTime = frame.sentAt || frame.updatedAt || new Date().toISOString();
  const nextKey = `${frame.filename || frame.url}|${frameTime}`;
  if (nextKey === target.key) {
    return;
  }
  const assetUrl = buildAssetUrl(frame.url);
  const separator = assetUrl.includes("?") ? "&" : "?";
  target.url = `${assetUrl}${separator}t=${Date.now()}`;
  target.time = frameTime;
  target.capturedAtMs = frame.capturedAtMs ?? null;
  target.alarmType = frame.alarmType || "";
  target.key = nextKey;
  target.error = false;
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

async function fetchAiConfig() {
  const data = await apiRequest("/ai/config");
  aiConfig.value = data.config || aiConfig.value;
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

async function fetchRiskAnalysis() {
  riskLoading.value = true;
  riskError.value = "";
  try {
    const data = await apiRequest("/ai/disaster-risk?limit=120");
    riskAnalysis.value = data.data;
    showToast("success", "AI 分析完成");
  } catch (error) {
    const missing = Array.isArray(error?.data?.missing) ? error.data.missing : [];
    riskError.value = missing.length ? `AI 配置缺失：${missing.join(", ")}` : error.message;
    showToast("error", "AI 分析失败");
  } finally {
    riskLoading.value = false;
  }
}

function setUnlockAnomalyData(data) {
  const payload = data?.data || data || {};
  unlockAnomalies.value = Array.isArray(payload.items) ? payload.items : [];
  unlockUnreadCount.value = Number(payload.unreadCount || 0);
  if (payload.aiSummary) {
    unlockHabitSummary.value = payload.aiSummary;
  } else {
    const itemSummary = unlockAnomalies.value.find((item) => item.aiSummary)?.aiSummary;
    if (itemSummary) {
      unlockHabitSummary.value = itemSummary;
    }
  }
  if (Number(payload.analyzedEvents || 0) > 0) {
    unlockHabitAnalyzedEvents.value = Number(payload.analyzedEvents);
  }
}

async function fetchUnlockAnomalies() {
  unlockLoading.value = true;
  unlockError.value = "";
  try {
    const data = await apiRequest("/ai/unlock-anomalies?limit=20");
    setUnlockAnomalyData(data);
  } catch (error) {
    unlockError.value = error.message;
  } finally {
    unlockLoading.value = false;
  }
}

async function analyzeUnlockAnomalies() {
  unlockAnalyzing.value = true;
  unlockError.value = "";
  try {
    const data = await apiRequest("/ai/unlock-anomalies/analyze?limit=20", { method: "POST" });
    setUnlockAnomalyData(data);
    const payload = data.data || {};
    if (payload.aiSkippedReason) {
      showToast("error", payload.aiSkippedReason);
    } else {
      showToast("success", "开锁习惯分析完成");
    }
  } catch (error) {
    unlockError.value = error.message;
    showToast("error", "开锁习惯分析失败");
  } finally {
    unlockAnalyzing.value = false;
  }
}

async function markUnlockAnomalyRead(id) {
  unlockError.value = "";
  try {
    await apiRequest(`/ai/unlock-anomalies/${id}/read`, { method: "POST" });
    await fetchUnlockAnomalies();
  } catch (error) {
    unlockError.value = error.message;
  }
}

function unlockAnomalyTypeLabel(type) {
  if (type === "night_rule") {
    return "夜间异常开锁";
  }
  if (type === "ai_habit") {
    return "习惯偏离开锁";
  }
  return "异常开锁";
}

function riskLevelText(level) {
  const normalized = String(level || "").toLowerCase();
  if (normalized === "critical") {
    return "严重";
  }
  if (normalized === "high") {
    return "高";
  }
  if (normalized === "medium") {
    return "中";
  }
  return "低";
}

function riskLevelClass(level) {
  const normalized = String(level || "").toLowerCase();
  if (normalized === "critical") {
    return "bg-red-500/25 text-red-100";
  }
  if (normalized === "high") {
    return "bg-orange-500/25 text-orange-100";
  }
  if (normalized === "medium") {
    return "bg-amber-500/25 text-amber-100";
  }
  return "bg-emerald-500/20 text-emerald-100";
}

function riskBarClass(value) {
  const probability = Number(value);
  if (probability >= 80) {
    return "bg-red-400";
  }
  if (probability >= 60) {
    return "bg-orange-300";
  }
  if (probability >= 35) {
    return "bg-amber-300";
  }
  return "bg-emerald-300";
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

async function refreshCamera() {
  try {
    const frames = await Promise.all([
      apiRequest("/camera/latest?type=normal"),
      apiRequest("/camera/latest?type=alarm"),
    ]);
    for (const frame of frames) {
      if (frame.url) {
        updateCameraFrame(frame);
      }
    }
  } catch {
    // Silently fail - camera may not be connected
  }
}

const numericChartRefs = ref([]);
const boolChartRef = ref(null);
let numericCharts = [];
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
      if (HISTORY_CHART_EXCLUDED_KEYS.has(key)) {
        continue;
      }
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
    name: formatHistoryChartLabel(key),
    type: "line",
    smooth: true,
    data: historyRows.value.map((row) => {
      const props = getAllPropertiesFromRow(row);
      return formatHistoryChartNumericValue(key, props[key]);
    }),
  }));

  const booleanSeries = booleanKeys.map((key) => ({
    name: formatPropertyLabel(key),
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

  const numericGroups = buildMagnitudeGroups(numericSeries).map((group) => ({
    ...group,
    title: `历史数据折线图：${group.labels.join(" / ")}`,
  }));
  const booleanLabels = booleanKeys.map(formatPropertyLabel);

  return { x, xFull, numericGroups, booleanLabels, booleanSeries };
}

const numericChartGroups = computed(() => collectHistorySeries().numericGroups);

function buildNumericChartOption(group, x, xFull) {
  return {
    tooltip: {
      trigger: "axis",
      formatter(params) {
        const idx = params?.[0]?.dataIndex ?? 0;
        const lines = params.map((item) => `${item.marker}${item.seriesName}: ${item.value ?? "--"}`);
        return [`北京时间: ${xFull[idx] || "--"}`, ...lines].join("<br/>");
      },
    },
    legend: {
      data: group.labels,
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
    series: group.series,
  };
}

function syncNumericCharts(chartCount) {
  const refs = Array.isArray(numericChartRefs.value) ? numericChartRefs.value : [];
  for (let index = chartCount; index < numericCharts.length; index += 1) {
    numericCharts[index]?.dispose();
  }
  numericCharts.length = chartCount;

  for (let index = 0; index < chartCount; index += 1) {
    const el = refs[index];
    if (!el) {
      continue;
    }
    if (!numericCharts[index] || numericCharts[index].getDom() !== el) {
      numericCharts[index]?.dispose();
      numericCharts[index] = echarts.init(el);
    }
  }
}

function renderChart() {
  const { x, xFull, numericGroups } = collectHistorySeries();
  syncNumericCharts(numericGroups.length);

  numericGroups.forEach((group, index) => {
    const chartInstance = numericCharts[index];
    if (!chartInstance) {
      return;
    }
    chartInstance.setOption(buildNumericChartOption(group, x, xFull), true);
  });
}

function renderBoolChart() {
  if (!boolChart) {
    return;
  }

  const { x, xFull, booleanLabels, booleanSeries } = collectHistorySeries();
  boolChart.setOption({
    tooltip: {
      trigger: "axis",
      formatter(params) {
        const idx = params?.[0]?.dataIndex ?? 0;
        const lines = params.map((item) => {
          const label = item.value === 1 ? "是" : item.value === 0 ? "否" : "--";
          return `${item.marker}${item.seriesName}: ${label}`;
        });
        return [`北京时间: ${xFull[idx] || "--"}`, ...lines].join("<br/>");
      },
    },
    legend: {
      data: booleanLabels,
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
          return value === 1 ? "是" : "否";
        },
      },
      splitLine: { lineStyle: { color: "rgba(144, 214, 232, 0.12)" } },
    },
    series: booleanSeries,
  });
}

function initChart() {
  if (boolChartRef.value) {
    boolChart = echarts.init(boolChartRef.value);
  }
  renderChart();
  renderBoolChart();
}

function resizeChart() {
  for (const chartInstance of numericCharts) {
    if (chartInstance) {
      chartInstance.resize();
    }
  }
  if (boolChart) {
    boolChart.resize();
  }
}

watch(historyRows, async () => {
  await nextTick();
  renderChart();
  renderBoolChart();
});

const REALTIME_INTERVAL_MS = 1000;
const HISTORY_INTERVAL_MS = 1000;
let realtimeTimer = null;
let historyTimer = null;
let cameraEvents = null;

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

function clearCameraPolling() {
  if (cameraEvents) {
    cameraEvents.close();
    cameraEvents = null;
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

function startCameraPolling() {
  clearCameraPolling();
  refreshCamera();
  if (typeof EventSource !== "undefined") {
    cameraEvents = new EventSource(`${apiBase}/camera/events`);
    cameraEvents.addEventListener("frame", (event) => {
      updateCameraFrame(safeJson(event.data));
    });
  }
}

onMounted(async () => {
  await nextTick();
  initChart();
  window.addEventListener("resize", resizeChart);
  await Promise.all([
    fetchHuaweiStatus(),
    fetchAiConfig().catch(() => {}),
    fetchUnlockAnomalies().catch(() => {}),
  ]);
  startCameraPolling();
  if (connected.value) {
    await manualRefresh();
    restartPolling();
  }
});

onUnmounted(() => {
  clearPolling();
  clearCameraPolling();
  window.removeEventListener("resize", resizeChart);
  for (const chartInstance of numericCharts) {
    chartInstance?.dispose();
  }
  numericCharts = [];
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
