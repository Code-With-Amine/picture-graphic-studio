/**
 * Benchmark + regression suite for the Studio engine on eight representative kinds of picture.
 *
 *   npx vitest run tests/vector/bench.test.ts
 *
 * Prints a metrics table and writes inputs, SVGs and renders to tests/output/ for visual inspection.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FIXTURES, OUT_DIR, ensureOut, leakMap, runFixture, writePng, type Run } from "./harness";

const only = process.env.FIXTURE ? process.env.FIXTURE.split(",") : null;
const list = FIXTURES.filter((f) => !only || only.includes(f.id));

/** TAG=-classic keeps a second run's files next to the first (see OVERRIDE below). */
const tag = process.env.TAG ?? "";
const rows: Record<string, string | number>[] = [];

describe("studio engine on representative pictures", () => {
  for (const f of list) {
    it(f.label, async () => {
      ensureOut();
      // Quick experiments: OVERRIDE='{"gapFilling":80}' npx vitest run tests/vector/bench.test.ts
      const over = process.env.OVERRIDE ? JSON.parse(process.env.OVERRIDE) : undefined;
      const run: Run = await runFixture(f, over);
      const r = run.result;
      writePng(`in-${f.id}${tag}.png`, run.input);
      writePng(`truth-${f.id}${tag}.png`, run.truth);
      writePng(`out-${f.id}${tag}.png`, run.render);
      writePng(`leak-${f.id}${tag}.png`, leakMap(run.truth, run.render));
      writeFileSync(join(OUT_DIR, `out-${f.id}${tag}.svg`), run.svg);
      const an = run.analysis;
      writeFileSync(join(OUT_DIR, `analysis-${f.id}${tag}.json`), JSON.stringify(an, null, 2));
      rows.push({
        fixture: f.id,
        preset: an.suggestedPreset,
        "an: dom/flat/edge/noise/grad/light/line": `${an.dominantColors}/${an.flatness.toFixed(2)}/${an.edgeDensity.toFixed(3)}/${an.noise.toFixed(1)}/${an.gradients.toFixed(2)}/${an.lightingVariation.toFixed(3)}/${an.lineArt ? 1 : 0}`,
        colors: r.stats.colors,
        shapes: r.stats.shapes,
        nodes: r.stats.nodes,
        "svg KB": +(r.stats.bytes / 1024).toFixed(1),
        "ΔE mean": +run.cmp.meanDE.toFixed(2),
        "ΔE p95": +run.cmp.p95DE.toFixed(2),
        "mismatch %": +(run.cmp.mismatch * 100).toFixed(2),
        "alpha %": +(run.cmp.alphaMismatch * 100).toFixed(2),
        "leak %": +(run.leak * 100).toFixed(3),
        "ink IoU": +run.ink.toFixed(3),
        ms: Math.round(r.ms),
      });
      expect(r.stats.shapes).toBeGreaterThan(0);
    });
  }
  it("writes the report", () => {
    if (!rows.length) return;
    const cols = Object.keys(rows[0]);
    const md = [`| ${cols.join(" | ")} |`, `| ${cols.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${cols.map((c) => r[c]).join(" | ")} |`)].join("\n");
    writeFileSync(join(OUT_DIR, `report${tag}.md`), md + "\n");
  });
});
