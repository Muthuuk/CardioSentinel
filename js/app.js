/* app.js - CardioSentinel screens. Each tool is a module with a render(panel) function.
 * Clinical logic lives in rules.js (tested in Node); models and checks come from weights.js
 * through Core.logistic / Core.showModel. Shared state passes results on to the Treatment plan tool. */
(function () {
  "use strict";
  const C = window.Core, R = window.CardioRules, h = C.h, esc = C.esc;
  const State = (window.State = {});
  const F = {}; // form handles, used by the guided tour

  const card = (panel, title, intro) => { const c = h("div", { class: "card" }, h("h2", {}, title), intro ? h("p", { class: "hint" }, intro) : null); panel.append(c); return c; };
  const runBtn = (c, id, label, fn, extra) => { c.append(h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", id, onclick: fn }, label), extra || null)); if (c._out) { c.append(c._out); c._out = null; } };
  const out = (c, id) => { const o = h("div", { id }); c._out = o; return o; }; // placed under the button by runBtn
  const isClin = () => C.view === "clinician";

  /* ---------- 1. Chest pain check ---------- */
  function chest(panel) {
    const c = card(panel, "Chest pain check", isClin()
      ? "Emergency signs are checked first and always override the score. Then the HEART score (History, ECG, Age, Risk factors, Troponin) grades the risk of a major cardiac event in the next 6 weeks."
      : "Answer these questions about the chest pain. If any is true, the app will tell you to call 999 straight away.");
    c.append(h("h3", {}, "Emergency signs"));
    F.chestSigns = C.fields(c, R.EMERGENCY_SIGNS.map((s) => ({ id: s.id, label: s.text, type: "check" })), "stack");
    if (isClin()) {
      c.append(h("h3", {}, "HEART score"));
      F.heart = C.fields(c, [
        { id: "history", label: "History", type: "select", numeric: true, value: 1, options: [[0, "Slightly suspicious (0)"], [1, "Moderately suspicious (1)"], [2, "Highly suspicious (2)"]] },
        { id: "ecg", label: "ECG", type: "select", numeric: true, value: 0, options: [[0, "Normal (0)"], [1, "Non-specific repolarisation change (1)"], [2, "Significant ST depression (2)"]] },
        { id: "age", label: "Age", unit: "years", value: "" },
        { id: "riskFactors", label: "Number of risk factors", hint: "High BP, high cholesterol, diabetes, obesity (BMI over 30), smoking, family history", value: "" },
        { id: "knownAthero", label: "Known atherosclerotic disease (previous heart attack, stent, bypass, stroke or peripheral arterial disease)", type: "check" },
        { id: "troponin", label: "Initial troponin", type: "select", numeric: true, value: 0, options: [[0, "At or below the normal limit (0)"], [1, "1-3 times the normal limit (1)"], [2, "More than 3 times the normal limit (2)"]] },
      ]);
    }
    const o = out(c, "chestOut");
    runBtn(c, "chestRun", isClin() ? "Check signs and score" : "Check my symptoms", () => {
      o.innerHTML = "";
      const signs = F.chestSigns.read();
      C.trace("Perceive", `Read ${Object.values(signs).filter(Boolean).length} emergency sign(s).`);
      C.trace("Plan", "Check emergency signs first; only then work out the HEART score.");
      const cp = R.chestPainCheck(signs);
      if (cp.emergency) {
        o.append(h("div", { class: "emergency", role: "alert" }, "📞 " + cp.text));
        C.trace("Check", "Emergency sign present: 999 advice given; the score cannot lower this.", "alert");
        C.record("Chest pain check", signs, "Emergency: call 999");
        C.addReport("Chest pain check", `<p><b>Emergency signs present:</b> ${cp.found.map((f) => esc(f.text)).join("; ")}. Advised to call 999.</p>`);
        if (!isClin()) return;
      } else if (!isClin()) { C.result(o, cp.colour, esc(cp.text)); C.record("Chest pain check", signs, cp.text); return; }
      const x = F.heart.read();
      C.plausible(x, { age: [18, 110, "Age"], riskFactors: [0, 6, "Number of risk factors"] });
      const s = R.heartScore(x);
      State.heart = s.total;
      C.result(o, s.colour, `<b>HEART score ${s.total} of 10</b> (History ${s.parts.history ?? "?"}, ECG ${s.parts.ecg ?? "?"}, Age ${s.parts.age ?? "?"}, Risk factors ${s.parts.risk}, Troponin ${s.parts.troponin ?? "?"}).<br>${esc(s.text)}
        ${s.complete ? "" : `<p class="hint"><b>Uncertain:</b> missing ${esc(s.missing.join(", "))}, counted as 0, so the true score may be higher.</p>`}`);
      C.trace("Act", `HEART score ${s.total} (${s.band} risk).`);
      C.trace("Explain", "HEART adds five parts scored 0-2. Source: Six et al. 2008; Backus et al. 2013.");
      C.record("HEART score", x, `${s.total} (${s.band})`);
      C.addReport("Chest pain check", `<p>HEART score <b>${s.total}</b> (${s.band} risk). ${esc(s.text)}</p>`);
    });
  }

  /* ---------- 2. Coronary disease likelihood (model) ---------- */
  function cad(panel) {
    const c = card(panel, "Coronary disease likelihood (AI model)", "Estimates the chance of significant coronary narrowing from non-invasive tests, learned from 303 people who had angiography (Cleveland data). Chest pain type guides the NICE next step but is not used by the model (see its model card). A research estimate only.");
    F.cad = C.fields(c, [
      { id: "age", label: "Age", unit: "years", value: 58 }, { id: "male", label: "Sex", type: "select", numeric: true, value: 1, options: [[1, "Male"], [0, "Female"]] },
      { id: "cp", label: "Chest pain type", type: "select", value: "typical", options: [["typical", "Typical angina"], ["atypical", "Atypical angina"], ["nonanginal", "Non-anginal pain"], ["none", "No chest pain (asymptomatic)"]] },
      { id: "resting_sbp", label: "Resting systolic BP", unit: "mmHg", value: 140 }, { id: "cholesterol_mmol", label: "Total cholesterol", unit: "mmol/L", value: 6.2 },
      { id: "max_hr", label: "Peak heart rate on exercise test", unit: "beats/min", value: 132, hint: "Leave blank if no exercise test" },
      { id: "exercise_angina", label: "Angina during exercise test", type: "select", value: 1, options: [["", "Not tested"], [1, "Yes"], [0, "No"]], numeric: true },
      { id: "st_depression", label: "ST depression on exercise", unit: "mm", value: 1.8, hint: "Leave blank if no exercise test" },
    ]);
    const o = out(c, "cadOut");
    runBtn(c, "cadRun", "Estimate likelihood", () => {
      o.innerHTML = "";
      const v = F.cad.read();
      C.plausible(v, { age: [18, 100, "Age"], resting_sbp: [70, 250, "Systolic BP"], cholesterol_mmol: [1.5, 15, "Cholesterol"], max_hr: [50, 220, "Peak heart rate"], st_depression: [0, 7, "ST depression"] });
      // chest pain type is used for the NICE next step, not by the model (see the model card)
      const x = { age: v.age, male: v.male, resting_sbp: v.resting_sbp, cholesterol_mmol: v.cholesterol_mmol, max_hr: v.max_hr, exercise_angina: v.exercise_angina, st_depression: v.st_depression };
      State.painType = v.cp;
      C.trace("Perceive", "Read age, sex, chest pain type, BP, cholesterol and any exercise test results.");
      const r = C.showModel(o, "coronary", x);
      State.cad = r.r.probability;
      C.result(o, "", `<b>Next step (NICE CG95):</b> ${v.cp === "typical" || v.cp === "atypical" ? "anginal chest pain: offer CT coronary angiography first-line, whatever the model estimate." : "non-anginal or no chest pain: further cardiac testing only if the ECG is abnormal or other features suggest it."}`);
      C.trace("Check", "Model output kept separate from the guideline step: NICE no longer uses probability tables to choose tests.", "check");
      C.addReport("Coronary disease likelihood", `<p>Model estimate <b>${C.pct(r.r.probability)}</b> (${r.r.confidence} confidence; AUROC ${C.model("coronary").auroc.toFixed(2)}).</p>`);
    });
  }

  /* ---------- 3. AF stroke and bleeding risk ---------- */
  function af(panel) {
    const c = card(panel, "AF stroke and bleeding risk", "CHA2DS2-VASc (stroke risk) and ORBIT (bleeding risk), as recommended by NICE NG196. Shows what guidance says about anticoagulation as a discussion point. No medicine or dose is suggested.");
    F.af = C.fields(c, [
      { id: "age", label: "Age", unit: "years", value: "" }, { id: "female", label: "Female", type: "check" },
      { id: "chf", label: "Congestive heart failure", type: "check" }, { id: "htn", label: "High blood pressure", type: "check" },
      { id: "diabetes", label: "Diabetes", type: "check" }, { id: "stroke", label: "Previous stroke, TIA or clot", type: "check" },
      { id: "vascular", label: "Vascular disease (heart attack, peripheral arterial disease, aortic plaque)", type: "check" },
      { id: "hb", label: "Haemoglobin", unit: "g/L", value: "" }, { id: "anaemiaHistory", label: "History of anaemia", type: "check" },
      { id: "bleeding", label: "History of bleeding", type: "check" }, { id: "egfr", label: "eGFR", unit: "mL/min/1.73m2", value: "" },
      { id: "antiplatelet", label: "Taking an antiplatelet medicine (for example aspirin or clopidogrel)", type: "check" },
    ]);
    const o = out(c, "afOut");
    runBtn(c, "afRun", "Work out the scores", () => {
      o.innerHTML = "";
      const x = F.af.read();
      C.plausible(x, { age: [18, 110, "Age"], hb: [50, 200, "Haemoglobin"], egfr: [3, 150, "eGFR"] });
      const s = R.cha2ds2vasc(x), b = R.orbit(x);
      State.af = true; State.chads = s.score; State.orbit = b.score;
      C.result(o, s.colour, `<b>CHA2DS2-VASc ${s.score}</b>${s.items.length ? " (" + s.items.map(([t, v]) => `${esc(t)} +${v}`).join(", ") + ")" : ""}.<br>${esc(s.advice)}`);
      C.result(o, b.colour, `<b>ORBIT ${b.score}</b>${b.items.length ? " (" + b.items.map(([t, v]) => `${esc(t)} +${v}`).join(", ") + ")" : ""}.<br>${esc(b.text)}`);
      if (x.age === null) C.result(o, "amber", "<b>Uncertain:</b> age not entered, so age points were not counted.");
      C.trace("Act", `CHA2DS2-VASc ${s.score}; ORBIT ${b.score} (${b.band}).`);
      C.trace("Explain", "Stroke and bleeding risk shown side by side so the decision is shared and balanced (NICE NG196).");
      C.record("AF scores", x, `CHA2DS2-VASc ${s.score}; ORBIT ${b.score}`);
      C.addReport("AF stroke and bleeding risk", `<p>CHA2DS2-VASc <b>${s.score}</b>: ${esc(s.advice)}</p><p>ORBIT <b>${b.score}</b> (${b.band}).</p>`);
    });
  }

  /* ---------- 4. Heart failure watch ---------- */
  function hf(panel) {
    const c = card(panel, "Heart failure watch", isClin()
      ? "Daily weight and symptom diary with change detection, plus the heart failure outcome model (299 patients, research estimate)."
      : "Weigh yourself every morning after the toilet and before breakfast, and tick any symptoms. The app checks for early signs of fluid building up.");
    const saved = C.store.get("hfWeights", "");
    F.hfDiary = C.fields(c, [{ id: "weights", label: "Daily weights, oldest first, one per line or separated by commas", unit: "kg", type: "textarea", value: saved, placeholder: "82.0, 82.1, 82.4, 83.2, 84.5" },
      { id: "restBreath", label: "Breathless at rest or when lying flat", type: "check" }, { id: "chestPain", label: "Chest pain", type: "check" }, { id: "faint", label: "Fainting or blackouts", type: "check" },
      { id: "worseBreath", label: "More breathless than usual with activity", type: "check" }, { id: "swelling", label: "More swelling of ankles, legs or tummy", type: "check" },
      { id: "pillows", label: "Needing more pillows to sleep", type: "check" }, { id: "save", label: "Save my weights on this device for next time", type: "check" }]);
    if (isClin()) {
      c.append(h("h3", {}, "Heart failure outcome model (clinician)"));
      F.hfModel = C.fields(c, [
        { id: "age", label: "Age", unit: "years", value: "" }, { id: "ejection_fraction", label: "Ejection fraction", unit: "%", value: "" },
        { id: "serum_creatinine", label: "Creatinine", unit: "umol/L", value: "" }, { id: "serum_sodium", label: "Sodium", unit: "mmol/L", value: "" },
        { id: "anaemia", label: "Anaemia", type: "check" }, { id: "high_bp", label: "High blood pressure", type: "check" }, { id: "diabetes", label: "Diabetes", type: "check" },
        { id: "smoking", label: "Smoker", type: "check" }, { id: "male", label: "Male", type: "check" }]);
    }
    const o = out(c, "hfOut");
    runBtn(c, "hfRun", "Check my readings", () => {
      o.innerHTML = "";
      const d = F.hfDiary.read();
      const w = d.weights.split(/[\s,;]+/).map(C.num).filter((x) => x !== null);
      if (d.save) C.store.set("hfWeights", d.weights); else C.store.set("hfWeights", "");
      const bad = w.filter((x) => x < 30 || x > 300);
      if (bad.length) C.trace("Perceive", `Data quality check: weight(s) ${bad.join(", ")} kg look unlikely.`, "alert");
      C.trace("Perceive", `Read ${w.length} daily weights and ${["restBreath", "chestPain", "faint", "worseBreath", "swelling", "pillows"].filter((k) => d[k]).length} symptom(s).`);
      const r = R.hfWatch(w, d);
      if (r.colour === "red") o.append(h("div", { class: "emergency", role: "alert" }, "📞 " + r.text)); else C.result(o, r.colour, esc(r.text));
      const t = C.trend(w, 1.5);
      if (w.length >= 3) {
        o.append(h("div", { class: "chartbox", html: window.Charts.lines("Daily weight (kg)", w.map((_, i) => "Day " + (i + 1)), { Weight: w }, [], "kg") }));
        C.result(o, t.flagged && t.direction === "rising" ? "amber" : "", `<b>Trend:</b> ${t.direction} (${t.change >= 0 ? "+" : ""}${t.change.toFixed(1)} kg across ${t.n} days)${t.flagged && t.direction === "rising" ? ". A steady rise was found even if no single day crossed the limit." : "."}`);
      }
      C.trace("Check", `Fluid check: ${r.colour}; trend ${t.direction}.`, r.colour === "red" ? "alert" : "check");
      C.record("Heart failure watch", { weights: w, signs: d }, r.text);
      C.addReport("Heart failure watch", `<p>${esc(r.text)}</p><p>Trend: ${t.direction}.</p>`);
      if (isClin() && F.hfModel) {
        const x = F.hfModel.read();
        if (Object.values(x).some((v) => v !== null && v !== false)) {
          C.plausible(x, { age: [18, 110, "Age"], ejection_fraction: [5, 80, "Ejection fraction"], serum_creatinine: [20, 1500, "Creatinine"], serum_sodium: [110, 160, "Sodium"] });
          const m = C.showModel(o, "heart_failure", x, { title: "Risk of a poor outcome during follow-up" });
          State.hfRisk = m.r.probability; State.ef = x.ejection_fraction; State.hfSymptoms = true;
        }
      }
    });
  }

  /* ---------- 5. Rhythm and QT helper ---------- */
  function rhythm(panel) {
    const c = card(panel, "Rhythm and QT helper", "Corrects the QT interval for heart rate (Bazett and Fridericia) and checks whether a wearable ECG trace is good enough to read. The app does not read ECG images.");
    F.qt = C.fields(c, [{ id: "qt", label: "Measured QT interval", unit: "ms", value: "" }, { id: "hr", label: "Heart rate", unit: "beats/min", value: "" },
      { id: "female", label: "Female", type: "check" }]);
    c.append(h("h3", {}, "Wearable ECG quality check"));
    F.wq = C.fields(c, [{ id: "baseline", label: "Baseline is steady (not wandering)", type: "check", value: true }, { id: "noise", label: "Little or no noise or muscle tremor", type: "check", value: true },
      { id: "pwaves", label: "P waves can be seen (or clearly absent)", type: "check", value: true }, { id: "length", label: "At least 30 seconds recorded", type: "check", value: true }], "stack");
    const o = out(c, "qtOut");
    runBtn(c, "qtRun", "Calculate QTc", () => {
      o.innerHTML = "";
      const x = F.qt.read(), q = F.wq.read();
      C.plausible(x, { qt: [200, 700, "QT interval"], hr: [25, 250, "Heart rate"] });
      const poor = ["baseline", "noise", "pwaves", "length"].filter((k) => !q[k]).length;
      if (poor) { C.result(o, "amber", `<b>Trace quality: poor</b> (${poor} check(s) not met). Do not interpret this trace; repeat the recording or do a 12-lead ECG.`); C.trace("Check", "Poor trace quality: interpretation withheld.", "alert"); }
      const r = R.qtc(x.qt, x.hr, x.female);
      if (!r) { C.result(o, "amber", "Enter the QT interval and heart rate."); return; }
      if (x.hr < 50 || x.hr > 100) C.result(o, "amber", `Heart rate ${x.hr}/min is ${x.hr < 50 ? "slow (under 50)" : "fast (over 100)"}: correction formulas are less reliable; consider repeating at a steadier rate.`);
      C.result(o, r.colour, `<b>QTc ${r.value} ms</b> using ${esc(r.used)} (Bazett ${r.bazett} ms; Fridericia ${r.fridericia} ms).<br>${esc(r.text)}`);
      C.trace("Act", `QTc ${r.value} ms (${r.used}).`);
      C.record("QTc", x, `${r.value} ms`); C.addReport("QT interval", `<p>QTc <b>${r.value} ms</b> (${esc(r.used)}). ${esc(r.text)}</p>`);
    });
  }

  /* ---------- 6. Home blood pressure ---------- */
  function bp(panel) {
    const c = card(panel, "Home blood pressure", "Type each reading as top/bottom number, one per line (for example 142/88). NICE suggests two readings a minute apart, twice a day, for at least 4 days (ideally 7).");
    F.bp = C.fields(c, [{ id: "readings", label: "Readings", type: "textarea", value: C.store.get("bp", ""), placeholder: "142/88\n138/86\n145/90" },
      { id: "symptoms", label: "I have a severe headache, vision changes, chest pain or confusion", type: "check" },
      { id: "save", label: "Save my readings on this device", type: "check" }]);
    const o = out(c, "bpOut");
    runBtn(c, "bpRun", "Check my readings", () => {
      o.innerHTML = "";
      const x = F.bp.read();
      if (x.save) C.store.set("bp", x.readings); else C.store.set("bp", "");
      const r = x.readings.split(/\n|,|;/).map((s) => s.trim().split(/[\/ ]+/)).filter((p) => p.length >= 2);
      const odd = r.filter((p) => +p[0] < 60 || +p[0] > 260 || +p[1] < 30 || +p[1] > 160);
      if (odd.length) C.result(o, "amber", `${odd.length} reading(s) look unlikely (${esc(odd.map((p) => p.join("/")).join(", "))}): please check them.`);
      const res = R.homeBP(r, x.symptoms);
      if (!res) { C.result(o, "amber", "No readings found. Type them like 142/88."); return; }
      if (res.urgent) o.append(h("div", { class: "emergency", role: "alert" }, "⚠️ " + res.urgent));
      C.result(o, res.colour, `<b>${res.n} readings.</b> ${esc(res.text)}${res.enough ? "" : `<p class="hint"><b>Uncertain:</b> fewer than 14 readings, so the average is less reliable.</p>`}${res.low ? `<p>${esc(res.low)}</p>` : ""}`);
      const s = r.map((p) => +p[0]), d = r.map((p) => +p[1]);
      o.append(h("div", { class: "chartbox", html: window.Charts.lines("Home blood pressure", r.map((_, i) => String(i + 1)), { Systolic: s, Diastolic: d }, [{ value: 135, label: "135", colour: "#B9770E" }, { value: 85, label: "85", colour: "#B9770E" }], "mmHg") }));
      const t = C.trend(s, 10);
      if (t.flagged) C.result(o, "amber", `<b>Trend:</b> top number ${t.direction} by about ${Math.abs(t.change).toFixed(0)} mmHg across these readings.`);
      State.homeBPstage = res.stage;
      C.trace("Act", `Home BP average ${res.avgS}/${res.avgD} (${res.stage}).`); C.trace("Explain", "Thresholds from NICE NG136: 135/85 stage 1, 150/95 stage 2 for home averages.");
      C.record("Home blood pressure", { n: res.n }, `${res.avgS}/${res.avgD} ${res.stage}`);
      C.addReport("Home blood pressure", `<p>${esc(res.text)}</p>`);
    });
  }

  /* ---------- 7. Treatment plan ---------- */
  function plan(panel) {
    const c = card(panel, "Treatment plan (AI-matched guideline pathway)", "Brings together results from the other tools (filled in below if you have used them) and matches them to the guideline pathway. The clinician accepts, changes or rejects each point.");
    F.plan = C.fields(c, [
      { id: "painType", label: "Chest pain type", type: "select", value: State.painType || "none", options: [["none", "No chest pain"], ["typical", "Typical angina"], ["atypical", "Atypical angina"], ["nonanginal", "Non-anginal"]] },
      { id: "ecgChanges", label: "Resting ECG shows ST-T changes or Q waves", type: "check" },
      { id: "hfSymptoms", label: "Heart failure diagnosed or suspected", type: "check", value: !!State.hfSymptoms },
      { id: "ef", label: "Ejection fraction", unit: "%", value: State.ef ?? "" },
      { id: "hfRisk", label: "Heart failure model estimate", unit: "%", value: State.hfRisk != null ? Math.round(State.hfRisk * 100) : "" },
      { id: "af", label: "Atrial fibrillation", type: "check", value: !!State.af },
      { id: "chads", label: "CHA2DS2-VASc", value: State.chads ?? "" }, { id: "orbitScore", label: "ORBIT", value: State.orbit ?? "" },
      { id: "homeBPstage", label: "Home blood pressure", type: "select", value: State.homeBPstage || "", options: [["", "Not checked"], ["normal", "Normal"], ["stage 1", "Stage 1"], ["stage 2", "Stage 2"]] },
    ]);
    const o = out(c, "planOut");
    runBtn(c, "planRun", "Match the treatment plan", () => {
      o.innerHTML = "";
      const x = F.plan.read();
      if (x.hfRisk !== null) x.hfRisk = x.hfRisk / 100;
      C.trace("Perceive", "Read results passed on from the other tools and any changes the clinician made.");
      const pts = R.planPoints(x);
      C.planList(o, "Suggested plan points", pts);
      C.record("Treatment plan", x, `${pts.length} plan points`);
    });
  }

  /* ---------- 8. Cardiac rehab and education (patient) ---------- */
  function rehab(panel) {
    const c = card(panel, "Cardiac rehab and education", "Simple steps that help your heart, and the warning signs to know.");
    c.append(h("div", { html: `<h3>Your recovery plan</h3><ul>
      <li><b>Cardiac rehabilitation:</b> ask your GP or heart team to refer you. It is a free NHS programme of exercise and education that lowers the chance of going back into hospital.</li>
      <li><b>Activity:</b> build up slowly to 150 minutes of moderate activity a week (you can talk but not sing). Stop and rest if you get chest pain or feel dizzy.</li>
      <li><b>Food:</b> more vegetables, fruit, whole grains, beans and oily fish; less salt, sugar and processed meat.</li>
      <li><b>Smoking:</b> stopping is the single biggest help. Your GP or pharmacy can support you.</li>
      <li><b>Medicines:</b> take them as prescribed and do not stop any without talking to your clinician.</li></ul>
      <h3>Call 999 if you have</h3><ul><li>chest pain that lasts more than 15 minutes or spreads to your arm, jaw, neck or back</li><li>sudden severe breathlessness, fainting or collapse</li></ul>
      <h3>Questions to ask at your next appointment</h3><ul><li>What is my diagnosis, and what does it mean for me?</li><li>What is each medicine for, and what side effects should I look for?</li><li>What should I do if my symptoms change?</li></ul>` }));
    F.act = C.fields(c, [{ id: "mins", label: "Minutes of activity each day this week, separated by commas", type: "text", value: C.store.get("act", ""), placeholder: "10, 15, 15, 20, 0, 20, 25" }]);
    const o = out(c, "actOut");
    runBtn(c, "actRun", "Show my week", () => {
      o.innerHTML = "";
      const v = F.act.read().mins.split(/[\s,;]+/).map(C.num).filter((x) => x !== null);
      C.store.set("act", F.act.read().mins);
      const tot = v.reduce((a, b) => a + b, 0);
      o.append(h("div", { class: "chartbox", html: window.Charts.bars("Minutes of activity", v.map((_, i) => "Day " + (i + 1)), { Minutes: v }, "minutes") }));
      C.result(o, tot >= 150 ? "green" : "amber", `<b>${tot} minutes this week.</b> ${tot >= 150 ? "Well done: you reached the 150-minute goal." : "Keep building up gently towards 150 minutes a week, as advised by your rehab team."}`);
      C.trace("Act", `Activity diary: ${tot} minutes in ${v.length} days.`); C.record("Activity diary", { days: v.length }, `${tot} minutes`);
    });
  }

  /* ---------- 9-11. Analytics, governance, ROI ---------- */
  const analytics = (panel) => C.analytics(panel);
  const governance = (panel) => C.governance(panel);
  const roi = (panel) => C.roi(panel, {
    intro: "Estimate the value of CardioSentinel in a cardiology service. Change any figure to match your service.",
    fields: [{ id: "setup", label: "Set-up and training cost (£)", value: 15000 }, { id: "running", label: "Running cost per year (£)", value: 6000 },
      { id: "reviews", label: "Chest pain or HF reviews per year", value: 4000 }, { id: "mins", label: "Minutes saved per review", value: 6 },
      { id: "rate", label: "Staff cost per hour (£)", value: 70 }, { id: "admissions", label: "Heart failure admissions avoided per year", value: 10 },
      { id: "admCost", label: "Cost of one heart failure admission (£)", value: 3500 }],
    compute: (v) => C.roiModel(v.setup, v.running, (v.reviews * v.mins / 60) * v.rate + v.admissions * v.admCost),
    note: "Benefits are staff time saved plus avoided heart failure admissions (earlier action on weight gain and symptoms). Year 1 assumes 60% adoption. Illustrative figures: replace with local data.",
  });

  const CLIN = ["clinician"], PAT = ["patient"], BOTH = ["clinician", "patient"];
  const modules = [
    { id: "chest", icon: "🫀", label: "Chest pain check", desc: "Emergency signs and HEART score", render: chest, views: BOTH, color: "#B03A2E" },
    { id: "cad", icon: "🧠", label: "Coronary likelihood", desc: "AI model from 303 angiograms", render: cad, views: CLIN },
    { id: "af", icon: "⚡", label: "AF stroke and bleeding", desc: "CHA2DS2-VASc and ORBIT", render: af, views: CLIN, color: "#6C3483" },
    { id: "hf", icon: "⚖️", label: "Heart failure watch", desc: "Weight, symptoms, risk model", render: hf, views: BOTH, color: "#1B6F7A" },
    { id: "rhythm", icon: "📈", label: "Rhythm and QT", desc: "QTc and trace quality", render: rhythm, views: CLIN, color: "#2E4053" },
    { id: "bp", icon: "🩺", label: "Home blood pressure", desc: "NICE thresholds and trend", render: bp, views: BOTH, color: "#1F618D" },
    { id: "plan", icon: "📋", label: "Treatment plan", desc: "AI-matched guideline pathway", render: plan, views: CLIN, color: "#117A65" },
    { id: "rehab", icon: "🚶", label: "Rehab and education", desc: "Recovery plan and diary", render: rehab, views: PAT, color: "#117A65" },
    { id: "analytics", icon: "📊", label: "AI analytics", desc: "Explore the open datasets", render: analytics, views: CLIN, color: "#5B2C6F" },
    { id: "governance", icon: "🛡️", label: "Trust and governance", desc: "Model cards, audit, privacy", render: governance, views: BOTH, color: "#34495E" },
    { id: "roi", icon: "💷", label: "ROI calculator", desc: "Costs and benefits", render: roi, views: CLIN, color: "#7D6608" },
  ];

  const click = (id) => setTimeout(() => { const b = document.getElementById(id); if (b) b.click(); }, 150);
  const tour = [
    { view: "clinician", module: "chest", title: "Welcome to CardioSentinel", text: "An AI agent for heart care. Every tool checks emergency signs first, explains its reasons in the Agent trace on the right, and leaves decisions to the clinician." },
    { module: "chest", title: "Robert, 58: chest pain with sweating", text: "Emergency signs always come first: the agent says call 999, then still works out the HEART score for the clinician (here 7, high risk).",
      action: () => { F.chestSigns.set({ pain15: true, sweat: true }); F.heart.set({ history: 2, ecg: 1, age: 58, riskFactors: 3, troponin: 1 }); click("chestRun"); } },
    { module: "cad", title: "AI model: coronary disease likelihood", text: "Learned from 303 people who had angiography. Bars show what raised or lowered the estimate, and the agent shows how many of the 10 most similar people had disease.", action: () => click("cadRun") },
    { module: "af", title: "Aisha, 72: atrial fibrillation", text: "High blood pressure and diabetes give CHA2DS2-VASc 4: guidance says offer anticoagulation. ORBIT shows bleeding risk side by side.",
      action: () => { F.af.set({ age: 72, female: true, htn: true, diabetes: true, hb: 115 }); click("afRun"); } },
    { module: "hf", title: "Peter, 66: heart failure", text: "Weight is up 2.5 kg in 3 days: contact the heart failure team. Change detection spots the steady rise, and the model estimates risk for the clinician.",
      action: () => { F.hfDiary.set({ weights: "81.8, 81.9, 82.0, 82.2, 83.1, 83.8, 84.7", swelling: true }); F.hfModel.set({ age: 66, ejection_fraction: 30, serum_creatinine: 150, serum_sodium: 133, anaemia: true, high_bp: true }); click("hfRun"); } },
    { module: "rhythm", title: "Rhythm and QT", text: "QT of 440 ms at 75 beats a minute gives a QTc of 492 ms: prolonged. Poor wearable traces are never interpreted.",
      action: () => { F.qt.set({ qt: 440, hr: 75 }); click("qtRun"); } },
    { module: "bp", title: "Home blood pressure", text: "Readings are averaged against NICE home thresholds, charted, and checked for a rising trend.",
      action: () => { F.bp.set({ readings: "148/92\n152/94\n150/96\n155/95\n149/93\n156/97\n158/96" }); click("bpRun"); } },
    { module: "plan", title: "Treatment plan", text: "Results from every tool flow into the guideline pathway. Each point has its source, and the clinician accepts, changes or rejects it.",
      action: () => { F.plan.set({ painType: "typical", hfSymptoms: true, ef: 30 }); click("planRun"); } },
    { view: "patient", module: "chest", title: "Patient view", text: "Patients see only their tools, in everyday wording, with emergency advice first and no model numbers." },
    { view: "clinician", module: "analytics", title: "AI analytics", text: "Explore the open datasets behind each model: outcome rates by group and model performance." },
    { module: "governance", title: "Trust and governance", text: "Model cards, fairness by group, the audit log, data controls and the 15 minimum-architecture items. Then please give feedback." },
  ];

  C.init({ modules, tour, startView: "clinician" });
  window.CardioApp = { F, modules, tour };
})();
