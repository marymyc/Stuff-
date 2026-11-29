// DATA-ONLY check (no canvas, no images): bundle story.ts + cards.ts for Node, run camera/placement logic, assert invariants.
import { build } from "esbuild";
import { createRequire } from "node:module";
import fs from "node:fs";
const out = (n) => `/tmp/hyb_${n}.cjs`;
for (const [n, entry] of [["story", "src/scene/story.ts"], ["cards", "src/scene/cards.ts"]])
  await build({ entryPoints: [entry], bundle: true, platform: "node", format: "cjs", outfile: out(n), logLevel: "error", loader: { ".json": "json" } });
const require = createRequire(import.meta.url);
const S = require(out("story")), C = require(out("cards"));
const plan = JSON.parse(fs.readFileSync("public/plan.json", "utf8"));
const errs = [];
const assert = (c, m) => { if (!c) errs.push(m); };
// story: camera sanity on every frame
let minH = 99, minFov = 99, maxFov = 0, bad = 0;
for (let f = 0; f < S.TOTAL; f++) {
  const sh = S.SHOTS.find((s) => f >= s.a && f < s.b) ?? S.SHOTS[S.SHOTS.length - 1];
  const c = S.camAt(sh.id, f);
  const vals = [...c.pos, ...c.look, c.fov, c.roll];
  if (vals.some((v) => !Number.isFinite(v))) bad++;
  minH = Math.min(minH, c.pos[1]); minFov = Math.min(minFov, c.fov); maxFov = Math.max(maxFov, c.fov);
}
assert(bad === 0, `${bad} frames with non-finite camera values`);
assert(minH >= 0.4, `camera below 0.4 m (${minH})`);
assert(minFov >= 30 && maxFov <= 52, `fov out of 30-52 (${minFov}-${maxFov})`);
assert(S.TOTAL === plan.totalFrames, "TOTAL mismatch");
// cards: specs + placements
const ids = C.EXPORT_CARDS.map((c) => c.id);
assert(new Set(ids).size === ids.length, "duplicate card ids");
const idset = new Set(ids);
const missing = C.CARD_PLACEMENTS.filter((p) => !idset.has(p.card));
assert(missing.length === 0, `${missing.length} placements reference missing cards (e.g. ${missing[0]?.card})`);
const outside = C.CARD_PLACEMENTS.filter((p) => p.a < 0 || p.b > S.TOTAL + 1 || !(p.b > p.a));
assert(outside.length === 0, `${outside.length} placements outside the timeline`);
const badPos = C.CARD_PLACEMENTS.filter((p) => !p.pos || p.pos.some((v) => !Number.isFinite(v)));
assert(badPos.length === 0, `${badPos.length} placements with non-finite position`);
// every shot with characters must have placements covering all of its frames
for (const s of plan.shots) {
  if (!s.chars.length) continue;
  const covered = new Set();
  for (const p of C.CARD_PLACEMENTS) if (p.id.startsWith(`s${s.id}_c`)) for (let f = p.a; f < p.b; f++) covered.add(f);
  let holes = 0; for (let f = s.a; f < s.b; f++) if (!covered.has(f)) holes++;
  assert(holes === 0, `shot ${s.id}: ${holes} frames without any character card`);
}
console.log(JSON.stringify({ ok: errs.length === 0, errors: errs, frames: S.TOTAL, shots: S.SHOTS.length, cards: ids.length, placements: C.CARD_PLACEMENTS.length,
  camHeightMin: +minH.toFixed(2), fov: [minFov, +maxFov.toFixed(1)] }, null, 1));
process.exit(errs.length ? 1 : 0);
