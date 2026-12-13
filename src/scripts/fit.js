// Fit calculator for the SENDA Vent configurator.
//
// The frame size comes from the rider height ranges (fit.heightRanges, the same as
// the size chart on the product page), checked against standover. Where two ranges
// overlap, and for stem and spacers, the body model below decides: from height,
// inseam, arm length and a riding position it places the rider on the bike and finds
// the stem and spacer stack whose hoods land closest to where the hands want to be.
// The model alone is too sensitive to its assumed angles to choose a frame size.
//
// Model (all in mm, origin at the bottom bracket, x forward, y up):
//   saddle   = saddle height along the seat tube (inseam × factor)
//   hip      = saddle + offset
//   shoulder = hip + torso length at the position's torso angle
//   hands    = shoulder + arm length, rotated by the shoulder angle
//   hoods    = frame stack/reach + headset + spacers along the steerer + stem + bar offset
// Every number comes from the `fit` block in configurator.json, so it can be tuned
// without touching code. The result is a starting point, not a fitting.

const rad = (d) => (d * Math.PI) / 180;
const pick = (table, value) => table.reduce((out, [min, v]) => (value >= min ? v : out), table[0][1]);

/** Where the rider's hoods want to be, and the saddle, for one frame size. */
export function riderTarget(fit, body, position, seatAngle) {
  const p = fit.positions[position];
  const saddleHeight = body.inseam * fit.saddleHeightFactor;
  const saddle = [-saddleHeight * Math.cos(rad(seatAngle)), saddleHeight * Math.sin(rad(seatAngle))];
  const hip = [saddle[0] + fit.hipFromSaddle[0], saddle[1] + fit.hipFromSaddle[1]];
  const torso = body.height * fit.shoulderHeightFactor - (body.inseam + body.height * fit.hipAboveCrotchFactor);
  const shoulder = [hip[0] + torso * Math.cos(rad(p.torsoAngle)), hip[1] + torso * Math.sin(rad(p.torsoAngle))];
  const arm = body.arm * (p.armReachFactor ?? fit.armReachFactor);
  const armDir = rad(p.torsoAngle - p.shoulderAngle);
  const hands = [shoulder[0] + arm * Math.cos(armDir), shoulder[1] + arm * Math.sin(armDir)];
  return { saddleHeight, saddle, hands };
}

/** Hood position for a size, stem and spacer stack. */
export function hoodPosition(fit, size, stem, spacers) {
  const ha = rad(size.headAngle);
  const up = fit.headsetStack + spacers; // along the steerer, above the head tube
  const clamp = [size.reach - up * Math.cos(ha), size.stack + up * Math.sin(ha)];
  const stemDir = rad(90 - size.headAngle + fit.stemAngle);
  const bar = [clamp[0] + stem * Math.cos(stemDir), clamp[1] + stem * Math.sin(stemDir)];
  return [bar[0] + fit.hoodsFromBar[0], bar[1] + fit.hoodsFromBar[1]];
}

/**
 * body: { height, inseam, arm, shoulders? } in cm (as typed by the visitor).
 * Returns { ok, size, stem, spacers, bar, crank, saddleHeight, miss, alternatives } or { ok:false, reason }.
 */
export function fitVent(vent, input, position = "race") {
  const fit = vent.fit;
  const body = {
    height: Number(input.height) * 10,
    inseam: Number(input.inseam) * 10,
    arm: Number(input.arm) * 10,
    shoulders: input.shoulders ? Number(input.shoulders) * 10 : 0,
  };
  if (!(body.height >= 1450 && body.height <= 2100)) return { ok: false, reason: "height" };
  if (!(body.inseam >= 0.38 * body.height && body.inseam <= 0.55 * body.height)) return { ok: false, reason: "inseam" };
  if (!(body.arm >= 0.28 * body.height && body.arm <= 0.46 * body.height)) return { ok: false, reason: "arm" };
  if (!fit.positions[position]) return { ok: false, reason: "position" };

  const stems = vent.stems.map(Number);
  const spacers = vent.spacers.map(Number);

  // Sizes whose height range holds the rider; outside all ranges, the nearest end.
  const ranges = fit.heightRanges;
  const cm = body.height / 10;
  let candidates = vent.sizes.map((s, i) => i).filter((i) => {
    const r = ranges[vent.sizes[i].id];
    return r && cm >= r[0] && cm <= r[1];
  });
  if (!candidates.length) {
    const first = ranges[vent.sizes[0].id][0];
    candidates = [cm < first ? 0 : vent.sizes.length - 1];
  }
  // A frame you cannot stand over is out: then the largest smaller size that clears.
  const clears = (i) => vent.sizes[i].standover <= body.inseam - fit.standoverClearance;
  candidates = candidates.filter(clears);
  if (!candidates.length) {
    for (let i = vent.sizes.length - 1; i >= 0; i--) {
      const r = ranges[vent.sizes[i].id];
      if (clears(i) && r && r[0] <= cm) { candidates = [i]; break; }
    }
  }
  if (!candidates.length) return { ok: false, reason: "standover" };

  const solve = (pos, indexes) => indexes.map((i) => {
    const size = vent.sizes[i];
    const t = riderTarget(fit, body, pos, size.seatAngle);
    let best = null;
    for (const stem of stems) {
      for (const sp of spacers) {
        const h = hoodPosition(fit, size, stem, sp);
        const miss = Math.hypot(h[0] - t.hands[0], h[1] - t.hands[1]);
        // Small preference for a mid-length stem and a moderate spacer stack.
        const score = miss + fit.stemWeight * Math.abs(stem - fit.preferredStem) + fit.spacerWeight * sp;
        if (!best || score < best.score) best = { index: i, size: size.id, stem, spacers: sp, miss, score, saddleHeight: t.saddleHeight };
      }
    }
    return best;
  }).sort((a, b) => a.score - b.score);

  // The size follows the race position; a relaxed position changes stem and spacers only.
  const race = solve("race", candidates);
  const top = position === "race" ? race[0] : solve(position, [race[0].index])[0];

  const barTable = fit.barByHeight;
  let bar = pick(barTable, body.height);
  if (body.shoulders) {
    bar = vent.bars.reduce((b, x) => (Math.abs(Number(x) - body.shoulders) < Math.abs(Number(b) - body.shoulders) ? x : b), vent.bars[0]);
  }
  return {
    ok: true,
    size: top.size,
    stem: String(top.stem),
    spacers: String(top.spacers),
    bar: String(bar),
    crank: String(pick(fit.crankByInseam, body.inseam)),
    saddleHeight: Math.round(top.saddleHeight / 5) * 5,
    miss: Math.round(top.miss),
    // The other size where two ranges overlap and the model finds it nearly as good ("between M and L").
    alternatives: race.slice(1).filter((r) => r.score - race[0].score < 10).map((r) => r.size),
  };
}
