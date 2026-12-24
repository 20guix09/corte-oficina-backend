import { compactBands } from "./bands.js";
import { projectionBound } from "./bounds.js";
import { cents, knownPrices, purchaseCost, comparePlans } from "./optimization-objective.js";
import { pieceShapes } from "../public/domain.js";
import { ensure } from "./errors.js";
import { expandPieces, groupKey } from "./validation.js";
import { useful, validatePlan } from "./cuts.js";
export {
  useful,
  validatePlan,
  cuttingTree,
  flattenTree,
  leftovers,
  verifyCutTree,
} from "./cuts.js";
const EPS = 1e-6,
  equal = (a, b) => Math.abs(a - b) < EPS,
  area = (p) => p.w * p.h;
const nextPhase = (last, phase, axis) => phase + (last === axis ? 0 : 1);
function rng(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function splitSlot(slot, w, h, axis, machine) {
  const other = axis === "x" ? "y" : "x",
    dim = axis === "x" ? "w" : "h",
    otherDim = axis === "x" ? "h" : "w",
    size = axis === "x" ? w : h,
    otherSize = axis === "x" ? h : w,
    k = machine.serra,
    delta = slot[dim] - size,
    otherDelta = slot[otherDim] - otherSize;
  if (
    delta < -EPS ||
    otherDelta < -EPS ||
    (delta > EPS && delta < k - EPS) ||
    (otherDelta > EPS && otherDelta < k - EPS)
  )
    return null;
  let phase = slot.phase,
    last = slot.last;
  const free = [];
  if (delta > EPS) {
    if (slot[otherDim] > machine.corteMaximo + EPS) return null;
    phase = nextPhase(last, phase, axis);
    last = axis;
    free.push({
      ...slot,
      [axis]: slot[axis] + size + k,
      [dim]: Math.max(0, delta - k),
      last,
      phase,
    });
  }
  if (otherDelta > EPS) {
    if (size > machine.corteMaximo + EPS) return null;
    phase = nextPhase(last, phase, other);
    last = other;
    free.push({
      ...slot,
      [other]: slot[other] + otherSize + k,
      [dim]: size,
      [otherDim]: Math.max(0, otherDelta - k),
      last,
      phase,
    });
  }
  if (phase > machine.fases) return null;
  return free.filter((r) => r.w > EPS && r.h > EPS);
}
const compareRank = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (Math.abs(d) > EPS) return d;
  }
  return 0;
};
function candidatesFor(board, slot, index, p, machine, trial, newStock = null, stripAxis = null) {
  const shapes = pieceShapes(p), result = [];
  for (const shape of shapes)
    for (const axis of ["x", "y"]) {
      const free = splitSlot(slot, shape.w, shape.h, axis, machine);
      if (!free) continue;
      const dx = slot.w - shape.w,
        dy = slot.h - shape.h,
        largest = Math.max(0, ...free.map(area)),
        usable = free.filter(
          (r) =>
            Math.min(r.w, r.h) >= machine.minimoRetalhoLargura &&
            Math.max(r.w, r.h) >= machine.minimoRetalhoComprimento,
        ),
        largeUseful = Math.max(0, ...usable.map(area));
      const modes = [
        [-largeUseful, -largest, free.length],
        [Math.min(dx, dy), Math.max(dx, dy), -largest],
        [slot.w * slot.h - shape.w * shape.h, -largest],
        [axis === (trial % 2 ? "y" : "x") ? 0 : 1, -largest],
        [Math.max(dx, dy), Math.min(dx, dy), -largest],
        [-largest, -largeUseful, free.length],
      ];
      let rank =
        trial === 0
          ? [
              newStock ? (newStock.source === "scrap" ? 1 : 2) : 0,
              slot.w * slot.h - shape.w * shape.h,
            ]
          : [
              newStock ? (newStock.source === "scrap" ? 1 : 2) : 0,
              ...modes[Math.floor(trial / 8) % modes.length],
            ];
      if (stripAxis) {
        const stock = newStock || board.stock, region = useful(stock),
          spanDim = stripAxis === "y" ? "w" : "h",
          depthDim = stripAxis === "y" ? "h" : "w",
          fullSpan = equal(slot[spanDim], region[spanDim]),
          preferred = fullSpan ? stripAxis : stripAxis === "y" ? "x" : "y";
        // Abre uma faixa passante e completa a faixa existente antes de ocupar o resto inteiro.
        rank = [newStock ? (newStock.source === "scrap" ? 1 : 2) : 0,
          slot[depthDim], axis === preferred ? 0 : 1, -largeUseful, -largest];
      }
      // Alterna preço por chapa, preço por área útil e a escolha geométrica original.
      if (newStock?.source === "material" && knownPrices([newStock])) {
        const priceMode = Math.floor(trial / 8) % 3;
        const value = priceMode === 0 ? cents(newStock.custo) : priceMode === 1 ? cents(newStock.custo) / area(useful(newStock)) : 0;
        rank.splice(1, 0, value);
      } else rank.splice(1, 0, newStock?.source==="material" && trial%3===0 ? Number.MAX_SAFE_INTEGER : 0);
      result.push({ board, slot, index, newStock, shape, free, rank, axis });
    }
  return result;
}
function constructPlacement(slot, shape, axis, machine, p, free) {
  const region = { x: slot.x, y: slot.y, w: slot.w, h: slot.h },
    dim = axis === "x" ? "w" : "h",
    other = axis === "x" ? "y" : "x",
    otherDim = axis === "x" ? "h" : "w",
    size = axis === "x" ? shape.w : shape.h,
    otherSize = axis === "x" ? shape.h : shape.w,
    k = machine.serra;
  const exact = {
    tipo: "peca",
    unitId: p.unitId,
    x: slot.x,
    y: slot.y,
    w: shape.w,
    h: shape.h,
  };
  let inner = exact,
    phase = slot.phase,
    last = slot.last;
  const delta = region[dim] - size,
    otherDelta = region[otherDim] - otherSize;
  if (delta > EPS) {
    phase = nextPhase(last, phase, axis);
    last = axis;
  }
  if (otherDelta > EPS) {
    const first = { ...region, [dim]: size };
    inner = {
      tipo: "corte",
      ...first,
      eixo: other,
      posicao: region[other] + otherSize,
      fase: nextPhase(last, phase, other),
      filhos: [
        exact,
        {
          tipo: "retalho",
          ...first,
          [other]: region[other] + otherSize + k,
          [otherDim]: Math.max(0, otherDelta - k),
        },
      ],
    };
  }
  const tree =
    delta > EPS
      ? {
          tipo: "corte",
          ...region,
          eixo: axis,
          posicao: region[axis] + size,
          fase: phase,
          filhos: [
            inner,
            {
              tipo: "retalho",
              ...region,
              [axis]: region[axis] + size + k,
              [dim]: Math.max(0, delta - k),
            },
          ],
        }
      : inner;
  Object.keys(slot.leaf).forEach((key) => delete slot.leaf[key]);
  Object.assign(slot.leaf, tree);
  const leaves = [];
  const walk = (n) => {
    if (n.tipo === "retalho") leaves.push(n);
    for (const c of n.filhos || []) walk(c);
  };
  walk(slot.leaf);
  for (const r of free)
    r.leaf = leaves.find((n) =>
      ["x", "y", "w", "h"].every((key) => equal(r[key], n[key])),
    );
}
function orderedUnits(units, trial) {
  const random = rng(trial + 11),
    mode = trial % 8;
  return units
    .map((p, i) => {
      const w = p.largura,
        h = p.comprimento,
        v = [
          w * h,
          Math.max(w, h),
          w,
          h,
          w + h,
          Math.min(w, h),
          w * h,
          Math.max(w, h),
        ][mode];
      return { p, i, score: v * (mode >= 6 ? 0.55 + random() : 1) };
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((v) => v.p);
}
function pack(units, stocks, machine, trial, maxNew = Infinity, stripAxis = null, limits = {}) {
  const boards = [],
    usedScraps = new Set();
  let newCount = 0, spent = 0;
  for (const p of orderedUnits(units, trial)) {
    if (limits.stop?.()) throw new Error("Busca interrompida.");
    const choices = [];
    for (const b of boards)
      b.free.forEach((slot, i) =>
        choices.push(...candidatesFor(b, slot, i, p, machine, trial, null, stripAxis)),
      );
    for (const stock of stocks) {
      if (
        (stock.source === "scrap" && usedScraps.has(stock.id)) ||
        (stock.source === "material" && (newCount >= maxNew || spent + cents(stock.custo) > (limits.maxCost ?? Infinity)))
      )
        continue;
      choices.push(
        ...candidatesFor(
          null,
          { ...useful(stock), last: null, phase: 0 },
          0,
          p,
          machine,
          trial,
          stock,
          stripAxis,
        ),
      );
    }
    if(limits.firstAxis) {
      for(let i=choices.length-1;i>=0;i--) if(choices[i].newStock) {
        const c=choices[i],r=useful(c.newStock),dim=c.axis==='x'?'w':'h',other=c.axis==='x'?'y':'x';
        const actual=Math.abs(r[dim]-c.shape[dim])>EPS?c.axis:Math.abs(r[dim==='w'?'h':'w']-c.shape[dim==='w'?'h':'w'])>EPS?other:null;
        if(actual && actual!==limits.firstAxis)choices.splice(i,1);
      }
    }
    choices.sort((a, b) => compareRank(a.rank, b.rank));
    const best = choices[0];
    if (!best)
      throw new Error(
        `Peça ${p.codigo} (${p.largura} × ${p.comprimento} mm) não coube em ${p.acabamento} ${p.espessura} mm com o giro, refilos e fases configurados.`,
      );
    let board = best.board;
    if (!board) {
      const tree = { tipo: "retalho", ...useful(best.newStock) };
      best.slot.leaf = tree;
      board = {
        id: `chapa-${boards.length + 1}`,
        stock: best.newStock,
        pieces: [],
        tree,
        free: [best.slot],
      };
      boards.push(board);
      if (best.newStock.source === "scrap") usedScraps.add(best.newStock.id);
      else { newCount++; spent += cents(board.stock.custo); }
    }
    constructPlacement(best.slot, best.shape, best.axis, machine, p, best.free);
    board.free.splice(best.index, 1, ...best.free);
    board.pieces.push({
      unitId: p.unitId,
      codigo: p.codigo,
      descricao: p.descricao,
      x: best.slot.x,
      y: best.slot.y,
      ...best.shape,
    });
  }
  return { boards: boards.map(({ free, ...b }) => b), machine };
}
const better = (a,b,costKnown=true,stocks=[]) => comparePlans(a,b,costKnown,stocks)<0;
function availableSlots(tree, last = null, phase = 0, result = []) {
  if (tree.tipo === "retalho" && tree.w > EPS && tree.h > EPS)
    result.push({
      x: tree.x,
      y: tree.y,
      w: tree.w,
      h: tree.h,
      last,
      phase,
      leaf: tree,
    });
  for (const child of tree.filhos || [])
    availableSlots(child, tree.eixo || last, tree.fase ?? phase, result);
  return result;
}
// Recoloca todas as peças de uma chapa nas sobras de outras do MESMO grupo.
function consolidate(plan, lines, machine, deadline, costKnown, stop = () => false, stocks = []) {
  const units = new Map(expandPieces(lines).map((p) => [p.unitId, p]));
  let best = plan,
    removed = 0,
    changed = true;
  while (changed && Date.now() < deadline && !stop()) {
    changed = false;
    const sources = [...best.boards].sort(
      (a, b) =>
        (a.stock.source === "material" ? 0 : 1) -
          (b.stock.source === "material" ? 0 : 1) ||
        a.pieces.reduce((n, p) => n + area(p), 0) -
          b.pieces.reduce((n, p) => n + area(p), 0),
    );
    for (const source of sources) {
      if (best.boards.length === 1 || Date.now() >= deadline || stop()) break;
      for (let trial = 0; trial < 8 && Date.now() < deadline; trial++) {
        const targets = best.boards
          .filter((b) => b.id !== source.id)
          .map((b) => {
            const tree = structuredClone(b.tree);
            return {
              ...b,
              tree,
              pieces: b.pieces.map((p) => ({ ...p })),
              free: availableSlots(tree),
            };
          });
        let success = true;
        for (const p of orderedUnits(
          source.pieces.map((p) => units.get(p.unitId)),
          trial,
        )) {
          const choices = [];
          for (const b of targets)
            b.free.forEach((slot, i) =>
              choices.push(...candidatesFor(b, slot, i, p, machine, trial)),
            );
          choices.sort((a, b) => compareRank(a.rank, b.rank));
          const c = choices[0];
          if (!c) {
            success = false;
            break;
          }
          constructPlacement(c.slot, c.shape, c.axis, machine, p, c.free);
          c.board.free.splice(c.index, 1, ...c.free);
          c.board.pieces.push({
            unitId: p.unitId,
            codigo: p.codigo,
            descricao: p.descricao,
            x: c.slot.x,
            y: c.slot.y,
            ...c.shape,
          });
        }
        if (!success) continue;
        try {
          const checked = validatePlan(
            { boards: targets.map(({ free, ...b }) => b), machine },
            lines,
          );
          if (better(checked, best, costKnown, stocks)) {
            best = checked;
            removed++;
            changed = true;
            break;
          }
        } catch {}
      }
      if (changed) break;
    }
  }
  return { plan: best, removed };
}
export function analyzeMaterials(plan, lines, materials, scraps = [], strengthen=false) {
  const end=Date.now()+500;
  const groups = new Map();
  for (const p of lines) {
    const key = groupKey(p);
    if (!groups.has(key)) groups.set(key, { sample: p, lines: [] });
    groups.get(key).lines.push(p);
  }
  const list = [...groups].map(([key, g]) => {
    const stocks = materials.filter((m) => groupKey(m) === key),
      boards = plan.boards.filter((b) => groupKey(b.stock) === key),
      available = [
        ...new Map(
          [
            ...scraps.filter(
              (s) => groupKey(s) === key && s.status === "disponivel",
            ),
            ...boards
              .filter((b) => b.stock.source === "scrap")
              .map((b) => b.stock),
          ].map((s) => [s.id, s]),
        ).values(),
      ],
      totalArea = g.lines.reduce(
        (n, p) => n + p.largura * p.comprimento * p.quantidade,
        0,
      ),
      capacity = Math.max(0, ...stocks.map((s) => area(useful(s)))),
      scrapArea = available.reduce((n, s) => n + area(useful(s)), 0),
      areaLower =
        capacity > 0
          ? Math.max(0, Math.ceil((totalArea - scrapArea - EPS) / capacity))
          : 0,
      newSheets = boards.filter((b) => b.stock.source === "material").length,
      remnants = boards.flatMap((b) => b.retalhos || []),
      usefulRemnants = remnants.filter(
        (r) =>
          Math.min(r.w, r.h) >= plan.machine.minimoRetalhoLargura &&
          Math.max(r.w, r.h) >= plan.machine.minimoRetalhoComprimento,
      );
    const lower=strengthen && !available.length
      ? projectionBound(g.lines,stocks,plan.machine.serra,areaLower,newSheets,()=>Date.now()>=end)
      : areaLower;
    ensure(lower<=newSheets,"Confira o estoque e as medidas. O plano diverge do mínimo calculado.");
    const priced = stocks.length>0 && knownPrices(stocks);
    const cost = boards.filter(b=>b.stock.source==="material").reduce((n,b)=>n+cents(b.stock.custo),0);
    const validStocks = stocks.filter(s=>area(useful(s))>0);
    // Relaxação por área: permite encaixe perfeito e uso integral das sobras, portanto é otimista.
    const costBound = !priced ? null : validStocks.length ? Math.max(
      lower*Math.min(...validStocks.map(s=>cents(s.custo))),
      Math.ceil(Math.max(0,totalArea-scrapArea)*Math.min(...validStocks.map(s=>cents(s.custo)/area(useful(s))))-EPS)
    ) : 0;
    return {
      precosCompletos: priced,
      custoChapas: cost/100,
      limiteInferiorCusto: costBound===null?null:costBound/100,
      menorCustoComprovado: priced && cost===costBound,
      chave: key,
      material: g.sample.material,
      acabamento: g.sample.acabamento,
      fornecedor: g.sample.fornecedor || "",
      linha: g.sample.linha || "",
      classificacao:g.sample.classificacao || "",
      espessura: g.sample.espessura,
      unidades: g.lines.reduce((n, p) => n + p.quantidade, 0),
      chapasNovas: newSheets,
      sobrasUsadas: boards.length - newSheets,
      chapas: boards.map((b) => b.id),
      areaPecas: totalArea,
      areaUtilPorChapa: capacity,
      limitePorArea:areaLower,
      limiteInferiorChapasNovas: lower,
      minimoChapasComprovado: newSheets === lower,
      maiorSobra: Math.max(0, ...usefulRemnants.map(area)),
      sobrasReaproveitaveis: usefulRemnants.length,
    };
  });
  const lower = list.reduce((n, g) => n + g.limiteInferiorChapasNovas, 0),
    newSheets = plan.boards.filter((b) => b.stock.source === "material").length;
  const priced=list.every(g=>g.precosCompletos),cost=list.reduce((n,g)=>n+cents(g.custoChapas),0);
  const bound=priced?list.reduce((n,g)=>n+cents(g.limiteInferiorCusto),0):null;
  return {
    precosCompletos: priced,
    custoChapas:cost/100,
    limiteInferiorCusto:bound===null?null:bound/100,
    menorCustoComprovado:priced && cost===bound,
    economiaAdicionalMaxima:bound===null?null:Math.max(0,cost-bound)/100,
    grupos: list,
    limiteInferiorChapasNovas: lower,
    minimoChapasComprovado: list.every((g) => g.minimoChapasComprovado),
    chapasNovas: newSheets,
    criterios:
      "Material, acabamento, fornecedor, linha, espessura, área útil e estoque de sobras considerados. O limite de área não prova a melhor distribuição nem a menor perda.",
  };
}
// Desmonta grupos inteiros de chapas e reconstrói suas faixas. As demais permanecem intactas.
function rebuildBoards(plan, lines, pool, machine, trial, costKnown, stop) {
  if (plan.boards.length < 2) return null;
  const ordered = [...plan.boards].sort((a,b)=>a.pieces.reduce((n,p)=>n+area(p),0)-b.pieces.reduce((n,p)=>n+area(p),0));
  const first = ordered[trial % Math.min(3,ordered.length)];
  const count = Math.min(plan.boards.length, 2 + Math.floor(trial / 8) % 3);
  const picked = [first, ...ordered.filter(b=>b!==first).sort((a,b)=> {
    const score = board => board.stock.source === "material" ? cents(board.stock.custo) : 0;
    return trial%2 ? score(b)-score(a) : b.pieces.length-a.pieces.length;
  }).slice(0,count-1)];
  const ids = new Set(picked.map(b=>b.id));
  const unchanged = plan.boards.filter(b=>!ids.has(b.id));
  const unavailable = new Set(unchanged.filter(b=>b.stock.source==="scrap").map(b=>b.stock.id));
  const wanted = new Set(picked.flatMap(b=>b.pieces.map(p=>p.unitId)));
  const units = expandPieces(lines).filter(p=>wanted.has(p.unitId));
  const newCount = picked.filter(b=>b.stock.source==="material").length;
  const maxCost = picked.filter(b=>b.stock.source==="material").reduce((n,b)=>n+cents(b.stock.custo),0);
  const rebuilt = pack(units,pool.filter(s=>s.source!=="scrap"||!unavailable.has(s.id)),machine,trial+16,
    costKnown?Infinity:newCount,trial%3===0?null:trial%3===1?"x":"y",{maxCost:costKnown?maxCost:Infinity,stop});
  return validatePlan({machine,boards:[...unchanged,...rebuilt.boards].map((b,i)=>({...b,id:`chapa-${i+1}`}))},lines,{improveCuts:false});
}

export function optimize({lines, materials, scraps, machine, attempts=80, baselinePlan=null,baselinePlans=[],
  timeLimitMs=10000, shouldStop=()=>false, onProgress=()=>{}, mode="equilibrado"}) {
  const started=Date.now(), deadline=started+Math.max(100,Math.min(30000,timeLimitMs));
  const stocks=[...scraps.filter(s=>s.status==="disponivel").map(s=>({...s,source:"scrap"})),
    ...materials.map(s=>({...s,source:"material"}))];
  const groups=new Map();
  for(const line of lines) {const k=groupKey(line);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(line);}
  const entries=[...groups].map(([key,groupLines])=>({key,lines:groupLines,units:expandPieces(groupLines),pool:stocks.filter(s=>groupKey(s)===key),best:null}));
  let tried=0,strips=0,rebuilt=0,removed=0,improvements=0,baseAccepted=false;
  const stop=()=>Date.now()>=deadline||shouldStop();
  const validBaselines=[];
  for(const source of baselinePlans.length?baselinePlans:baselinePlan?[baselinePlan]:[]) try {
    validBaselines.push(validatePlan({...source,machine},lines,{improveCuts:false}));baseAccepted=true;
  } catch {}
  // Garante uma solução completa de todos os materiais antes da busca demorada.
  for(const g of entries) {
    ensure(g.pool.length,`Não há chapa ou sobra cadastrada para ${g.lines[0].acabamento} ${g.lines[0].espessura} mm.`);
    g.costKnown=knownPrices(g.pool);
    for(const base of validBaselines) try {
      const candidate=validatePlan({machine,boards:base.boards.filter(b=>groupKey(b.stock)===g.key)},g.lines,{improveCuts:false});
      if(better(candidate,g.best,g.costKnown,g.pool))g.best=candidate;
    } catch {}
    let error="Não foi encontrado plano de corte válido.";
    for(let trial=0;trial<Math.max(8,attempts) && !g.best;trial++) {
      // Cancelar antes do primeiro plano completo não produz um plano parcial.
      ensure(!shouldStop(),"Busca interrompida antes de encontrar um plano completo.",409);
      ensure(Date.now()<deadline,"Tempo esgotado antes de encontrar um plano completo. Tente a busca aprofundada.",408);
      try {g.best=validatePlan(pack(g.units,g.pool,machine,trial,Infinity,null,{stop}),g.lines,{improveCuts:false});}
      catch(e){error=e.message;} tried++;
    }
    ensure(g.best,error);
  }
  const assemble=()=>validatePlan({machine,boards:entries.flatMap(g=>g.best.boards).map((b,i)=>({...b,id:`chapa-${i+1}`}))},lines,{improveCuts:false});
  let best=assemble(),initial=structuredClone(best.metrics);
  const progress=stage=>onProgress({stage,precosCompletos:entries.every(g=>g.costKnown),tentativas:tried,reorganizacoes:rebuilt,melhorias:improvements,tempoMs:Date.now()-started,metrics:best.metrics},best);
  progress("Buscando alternativas");
  const accept=(g,candidate)=> {
    if(!candidate || !better(candidate,g.best,g.costKnown,g.pool))return false;
    g.best=candidate;best=assemble();improvements++;progress("Melhor plano atualizado");return true;
  };
  // Tenta eliminar a última chapa reconstruindo o grupo inteiro.
  // Limita o trabalho extra para ainda explorar as ordenações convencionais.
  const compactUntil=Math.min(deadline,Date.now()+Math.min(650,timeLimitMs/4));
  const compactStop=()=>stop()||Date.now()>=compactUntil;
  for(const g of entries){
    if(compactStop())break;
    if(g.best.boards.length<2 || !g.best.metrics.chapasNovas)continue;
    for(const stock of g.pool){
      if(compactStop())break;
      if(g.costKnown && stock.source==="material" && cents(stock.custo)>purchaseCost(g.best))continue;
      const candidate=compactBands(g.units,stock,g.lines,machine,compactStop);
      if(candidate){tried++;rebuilt++;const before=g.best.metrics.chapasNovas;
        if(accept(g,candidate))removed+=Math.max(0,before-g.best.metrics.chapasNovas);}
    }
  }
  // Percorre os materiais em rodadas: nenhum grupo consome sozinho todo o prazo.
  for(let trial=0;trial<attempts && !stop();trial++) for(const g of entries) {
    if(stop())break;
    const axes=trial<8?[null,trial%2?"x":"y"]:[null];
    for(const axis of axes) {
      if(stop())break;
      try {
        accept(g,validatePlan(pack(g.units,g.pool,machine,trial,g.costKnown?Infinity:g.best.metrics.chapasNovas,axis,
          {maxCost:g.costKnown?purchaseCost(g.best):Infinity,stop}),g.lines,{improveCuts:false}));
      } catch {} tried++;if(axis)strips++;
    }
    if(trial%4===0&&!stop()) {
      const consolidated=consolidate(g.best,g.lines,machine,Math.min(deadline,Date.now()+75),g.costKnown,stop,g.pool);
      if(accept(g,consolidated.plan))removed+=consolidated.removed;
      if(g.best.boards.length>=2 && !stop()) {
        rebuilt++;
        try {accept(g,rebuildBoards(g.best,g.lines,g.pool,machine,Math.floor(trial/4),g.costKnown,stop));} catch {}
      }
    }
    if(tried%32===0)progress("Reorganizando peças e comparando planos");
  }
  const analysis=analyzeMaterials(best,lines,materials,scraps,!shouldStop());
  return {...best,analysis,search:{tentativas:tried,tentativasPorMaterial:attempts,alternativasPorFaixas:strips,
    reorganizacoes:rebuilt,melhorias:improvements,tempoMs:Date.now()-started,limiteTempoMs:timeLimitMs,modo:mode,
    interrompido:shouldStop(),limiteTempoAtingido:Date.now()>=deadline,
    metodo:"Busca por custo, múltiplas ordenações, cortes passantes X/Y, faixas e reconstrução de grupos de chapas.",
    chapasConsolidadas:removed,planoBaseConsiderado:baseAccepted,otimoGlobalComprovado:false,
    comparacaoInicial:{antes:initial,depois:best.metrics,economiaCompra:Math.round((initial.custoChapas-best.metrics.custoChapas)*100)/100},
    criterio:analysis.precosCompletos?"custo-sobras-cortes":"chapas-sobras-cortes",precosCompletos:analysis.precosCompletos}};
}

// Recalcula só a chapa escolhida, mantendo estoque e unidades originais.
export function reorientBoard({baselinePlan,lines,machine,materials,scraps,reorientar,attempts=80,timeLimitMs=10000,shouldStop=()=>false,onProgress=()=>{}}) {
  ensure(baselinePlan && reorientar && ['x','y'].includes(reorientar.eixo),'Escolha a chapa e o sentido do primeiro corte.');
  const source=baselinePlan.boards.find(b=>b.id===reorientar.chapa);
  ensure(source,'Chapa não encontrada no plano.',404);
  const ids=new Set(source.pieces.map(p=>p.unitId));
  const units=expandPieces(lines).filter(p=>ids.has(p.unitId));
  let best=null,tried=0;const start=Date.now(),deadline=start+Math.max(100,Math.min(30000,timeLimitMs));
  for(let trial=0;trial<Math.min(attempts,256)&&Date.now()<deadline;trial++) {
    if(shouldStop())break;
    tried++;
    try {
      const packed=pack(units,[source.stock],machine,trial,source.stock.source==='material'?1:Infinity,trial%3===0?null:reorientar.eixo,{firstAxis:reorientar.eixo,stop:()=>shouldStop()||Date.now()>=deadline});
      ensure(packed.boards.length===1,'A nova direção não coube nesta chapa.');
      const board={...packed.boards[0],id:source.id,primeiroCorte:reorientar.eixo};
      const candidate=validatePlan({machine,boards:baselinePlan.boards.map(b=>b.id===source.id?board:b)},lines,{improveCuts:false});
      if(comparePlans(candidate,best,knownPrices(materials))<0) {
        best=candidate;
        onProgress({stage:'Conferindo a nova direção da chapa',tentativas:trial+1,tempoMs:Date.now()-start,metrics:best.metrics},best);
      }
    }catch{}
  }
  ensure(best,'Não foi encontrado encaixe válido nesta chapa com esse primeiro corte. O plano anterior foi preservado.',422);
  return {...best,analysis:analyzeMaterials(best,lines,materials,scraps),search:{metodo:'Reorganização da chapa com primeiro corte escolhido.',tentativas:tried,tempoMs:Date.now()-start,interrompido:shouldStop(),limiteTempoAtingido:Date.now()>=deadline,otimoGlobalComprovado:false}};
}
