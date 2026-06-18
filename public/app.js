const app = document.querySelector("#app");

const state = {
  matches: [],
  teams: [],
  stats: null,
  settings: null,
  source: null
};

const api = {
  async get(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  },
  async send(path, method, body = {}) {
    const res = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }
};

function pct(value) {
  return `${Math.round((value || 0) * 1000) / 10}%`;
}

function dateText(value) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function statusBadge(match) {
  if (match.status === "finished") return `<span class="badge done">已完赛</span>`;
  if (match.status === "live") return `<span class="badge warn">进行中</span>`;
  return `<span class="badge">未开始</span>`;
}

function resultLabel(prediction) {
  if (!prediction) return "待预测";
  const items = [
    ["主胜", prediction.finalHomeWinProb],
    ["平局", prediction.finalDrawProb],
    ["客胜", prediction.finalAwayWinProb]
  ].sort((a, b) => b[1] - a[1]);
  return items[0][0];
}

function scoreDisplay(match) {
  if (match.homeScore === null || match.awayScore === null) return "";
  return ` · 实际 ${match.homeScore}:${match.awayScore}`;
}

function matchCard(match) {
  const p = match.prediction;
  return `
    <article class="match-card">
      <div class="match-head">
        <div>
          <div class="muted">${dateText(match.matchTime)} · ${match.stage}${match.groupName ? ` · ${match.groupName}` : ""}${match.venue ? ` · ${match.venue}` : ""}${scoreDisplay(match)}</div>
          <div class="teams">${match.homeTeam.name} vs ${match.awayTeam.name}</div>
        </div>
        ${statusBadge(match)}
      </div>
      ${p ? `
        <div>
          <div class="prediction-row"><span>AI预测比分</span><strong>${p.aiScorePrediction}</strong></div>
          <div class="prediction-row"><span>大仙修正比分</span><strong>${p.finalScorePrediction}</strong></div>
          <div class="prediction-row"><span>最终推荐</span><strong>${resultLabel(p)}</strong></div>
          <div class="prediction-row"><span>置信度</span><strong>${pct(p.confidence)}</strong></div>
        </div>
      ` : `<div class="empty">还没有预测快照</div>`}
      <div class="actions">
        <a class="button primary" href="#/matches/${match.id}">查看详情</a>
        <button onclick="rerunPrediction(${match.id})">重新预测</button>
      </div>
    </article>
  `;
}

async function loadBase() {
  const [matches, teams, source] = await Promise.all([
    api.get("/api/matches"),
    api.get("/api/teams"),
    api.get("/api/source")
  ]);
  state.matches = matches;
  state.teams = teams;
  state.source = source;
}

function sourcePanel(card = true) {
  const className = card ? "panel source-panel" : "source-panel source-inline";
  if (!state.source) {
    return `
      <div class="${className}">
        <strong>数据源</strong>
        <span class="muted">当前为本地种子数据，可在后台从 GitHub 导入 2026 赛程。</span>
      </div>
    `;
  }
  return `
    <div class="${className}">
      <strong>数据源：${state.source.name}</strong>
      <span class="muted">已导入 ${state.source.matches_imported} 场 · ${new Date(state.source.imported_at).toLocaleString("zh-CN")} · ${state.source.license}</span>
      <a href="${state.source.url}" target="_blank" rel="noreferrer">查看 GitHub</a>
    </div>
  `;
}

function featuredMatches() {
  const now = new Date();
  const upcoming = state.matches.filter(match => new Date(match.matchTime) >= new Date(now.getTime() - 12 * 60 * 60 * 1000));
  return (upcoming.length ? upcoming : state.matches).slice(0, 24);
}

async function renderHome() {
  await loadBase();
  const displayMatches = featuredMatches();
  app.innerHTML = `
    ${sourcePanel()}
    <section class="section-title">
      <div>
        <h2>今日/近期比赛</h2>
        <p class="muted">共 ${state.matches.length} 场。数据模型为主，玄学残差修正默认只占 10%。</p>
      </div>
      <a class="button primary" href="#/admin">添加比赛</a>
    </section>
    <section class="grid">
      ${displayMatches.length ? displayMatches.map(match => `<div class="span-6">${matchCard(match)}</div>`).join("") : `<div class="span-12 empty">暂无比赛</div>`}
    </section>
  `;
}

