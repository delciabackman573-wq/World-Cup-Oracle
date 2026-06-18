const { db, nowIso } = require("./db");
const { generateMysticFactors, calculateMysticAdjustment, saveMysticFactors } = require("./mystic");

function factorial(n) {
  let value = 1;
  for (let i = 2; i <= n; i += 1) value *= i;
  return value;
}

function poisson(lambda, goals) {
  return (Math.exp(-lambda) * Math.pow(lambda, goals)) / factorial(goals);
}

function normalize(probs) {
  const total = probs.home + probs.draw + probs.away;
  return {
    home: probs.home / total,
    draw: probs.draw / total,
    away: probs.away / total
  };
}

function eloExpected(homeElo, awayElo) {
  const homeAdvantage = 45;
  return 1 / (1 + Math.pow(10, ((awayElo - (homeElo + homeAdvantage)) / 400)));
}

function expectedGoals(homeTeam, awayTeam) {
  const eloDelta = (homeTeam.elo_rating - awayTeam.elo_rating) / 400;
  const homeLambda = Math.max(0.25, 1.35 * homeTeam.attack_strength * awayTeam.defense_strength + eloDelta * 0.28 + 0.18);
  const awayLambda = Math.max(0.25, 1.12 * awayTeam.attack_strength * homeTeam.defense_strength - eloDelta * 0.22);
  return { homeLambda, awayLambda };
}

function scoreMatrix(homeLambda, awayLambda) {
  const scores = [];
  let home = 0;
  let draw = 0;
  let away = 0;

  for (let h = 0; h <= 6; h += 1) {
    for (let a = 0; a <= 6; a += 1) {
      const probability = poisson(homeLambda, h) * poisson(awayLambda, a);
      scores.push({ home: h, away: a, probability });
      if (h > a) home += probability;
      if (h === a) draw += probability;
      if (h < a) away += probability;
    }
  }

  const normalized = normalize({ home, draw, away });
  return {
    scores: scores.sort((a, b) => b.probability - a.probability),
    resultProbs: normalized
  };
}

function deterministicRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function poissonSample(lambda, random) {
  const limit = Math.exp(-lambda);
  let k = 0;
  let product = 1;
  do {
    k += 1;
    product *= random();
  } while (product > limit);
  return k - 1;
}

function monteCarlo(homeLambda, awayLambda, seed, rounds = 5000) {
  const random = deterministicRandom(seed);
  const outcomes = { home: 0, draw: 0, away: 0 };
  for (let i = 0; i < rounds; i += 1) {
    const homeGoals = poissonSample(homeLambda, random);
    const awayGoals = poissonSample(awayLambda, random);
    if (homeGoals > awayGoals) outcomes.home += 1;
    else if (homeGoals === awayGoals) outcomes.draw += 1;
    else outcomes.away += 1;
  }
  return {
    home: outcomes.home / rounds,
    draw: outcomes.draw / rounds,
    away: outcomes.away / rounds
  };
}

function blendProbs(poissonProbs, eloHome, mcProbs) {
  const eloProbs = {
    home: eloHome * 0.74,
    draw: 0.26,
    away: (1 - eloHome) * 0.74
  };
  const normalizedElo = normalize(eloProbs);
  return normalize({
    home: poissonProbs.home * 0.5 + normalizedElo.home * 0.3 + mcProbs.home * 0.2,
    draw: poissonProbs.draw * 0.5 + normalizedElo.draw * 0.3 + mcProbs.draw * 0.2,
    away: poissonProbs.away * 0.5 + normalizedElo.away * 0.3 + mcProbs.away * 0.2
  });
}

function scoreText(score) {
  return `${score.home}:${score.away}`;
}

function finalScoreFromAdjustment(topScores, adjustment) {
  const leader = adjustment.home > adjustment.away && adjustment.home > adjustment.draw
    ? "home"
    : adjustment.away > adjustment.home && adjustment.away > adjustment.draw
      ? "away"
      : "draw";

  const preferred = topScores.find(score => {
    if (leader === "home") return score.home > score.away;
    if (leader === "away") return score.away > score.home;
    return score.home === score.away;
  });
  return scoreText(preferred || topScores[0]);
}

function getMatchContext(matchId) {
  const match = db.prepare("SELECT * FROM matches WHERE id = ?").get(matchId);
  if (!match) throw new Error(`Match ${matchId} not found`);
  const homeTeam = db.prepare("SELECT * FROM teams WHERE id = ?").get(match.home_team_id);
  const awayTeam = db.prepare("SELECT * FROM teams WHERE id = ?").get(match.away_team_id);
  return { match, homeTeam, awayTeam };
}

function runPredictionForMatch(matchId) {
  const { match, homeTeam, awayTeam } = getMatchContext(matchId);
  const settings = db.prepare("SELECT * FROM model_settings WHERE id = 1").get();
  const { homeLambda, awayLambda } = expectedGoals(homeTeam, awayTeam);
  const matrix = scoreMatrix(homeLambda, awayLambda);
  const eloHome = eloExpected(homeTeam.elo_rating, awayTeam.elo_rating);
  const mc = monteCarlo(homeLambda, awayLambda, matchId * 7919);
  const ai = blendProbs(matrix.resultProbs, eloHome, mc);
  const topScores = matrix.scores.slice(0, 5);
  const factors = generateMysticFactors(match, homeTeam, awayTeam);
  const rawAdjustment = calculateMysticAdjustment(factors, settings.max_mystic_adjustment);
  const weightedAdjustment = {
    home: rawAdjustment.home * settings.mystic_weight,
    draw: rawAdjustment.draw * settings.mystic_weight,
    away: rawAdjustment.away * settings.mystic_weight
  };
  const mysticCandidate = normalize({
    home: ai.home + rawAdjustment.home,
    draw: ai.draw + rawAdjustment.draw,
    away: ai.away + rawAdjustment.away
  });
  const final = normalize({
    home: ai.home * settings.ai_weight + mysticCandidate.home * settings.mystic_weight,
    draw: ai.draw * settings.ai_weight + mysticCandidate.draw * settings.mystic_weight,
    away: ai.away * settings.ai_weight + mysticCandidate.away * settings.mystic_weight
  });
  const sortedFinal = [
    ["home", final.home],
    ["draw", final.draw],
    ["away", final.away]
  ].sort((a, b) => b[1] - a[1]);
  const confidence = sortedFinal[0][1] - sortedFinal[1][1] + 0.5;
  const now = nowIso();

  saveMysticFactors(matchId, factors, rawAdjustment.notes);
  db.prepare(`
    INSERT INTO predictions (
      match_id, ai_home_win_prob, ai_draw_prob, ai_away_win_prob,
      ai_score_prediction, ai_score_options,
      mystic_home_adjustment, mystic_draw_adjustment, mystic_away_adjustment,
      final_home_win_prob, final_draw_prob, final_away_win_prob,
      final_score_prediction, confidence, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    matchId,
    ai.home,
    ai.draw,
    ai.away,
    scoreText(topScores[0]),
    JSON.stringify(topScores.map(score => ({ score: scoreText(score), probability: score.probability }))),
    weightedAdjustment.home,
    weightedAdjustment.draw,
    weightedAdjustment.away,
    final.home,
    final.draw,
    final.away,
    finalScoreFromAdjustment(topScores, final),
    Math.max(0.35, Math.min(0.88, confidence)),
    now,
    now
  );
}

function getLatestPrediction(matchId) {
  return db.prepare(`
    SELECT * FROM predictions
    WHERE match_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `).get(matchId);
}

module.exports = {
  runPredictionForMatch,
  getLatestPrediction
};
