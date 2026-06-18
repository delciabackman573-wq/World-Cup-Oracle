const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");
const { db, initDb, seedIfEmpty, nowIso } = require("./lib/db");
const { runPredictionForMatch, getLatestPrediction } = require("./lib/prediction");
const { scoreCompletedMatch, getStats } = require("./lib/scoring");
const { importOpenFootball2026 } = require("./lib/openfootball");

const PORT = Number(process.env.PORT || 3000);
const AUTO_SYNC_INTERVAL_MS = Number(process.env.AUTO_SYNC_INTERVAL_MS || 10 * 60 * 1000);
const PUBLIC_DIR = path.join(__dirname, "public");
let importInProgress = false;

initDb();
seedIfEmpty();
db.prepare("SELECT id FROM matches").all().forEach(match => {
  const prediction = getLatestPrediction(match.id);
  if (!prediction) runPredictionForMatch(match.id);
});

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function latestPredictionJoin() {
  return `
    LEFT JOIN predictions p ON p.id = (
      SELECT id FROM predictions
      WHERE match_id = m.id
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    )
  `;
}

function serializeMatch(row) {
  if (!row) return null;
  return {
    id: row.id,
    matchTime: row.match_time,
    stage: row.stage,
    groupName: row.group_name,
    status: row.status,
    homeScore: row.home_score,
    awayScore: row.away_score,
    venue: row.venue,
    homeTeam: {
      id: row.home_team_id,
      name: row.home_team_name,
      countryCode: row.home_country_code,
      eloRating: row.home_elo,
      attackStrength: row.home_attack,
      defenseStrength: row.home_defense,
      region: row.home_region,
      element: row.home_element
    },
    awayTeam: {
      id: row.away_team_id,
      name: row.away_team_name,
      countryCode: row.away_country_code,
      eloRating: row.away_elo,
      attackStrength: row.away_attack,
      defenseStrength: row.away_defense,
      region: row.away_region,
      element: row.away_element
    },
    prediction: row.prediction_id ? {
      id: row.prediction_id,
      aiHomeWinProb: row.ai_home_win_prob,
      aiDrawProb: row.ai_draw_prob,
      aiAwayWinProb: row.ai_away_win_prob,
      aiScorePrediction: row.ai_score_prediction,
      mysticHomeAdjustment: row.mystic_home_adjustment,
      mysticDrawAdjustment: row.mystic_draw_adjustment,
      mysticAwayAdjustment: row.mystic_away_adjustment,
      finalHomeWinProb: row.final_home_win_prob,
      finalDrawProb: row.final_draw_prob,
      finalAwayWinProb: row.final_away_win_prob,
      finalScorePrediction: row.final_score_prediction,
      confidence: row.confidence,
      createdAt: row.prediction_created_at
    } : null
  };
}

function matchSelect(where = "") {
  return `
    SELECT
      m.*,
      ht.name AS home_team_name,
      ht.country_code AS home_country_code,
      ht.elo_rating AS home_elo,
      ht.attack_strength AS home_attack,
      ht.defense_strength AS home_defense,
      ht.region AS home_region,
      ht.element AS home_element,
      at.name AS away_team_name,
      at.country_code AS away_country_code,
      at.elo_rating AS away_elo,
      at.attack_strength AS away_attack,
      at.defense_strength AS away_defense,
      at.region AS away_region,
      at.element AS away_element,
      p.id AS prediction_id,
      p.ai_home_win_prob,
      p.ai_draw_prob,
      p.ai_away_win_prob,
      p.ai_score_prediction,
      p.mystic_home_adjustment,
      p.mystic_draw_adjustment,
      p.mystic_away_adjustment,
      p.final_home_win_prob,
      p.final_draw_prob,
      p.final_away_win_prob,
      p.final_score_prediction,
      p.confidence,
      p.created_at AS prediction_created_at
    FROM matches m
    JOIN teams ht ON ht.id = m.home_team_id
    JOIN teams at ON at.id = m.away_team_id
    ${latestPredictionJoin()}
    ${where}
  `;
}