function probPanel(title, home, draw, away) {
  return `
    <div class="panel">
      <h3>${title}</h3>
      <div class="prob-grid">
        <div class="prob"><span>主胜</span><strong>${pct(home)}</strong></div>
        <div class="prob"><span>平局</span><strong>${pct(draw)}</strong></div>
        <div class="prob"><span>客胜</span><strong>${pct(away)}</strong></div>
      </div>
    </div>
  `;
}

async function renderDetail(id) {
  const match = await api.get(`/api/matches/${id}`);
  const p = match.prediction;
  const f = match.mysticFactors;
  app.innerHTML = `
    <section class="section-title">
      <div>
        <h2>${match.homeTeam.name} vs ${match.awayTeam.name}</h2>
        <p class="muted">${dateText(match.matchTime)} · ${match.stage}${match.groupName ? ` · ${match.groupName}` : ""}${match.venue ? ` · ${match.venue}` : ""}</p>
      </div>
      <div class="actions">
        <a class="button" href="#/">返回</a>
        <button class="primary" onclick="rerunPrediction(${match.id})">重新运行预测</button>
      </div>
    </section>
    ${p ? `
      <section class="grid">
        <div class="span-6">${probPanel("AI模型", p.aiHomeWinProb, p.aiDrawProb, p.aiAwayWinProb)}</div>
        <div class="span-6">${probPanel("最终预测", p.finalHomeWinProb, p.finalDrawProb, p.finalAwayWinProb)}</div>
        <div class="span-5 panel">
          <h3>推荐比分</h3>
          <div class="prediction-row"><span>AI最可能比分</span><strong>${p.aiScorePrediction}</strong></div>
          <div class="prediction-row"><span>大仙修正比分</span><strong>${match.homeTeam.name} ${p.finalScorePrediction} ${match.awayTeam.name}</strong></div>
          <div class="prediction-row"><span>最终推荐</span><strong>${resultLabel(p)}</strong></div>
          <div class="prediction-row"><span>置信度</span><strong>${pct(p.confidence)}</strong></div>
        </div>
        <div class="span-7 panel">
          <h3>玄学因子</h3>
          ${f ? `
            <div class="metric-row"><span>开球时辰</span><strong>${f.time_branch}</strong></div>
            <div class="metric-row"><span>比赛日期干支</span><strong>${f.ganzhi_day}</strong></div>
            <div class="metric-row"><span>主客五行</span><strong>${f.home_element} / ${f.away_element}</strong></div>
            <div class="metric-row"><span>队服五行</span><strong>${f.home_kit_element} / ${f.away_kit_element}</strong></div>
            <div class="metric-row"><span>卦象</span><strong>${f.hexagram_name}</strong></div>
            <div class="metric-row"><span>节气</span><strong>${f.solar_term}</strong></div>
            <div class="metric-row"><span>阴阳偏向</span><strong>${f.yin_yang_bias}</strong></div>
          ` : `<div class="empty">暂无玄学因子</div>`}
        </div>
        <div class="span-12 panel">
          <h3>玄学修正</h3>
          <div class="prob-grid">
            <div class="prob"><span>主队修正</span><strong>${pct(p.mysticHomeAdjustment)}</strong></div>
            <div class="prob"><span>平局修正</span><strong>${pct(p.mysticDrawAdjustment)}</strong></div>
            <div class="prob"><span>客队修正</span><strong>${pct(p.mysticAwayAdjustment)}</strong></div>
          </div>
          <p class="muted">${f?.notes || "暂无说明"}</p>
        </div>
      </section>
    ` : `<div class="empty">暂无预测</div>`}
  `;
}

function teamOptions(selectedId) {
  return state.teams.map(team => `
    <option value="${team.id}" ${Number(selectedId) === team.id ? "selected" : ""}>${team.name}</option>
  `).join("");
}

