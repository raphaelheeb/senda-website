// Fit calculator: plausibility checks over typical riders.
import { test } from "node:test";
import assert from "node:assert/strict";
import cfg from "../src/_data/configurator.json" with { type: "json" };
import { fitVent } from "../src/scripts/fit.js";

const v = cfg.vent;
const ids = v.sizes.map((s) => s.id);
const rider = (h, legs = 0.47, arms = 0.38) => ({ height: h, inseam: +(h * legs).toFixed(1), arm: +(h * arms).toFixed(1) });

test("178 cm, 78 cm inseam (short legs): M; with 1–2 cm more inseam L comes in", () => {
  const r = fitVent(v, { height: 178, inseam: 78 }, "race");
  assert.ok(r.ok);
  assert.equal(r.size, "M");
  assert.deepEqual(r.alternatives, ["L"], "178 cm is in M and L on the size chart");
  assert.ok(+r.stem >= 90 && +r.stem <= 110, r.stem);
  assert.ok(r.saddleHeight > 670 && r.saddleHeight < 710, String(r.saddleHeight));
  const r79 = fitVent(v, { height: 178, inseam: 79 }, "race");
  assert.deepEqual([r79.size, ...r79.alternatives], ["M", "L"]);
  const r80 = fitVent(v, { height: 178, inseam: 80 }, "race");
  assert.deepEqual([r80.size, ...r80.alternatives], ["L", "M"]);
});

test("arm length is optional and only moves the stem", () => {
  const without = fitVent(v, { height: 178, inseam: 82 }, "race");
  const longArms = fitVent(v, { height: 178, inseam: 82, arm: 72 }, "race");
  const shortArms = fitVent(v, { height: 178, inseam: 82, arm: 60 }, "race");
  assert.equal(longArms.size, without.size);
  assert.equal(shortArms.size, without.size);
  assert.ok(+longArms.stem >= +without.stem && +shortArms.stem <= +without.stem);
});

test("longer legs at the same height never give a smaller frame", () => {
  for (let h = 160; h <= 195; h += 5) {
    let last = -1;
    for (let k = 0.43; k <= 0.5; k += 0.01) {
      const r = fitVent(v, { height: h, inseam: +(h * k).toFixed(1) }, "race");
      if (!r.ok) continue;
      const i = ids.indexOf(r.size);
      assert.ok(i >= last, `${h} cm, inseam ${(h * k).toFixed(1)}: ${r.size}`);
      last = i;
    }
  }
});

test("taller riders never get a smaller frame", () => {
  let last = -1;
  for (let h = 158; h <= 196; h += 2) {
    const r = fitVent(v, rider(h), "race");
    assert.ok(r.ok, `${h}: ${r.reason}`);
    const i = ids.indexOf(r.size);
    assert.ok(i >= last, `${h} cm got ${r.size}`);
    last = i;
  }
});

test("relaxed: same size, stem not longer, more spacers", () => {
  for (let h = 160; h <= 194; h += 2) {
    const race = fitVent(v, rider(h), "race");
    const relaxed = fitVent(v, rider(h), "relaxed");
    assert.equal(relaxed.size, race.size, `${h}`);
    assert.ok(+relaxed.stem <= +race.stem, `${h}: stem ${race.stem} -> ${relaxed.stem}`);
    assert.ok(+relaxed.spacers > +race.spacers, `${h}: spacers`);
  }
});

test("the stem stays within one step of the size's standard stem", () => {
  for (let h = 160; h <= 196; h += 3) for (const legs of [0.43, 0.46, 0.49]) for (const arms of [undefined, 0.33, 0.365, 0.4]) {
    const r = fitVent(v, { height: h, inseam: +(h * legs).toFixed(1), arm: arms && +(h * arms).toFixed(1) }, "race");
    if (!r.ok) continue;
    const std = +v.sizes.find((s) => s.id === r.size).defaults.stem;
    assert.ok(Math.abs(+r.stem - std) <= 10, `${h}/${legs}/${arms}: ${r.size} stem ${r.stem}`);
  }
});

test("the size stays within the size chart on the product page", async () => {
  const fs = await import("node:fs");
  const md = fs.readFileSync(new URL("../content/products/bikes/vent.md", import.meta.url), "utf8");
  const chart = [...md.matchAll(/- \["(\w+)", (\d+), (\d+)\]/g)].map((m) => [m[1], +m[2], +m[3]]);
  assert.deepEqual(chart, Object.entries(v.fit.heightRanges).map(([k, [a, b]]) => [k, a, b]), "heightRanges = sizeChart");
  // A rider with average legs (inseamRatio) gets a size whose range holds the height.
  for (let h = 156; h <= 197; h += 1) for (const arms of [0.35, 0.38, 0.41]) {
    const r = fitVent(v, rider(h, v.fit.inseamRatio, arms), "race");
    if (!r.ok) continue;
    const [lo, hi] = v.fit.heightRanges[r.size];
    assert.ok(h >= lo && h <= hi, `${h} cm got ${r.size}`);
    for (const a of r.alternatives) { const [l2, h2] = v.fit.heightRanges[a]; assert.ok(h >= l2 && h <= h2, `${h} cm alt ${a}`); }
  }
});

test("every result is an option the configurator offers", () => {
  for (const pos of ["race", "relaxed"]) for (let h = 158; h <= 196; h += 3) {
    const r = fitVent(v, rider(h, 0.46, 0.39), pos);
    if (!r.ok) continue;
    assert.ok(ids.includes(r.size));
    assert.ok(v.stems.includes(r.stem) && v.spacers.includes(r.spacers) && v.bars.includes(r.bar) && v.cranks.includes(r.crank));
  }
});

test("implausible or out-of-range measurements are refused", () => {
  assert.equal(fitVent(v, { height: 120, inseam: 55, arm: 45 }).reason, "height");
  assert.equal(fitVent(v, { height: 178, inseam: 120, arm: 67 }).reason, "inseam");
  assert.equal(fitVent(v, { height: 178, inseam: 84, arm: 20 }).reason, "arm");
  assert.equal(fitVent(v, { height: 150, inseam: 66, arm: 57 }).reason, "standover");
});

test("shoulder width picks the nearest bar", () => {
  assert.equal(fitVent(v, { ...rider(178), shoulders: 38 }).bar, "380");
  assert.equal(fitVent(v, { ...rider(178), shoulders: 43 }).bar, "400");
  assert.equal(fitVent(v, rider(178)).bar, "400");
});
