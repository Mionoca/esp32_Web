# Server (Express + MySQL + Huawei IoTDA)

## 1. 初始化

```bash
cd server
cp .env.example .env
npm install
```

## 2. 建表

```sql
-- 执行 sql/device_history.sql
```

## 3. 启动

```bash
npm run dev
```

默认端口：`3000`。
默认轮询：`POLL_INTERVAL_MS=1000`（1秒）。

## 环境变量说明（与微信小程序连接方式对齐）

- `HUAWEI_REGION=cn-north-4`（默认北京四）
- `HUAWEI_IAM_ENDPOINT` 可留空，自动使用 `https://iam.<region>.myhuaweicloud.com`
- `HUAWEI_IAM_DOMAIN_ID` 与 `HUAWEI_IAM_DOMAIN_NAME` 二选一，优先用 `DOMAIN_ID`
- `HUAWEI_PROJECT_ID` 可留空；后端会通过 IAM `/v3/auth/projects` 自动解析 region 对应项目 ID

## 4. API

- `GET /api/device/realtime`
- `GET /api/device/history?limit=50`
- `DELETE /api/device/history`（清空当前设备历史）
- `POST /api/device/command`
- `POST /api/command` (兼容入口)
- `GET /api/huawei/config`
- `POST /api/huawei/connect`

## 5. 说明

- 历史表新增 `raw_properties(JSON)`，用于保存设备影子上报的全部字段（键名保持原样）。
- 前端报警控制与微信小程序一致：`command_name=beep`，`paras.durationMs=10000/0`。
