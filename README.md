# 赛博大仙 World Cup Oracle

内部使用的 2026 世界杯比分预测实验系统。第一版使用数据模型作为主预测，用玄学因子做小幅残差修正，并持续记录赛果以比较纯 AI 模型与 AI + 玄学修正的命中率。

## 快速启动

当前 MVP 无 npm 依赖，要求 Node.js 24+。

```bash
node server.js
```

打开：

```text
http://localhost:3000
```

如果 3000 端口被占用：

```bash
PORT=3001 node server.js
```

## 临时分享

本地运行后，可以用 SSH 反向隧道临时分享：

```bash
ssh -R 80:localhost:3001 nokey@localhost.run
```

终端会输出一个 `https://*.lhr.life` 地址。电脑休眠、服务停止或隧道断开后，该地址会失效。

## 长期部署

项目已包含 `Dockerfile` 和 `render.yaml`，适合部署到 Render。

推荐流程：

1. 把项目推到 GitHub。
2. 在 Render 选择 New Blueprint。
3. 选择这个 GitHub 仓库。
4. Render 会用 Docker 启动：先导入 openfootball 2026 赛程，再运行网站。

部署后会得到一个固定公网 URL，适合发给其他人长期访问。

## 已包含功能

- 首页比赛列表
- 比赛详情页
- AI 基础预测：Elo + Poisson + Monte Carlo
- 玄学因子自动生成与规则修正
- 最终比分与胜平负推荐
- 后台新增比赛、编辑球队、录入赛果、重新预测
- 后台一键从 GitHub 刷新 2026 世界杯赛程
- 命中率统计：纯 AI vs 大仙修正
- SQLite 持久化数据库：`data/oracle.sqlite`

## 真实赛程数据

当前采用现成 GitHub 数据源：

- 仓库：`openfootball/worldcup.json`
- 目录：<https://github.com/openfootball/worldcup.json/tree/master/2026>
- 许可：CC0 1.0 Universal

导入命令：

```bash
node scripts/importOpenFootball2026.js
```

也可以在网站后台点击“从 GitHub 刷新真实赛程”。导入后会清空旧比赛、写入 104 场 2026 世界杯赛程、保留源信息、生成预测，并对已带最终比分的比赛自动评分。

网站启动后默认会自动同步一次 openfootball 数据源，之后每 10 分钟同步一次；前端首页、详情页和统计页每 60 秒自动重新拉取本地 API。要关闭服务器自动同步：

```bash
AUTO_SYNC_INTERVAL_MS=0 node server.js
```

## 目录

```text
.
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── lib/
│   ├── db.js
│   ├── mystic.js
│   ├── prediction.js
│   └── scoring.js
├── scripts/
│   ├── runPredictions.js
│   └── seed.js
├── server.js
└── data/
```

## 数据模型

启动服务时会自动创建以下表：

- `teams`
- `matches`
- `predictions`
- `mystic_factors`
- `results_stats`
- `model_settings`

每次重新运行预测会生成新的预测快照，并保留历史记录。列表和详情默认展示每场比赛最新预测。

## 风险控制

玄学修正默认权重为 10%，单场每个方向修正限制为 ±5%，避免修正污染主模型。统计页会比较修正前后效果，若长期为负，应降低或关闭玄学权重。
