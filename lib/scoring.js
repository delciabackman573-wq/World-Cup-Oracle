const { db, nowIso } = require("./db");
const { getLatestPrediction } = require("./prediction");

function parseScore(score) {
  const [home, away] = String(score).split(":").map(Number);
  return { home, away };
}

function resultOf(home, away) {
  if (home > away) return "home";
  if (home < away) return "away";
  return "draw";
}

function totalBucket(total) {
  if (total <= 2) return "under";
  if (total === 3) return "middle";
  return "over";
}

function points(predicted, actualHome, actualAway) {
  const resultHit = resultOf(predicted.home, predicted.away) === resultOf(actualHome, actualAway);
  const scoreHit = predicted.home === actualHome && predicted.away === actualAway;
  const goalDiffHit = predicted.home - predicted.away === actualHome - actualAway;
  const totalHit = totalBucket(predicted.home + predicted.away) === totalBucket(actualHome + actualAway);
  return {
    resultHit,
    scoreHit,
    goalDiffHit,
    totalHit,
    points: (resultHit ? 3 : 0) + (scoreHit ? 10 : 0) + (goalDiffHit ? 5 : 0) + (totalHit ? 2 : 0)
  };
}

function scoreCompletedMatch(matchId) {
  const match = db.prepare("SELECT * FROM matches WHERE id = ?").get(matchId);
  if (!match || match.home_score === null || match.away_score === null) return null;
  const prediction = getLatestPrediction(matchId);
  if (!prediction) return null;

  db.prepare("DELETE FROM results_stats WHERE match_id = ?").run(matchId);
  const aiScore = parseScore(prediction.ai_score_prediction);
  const finalScore = parseScore(prediction.final_score_prediction);
  const ai = points(aiScore, match.home_score, match.away_score);
  const final = points(finalScore, match.home_score, match.away_score);

  db.prepare(`
    INSERT INTO results_stats (
      match_id, ai_result_hit, final_result_hit, ai_score_hit, final_score_hit,
      ai_goal_diff_hit, final_goal_diff_hit, ai_total_goals_hit, final_total_goals_hit,
      ai_points, final_points, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    matchId,
    ai.resultHit ? 1 : 0,
    final.resultHit ? 1 : 0,
    ai.scoreHit ? 1 : 0,
    final.scoreHit ? 1 : 0,
    ai.goalDiffHit ? 1 : 0,
    final.goalDiffHit ? 1 : 0,
    ai.totalHit ? 1 : 0,
    final.totalHit ? 1 : 0,
    ai.points,
    final.points,
    nowIso()
  );
  return { ai, final };
}

function pct(value, total) {
  return total ? value / total : 0;
}

function getStats() {
  const row = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(ai_result_hit) AS ai_result_hits,
      SUM(final_result_hit) AS final_result_hits,
      SUM(ai_score_hit) AS ai_score_hits,
      SUM(final_score_hit) AS final_score_hits,
      SUM(ai_goal_diff_hit) AS ai_goal_diff_hits,
      SUM(final_goal_diff_hit) AS final_goal_diff_hits,
      SUM(ai_total_goals_hit) AS ai_total_goals_hits,
      SUM(final_total_goals_hit) AS final_total_goals_hits,
      SUM(CASE WHEN final_points > ai_points THEN 1 ELSE 0 END) AS mystic_helped,
      SUM(CASE WHEN final_points < ai_points THEN 1 ELSE 0 END) AS mystic_hurt,
      SUM(ai_points) AS ai_points,
      SUM(final_points) AS final_points
    FROM results_stats
  `).get();

  const totalMatches = db.prepare("SELECT COUNT(*) AS count FROM matches").get().count;
  const completedMatches = db.prepare("SELECT COUNT(*) AS count FROM matches WHERE home_score IS NOT NULL AND away_score IS NOT NULL").get().count;
  const total = row.total || 0;

  return {
    totalMatches,
    completedMatches,
    scoredMatches: total,
    aiResultHitRate: pct(row.ai_result_hits || 0, total),
    finalResultHitRate: pct(row.final_result_hits || 0, total),
    aiScoreHitRate: pct(row.ai_score_hits || 0, total),
    finalScoreHitRate: pct(row.final_score_hits || 0, total),
    aiGoalDiffHitRate: pct(row.ai_goal_diff_hits || 0, total),
    finalGoalDiffHitRate: pct(row.final_goal_diff_hits || 0, total),
    aiTotalGoalsHitRate: pct(row.ai_total_goals_hits || 0, total),
    finalTotalGoalsHitRate: pct(row.final_total_goals_hits || 0, total),
    mysticHelped: row.mystic_helped || 0,
    mysticHurt: row.mystic_hurt || 0,
    aiPoints: row.ai_points || 0,
    finalPoints: row.final_points || 0,
    lift: pct(row.final_result_hits || 0, total) - pct(row.ai_result_hits || 0, total)
  };
}

module.exports = {
  scoreCompletedMatch,
  getStats
};
