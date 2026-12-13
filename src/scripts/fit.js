// Fit calculator for the SENDA VENT configurator.
//
// Built like the size finders of the large brands (Canyon, Trek): the frame size
// comes from height and inseam, the two measurements that decide it.
//   1. Inseam is turned into the height it would usually belong to
//      (inseam / inseamRatio) and averaged with the real height. Long legs move a
//      rider up, short legs down.
//   2. That height is placed in the rider height ranges per size (fit.heightRanges,
//      the size chart on the product page). Where two ranges overlap, both sizes fit:
//      the one whose range centre is closer comes first, the other is named too.
//      A body height inside two ranges of the size chart always names both sizes,
//      as the chart on the product page does.
//   3. The frame must clear the inseam (standover); otherwise one size down.
// Arm length and shoulder width are optional and only fine-tune the cockpit:
// stem from the size's standard stem, at most one step (10 mm) longer for a long
// torso or long arms, or shorter; one step shorter for a relaxed position; bar
// width from the shoulders.
// Every number comes from the `fit` block in configurator.json. The result is a
// starting point, not a fitting.

const pick = (table, value) => table.reduce((out, [min, v]) => (value >= min ? v : out), table[0][1]);
const nearest = (list, x) => list.reduce((b, v) => (Math.abs(v - x) < Math.abs(b - x) ? v : b), list[0]);

/**
 * input: { height, inseam, arm?, shoulders? } in cm (as typed by the visitor).
 * Returns { ok, size, alternatives, stem, spacers, bar, crank, saddleHeight, limit } or { ok:false, reason }.
 */
export function fitVent(vent, input, position = "race") {
  const fit = vent.fit;
  const body = {
    height: Number(input.height) * 10,
    inseam: Number(input.inseam) * 10,
    arm: input.arm ? Number(input.arm) * 10 : 0,
    shoulders: input.shoulders ? Number(input.shoulders) * 10 : 0,
  };
  if (!(body.height >= 1450 && body.height <= 2100)) return { ok: false, reason: "height" };
  if (!(body.inseam >= 0.38 * body.height && body.inseam <= 0.55 * body.height)) return { ok: false, reason: "inseam" };
  if (body.arm && !(body.arm >= 0.28 * body.height && body.arm <= 0.46 * body.height)) return { ok: false, reason: "arm" };
  const pos = fit.positions[position];
  if (!pos) return { ok: false, reason: "position" };

  // 1. Size height: real height and the height the inseam stands for, weighted.
  const w = fit.inseamWeight;
  const sizeHeight = ((1 - w) * body.height + w * (body.inseam / fit.inseamRatio)) / 10; // cm

  // 2. Sizes whose range holds it; outside all ranges, the nearest end.
  const ranges = fit.heightRanges;
  const sizes = vent.sizes;
  let fits = sizes.map((s, i) => i).filter((i) => {
    const r = ranges[sizes[i].id];
    return r && sizeHeight >= r[0] && sizeHeight <= r[1];
  });
  if (!fits.length) fits = [sizeHeight < ranges[sizes[0].id][0] ? 0 : sizes.length - 1];
  // Sizes the body height alone falls into (the size chart) are named as well.
  const inChart = sizes.map((s, i) => i).filter((i) => {
    const r = ranges[sizes[i].id];
    return r && body.height / 10 >= r[0] && body.height / 10 <= r[1];
  });
  fits = [...new Set([...fits, ...inChart])];
  const centre = (i) => (ranges[sizes[i].id][0] + ranges[sizes[i].id][1]) / 2;
  fits.sort((a, b) => Math.abs(sizeHeight - centre(a)) - Math.abs(sizeHeight - centre(b)));

  // 3. Standover: a frame the rider cannot stand over is out; step down if needed.
  const clears = (i) => sizes[i].standover <= body.inseam - fit.standoverClearance;
  let ok = fits.filter(clears);
  if (!ok.length) {
    for (let i = Math.min(...fits) - 1; i >= 0; i--) if (clears(i)) { ok = [i]; break; }
  }
  if (!ok.length) return { ok: false, reason: "standover" };
  const size = sizes[ok[0]];

  // Cockpit. Torso: height minus inseam, against the usual share of the height.
  const torsoDev = (body.height - body.inseam) - body.height * (1 - fit.inseamRatio);
  const armDev = body.arm ? body.arm - body.height * fit.armRatio : 0;
  const reachDev = fit.torsoToReach * torsoDev + armDev; // mm the hands want to be further forward
  const stems = vent.stems.map(Number);
  const change = reachDev * fit.stemPerReach;
  const step = Math.max(-fit.maxStemChange, Math.min(fit.maxStemChange, change));
  const stem = nearest(stems, Number(size.defaults.stem) + step + pos.stemDelta);
  // Proportions that would need far more than one stem step: worth a word with us.
  const limit = Math.abs(change) > 3 * fit.maxStemChange;

  let bar = pick(fit.barByHeight, body.height);
  if (body.shoulders) bar = String(nearest(vent.bars.map(Number), body.shoulders));

  return {
    ok: true,
    size: size.id,
    alternatives: ok.slice(1).map((i) => sizes[i].id),
    stem: String(stem),
    spacers: String(pos.spacers),
    bar: String(bar),
    crank: String(pick(fit.crankByInseam, body.inseam)),
    saddleHeight: Math.round((body.inseam * fit.saddleHeightFactor) / 5) * 5,
    limit,
  };
}
