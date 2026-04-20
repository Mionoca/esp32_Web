# 基于华为云 IoTDA 的 ESP32 监控控制台

项目结构：

- `server`: Node.js + Express + Sequelize + MySQL
- `web`: Vue 3 + Vite + TailwindCSS + ECharts

## 1. 数据库建表 SQL

SQL 文件在：

- `server/sql/device_history.sql`

## 2. 后端启动

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

后端默认端口：`3000`

## 3. 前端启动

```bash
cd web
cp .env.example .env
npm install
npm run dev
```

前端默认端口：`5173`，已代理 `/api` 到 `http://localhost:3000`。

## 4. 已实现 API

- `GET /api/device/realtime`
- `GET /api/device/history?limit=50`
- `DELETE /api/device/history`
- `POST /api/device/command`
- `POST /api/command`（兼容入口）
- `GET /api/huawei/config`
- `POST /api/huawei/connect`

## 5. 后端关键能力

- IAM `X-Subject-Token` 自动获取与刷新
- 鉴权方式对齐微信小程序：支持 `IAM Domain ID` 优先、`cn-north-4` 区域项目自动解析
- 通过后端中转调用 IoTDA 下发命令
- 定时轮询设备影子并比对后入库（方案 A）
- `raw_properties(JSON)` 保存设备全部上报字段，前端监控看板和历史图按字段动态展示
