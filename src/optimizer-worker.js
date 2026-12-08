import {parentPort, workerData} from 'node:worker_threads';
import {optimize,reorientBoard,analyzeMaterials} from './engine.js';
const cancel=workerData.cancelBuffer?new Int32Array(workerData.cancelBuffer):null;
let lastPlan=null;
try {
  parentPort.postMessage({type:'corte:result',result:(workerData.reorientar?reorientBoard:optimize)({...workerData,
    shouldStop:()=>Boolean(cancel&&Atomics.load(cancel,0)),
    onProgress:(progress,plan)=>{
      // Um checkpoint só contém pedidos completos já validados, nunca grupos parciais.
      const changed=plan!==lastPlan;
      let result;
      if(changed) {
        lastPlan=plan;
        const analysis=analyzeMaterials(plan,workerData.lines,workerData.materials,workerData.scraps);
        result={...plan,analysis,search:{metodo:'Busca interrompida; melhor plano completo preservado.',tentativas:progress.tentativas,
          tempoMs:progress.tempoMs,precosCompletos:analysis.precosCompletos,otimoGlobalComprovado:false}};
      }
      parentPort.postMessage({type:'corte:progress',progress,result});
    }
  })});
} catch(error) {parentPort.postMessage({type:'corte:error',error:error.message||'Falha ao calcular o plano.'});}
