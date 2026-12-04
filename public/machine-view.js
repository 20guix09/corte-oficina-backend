import {escapeHtml as esc} from './report.js';
import {CADASTRO_PROFILES} from './material-conventions.js';

const conventionHelp = 'Na opção Padrão, os nomes são mantidos literalmente e a orientação é conservadora. No perfil Pontual, Rosa identifica branco de uma face e deve ficar separado de Branco. ISOPOR é o nome interno da chapa de formato especial. A orientação XML Y = 90° e N = 0°, sem giro adicional, foi inferida do PDF Vet Care e exige conferência do operador. Os nomes e as medidas originais são preservados. O giro adicional é configurado no cadastro de cada material.';
const fields = [
  ['serra','Espaço da serra','Espessura consumida em cada corte interno. Deve corresponder à serra em uso.','0.01','0.01','mm'],
  ['corteMaximo','Comprimento máximo','Maior comprimento de corte permitido pelo perfil da máquina.','1','1','mm'],
  ['fases','Limite de fases','Limita as mudanças de direção ao longo de cada ramo da sequência. A interpretação na Titanium precisa ser conferida com o operador.','1','1','',20],
  ['minimoRetalhoLargura','Lado menor da sobra','Menor lado mínimo para considerar uma sobra reaproveitável. O valor inicial de 200 mm é uma sugestão configurável.','1','1','mm'],
  ['minimoRetalhoComprimento','Lado maior da sobra','Maior lado mínimo para considerar uma sobra reaproveitável. O valor inicial de 400 mm é uma sugestão configurável.','1','1','mm'],
];
const controllerFields = [
  ['refiloInterno','Refilo interno','Valor da foto do plugin: 5 mm. Registrado para conferência; a reserva em cada troca de fase ainda não participa do cálculo.','0','0.01','mm',1000],
  ['restoFase','Resto de fase','Valor da foto do plugin: 2,1 mm. Registrado para conferência; ainda não participa do cálculo.','0','0.01','mm',1000],
  ['fasesMaquina','Máximo de fases da máquina','Limite do controlador. O limite de fases do plano não pode exceder este valor.','1','1','',20],
  ['empilhamentoMaximo','Altura máxima do pacote','Valor da foto do plugin: 60 mm. A sequência de conferência usa uma chapa por vez, sem empilhamento automático.','0.001','0.001','mm',1000],
];
function help(id,label,text) {
  return `<span class="field-help"><button type="button" class="help-toggle" aria-label="Ajuda: ${esc(label)}" aria-expanded="false" aria-controls="help-${id}" aria-describedby="help-${id}">?</button><span id="help-${id}" class="help-content" role="tooltip" hidden>${esc(text)}</span></span>`;
}
export function machineView(machine, canEdit) {
  const readonly = canEdit ? '' : ' readonly';
  const values = {...(machine.perfilCadastros === 'pontual' ? {refiloInterno:5,restoFase:2.1,fasesMaquina:6} : {refiloInterno:0,restoFase:0,fasesMaquina:20}),empilhamentoMaximo:60,...machine};
  const inputs = list => list.map(([name,label,tip,min,step,unit,max])=>`<div class="machine-field"><div class="machine-label"><label for="machine-${name}">${label}</label>${help(name,label,tip)}</div><div class="machine-input${unit ? ' has-unit' : ''}"><input id="machine-${name}" name="${name}" type="number" value="${esc(values[name])}" min="${min}" step="${step}"${max ? ` max="${max}"` : ''}${unit ? ` aria-describedby="unit-${name}"` : ''} required${readonly}>${unit ? `<span class="input-unit" id="unit-${name}">${unit}</span>` : ''}</div></div>`).join('');
  return `<section class="machine-settings"><section class="card machine-card" aria-labelledby="machine-card-title">
    <div class="machine-card-heading"><div><h2 id="machine-card-title">Perfil de corte</h2><p>Configure os cortes e o tamanho mínimo das sobras.</p></div><span class="machine-profile-tag">${canEdit ? 'Configuração da oficina' : 'Somente leitura'}</span></div>
    <form id="machine-form">
      <div class="machine-identity">
        <div class="machine-field"><label for="machine-nome">Nome do perfil</label><input id="machine-nome" name="nome" value="${esc(machine.nome)}" required maxlength="120"${readonly}></div>
        <div class="machine-field"><div class="machine-label"><label for="machine-perfil">Convenção de importação</label>${help('convention','Convenção de importação',conventionHelp)}</div><select id="machine-perfil" name="perfilCadastros"${canEdit ? '' : ' disabled'}>${CADASTRO_PROFILES.map(([value,label])=>`<option value="${esc(value)}" ${value === (machine.perfilCadastros || 'literal') ? 'selected' : ''}>${esc(value === "literal" ? "Padrão · nomes do XML" : label.replace("cadastros e ",""))}</option>`).join('')}</select></div>
      </div>
      <fieldset class="machine-parameters"><legend>Corte e sobras</legend><div class="machine-numbers">${inputs(fields)}</div></fieldset>
      <details class="machine-controller"><summary>Parâmetros da Titanium</summary><p class="muted">Refilo interno e resto de fase ficam registrados no plano; o cálculo dessas reservas ainda está pendente. Confira os valores antes de salvar.</p><fieldset class="machine-parameters"><legend>Controlador</legend><div class="machine-numbers">${inputs(controllerFields)}</div></fieldset></details>
      <div class="machine-actions"><p id="machine-form-status" role="status">${canEdit ? 'As alterações valem para os próximos planos.' : 'Somente o administrador pode alterar este perfil.'}</p>${canEdit ? '<button type="submit" class="primary" id="save-machine">Salvar regras</button>' : ''}</div>
    </form>
  </section>
  <div class="machine-validation-note"><span class="validation-mark" aria-hidden="true">!</span><p>Confira o plano com o operador antes de produzir.</p><details><summary>Limites do perfil</summary><div>Os valores iniciais de serra de 5 mm, corte de 2800 mm e 6 fases vieram da foto do plugin. Refilo interno, resto de fase, pinças e acabamento manual ainda não são simulados. A sequência deve ser validada na Titanium.</div></details></div></section>`;
}

