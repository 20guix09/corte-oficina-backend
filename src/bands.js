// Agrupa tiras de mesmo comprimento e reutiliza as laterais antes de abrir outra chapa.
// O primeiro eixo é o da construção, nunca uma autorização para girar a peça.
import {pieceShapes} from '../public/domain.js';
import {useful,validatePlan} from './cuts.js';

const fits=(n,max,k)=>n<=max && (n===max || n+k<=max);
const sum=(ps,key,k)=>ps.reduce((v,p)=>v+p[key]+k,0)-k;
const byWidth=(a,b)=>b.w-a.w || b.h-a.h;
const byHeight=(a,b)=>b.h-a.h || b.w-a.w;
const pos=(p,x,y)=>({...p,x,y});

// Prateleiras horizontais. A última pode ser mais curta para ceder espaço a colunas.
function rows(parts,W,k,limit=Infinity,leave=0) {
  const rest=parts.slice().sort(byHeight), result=[];
  while(rest.length && result.length<limit) {
    const row=[],cap=result.length===limit-1?W-leave:W;
    let x=0;
    for(let i=0;i<rest.length;) {
      const p=rest[i];
      if((!row.length || p.h===row[0].h) && fits(x+p.w,cap,k)){
        row.push(pos(p,x,0));x+=p.w+k;rest.splice(i,1);
      } else i++;
    }
    if(!row.length)break;
    result.push({parts:row,h:row[0].h,w:x-k});
  }
  return {result,rest};
}
function placeRows(rs,x,y){
  return rs.flatMap(r=>r.parts.map(p=>pos(p,x+p.x,y+r.y)));
}
function offset(rs,k){
  let y=0;
  for(const r of rs){r.y=y;y+=r.h+k;}
  return y;
}
function stacks(parts,H,k,order) {
  const cols=[];
  for(const p of parts.slice().sort(order)){
    let c=cols.find(c=>c.w===p.w && fits(c.h+k+p.h,H,k));
    if(!c){c={parts:[],w:p.w,h:-k};cols.push(c);}
    c.parts.push(pos(p,0,c.h+k));c.h+=p.h+k;
  }
  return cols;
}
function placeCols(cols,x,y,k) {
  return cols.flatMap(c=>{
    const left=x;x+=c.w+k;
    return c.parts.map(p=>pos(p,left,y+p.y));
  });
}
function* arrange(parts,W,H,k,stop) {
  const long=parts.filter(p=>p.w>W*0.7).sort(byWidth);
  if(!long.length || sum(long,'h',k)>H)return;
  const base=[], rest=new Set(parts.filter(p=>p.w<=W*0.7));
  let y=0;
  for(const w of new Set(long.map(p=>p.w))){
    const start=y;
    for(const p of long.filter(p=>p.w===w)){base.push(pos(p,0,y));y+=p.h+k;}
    // Retângulo ao lado de todo o feixe, em vez de lacunas isoladas por tira.
    let x=w+k;
    const available=[...rest].filter(p=>p.h>p.w && p.h<=y-start-k);
    for(const c of stacks(available,y-start-k,k,byWidth)){
      if(!fits(x+c.w,W,k))continue;
      base.push(...placeCols([c],x,start,k));
      for(const p of c.parts)rest.delete(parts.find(q=>q.unitId===p.unitId));
      x+=c.w+k;
    }
  }
  if(!rest.size){yield base;return;}
  if(y>=H)return;
  const flat=[...rest].filter(p=>p.w>=2*p.h);
  const tall=[...rest].filter(p=>p.w<2*p.h);
  const full=rows(flat,W,k).result;
  for(let count=full.length;count>=0&&!stop();count--){
    for(const reserve of [0,W*0.08,W*0.16,W*0.25]){
      if(!count&&reserve)continue;
      const {result:top,rest:tail}=rows(flat,W,k,count,reserve);
      if(top.length!==count)continue;
      const floor=y+offset(top,k), depth=H-floor;
      if(depth<0)continue;
      const last=top.at(-1),lift=last?last.h+k:0;
      for(const extra of new Set([0,lift])){
        const cols=stacks(tall,depth+extra,k,byHeight);
        const high=cols.filter(c=>c.h>depth);
        const low=cols.filter(c=>c.h<=depth).sort(byHeight);
        if(cols.some(c=>c.h>depth+extra)||sum(cols,'w',k)>W)continue;
        const right=W-sum(high,'w',k);
        if(high.length && (!last || right<last.w+k))continue;
        const placed=[...base,...placeRows(top,0,y),...placeCols(low,0,floor,k),
          ...placeCols(high,right,floor-extra,k)];
        if(!tail.length){yield placed;continue;}
        // Sobras abaixo das colunas curtas podem receber as últimas travessas.
        for(const h of new Set([0,...low.map(c=>c.h+k)])){
          if(stop())return;
          const start=low.filter(c=>c.h+k>h).reduce((v,c)=>v+c.w+k,0);
          const {result:pocket,rest:miss}=rows(tail,right-k-start,k);
          if(miss.length || offset(pocket,k)-k>depth-h)continue;
          yield [...placed,...placeRows(pocket,start,floor+h)];
        }
      }
    }
  }
}

export function compactBands(units,stock,lines,machine,stop) {
  const r=useful(stock);
  const shapes=units.map(p=>({unitId:p.unitId,codigo:p.codigo,descricao:p.descricao,...pieceShapes(p)[0]}));
  if(shapes.reduce((v,p)=>v+p.w*p.h,0)>r.w*r.h)return null;
  for(const transpose of [false,true]){
    const parts=transpose?shapes.map(p=>({...p,w:p.h,h:p.w})):shapes;
    const [w,h]=transpose?[r.h,r.w]:[r.w,r.h];
    for(const layout of arrange(parts,w,h,machine.serra,stop)){
      if(stop())return null;
      const pieces=layout.map(p=>transpose?{...p,x:r.x+p.y,y:r.y+p.x,w:p.h,h:p.w}:pos(p,r.x+p.x,r.y+p.y));
      try {
        return validatePlan({machine,boards:[{id:'chapa-1',stock,pieces}]},lines,{improveCuts:false});
      } catch(err){if(!err.status)throw err;}
    }
  }
  return null;
}