async function renderAdmin() {
  await loadBase();
  state.settings = await api.get("/api/settings");
  app.innerHTML = `
    <section class="section-title">
      <div>
        <h2>后台管理</h2>
        <p class="muted">新增比赛、录入赛果、编辑球队和调整模型权重。</p>
      </div>
    </section>
    <section class="grid">
      <div class="span-5 panel">
        <h3>新增比赛</h3>
        <form id="match-form">
          <div class="form-grid">
            <label>比赛时间 <input name="matchTime" type="datetime-local" required></label>
            <label>阶段 <input name="stage" value="小组赛"></label>
            <label>主队 <select name="homeTeamId">${teamOptions()}</select></label>
            <label>客队 <select name="awayTeamId">${teamOptions()}</select></label>
            <label>小组 <input name="groupName" placeholder="A组"></label>
            <label>场地 <input name="venue" placeholder="Mexico City"></label>
            <label>状态
              <select name="status">
                <option value="scheduled">未开始</option>
                <option value="live">进行中</option>
                <option value="finished">已完赛</option>
              </select>
            </label>
          </div>
          <button class="primary">添加并预测</button>
        </form>
      </div>
      <div class="span-7 panel">
        <div class="section-title">
          <h3>模型权重</h3>
          <button class="primary" onclick="refreshOpenFootball(event)">从 GitHub 刷新真实赛程</button>
        </div>
        ${sourcePanel(false)}
        <form id="settings-form">
          <div class="form-grid">
            <label>AI权重 <input name="aiWeight" type="number" step="0.01" min="0" max="1" value="${state.settings.ai_weight}"></label>
            <label>玄学权重 <input name="mysticWeight" type="number" step="0.01" min="0" max="1" value="${state.settings.mystic_weight}"></label>
            <label>单项最大玄学修正 <input name="maxMysticAdjustment" type="number" step="0.01" min="0" max="0.2" value="${state.settings.max_mystic_adjustment}"></label>
          </div>
          <button class="primary">保存权重</button>
        </form>
      </div>
      <div class="span-12 panel">
        <h3>比赛管理</h3>
        <table>
          <thead>
            <tr>
              <th>比赛</th>
              <th>时间</th>
              <th>场地</th>
              <th>预测</th>
              <th>实际比分</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${state.matches.map(match => `
              <tr>
                <td>${match.homeTeam.name} vs ${match.awayTeam.name}</td>
                <td>${dateText(match.matchTime)}</td>
                <td>${match.venue || "-"}</td>
                <td>${match.prediction ? `${match.prediction.aiScorePrediction} / ${match.prediction.finalScorePrediction}` : "-"}</td>
                <td>
                  <input id="score-h-${match.id}" type="number" min="0" value="${match.homeScore ?? ""}" style="width:72px">
                  :
                  <input id="score-a-${match.id}" type="number" min="0" value="${match.awayScore ?? ""}" style="width:72px">
                </td>
                <td>
                  <select id="status-${match.id}">
                    <option value="scheduled" ${match.status === "scheduled" ? "selected" : ""}>未开始</option>
                    <option value="live" ${match.status === "live" ? "selected" : ""}>进行中</option>
                    <option value="finished" ${match.status === "finished" ? "selected" : ""}>已完赛</option>
                  </select>
                </td>
                <td class="actions">
                  <button onclick="saveResult(${match.id})">录入</button>
                  <button onclick="rerunPrediction(${match.id})">预测</button>
                  <a class="button" href="#/matches/${match.id}">详情</a>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
      <div class="span-12 panel">
        <h3>球队管理</h3>
        <table>
          <thead>
            <tr>
              <th>球队</th>
              <th>Elo</th>
              <th>进攻</th>
              <th>防守</th>
              <th>区域</th>
              <th>五行</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${state.teams.map(team => `
              <tr>
                <td><input id="team-name-${team.id}" value="${team.name}"></td>
                <td><input id="team-elo-${team.id}" type="number" value="${team.elo_rating}"></td>
                <td><input id="team-attack-${team.id}" type="number" step="0.01" value="${team.attack_strength}"></td>
                <td><input id="team-defense-${team.id}" type="number" step="0.01" value="${team.defense_strength}"></td>
                <td><input id="team-region-${team.id}" value="${team.region}"></td>
                <td>
                  <select id="team-element-${team.id}">
                    ${["木", "火", "土", "金", "水"].map(element => `<option ${team.element === element ? "selected" : ""}>${element}</option>`).join("")}
                  </select>
                </td>
                <td><button onclick="saveTeam(${team.id})">保存</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.querySelector("#match-form").addEventListener("submit", submitMatch);
  document.querySelector("#settings-form").addEventListener("submit", submitSettings);
}

async function renderStats() {
  state.stats = await api.get("/api/stats");
  const s = state.stats;
  app.innerHTML = `
    <section class="section-title">
      <div>
        <h2>命中率统计</h2>
        <p class="muted">重点观察大仙修正后命中率 - 纯 AI 命中率。</p>
      </div>
    </section>
    <section class="grid">
      <div class="span-4 stat-card"><span>总比赛数</span><strong>${s.totalMatches}</strong></div>
      <div class="span-4 stat-card"><span>已录入赛果</span><strong>${s.completedMatches}</strong></div>
      <div class="span-4 stat-card"><span>玄学修正提升</span><strong>${s.mysticHelped}</strong></div>
      <div class="span-6 panel">
        <h3>胜平负命中率</h3>
        <div class="metric-row"><span>AI模型</span><strong>${pct(s.aiResultHitRate)}</strong></div>
        <div class="metric-row"><span>大仙修正</span><strong>${pct(s.finalResultHitRate)}</strong></div>
        <div class="metric-row"><span>差值</span><strong>${pct(s.lift)}</strong></div>
      </div>
      <div class="span-6 panel">
        <h3>比分完全命中率</h3>
        <div class="metric-row"><span>AI模型</span><strong>${pct(s.aiScoreHitRate)}</strong></div>
        <div class="metric-row"><span>大仙修正</span><strong>${pct(s.finalScoreHitRate)}</strong></div>
      </div>
      <div class="span-6 panel">
        <h3>大小球命中率</h3>
        <div class="metric-row"><span>AI模型</span><strong>${pct(s.aiTotalGoalsHitRate)}</strong></div>
        <div class="metric-row"><span>大仙修正</span><strong>${pct(s.finalTotalGoalsHitRate)}</strong></div>
      </div>
      <div class="span-6 panel">
        <h3>积分表现</h3>
        <div class="metric-row"><span>AI积分</span><strong>${s.aiPoints}</strong></div>
        <div class="metric-row"><span>大仙积分</span><strong>${s.finalPoints}</strong></div>
        <div class="metric-row"><span>拖累场次</span><strong>${s.mysticHurt}</strong></div>
      </div>
    </section>
  `;
}

async function submitMatch(event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const body = Object.fromEntries(form.entries());
  if (body.homeTeamId === body.awayTeamId) {
    alert("主队和客队不能相同");
    return;
  }
  body.matchTime = new Date(body.matchTime).toISOString();
  await api.send("/api/matches", "POST", body);
  location.hash = "#/";
}

async function submitSettings(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.target).entries());
  await api.send("/api/settings", "PUT", body);
  alert("权重已保存，新预测会使用更新后的权重。");
}

async function saveResult(id) {
  const match = state.matches.find(item => item.id === id);
  await api.send(`/api/matches/${id}`, "PUT", {
    matchTime: match.matchTime,
    homeTeamId: match.homeTeam.id,
    awayTeamId: match.awayTeam.id,
    stage: match.stage,
    groupName: match.groupName,
    venue: match.venue,
    status: document.querySelector(`#status-${id}`).value,
    homeScore: document.querySelector(`#score-h-${id}`).value,
    awayScore: document.querySelector(`#score-a-${id}`).value
  });
  await renderAdmin();
}

