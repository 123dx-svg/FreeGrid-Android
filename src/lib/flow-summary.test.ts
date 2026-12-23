import { describe, it, expect } from "vitest";
import { flowSlices, monthId, monthSummary, type FlowKind } from "./flow-summary";

const now = new Date(2026, 0, 3, 10);
const entry = (name: string, amount: number, kind: FlowKind = "expense", date = now) => ({ name, amount, kind, date });

describe("收支总览", () => {
  it("区分跨年同月，统计本地当天，排除未来流水", () => {
    const entries = [
      entry("早餐", .1), entry("咖啡", .2, "expense", new Date(2026,0,3,23)),
      entry("工资", .3, "income"), entry("购物", 50, "expense", new Date(2025,0,1)),
      entry("交通", 10, "expense", new Date(2026,0,4))
    ];
    const month = monthSummary(entries, monthId(now), now);
    expect(month.rows).toHaveLength(3);
    expect(month.net).toBe(0);
    expect(month.expense).toBe(.3);
    expect(monthSummary(entries, monthId(now)-12, now).net).toBe(-50);
  });
  it("同名收支互不混入，空月不构造占比", () => {
    const entries = [entry("其他", 40), entry("其他", 60), entry("其他", 200, "income")];
    expect(flowSlices(entries,"expense")[0]).toMatchObject({fraction:1, count:2, cents:10000});
    expect(flowSlices(entries,"income")[0].cents).toBe(20000);
    expect(flowSlices([], "expense")).toEqual([]);
  });
  it("汇总长尾保留小额、笔数和全部分类", () => {
    const entries = [1000,80,30,20,10,1,.01].map((v,i) => entry(String(i), v));
    const slices = flowSlices(entries, "expense");
    expect(slices).toHaveLength(5);
    expect(slices[4]).toMatchObject({ names:["4","5","6"], cents:1101, count:3 });
    expect(slices[4].start + slices[4].fraction).toBeCloseTo(1);
    expect(slices.flatMap(s => s.names)).toEqual(entries.map(e => e.name));
  });
});
