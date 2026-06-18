const { initDb, db } = require("../lib/db");
const { runPredictionForMatch } = require("../lib/prediction");

initDb();

const matches = db.prepare("SELECT id FROM matches ORDER BY id").all();
matches.forEach(match => runPredictionForMatch(match.id));
console.log(`Generated fresh predictions for ${matches.length} matches.`);
