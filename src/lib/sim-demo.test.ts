import { describe, expect, it } from "vitest";
import { formatSimDays, wholeDayDelta } from "./sim-demo";

describe("单笔模拟与记账预览的整天数", () => {
  it("按两端显示的整天数计算增减", () => {
    expect(wholeDayDelta(155.1, 150.8)).toBe(-5);
    expect(wholeDayDelta(150.8, 155.1)).toBe(5);
    expect(wholeDayDelta(15.8, 15.1)).toBe(0);
  });
  it("跨月、年档位的对照仍用天", () => {
    expect(formatSimDays(366.2)).toBe("366 天");
    expect(formatSimDays(3651.4)).toBe("3,651 天");
    expect(wholeDayDelta(365.2, 364.9)).toBe(-1);
  });
  it("被动收入完全覆盖时不计算无限天数的差值", () => {
    expect(wholeDayDelta(Infinity, 120)).toBeNull();
    expect(wholeDayDelta(120, Infinity)).toBeNull();
    expect(formatSimDays(Infinity)).toBe("∞");
  });
});
