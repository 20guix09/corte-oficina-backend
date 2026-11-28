export function createUnitIndex() {
  let source, result={units:[],byId:new Map()};
  return lines => {
    if(source!==lines) {
      source=lines;
      const units=lines.flatMap(p=>Array.from({length:p.quantidade},(_,i)=>({...p,unitId:`${p.id}:${i+1}`})));
      result={units,byId:new Map(units.map(p=>[p.unitId,p]))};
    }
    return result;
  };
}
// A revisão é incrementada antes de cada mudança de posição/chapas, inclusive desfazer/refazer.
export function createReportMemo(build) {
  const cache=new WeakMap();
  return (plan,revision,project,lines,company) => {
    const old=cache.get(plan);
    if(old && old.revision===revision && old.project===project && old.lines===lines && old.company===company)return old.report;
    const report=build(plan,project,lines,company);
    cache.set(plan,{revision,project,lines,company,report});return report;
  };
}