// Os mesmos controles funcionam com mouse, teclado e toque, sem dependências.
export function bindMachineHelp(root) {
  const controls = [...root.querySelectorAll('.field-help')];
  const close = wrap => {
    wrap.dataset.pinned = '';
    wrap.querySelector('button').setAttribute('aria-expanded','false');
    wrap.querySelector('[role=tooltip]').hidden = true;
  };
  function open(wrap) {
    controls.forEach(other => {if(other !== wrap)close(other);});
    const button = wrap.querySelector('button'), tip = wrap.querySelector('[role=tooltip]');
    button.setAttribute('aria-expanded','true');tip.hidden = false;tip.style.transform = '';
    const box = tip.getBoundingClientRect(), width = root.ownerDocument.defaultView.innerWidth;
    const shift = box.left < 16 ? 16 - box.left : box.right > width - 16 ? width - 16 - box.right : 0;
    if (shift) tip.style.transform = `translateX(${shift}px)`;
  }
  controls.forEach(wrap => {
    const button = wrap.querySelector('button');
    wrap.addEventListener('pointerenter',()=>open(wrap));
    wrap.addEventListener('pointerleave',()=>{if(!wrap.dataset.pinned && !wrap.contains(root.ownerDocument.activeElement))close(wrap);});
    button.addEventListener('focus',()=>open(wrap));
    button.addEventListener('click',()=>{if(wrap.dataset.pinned)close(wrap);else {open(wrap);wrap.dataset.pinned='true';}});
    wrap.addEventListener('focusout',event=>{if(!wrap.contains(event.relatedTarget))close(wrap);});
    wrap.addEventListener('keydown',event=>{if(event.key==='Escape'){close(wrap);event.stopPropagation();}});
  });
  root.addEventListener('click',event=>{if(!event.target.closest('.field-help'))controls.forEach(close);});
}
