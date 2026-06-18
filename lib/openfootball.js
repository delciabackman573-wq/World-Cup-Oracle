const https = require("node:https");
const { db, nowIso } = require("./db");
const { runPredictionForMatch } = require("./prediction");
const { scoreCompletedMatch } = require("./scoring");

const SOURCE = {
  name: "openfootball/worldcup.json 2026",
  url: "https://github.com/openfootball/worldcup.json/tree/master/2026",
  apiUrl: "https://api.github.com/repos/openfootball/worldcup.json/contents/2026/worldcup.json",
  license: "CC0 1.0 Universal"
};

const teamProfiles = {
  Mexico: ["墨西哥", "MEX", 1745, 1.01, 1.04, "北美", "土"],
  "South Africa": ["南非", "RSA", 1580, 0.9, 1.14, "非洲", "土"],
  "South Korea": ["韩国", "KOR", 1710, 1.03, 1.06, "东亚", "金"],
  "Czech Republic": ["捷克", "CZE", 1718, 1.02, 1.05, "中欧", "金"],
  Canada: ["加拿大", "CAN", 1690, 1.0, 1.08, "北美", "水"],
  Qatar: ["卡塔尔", "QAT", 1600, 0.92, 1.12, "西亚", "火"],
  Switzerland: ["瑞士", "SUI", 1790, 1.05, 0.98, "中欧", "金"],
  Scotland: ["苏格兰", "SCO", 1740, 1.0, 1.04, "西欧", "水"],
  Brazil: ["巴西", "BRA", 1915, 1.21, 0.92, "南美", "火"],
  Morocco: ["摩洛哥", "MAR", 1768, 1.04, 0.99, "非洲", "土"],
  Haiti: ["海地", "HAI", 1470, 0.82, 1.22, "加勒比", "水"],
  Germany: ["德国", "GER", 1840, 1.12, 0.94, "中欧", "金"],
  "Cape Verde": ["佛得角", "CPV", 1540, 0.9, 1.12, "非洲", "水"],
  Curaçao: ["库拉索", "CUW", 1500, 0.86, 1.16, "加勒比", "水"],
  "Ivory Coast": ["科特迪瓦", "CIV", 1695, 1.02, 1.05, "非洲", "木"],
  Ecuador: ["厄瓜多尔", "ECU", 1742, 1.03, 1.02, "南美", "木"],
  Spain: ["西班牙", "ESP", 1865, 1.14, 0.93, "西欧", "火"],
  "Saudi Arabia": ["沙特阿拉伯", "KSA", 1615, 0.93, 1.13, "西亚", "火"],
  Uruguay: ["乌拉圭", "URU", 1810, 1.08, 0.98, "南美", "水"],
  Jordan: ["约旦", "JOR", 1570, 0.9, 1.12, "西亚", "土"],
  Paraguay: ["巴拉圭", "PAR", 1690, 0.98, 1.04, "南美", "木"],
  Colombia: ["哥伦比亚", "COL", 1815, 1.1, 0.97, "南美", "木"],
  Belgium: ["比利时", "BEL", 1810, 1.09, 0.98, "西欧", "金"],
  Algeria: ["阿尔及利亚", "ALG", 1700, 1.01, 1.05, "非洲", "土"],
  Panama: ["巴拿马", "PAN", 1620, 0.95, 1.1, "中美", "水"],
  Australia: ["澳大利亚", "AUS", 1690, 1.0, 1.06, "大洋洲", "土"],
  Netherlands: ["荷兰", "NED", 1850, 1.13, 0.95, "西欧", "木"],
  Japan: ["日本", "JPN", 1730, 1.05, 1.03, "东亚", "木"],
  Tunisia: ["突尼斯", "TUN", 1645, 0.95, 1.08, "非洲", "土"],
  Argentina: ["阿根廷", "ARG", 1905, 1.18, 0.9, "南美", "木"],
  Austria: ["奥地利", "AUT", 1765, 1.04, 1.02, "中欧", "金"],
  Norway: ["挪威", "NOR", 1748, 1.06, 1.04, "北欧", "水"],
  Senegal: ["塞内加尔", "SEN", 1725, 1.02, 1.03, "非洲", "木"],
  France: ["法国", "FRA", 1940, 1.22, 0.86, "西欧", "水"],
  Ghana: ["加纳", "GHA", 1625, 0.96, 1.1, "非洲", "土"],
  Portugal: ["葡萄牙", "POR", 1835, 1.11, 0.96, "西欧", "水"],
  "New Zealand": ["新西兰", "NZL", 1515, 0.85, 1.18, "大洋洲", "木"],
  England: ["英格兰", "ENG", 1880, 1.16, 0.91, "西欧", "金"],
  Croatia: ["克罗地亚", "CRO", 1780, 1.05, 1.0, "东欧", "火"],
  Iran: ["伊朗", "IRN", 1685, 0.99, 1.05, "西亚", "火"],
  Uzbekistan: ["乌兹别克斯坦", "UZB", 1635, 0.96, 1.08, "中亚", "土"],
  Egypt: ["埃及", "EGY", 1695, 1.0, 1.06, "非洲", "土"],
  "DR Congo": ["刚果（金）", "COD", 1585, 0.92, 1.12, "非洲", "木"],
  Turkey: ["土耳其", "TUR", 1750, 1.05, 1.03, "西亚", "火"],
  Sweden: ["瑞典", "SWE", 1745, 1.03, 1.03, "北欧", "水"],
  USA: ["美国", "USA", 1760, 1.02, 1.02, "北美", "土"],
  Iraq: ["伊拉克", "IRQ", 1605, 0.94, 1.1, "西亚", "土"],
  "Bosnia & Herzegovina": ["波黑", "BIH", 1660, 0.98, 1.08, "东欧", "木"]
};

function requestJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { "user-agent": "worldcup-oracle" } }, response => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", chunk => {
        body += chunk;
      });
      response.on("end", () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`GitHub API ${response.statusCode}: ${body.slice(0, 200)}`));
          return;
        }
        resolve(JSON.parse(body));
      });
    }).on("error", reject);
  });
}

async function fetchOpenFootballWorldCup() {
  const file = await requestJson(SOURCE.apiUrl);
  return JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));
}

function parseOpenFootballTime(date, time) {
  const [year, month, day] = date.split("-").map(Number);
  const match = String(time || "12:00 UTC+0").match(/^(\d{1,2}):(\d{2}) UTC([+-]\d+)$/);
  if (!match) return `${date}T12:00:00Z`;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const offset = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day, hour - offset, minute)).toISOString();
}

function stageName(round) {
  if (/Round of 32/i.test(round)) return "32强";
  if (/Round of 16/i.test(round)) return "16强";
  if (/Quarter/i.test(round)) return "1/4决赛";
  if (/Semi/i.test(round)) return "半决赛";
  if (/Third/i.test(round)) return "三四名决赛";
  if (/Final/i.test(round)) return "决赛";
  return "小组赛";
}

function groupName(group) {
  return String(group || "").replace("Group ", "组");
}

function profileFor(teamName) {
  if (teamProfiles[teamName]) return teamProfiles[teamName];
  const placeholder = /^[123][A-L]/.test(teamName) || /^[WL]\d+/.test(teamName);
  const element = ["木", "火", "土", "金", "水"][teamName.length % 5];
  return [placeholder ? `待定 ${teamName}` : teamName, teamName, 1650, 1, 1.06, "待定", element];
}

function upsertTeam(externalName) {
  const [name, code, elo, attack, defense, region, element] = profileFor(externalName);
  const existing = db.prepare("SELECT id FROM teams WHERE country_code = ? OR name = ?").get(code, name);
  const now = nowIso();
  if (existing) {
    db.prepare(`
      UPDATE teams
      SET name = ?, country_code = ?, elo_rating = ?, attack_strength = ?, defense_strength = ?,
          region = ?, element = ?, updated_at = ?
      WHERE id = ?
    `).run(name, code, elo, attack, defense, region, element, now, existing.id);
    return existing.id;
  }
  const info = db.prepare(`
    INSERT INTO teams (name, country_code, elo_rating, attack_strength, defense_strength, region, element, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(name, code, elo, attack, defense, region, element, now, now);
  return info.lastInsertRowid;
}

function importOpenFootballData(data) {
  const now = nowIso();
  const insertMatch = db.prepare(`
    INSERT INTO matches (
      match_time, home_team_id, away_team_id, stage, group_name, venue,
      status, home_score, away_score, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("DELETE FROM results_stats");
  db.exec("DELETE FROM mystic_factors");
  db.exec("DELETE FROM predictions");
  db.exec("DELETE FROM matches");
  db.exec("DELETE FROM sqlite_sequence WHERE name IN ('matches', 'predictions', 'mystic_factors', 'results_stats')");

  const importedIds = [];
  for (const match of data.matches) {
    const homeTeamId = upsertTeam(match.team1);
    const awayTeamId = upsertTeam(match.team2);
    const score = match.score?.ft || null;
    const status = score ? "finished" : "scheduled";
    const info = insertMatch.run(
      parseOpenFootballTime(match.date, match.time),
      homeTeamId,
      awayTeamId,
      stageName(match.round),
      groupName(match.group),
      match.ground || "",
      status,
      score ? score[0] : null,
      score ? score[1] : null,
      now,
      now
    );
    importedIds.push(info.lastInsertRowid);
  }

  for (const matchId of importedIds) {
    runPredictionForMatch(matchId);
    scoreCompletedMatch(matchId);
  }

  db.prepare(`
    INSERT INTO data_sources (id, name, url, license, imported_at, matches_imported)
    VALUES (1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      url = excluded.url,
      license = excluded.license,
      imported_at = excluded.imported_at,
      matches_imported = excluded.matches_imported
  `).run(SOURCE.name, SOURCE.url, SOURCE.license, now, importedIds.length);

  return {
    source: SOURCE,
    matchesImported: importedIds.length
  };
}

async function importOpenFootball2026() {
  const data = await fetchOpenFootballWorldCup();
  return importOpenFootballData(data);
}

module.exports = {
  SOURCE,
  importOpenFootball2026
};
