const { db, nowIso } = require("./db");

const stems = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
const branches = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
const stemElements = {
  甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土", 己: "土", 庚: "金", 辛: "金", 壬: "水", 癸: "水"
};
const generating = { 木: "火", 火: "土", 土: "金", 金: "水", 水: "木" };
const overcoming = { 木: "土", 土: "水", 水: "火", 火: "金", 金: "木" };
const kitElements = ["水", "火", "金", "木", "土"];
const hexagrams = [
  "乾为天", "坤为地", "水雷屯", "山水蒙", "水天需", "天水讼", "地水师", "水地比",
  "风天小畜", "天泽履", "地天泰", "天地否", "天火同人", "火天大有", "地山谦", "雷地豫",
  "泽雷随", "山风蛊", "地泽临", "风地观", "火雷噬嗑", "山火贲", "山地剥", "地雷复",
  "天雷无妄", "山天大畜", "山雷颐", "泽风大过", "坎为水", "离为火", "泽山咸", "雷风恒",
  "天山遁", "雷天大壮", "火地晋", "地火明夷", "风火家人", "火泽睽", "水山蹇", "雷水解",
  "山泽损", "风雷益", "泽天夬", "天风姤", "泽地萃", "地风升", "泽水困", "水风井",
  "泽火革", "火风鼎", "震为雷", "艮为山", "风山渐", "雷泽归妹", "雷火丰", "火山旅",
  "巽为风", "兑为泽", "风水涣", "水泽节", "风泽中孚", "雷山小过", "水火既济", "火水未济"
];

function dayIndex(date) {
  const base = Date.UTC(1984, 1, 2);
  const current = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((current - base) / 86_400_000);
}

function ganzhiDay(date) {
  const index = ((dayIndex(date) % 60) + 60) % 60;
  return `${stems[index % 10]}${branches[index % 12]}`;
}

function timeBranch(date) {
  const hour = date.getHours();
  const index = Math.floor(((hour + 1) % 24) / 2);
  return branches[index];
}

function solarTerm(date) {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const terms = ["小寒", "立春", "惊蛰", "清明", "立夏", "芒种", "小暑", "立秋", "白露", "寒露", "立冬", "大雪"];
  return day < 15 ? terms[(month + 10) % 12] : terms[(month + 11) % 12];
}

function deterministicNumber(input, mod) {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash % mod;
}

function isGeneratedBy(source, target) {
  return generating[source] === target;
}

function overcomes(source, target) {
  return overcoming[source] === target;
}

function clamp(value, limit) {
  return Math.max(-limit, Math.min(limit, value));
}

function generateMysticFactors(match, homeTeam, awayTeam) {
  const date = new Date(match.match_time);
  const gz = ganzhiDay(date);
  const branch = timeBranch(date);
  const key = `${match.match_time}:${homeTeam.name}:${awayTeam.name}`;
  const hexagramId = deterministicNumber(key, 64) + 1;
  const homeKit = kitElements[deterministicNumber(`${key}:home-kit`, kitElements.length)];
  const awayKit = kitElements[deterministicNumber(`${key}:away-kit`, kitElements.length)];
  const bias = deterministicNumber(`${key}:yin-yang`, 2) === 0 ? "阳偏主" : "阴偏客";

  return {
    ganzhiDay: gz,
    timeBranch: `${branch}时`,
    hexagramId,
    hexagramName: hexagrams[hexagramId - 1],
    homeElement: homeTeam.element,
    awayElement: awayTeam.element,
    homeKitElement: homeKit,
    awayKitElement: awayKit,
    solarTerm: solarTerm(date),
    yinYangBias: bias
  };
}

function calculateMysticAdjustment(factors, maxAdjustment) {
  let home = 0;
  let draw = 0;
  let away = 0;
  const notes = [];
  const dayElement = stemElements[factors.ganzhiDay[0]] || "土";

  if (isGeneratedBy(dayElement, factors.homeElement)) {
    home += 0.01;
    notes.push("日干五行生助主队 +1%");
  }
  if (isGeneratedBy(dayElement, factors.awayElement)) {
    away += 0.01;
    notes.push("日干五行生助客队 +1%");
  }
  if (overcomes(dayElement, factors.homeElement)) {
    home -= 0.01;
    notes.push("日干五行克主队 -1%");
  }
  if (overcomes(dayElement, factors.awayElement)) {
    away -= 0.01;
    notes.push("日干五行克客队 -1%");
  }
  if (isGeneratedBy(factors.homeKitElement, factors.homeElement)) {
    home += 0.01;
    notes.push("主队服色生助本命 +1%");
  }
  if (isGeneratedBy(factors.awayKitElement, factors.awayElement)) {
    away += 0.01;
    notes.push("客队服色生助本命 +1%");
  }
  if (factors.hexagramId % 3 === 0) {
    home += 0.015;
    away -= 0.005;
    notes.push("卦象偏主：主队 +1.5%");
  } else if (factors.hexagramId % 3 === 1) {
    away += 0.015;
    home -= 0.005;
    notes.push("卦象偏客：客队 +1.5%");
  } else {
    draw += 0.01;
    notes.push("卦象中和：平局 +1%");
  }
  if (["午时", "巳时"].includes(factors.timeBranch) && factors.homeElement === "火") home += 0.005;
  if (["子时", "亥时"].includes(factors.timeBranch) && factors.awayElement === "水") away += 0.005;
  if (factors.yinYangBias === "阳偏主") home += 0.005;
  if (factors.yinYangBias === "阴偏客") away += 0.005;

  const total = home + draw + away;
  home -= total / 3;
  draw -= total / 3;
  away -= total / 3;

  return {
    home: clamp(home, maxAdjustment),
    draw: clamp(draw, maxAdjustment),
    away: clamp(away, maxAdjustment),
    notes: notes.join("；")
  };
}

function saveMysticFactors(matchId, factors, notes) {
  const now = nowIso();
  db.prepare(`
    INSERT INTO mystic_factors (
      match_id, ganzhi_day, time_branch, hexagram_id, hexagram_name,
      home_element, away_element, home_kit_element, away_kit_element,
      solar_term, yin_yang_bias, notes, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    matchId,
    factors.ganzhiDay,
    factors.timeBranch,
    factors.hexagramId,
    factors.hexagramName,
    factors.homeElement,
    factors.awayElement,
    factors.homeKitElement,
    factors.awayKitElement,
    factors.solarTerm,
    factors.yinYangBias,
    notes,
    now,
    now
  );
}

module.exports = {
  generateMysticFactors,
  calculateMysticAdjustment,
  saveMysticFactors
};