function listMatches() {
  const rows = db.prepare(`${matchSelect()} ORDER BY datetime(m.match_time) ASC`).all();
  return rows.map(serializeMatch);
}

function getMatch(id) {
  const row = db.prepare(`${matchSelect("WHERE m.id = ?")}`).get(id);
  const match = serializeMatch(row);
  if (!match) return null;
  match.mysticFactors = db.prepare(`
    SELECT * FROM mystic_factors
    WHERE match_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `).get(id) || null;
  match.scoreStats = db.prepare("SELECT * FROM results_stats WHERE match_id = ? ORDER BY id DESC LIMIT 1").get(id) || null;
  return match;
}

function parseId(pathname, pattern) {
  const match = pathname.match(pattern);
  return match ? Number(match[1]) : null;
}

function serveStatic(req, res, pathname) {
  const filePath = pathname === "/" ? path.join(PUBLIC_DIR, "index.html") : path.join(PUBLIC_DIR, pathname);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(resolved, (error, content) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallback) => {
        if (fallbackError) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(fallback);
      });
      return;
    }
    const ext = path.extname(resolved);
    const type = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8"
    }[ext] || "application/octet-stream";
    res.writeHead(200, { "content-type": type });
    res.end(content);
  });
}

async function handleApi(req, res, url) {
  const { pathname } = url;

  if (req.method === "GET" && pathname === "/api/matches") {
    json(res, 200, listMatches());
    return;
  }

  if (req.method === "POST" && pathname === "/api/matches") {
    const body = await readBody(req);
    const info = db.prepare(`
      INSERT INTO matches (match_time, home_team_id, away_team_id, stage, group_name, venue, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      body.matchTime,
      Number(body.homeTeamId),
      Number(body.awayTeamId),
      body.stage || "小组赛",
      body.groupName || "",
      body.venue || "",
      body.status || "scheduled",
      nowIso(),
      nowIso()
    );
    runPredictionForMatch(info.lastInsertRowid);
    json(res, 201, getMatch(info.lastInsertRowid));
    return;
  }

  const matchId = parseId(pathname, /^\/api\/matches\/(\d+)$/);
  if (req.method === "GET" && matchId) {
    const match = getMatch(matchId);
    json(res, match ? 200 : 404, match || { error: "Match not found" });
    return;
  }

  if (req.method === "PUT" && matchId) {
    const body = await readBody(req);
    const current = db.prepare("SELECT * FROM matches WHERE id = ?").get(matchId);
    if (!current) {
      json(res, 404, { error: "Match not found" });
      return;
    }
    const homeScore = body.homeScore === "" || body.homeScore === undefined ? null : Number(body.homeScore);
    const awayScore = body.awayScore === "" || body.awayScore === undefined ? null : Number(body.awayScore);
    db.prepare(`
      UPDATE matches
      SET match_time = ?, home_team_id = ?, away_team_id = ?, stage = ?, group_name = ?,
          venue = ?, status = ?, home_score = ?, away_score = ?, updated_at = ?
      WHERE id = ?
    `).run(
      body.matchTime || current.match_time,
      Number(body.homeTeamId || current.home_team_id),
      Number(body.awayTeamId || current.away_team_id),
      body.stage ?? current.stage,
      body.groupName ?? current.group_name,
      body.venue ?? current.venue,
      body.status || current.status,
      homeScore,
      awayScore,
      nowIso(),
      matchId
    );
    if (homeScore !== null && awayScore !== null) {
      scoreCompletedMatch(matchId);
    } else {
      db.prepare("DELETE FROM results_stats WHERE match_id = ?").run(matchId);
    }
    json(res, 200, getMatch(matchId));
    return;
  }

  const predictId = parseId(pathname, /^\/api\/matches\/(\d+)\/predict$/);
  if (req.method === "POST" && predictId) {
    runPredictionForMatch(predictId);
    json(res, 200, getMatch(predictId));
    return;
  }

  if (req.method === "GET" && pathname === "/api/teams") {
    json(res, 200, db.prepare("SELECT * FROM teams ORDER BY name ASC").all());
    return;
  }

  if (req.method === "POST" && pathname === "/api/teams") {
    const body = await readBody(req);
    const now = nowIso();
    const info = db.prepare(`
      INSERT INTO teams (name, country_code, elo_rating, attack_strength, defense_strength, region, element, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      body.name,
      body.countryCode || "",
      Number(body.eloRating || 1700),
      Number(body.attackStrength || 1),
      Number(body.defenseStrength || 1),
      body.region || "",
      body.element || "土",
      now,
      now
    );
    json(res, 201, db.prepare("SELECT * FROM teams WHERE id = ?").get(info.lastInsertRowid));
    return;
  }

  if (req.method === "PUT" && pathname.startsWith("/api/teams/")) {
    const teamId = parseId(pathname, /^\/api\/teams\/(\d+)$/);
    const body = await readBody(req);
    db.prepare(`
      UPDATE teams
      SET name = ?, country_code = ?, elo_rating = ?, attack_strength = ?, defense_strength = ?,
          region = ?, element = ?, updated_at = ?
      WHERE id = ?
    `).run(
      body.name,
      body.countryCode || "",
      Number(body.eloRating || 1700),
      Number(body.attackStrength || 1),
      Number(body.defenseStrength || 1),
      body.region || "",
      body.element || "土",
      nowIso(),
      teamId
    );
    json(res, 200, db.prepare("SELECT * FROM teams WHERE id = ?").get(teamId));
    return;
  }

  if (req.method === "GET" && pathname === "/api/stats") {
    json(res, 200, getStats());
    return;
  }

  if (req.method === "GET" && pathname === "/api/source") {
    json(res, 200, db.prepare("SELECT * FROM data_sources WHERE id = 1").get() || null);
    return;
  }

  if (req.method === "POST" && pathname === "/api/import/openfootball") {
    if (importInProgress) {
      json(res, 409, { error: "Import already in progress" });
      return;
    }
    importInProgress = true;
    try {
      const result = await importOpenFootball2026();
      json(res, 200, {
        ...result,
        sourceRecord: db.prepare("SELECT * FROM data_sources WHERE id = 1").get()
      });
    } finally {
      importInProgress = false;
    }
    return;
  }

  if (req.method === "GET" && pathname === "/api/settings") {
    json(res, 200, db.prepare("SELECT * FROM model_settings WHERE id = 1").get());
    return;
  }

  if (req.method === "PUT" && pathname === "/api/settings") {
    const body = await readBody(req);
    db.prepare(`
      UPDATE model_settings
      SET ai_weight = ?, mystic_weight = ?, max_mystic_adjustment = ?, updated_at = ?
      WHERE id = 1
    `).run(
      Number(body.aiWeight),
      Number(body.mysticWeight),
      Number(body.maxMysticAdjustment),
      nowIso()
    );
    json(res, 200, db.prepare("SELECT * FROM model_settings WHERE id = 1").get());
    return;
  }

  json(res, 404, { error: "API route not found" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    serveStatic(req, res, url.pathname);
  } catch (error) {
    json(res, 500, { error: error.message });
  }
});

async function syncOpenFootball(reason) {
  if (AUTO_SYNC_INTERVAL_MS <= 0 || importInProgress) return;
  importInProgress = true;
  try {
    const result = await importOpenFootball2026();
    console.log(`[${new Date().toISOString()}] ${reason}: imported ${result.matchesImported} openfootball matches`);
  } catch (error) {
    console.warn(`[${new Date().toISOString()}] ${reason}: openfootball sync failed: ${error.message}`);
  } finally {
    importInProgress = false;
  }
}

server.listen(PORT, () => {
  console.log(`赛博大仙 World Cup Oracle running at http://localhost:${PORT}`);
  console.log(`Latest seeded prediction count: ${db.prepare("SELECT COUNT(*) AS count FROM predictions").get().count}`);
  getLatestPrediction(1);
  syncOpenFootball("startup sync");
  if (AUTO_SYNC_INTERVAL_MS > 0) {
    setInterval(() => syncOpenFootball("scheduled sync"), AUTO_SYNC_INTERVAL_MS);
  }
});
