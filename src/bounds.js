// Certificado por projeções para cortes passantes, com orientação fixa.
// Em cada eixo, a maior soma de pesos em uma linha é computada por mochila 0/1.
// A árvore combina as extensões por soma no eixo do corte e máximo no outro.
// Por indução, a soma dos produtos nas folhas é limitada pelo produto dos máximos.
// A heurística que sugere os pesos não participa da prova.
import {pieceShapes} from '../public/domain.js';
import {expandPieces} from './validation.js';
import {useful} from './cuts.js';

function largest(sizes,cap,weights){
  const dp=new Float64Array(cap+1), used=[];
  for(let i=0;i<sizes.length;i++){
    const bits=new Uint8Array(cap+1), d=sizes[i];
    for(let j=cap;j>=d;j--){
      const v=dp[j-d]+weights[i];
      if(v>dp[j]){dp[j]=v;bits[j]=1;}
    }
    used.push(bits);
  }
  const ids=[];
  for(let i=sizes.length-1;i>=0;i--)if(used[i][cap]){ids.push(i);cap-=sizes[i];}
  return ids;
}

// Maximiza c.x com A.x <= 1. Limites conservadores mesmo com parada antecipada.
function suggest(A,c) {
  const n=c.length,m=A.length,last=n+m;
  const rows=[...A,c.map(v=>-v)].map((a,i)=>{
    const r=new Float64Array(last+1);r.set(a);
    if(i<m){r[n+i]=1;r[last]=1;}
    return r;
  });
  const basis=A.map((_,i)=>n+i), obj=rows[m];
  for(let step=0;step<96;step++){
    let j=-1;
    for(let k=0;k<last;k++)if(obj[k]<-1e-8&&(j<0||obj[k]<obj[j]))j=k;
    if(j<0)break;
    let pivot=-1,ratio=Infinity;
    for(let i=0;i<m;i++)if(rows[i][j]>1e-8&&rows[i][last]/rows[i][j]<ratio){
      pivot=i;ratio=rows[i][last]/rows[i][j];
    }
    if(pivot<0)break;
    basis[pivot]=j;
    const p=rows[pivot], scale=p[j];
    for(let k=0;k<=last;k++)p[k]/=scale;
    for(const row of rows)if(row!==p && row[j]){
      const factor=row[j];
      for(let k=0;k<=last;k++)row[k]-=p[k]*factor;
    }
  }
  const result=c.map(()=>0);
  basis.forEach((v,i)=>{if(v<n)result[v]=Math.max(0,Math.min(1000000,Math.round(rows[i][last]*1000000)))||0;});
  return result;
}
function improve(sizes,cap,other,stop){
  const keys=[...new Set(sizes)],idx=sizes.map(v=>keys.indexOf(v));
  const obj=keys.map(()=>0);
  idx.forEach((j,i)=>obj[j]+=other[i]);
  const A=keys.map((w,i)=>keys.map((_,j)=>i===j?Math.min(Math.floor(cap/w),sizes.filter(n=>n===w).length):0));
  for(let step=0;step<40&&!stop();step++){
    const v=suggest(A,obj), weights=idx.map(j=>v[j]);
    const ids=largest(sizes,cap,weights);
    const max=ids.reduce((n,i)=>n+weights[i],0);
    if(max<=1000020||step===39)return {weights,max};
    const row=keys.map(()=>0);
    for(const i of ids)row[idx[i]]++;
    A.push(row);
  }
}
export function projectionBound(lines,stocks,kerf,lower,upper,stop=()=>false){
  if(lower>=upper||!stocks.length)return lower;
  const W=Math.max(...stocks.map(s=>useful(s).w))+kerf,H=Math.max(...stocks.map(s=>useful(s).h))+kerf;
  const items=expandPieces(lines).map(p=>pieceShapes(p).filter(s=>s.w+kerf<=W&&s.h+kerf<=H));
  if(items.some(a=>!a.length))return lower;
  // As peças com escolha de giro só contam na prova se impedirem outra peça grande.
  const large=items.filter(a=>a.every(p=>2*(p.w+kerf)>W&&2*(p.h+kerf)>H)).length;
  let best=Math.max(lower,large);
  if(best>=upper||items.length>100||items.some(a=>a.length!==1))return best;
  const X=items.map(([s])=>s.w+kerf),Y=items.map(([s])=>s.h+kerf);
  if(W>6000||H>6000||![W,H,...X,...Y].every(Number.isSafeInteger)||
    new Set(X).size>24||new Set(Y).size>24)return best;
  for(const first of [0,1]){
    let a={weights:X,max:W},b={weights:Y,max:H};
    for(let i=0;i<5&&!stop();i++){
      if((i+first)%2)a=improve(X,W,b.weights,stop);
      else b=improve(Y,H,a.weights,stop);
      if(!a?.max||!b?.max)return best;
      const score=X.reduce((n,_,j)=>n+a.weights[j]*b.weights[j],0);
      // O produto dos limites pode ultrapassar os inteiros exatos de Number.
      const cap=BigInt(a.max)*BigInt(b.max);
      best=Math.max(best,Number((BigInt(score)+cap-1n)/cap));
      if(best>=upper)return best;
    }
  }
  return best;
}
