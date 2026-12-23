import type { AssetItem } from "./models";
import { assetTypeColor } from "./categoryColors";

export type AllocationGroup = {
  key:string;
  label:string;
  amount:number;
  color:string;
  items:AssetItem[];
};

// 和净值卡的上方色带一致，透支归负债。小额类别也保留在明细入口中。
export function assetAllocation(items:AssetItem[], cash:number) {
  const groups=new Map<string,AllocationGroup>();
  for(const item of items) {
    if (!(item.amount>0)) continue;
    const key="asset:"+item.type;
    const group=groups.get(key) ?? {
      key,label:item.type,color:assetTypeColor(item.type),amount:0,items:[] as AssetItem[]
    };
    group.items.push(item);
    group.amount+=item.amount;
    groups.set(key,group);
  }
  if(cash>0) groups.set("cash",{key:"cash",label:"现金",amount:cash,color:"var(--asset-blue)",items:[]});
  const sorted=[...groups.values()].sort((a,b)=>b.amount-a.amount);
  const total=sorted.reduce((sum,g)=>sum+g.amount,0);
  // 以千分之一为单位分配舍入误差，弧长始终使用原始比例。
  const parts=sorted.map(g=>g.amount/total*1000);
  const units=parts.map(Math.floor);
  const remaining=1000-units.reduce((sum,n)=>sum+n,0);
  const rank=parts.map((n,i)=>({i,rest:n-units[i]})).sort((a,b)=>b.rest-a.rest);
  for(const {i} of rank.slice(0,remaining)) units[i]++;
  let cursor=0;
  const slices=sorted.map((group,i)=>{
    const start=cursor;
    cursor+=group.amount/total;
    const pct=units[i]===0 ? "<0.1%" : units[i]===1000 && sorted.length>1 ? ">99.9%" : units[i]/10+"%";
    return {...group,pct,start,end:i===sorted.length-1?1:cursor};
  });
  return {total,slices};
}