async function saveTeam(id) {
  await api.send(`/api/teams/${id}`, "PUT", {
    name: document.querySelector(`#team-name-${id}`).value,
    countryCode: state.teams.find(team => team.id === id).country_code,
    eloRating: document.querySelector(`#team-elo-${id}`).value,
    attackStrength: document.querySelector(`#team-attack-${id}`).value,
    defenseStrength: document.querySelector(`#team-defense-${id}`).value,
    region: document.querySelector(`#team-region-${id}`).value,
    element: document.querySelector(`#team-element-${id}`).value
  });
  await renderAdmin();
}

async function refreshOpenFootball(event) {
  const button = event?.target;
  if (button) {
    button.disabled = true;
    button.textContent = "正在刷新...";
  }
  try {
    const result = await api.send("/api/import/openfootball", "POST");
    alert(`已从 GitHub 导入 ${result.matchesImported} 场比赛。`);
    await renderAdmin();
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "从 GitHub 刷新真实赛程";
    }
  }
}

async function rerunPrediction(id) {
  await api.send(`/api/matches/${id}/predict`, "POST");
  await route();
}

async function route() {
  try {
    const hash = location.hash || "#/";
    const match = hash.match(/^#\/matches\/(\d+)/);
    if (match) {
      await renderDetail(match[1]);
      return;
    }
    if (hash === "#/admin") {
      await renderAdmin();
      return;
    }
    if (hash === "#/stats") {
      await renderStats();
      return;
    }
    await renderHome();
  } catch (error) {
    app.innerHTML = `<div class="empty">加载失败：${error.message}</div>`;
  }
}

window.addEventListener("hashchange", route);
route();

setInterval(() => {
  if (location.hash !== "#/admin") route();
}, 60_000);
