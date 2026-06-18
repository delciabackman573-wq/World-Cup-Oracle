const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const dataDir = path.join(__dirname, "..", "data");
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, "oracle.sqlite");
const db = new DatabaseSync(dbPath);

function nowIso() {
  return new Date().toISOString();
}

function initDb() {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      country_code TEXT NOT NULL,
      elo_rating REAL NOT NULL DEFAULT 1700,
      attack_strength REAL NOT NULL DEFAULT 1,
      defense_strength REAL NOT NULL DEFAULT 1,
      region TEXT NOT NULL DEFAULT '',
      element TEXT NOT NULL DEFAULT '土',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_time TEXT NOT NULL,
      home_team_id INTEGER NOT NULL REFERENCES teams(id),
      away_team_id INTEGER NOT NULL REFERENCES teams(id),
      stage TEXT NOT NULL DEFAULT '',
      group_name TEXT NOT NULL DEFAULT '',
      venue TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'scheduled',
      home_score INTEGER,
      away_score INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL REFERENCES matches(id),
      ai_home_win_prob REAL NOT NULL,
      ai_draw_prob REAL NOT NULL,
      ai_away_win_prob REAL NOT NULL,
      ai_score_prediction TEXT NOT NULL,
      ai_score_options TEXT NOT NULL,
      mystic_home_adjustment REAL NOT NULL,
      mystic_draw_adjustment REAL NOT NULL,
      mystic_away_adjustment REAL NOT NULL,
      final_home_win_prob REAL NOT NULL,
      final_draw_prob REAL NOT NULL,
      final_away_win_prob REAL NOT NULL,
      final_score_prediction TEXT NOT NULL,
      confidence REAL NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mystic_factors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL REFERENCES matches(id),
      ganzhi_day TEXT NOT NULL,
      time_branch TEXT NOT NULL,
      hexagram_id INTEGER NOT NULL,
      hexagram_name TEXT NOT NULL,
      home_element TEXT NOT NULL,
      away_element TEXT NOT NULL,
      home_kit_element TEXT NOT NULL,
      away_kit_element TEXT NOT NULL,
      solar_term TEXT NOT NULL,
      yin_yang_bias TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS results_stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL REFERENCES matches(id),
      ai_result_hit INTEGER NOT NULL,
      final_result_hit INTEGER NOT NULL,
      ai_score_hit INTEGER NOT NULL,
      final_score_hit INTEGER NOT NULL,
      ai_goal_diff_hit INTEGER NOT NULL,
      final_goal_diff_hit INTEGER NOT NULL,
      ai_total_goals_hit INTEGER NOT NULL,
      final_total_goals_hit INTEGER NOT NULL,
      ai_points INTEGER NOT NULL,
      final_points INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS model_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      ai_weight REAL NOT NULL DEFAULT 0.9,
      mystic_weight REAL NOT NULL DEFAULT 0.1,
      max_mystic_adjustment REAL NOT NULL DEFAULT 0.05,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS data_sources (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      license TEXT NOT NULL,
      imported_at TEXT NOT NULL,
      matches_imported INTEGER NOT NULL
    );
  `);

  const matchColumns = db.prepare("PRAGMA table_info(matches)").all().map(column => column.name);
  if (!matchColumns.includes("venue")) {
    db.exec("ALTER TABLE matches ADD COLUMN venue TEXT NOT NULL DEFAULT ''");
  }

  const settings = db.prepare("SELECT id FROM model_settings WHERE id = 1").get();
  if (!settings) {
    db.prepare(`
      INSERT INTO model_settings (id, ai_weight, mystic_weight, max_mystic_adjustment, created_at, updated_at)
      VALUES (1, 0.9, 0.1, 0.05, ?, ?)
    `).run(nowIso(), nowIso());
  }
}

function seedIfEmpty() {
  const count = db.prepare("SELECT COUNT(*) AS count FROM teams").get().count;
  if (count > 0) return;
  const now = nowIso();
  const teams = [
    ["法国", "FRA", 1940, 1.22, 0.86, "西欧", "水"],
    ["德国", "GER", 1840, 1.12, 0.94, "中欧", "金"],
    ["阿根廷", "ARG", 1905, 1.18, 0.9, "南美", "木"],
    ["巴西", "BRA", 1915, 1.21, 0.92, "南美", "火"],
    ["英格兰", "ENG", 1880, 1.16, 0.91, "西欧", "金"],
    ["西班牙", "ESP", 1865, 1.14, 0.93, "西欧", "火"],
    ["葡萄牙", "POR", 1835, 1.11, 0.96, "西欧", "水"],
    ["荷兰", "NED", 1850, 1.13, 0.95, "西欧", "木"],
    ["美国", "USA", 1760, 1.02, 1.02, "北美", "土"],
    ["墨西哥", "MEX", 1745, 1.01, 1.04, "北美", "土"],
    ["日本", "JPN", 1730, 1.05, 1.03, "东亚", "木"],
    ["韩国", "KOR", 1710, 1.03, 1.06, "东亚", "金"]
  ];
  const insertTeam = db.prepare(`
    INSERT INTO teams (name, country_code, elo_rating, attack_strength, defense_strength, region, element, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  teams.forEach(team => insertTeam.run(...team, now, now));

  const teamId = name => db.prepare("SELECT id FROM teams WHERE name = ?").get(name).id;
  const matches = [
    ["2026-06-12T20:00:00+08:00", teamId("法国"), teamId("德国"), "小组赛", "A组", "", "scheduled"],
    ["2026-06-13T03:00:00+08:00", teamId("阿根廷"), teamId("巴西"), "小组赛", "B组", "", "scheduled"],
    ["2026-06-14T09:00:00+08:00", teamId("英格兰"), teamId("西班牙"), "小组赛", "C组", "", "scheduled"],
    ["2026-06-15T06:00:00+08:00", teamId("美国"), teamId("墨西哥"), "小组赛", "A组", "", "scheduled"]
  ];
  const insertMatch = db.prepare(`
    INSERT INTO matches (match_time, home_team_id, away_team_id, stage, group_name, venue, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  matches.forEach(match => insertMatch.run(...match, now, now));
}

module.exports = {
  db,
  initDb,
  seedIfEmpty,
  nowIso
};
