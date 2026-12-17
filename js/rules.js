/* rules.js - CardioSentinel clinical rules and scores.
 *
 * Pure functions (no screen code) so they can be tested in Node: node tests/test_rules.js
 * Sources (summarised in plain English; check the originals before any clinical use):
 *  - HEART score: Six, Backus and Kelder, Neth Heart J 2008; Backus et al., Int J Cardiol 2013.
 *  - CHA2DS2-VASc (Lip et al., Chest 2010) and ORBIT bleeding score (O'Brien et al., Eur Heart J 2015),
 *    as recommended by NICE NG196 (atrial fibrillation, 2021).
 *  - QTc: Bazett and Fridericia formulas; over 500 ms is the widely used high-risk threshold.
 *  - Home blood pressure: NICE NG136 (hypertension, 2019, updated 2023).
 *  - Heart failure self-monitoring: NICE NG106 and British Heart Foundation patient advice
 *    (weight gain of more than 2 kg in 3 days: contact the heart failure team).
 *  - Plan pathways: NICE CG95 (chest pain of recent onset, CT coronary angiography first-line),
 *    NICE NG106 and ESC 2021 heart failure guidance, NICE NG196 and NG136.
 * Local protocols always take priority. Nothing here gives a medicine or a dose.
 */
(function (global) {
  "use strict";
  const num = (v) => { if (v === "" || v === null || v === undefined) return null; const n = parseFloat(v); return isNaN(n) ? null : n; };

  /* ---------------- chest pain ---------------- */
  const EMERGENCY_SIGNS = [
    { id: "pain15", text: "Chest pain lasting more than 15 minutes, or that comes on at rest" },
    { id: "spread", text: "Pain spreading to the arm, jaw, neck or back" },
    { id: "sweat", text: "Sweating, feeling sick, or very short of breath with the pain" },
    { id: "collapse", text: "Fainting, collapse or a very fast or irregular heartbeat with the pain" },
  ];

  function chestPainCheck(signs) {
    const found = EMERGENCY_SIGNS.filter((s) => signs && signs[s.id]);
    if (found.length) return { colour: "red", emergency: true, text: "Call 999 now. These can be signs of a heart attack. Sit down and rest while you wait, and follow the call handler's advice. Do not drive yourself to hospital.", found };
    return { colour: "amber", emergency: false, text: "No emergency signs ticked. New or unexplained chest pain should still be checked: contact your GP or NHS 111 today. If the pain gets worse or any sign above appears, call 999.", found };
  }

  /** HEART score. history/ecg/troponin: 0-2 each; age in years; riskFactors: count; knownAthero: boolean. */
  function heartScore(o) {
    const age = num(o.age);
    const agePts = age === null ? null : age >= 65 ? 2 : age >= 45 ? 1 : 0;
    const rf = num(o.riskFactors) || 0;
    const riskPts = o.knownAthero || rf >= 3 ? 2 : rf >= 1 ? 1 : 0;
    const parts = { history: num(o.history), ecg: num(o.ecg), age: agePts, risk: riskPts, troponin: num(o.troponin) };
    const missing = Object.entries(parts).filter(([, v]) => v === null).map(([k]) => k);
    const total = Object.values(parts).reduce((s, v) => s + (v || 0), 0);
    let band, colour, text;
    if (total <= 3) { band = "low"; colour = "green"; text = "Low risk (0-3): about 1-2% risk of a major cardiac event in 6 weeks in the validation studies. Consider early discharge with follow-up, following the local chest pain pathway."; }
    else if (total <= 6) { band = "moderate"; colour = "amber"; text = "Moderate risk (4-6): about 12-17% risk in the validation studies. Admit or observe for repeat troponin and further testing, following the local pathway."; }
    else { band = "high"; colour = "red"; text = "High risk (7-10): about 50-65% risk in the validation studies. Discuss early invasive assessment with cardiology."; }
    return { total, parts, band, colour, text, missing, complete: missing.length === 0 };
  }

  /* ---------------- atrial fibrillation ---------------- */
  /** CHA2DS2-VASc. o: {chf, htn, age, diabetes, stroke, vascular, female} */
  function cha2ds2vasc(o) {
    const age = num(o.age) || 0;
    const items = [
      ["Congestive heart failure", o.chf ? 1 : 0], ["Hypertension", o.htn ? 1 : 0],
      ["Age 75 or over", age >= 75 ? 2 : 0], ["Diabetes", o.diabetes ? 1 : 0],
      ["Stroke, TIA or thromboembolism", o.stroke ? 2 : 0], ["Vascular disease", o.vascular ? 1 : 0],
      ["Age 65-74", age >= 65 && age < 75 ? 1 : 0], ["Female sex", o.female ? 1 : 0],
    ];
    const score = items.reduce((s, [, v]) => s + v, 0);
    const nonSex = score - (o.female ? 1 : 0);
    let advice, colour;
    if (nonSex >= 2) { advice = "NICE NG196: offer anticoagulation (discuss benefits and bleeding risk with the person)."; colour = "red"; }
    else if (nonSex === 1) { advice = o.female ? "Score 2 (one risk factor plus female sex): NICE NG196 says offer anticoagulation to people with a score of 2 or more; discuss with the person." : "Score 1 (men): NICE NG196 says consider anticoagulation, taking bleeding risk into account."; colour = "amber"; }
    else { advice = o.female ? "Score 1 from female sex alone: anticoagulation is not recommended for stroke prevention." : "Score 0: anticoagulation is not recommended for stroke prevention."; colour = "green"; }
    if (nonSex === 1 && o.female) colour = "red";
    return { score, items: items.filter(([, v]) => v), advice, colour };
  }

  /** ORBIT bleeding score. o: {age, hb (g/L), female, anaemiaHistory, bleeding, egfr, antiplatelet} */
  function orbit(o) {
    const age = num(o.age), hb = num(o.hb), egfr = num(o.egfr);
    const lowHb = (hb !== null && hb < (o.female ? 120 : 130)) || !!o.anaemiaHistory;
    const items = [
      ["Age over 74", age !== null && age > 74 ? 1 : 0],
      ["Low haemoglobin or history of anaemia", lowHb ? 2 : 0],
      ["Bleeding history", o.bleeding ? 2 : 0],
      ["Kidney function eGFR under 60", egfr !== null && egfr < 60 ? 1 : 0],
      ["Taking an antiplatelet medicine", o.antiplatelet ? 1 : 0],
    ];
    const score = items.reduce((s, [, v]) => s + v, 0);
    const band = score <= 2 ? "low" : score === 3 ? "medium" : "high";
    return { score, band, colour: band === "low" ? "green" : band === "medium" ? "amber" : "red", items: items.filter(([, v]) => v),
      text: `ORBIT ${score}: ${band} bleeding risk. A high score is a reason to address bleeding risks (blood pressure, alcohol, anti-inflammatory painkillers, anaemia) and to review more often, not on its own a reason to withhold anticoagulation.` };
  }

  /* ---------------- QT interval ---------------- */
  function qtc(qtMs, hr, female) {
    qtMs = num(qtMs); hr = num(hr);
    if (qtMs === null || hr === null || hr <= 0) return null;
    const rr = 60 / hr;
    const bazett = qtMs / Math.sqrt(rr), fridericia = qtMs / Math.cbrt(rr);
    const use = hr > 90 || hr < 60 ? fridericia : bazett;
    const limit = female ? 470 : 450;
    let colour = "green", text = "QTc within the usual range.";
    if (use > 500) { colour = "red"; text = "QTc over 500 ms: high risk of a dangerous rhythm (torsades de pointes). Review QT-prolonging medicines and check potassium, magnesium and calcium urgently."; }
    else if (use >= limit) { colour = "amber"; text = `QTc prolonged (${female ? "470" : "450"} ms or more for ${female ? "women" : "men"}). Review QT-prolonging medicines and electrolytes.`; }
    else if (use < 350) { colour = "amber"; text = "QTc short (under 350 ms): rare; consider specialist review if there are symptoms or a family history of sudden death."; }
    return { bazett: Math.round(bazett), fridericia: Math.round(fridericia), used: hr > 90 || hr < 60 ? "Fridericia (better at fast or slow heart rates)" : "Bazett", value: Math.round(use), colour, text };
  }

  /* ---------------- home blood pressure ---------------- */
  /** readings: [[systolic, diastolic], ...]. NICE NG136 home (HBPM) thresholds. */
  function homeBP(readings, symptoms) {
    const r = (readings || []).filter((x) => num(x[0]) !== null && num(x[1]) !== null).map((x) => [num(x[0]), num(x[1])]);
    if (!r.length) return null;
    const avgS = Math.round(r.reduce((s, x) => s + x[0], 0) / r.length), avgD = Math.round(r.reduce((s, x) => s + x[1], 0) / r.length);
    const severe = r.some((x) => x[0] >= 180 || x[1] >= 120);
    const low = r.some((x) => x[0] < 90);
    let stage = "normal", colour = "green", text = `Average ${avgS}/${avgD}: below the home-reading threshold of 135/85.`;
    if (avgS >= 150 || avgD >= 95) { stage = "stage 2"; colour = "red"; text = `Average ${avgS}/${avgD}: in the stage 2 range (150/95 or above at home). Arrange a review with your GP or practice nurse soon.`; }
    else if (avgS >= 135 || avgD >= 85) { stage = "stage 1"; colour = "amber"; text = `Average ${avgS}/${avgD}: in the stage 1 range (135/85 or above at home). Book a routine review.`; }
    let urgent = null;
    if (severe) urgent = symptoms ? "A reading of 180/120 or above with symptoms (headache, vision changes, chest pain, confusion): get same-day medical help (call 999 if severe)." : "A reading of 180/120 or above: contact your GP or NHS 111 today for prompt assessment.";
    return { n: r.length, avgS, avgD, stage, colour: severe ? "red" : colour, text, urgent, low: low ? "Some readings had a top number under 90: tell your clinician, especially if you feel dizzy or faint." : null, enough: r.length >= 14 };
  }

  /* ---------------- heart failure self-monitoring ---------------- */
  /** weights: daily weights in kg (oldest first). signs: {restBreath, chestPain, faint, worseBreath, swelling, pillows} */
  function hfWatch(weights, signs) {
    const w = (weights || []).map(num).filter((x) => x !== null);
    signs = signs || {};
    if (signs.restBreath || signs.chestPain || signs.faint) return { colour: "red", text: "Call 999: breathlessness at rest, chest pain or fainting needs emergency help." };
    let gain3 = null;
    if (w.length >= 2) { const last = w[w.length - 1], ref = w[Math.max(0, w.length - 4)]; gain3 = Math.round((last - ref) * 10) / 10; }
    const reasons = [];
    if (gain3 !== null && gain3 > 2) reasons.push(`weight up ${gain3} kg in the last 3 days (more than 2 kg)`);
    if (signs.worseBreath) reasons.push("more breathless than usual");
    if (signs.swelling) reasons.push("more swelling of the ankles, legs or tummy");
    if (signs.pillows) reasons.push("needing more pillows to sleep");
    if (reasons.length) return { colour: "amber", gain3, text: "Contact your heart failure nurse or GP today: " + reasons.join("; ") + ". These can be early signs of fluid building up." };
    return { colour: "green", gain3, text: gain3 === null ? "Add at least two daily weights to check the trend." : `Weight change over 3 days: ${gain3 >= 0 ? "+" : ""}${gain3} kg. No warning signs today. Keep weighing every morning after the toilet, before breakfast.` };
  }

  /* ---------------- treatment plan discussion points ---------------- */
  /** o: {painType: typical|atypical|nonanginal|none, ecgChanges, ef, hfSymptoms, hfRisk (0-1), af, chads, orbitScore, homeBPstage, age} */
  function planPoints(o) {
    const p = [];
    const ef = num(o.ef);
    if (o.painType === "typical" || o.painType === "atypical") p.push({ priority: 1, text: "Offer CT coronary angiography (CTCA) as the first-line test for possible angina.", source: "NICE CG95 (2016 update)", why: "Typical or atypical anginal chest pain on clinical assessment." });
    else if (o.painType === "nonanginal" && o.ecgChanges) p.push({ priority: 1, text: "Offer CT coronary angiography: non-anginal pain but the resting ECG shows ST-T changes or Q waves.", source: "NICE CG95 (2016 update)" });
    else if (o.painType === "nonanginal") p.push({ priority: 3, text: "Non-anginal chest pain with a normal ECG: no further cardiac testing is needed unless other features suggest otherwise; look for other causes.", source: "NICE CG95 (2016 update)" });
    if (o.painType && o.painType !== "none") p.push({ priority: 2, text: "Review and treat risk factors: blood pressure, cholesterol (lipid-lowering discussion), smoking, diabetes, weight and activity.", source: "NICE NG238 (cardiovascular risk) and CG95" });
    if (ef !== null && o.hfSymptoms) {
      if (ef <= 40) p.push({ priority: 1, text: "Heart failure with reduced ejection fraction: discuss the four main medicine groups with the heart failure specialist team (ACE inhibitor/ARB or ARNI, beta-blocker, mineralocorticoid receptor antagonist, SGLT2 inhibitor), started and adjusted by them.", source: "NICE NG106; ESC 2021 heart failure guideline", why: `Ejection fraction ${ef}%.` });
      else if (ef < 50) p.push({ priority: 2, text: "Heart failure with mildly reduced ejection fraction (41-49%): specialist review; diuretics for fluid; consider an SGLT2 inhibitor as advised by the specialist.", source: "ESC 2021 and 2023 focused update", why: `Ejection fraction ${ef}%.` });
      else p.push({ priority: 2, text: "Heart failure with preserved ejection fraction: diuretics for fluid; an SGLT2 inhibitor may be offered by the specialist team; treat blood pressure, AF and other conditions.", source: "NICE TA902/TA929; ESC 2023 focused update", why: `Ejection fraction ${ef}%.` });
      p.push({ priority: 2, text: "Refer to a cardiac rehabilitation programme and teach daily weighing and symptom checks.", source: "NICE NG106" });
      const r = num(o.hfRisk);
      if (r !== null) p.push(r >= 0.4
        ? { priority: 1, text: "Higher predicted risk: arrange an early review (within 2 weeks) with the heart failure team and check medicines, kidney function and potassium.", source: "NICE NG106 follow-up advice; CardioSentinel heart failure model (research estimate)", why: `Model estimate ${Math.round(r * 100)}%.` }
        : { priority: 3, text: "Lower predicted risk: routine heart failure review at least every 6 months, sooner if symptoms change.", source: "NICE NG106; CardioSentinel heart failure model (research estimate)", why: `Model estimate ${Math.round(r * 100)}%.` });
    }
    if (o.af) {
      const c = num(o.chads), b = num(o.orbitScore);
      if (c !== null) p.push(c >= 2 ? { priority: 1, text: "Atrial fibrillation: offer anticoagulation (a direct oral anticoagulant is usually first choice), discussing benefits and bleeding risk.", source: "NICE NG196", why: `CHA2DS2-VASc ${c}.` }
        : { priority: 2, text: "Atrial fibrillation with low stroke risk: anticoagulation is not routinely needed; reassess the score each year or if circumstances change.", source: "NICE NG196", why: `CHA2DS2-VASc ${c}.` });
      if (b !== null && b >= 4) p.push({ priority: 2, text: "High bleeding risk: treat modifiable risks (blood pressure, alcohol, anti-inflammatory painkillers, anaemia) and review more often.", source: "NICE NG196 (ORBIT)", why: `ORBIT ${b}.` });
      p.push({ priority: 3, text: "Rate control is usually first-line; consider rhythm control where symptoms persist or AF is new, following specialist advice.", source: "NICE NG196" });
    }
    if (o.homeBPstage === "stage 2") p.push({ priority: 1, text: "Stage 2 hypertension: offer medicine treatment alongside lifestyle advice; aim for home readings below 135/85 (145/85 if aged 80 or over).", source: "NICE NG136" });
    else if (o.homeBPstage === "stage 1") p.push({ priority: 2, text: "Stage 1 hypertension: lifestyle advice; discuss medicine if under 80 with target organ damage, heart or kidney disease, diabetes or 10-year risk of 10% or more.", source: "NICE NG136" });
    if (!p.length) p.push({ priority: 3, text: "No pathway matched the details given. Add chest pain type, ejection fraction, AF scores or blood pressure results.", source: "CardioSentinel" });
    return p;
  }

  const Rules = { EMERGENCY_SIGNS, chestPainCheck, heartScore, cha2ds2vasc, orbit, qtc, homeBP, hfWatch, planPoints };
  global.CardioRules = Rules;
  if (typeof module !== "undefined") module.exports = Rules;
})(typeof window !== "undefined" ? window : globalThis);
