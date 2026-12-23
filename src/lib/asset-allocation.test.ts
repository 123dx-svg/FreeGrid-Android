import { describe, expect, it } from "vitest";
import { assetAllocation } from "./asset-allocation";

const asset=(id:string,type:string,amount:number)=>({id,type,amount,rate:0,name:id});

describe("资产配置",()=>{
  it("以人民币估值聚合同类资产，保留原明细和展示顺序",()=>{
    const items=[asset("沪深","ETF",140),asset("美股","ETF",60),asset("存单","定期",100)];
    const {total,slices}=assetAllocation(items,100);
    expect(total).toBe(400);
    expect(slices.map(s=>s.pct)).toEqual(["50%","25%","25%"]);
    expect(slices[0].items).toEqual(items.slice(0,2));
    expect(slices[0].start).toBe(0);
    expect(slices.at(-1)?.end).toBe(1);
  });
  it("现金透支不影响占比，空账本、仅现金、零元资产均可显示",()=>{
    expect(assetAllocation([asset("0","基金",0)],-10)).toEqual({total:0,slices:[]});
    expect(assetAllocation([],100).slices).toMatchObject([{key:"cash",pct:"100%",start:0,end:1}]);
    expect(assetAllocation([asset("1","黄金",30)],-10).total).toBe(30);
  });
  it("保留小于千分之一的分类，等分舍入后合计为百分之百",()=>{
    const {slices}=assetAllocation([asset("0","黄金",.01)],100000);
    expect(slices.map(s=>s.pct)).toEqual([">99.9%","<0.1%"]);
    expect(slices[1].start).toBeLessThan(1);
    const thirds=assetAllocation([asset("1","股票",1),asset("2","定期",1)],1);
    expect(thirds.slices.map(s=>s.pct)).toEqual(["33.4%","33.3%","33.3%"]);
  });
});
