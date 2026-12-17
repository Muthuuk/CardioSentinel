/* Unit tests for the CardioSentinel rules, using worked examples. Run: node tests/test_rules.js */
const assert = require("assert");
const R = require("../js/rules.js");

// Chest pain: any emergency sign means 999, and the score never lowers it
assert.strictEqual(R.chestPainCheck({ sweat: true }).emergency, true);
assert.strictEqual(R.chestPainCheck({}).emergency, false);

// HEART score: parts and bands (Six et al. 2008)
let s = R.heartScore({ history: 2, ecg: 1, age: 58, riskFactors: 3, troponin: 1 });
assert.strictEqual(s.total, 7); assert.strictEqual(s.band, "high");
assert.strictEqual(R.heartScore({ history: 0, ecg: 0, age: 40, riskFactors: 0, troponin: 0 }).band, "low");
assert.strictEqual(R.heartScore({ history: 1, ecg: 1, age: 50, riskFactors: 1, troponin: 0 }).total, 4);
assert.strictEqual(R.heartScore({ history: 1, ecg: 0, age: 30, riskFactors: 0, knownAthero: true, troponin: 0 }).parts.risk, 2);
assert.strictEqual(R.heartScore({ history: 1 }).complete, false);

// CHA2DS2-VASc (Lip et al. 2010) and NICE NG196 advice
assert.strictEqual(R.cha2ds2vasc({ age: 72, female: true, htn: true, diabetes: true }).score, 4);
assert.strictEqual(R.cha2ds2vasc({ age: 80, stroke: true }).score, 4);
assert.strictEqual(R.cha2ds2vasc({ age: 50, female: true }).colour, "green");        // female sex alone: no anticoagulation
assert.strictEqual(R.cha2ds2vasc({ age: 50, htn: true }).colour, "amber");           // man with score 1: consider
assert.strictEqual(R.cha2ds2vasc({ age: 50, htn: true, female: true }).colour, "red"); // score 2: offer

// ORBIT (O'Brien et al. 2015)
assert.strictEqual(R.orbit({ age: 72, hb: 115, female: true }).score, 2);
assert.strictEqual(R.orbit({ age: 80, hb: 125, female: false, bleeding: true, egfr: 45, antiplatelet: true }).score, 7);
assert.strictEqual(R.orbit({ age: 80, hb: 125, bleeding: true }).band, "high");

// QTc: Bazett at 60/min equals QT; over 500 is red
assert.strictEqual(R.qtc(400, 60, false).bazett, 400);
assert.strictEqual(R.qtc(440, 75, false).value, 492);
assert.strictEqual(R.qtc(480, 60, false).colour, "amber");
assert.strictEqual(R.qtc(520, 60, true).colour, "red");
assert.strictEqual(R.qtc(null, 60), null);

// Home blood pressure: NICE NG136 thresholds
assert.strictEqual(R.homeBP([[130, 80], [132, 82]]).stage, "normal");
assert.strictEqual(R.homeBP([[140, 86], [138, 84]]).stage, "stage 1");
assert.strictEqual(R.homeBP([[152, 96], [150, 95]]).stage, "stage 2");
assert.ok(R.homeBP([[185, 100]]).urgent);

// Heart failure watch: more than 2 kg in 3 days, and emergencies first
assert.strictEqual(R.hfWatch([80, 80.5, 81.4, 82.6], {}).colour, "amber");
assert.strictEqual(R.hfWatch([80, 80.2, 80.1, 80.4], {}).colour, "green");
assert.strictEqual(R.hfWatch([80, 80], { restBreath: true }).colour, "red");

// Plan points: CTCA first-line for anginal pain; HFrEF four groups; never a dose
let p = R.planPoints({ painType: "typical", hfSymptoms: true, ef: 30, af: true, chads: 4, orbitScore: 2 });
assert.ok(p.some((x) => /CT coronary angiography/.test(x.text)));
assert.ok(p.some((x) => /four main medicine groups/.test(x.text)));
assert.ok(p.every((x) => !/\d+\s?mg/.test(x.text)), "no doses in plan points");
console.log("CardioSentinel rule tests passed.");
