const { initDb, seedIfEmpty } = require("../lib/db");
const { runPredictionForMatch } = require("../lib/prediction");
const { db } = require("../lib/db");

initDb();
seedIfEmpty();

const matches = db.prepare("SELECT id FROM matches").all();
matches.forEach(match => runPredictionForMatch(match.id));
console.log(`Seeded ${matches.length} matches and generated predictions.`);
