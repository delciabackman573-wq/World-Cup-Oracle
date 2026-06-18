const { initDb } = require("../lib/db");
const { importOpenFootball2026 } = require("../lib/openfootball");

initDb();

importOpenFootball2026()
  .then(result => {
    console.log(`Imported ${result.matchesImported} matches from ${result.source.name}.`);
    console.log(result.source.url);
  })
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
