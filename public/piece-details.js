export const edgeSides=[['superior','Superior'],['direita','Direita'],['inferior','Inferior'],['esquerda','Esquerda']];
export function edgeLegend(fitas={}) {
  const names=[...new Set(edgeSides.map(([side])=>fitas[side]?.trim()).filter(Boolean))];
  return {names:names.map((nome,i)=>({codigo:`B${i+1}`,nome})),sides:Object.fromEntries(edgeSides.map(([side])=>[side,fitas[side]?.trim()?`B${names.indexOf(fitas[side].trim())+1}`:'']))};
}
