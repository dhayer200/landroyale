import { describe, expect, it } from "vitest";
import { PRESET_MIN_COUNT, PRESET_MIN_TOTAL } from "./queuePopularity";

describe("queue preset thresholds", () => {
  it("requires minimum total matches before showing presets", () => {
    expect(PRESET_MIN_TOTAL).toBeGreaterThan(0);
  });

  it("requires minimum per-combo count", () => {
    expect(PRESET_MIN_COUNT).toBeGreaterThan(0);
    expect(PRESET_MIN_COUNT).toBeLessThan(PRESET_MIN_TOTAL);
  });
});

describe("preset filtering logic", () => {
  function filterPresets(rows: { mode: string; timer_mode: string; match_count: number }[]) {
    const total = rows.reduce((s, r) => s + r.match_count, 0);
    if (total < PRESET_MIN_TOTAL) return { ready: false, presets: [] as typeof rows };
    const presets = rows
      .filter(r => r.match_count >= PRESET_MIN_COUNT)
      .slice(0, 3);
    return { ready: presets.length > 0, presets };
  }

  it("hides presets until enough data", () => {
    const r = filterPresets([{ mode: "ffa4", timer_mode: "rapid", match_count: 10 }]);
    expect(r.ready).toBe(false);
  });

  it("shows top combos once threshold met", () => {
    const r = filterPresets([
      { mode: "ffa4", timer_mode: "rapid", match_count: 20 },
      { mode: "1v1", timer_mode: "blitz", match_count: 8 },
      { mode: "2v2", timer_mode: "rapid", match_count: 3 },
    ]);
    expect(r.ready).toBe(true);
    expect(r.presets).toHaveLength(2);
    expect(r.presets[0].mode).toBe("ffa4");
  });
});
