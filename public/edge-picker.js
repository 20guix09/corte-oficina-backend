import {edgeSides, edgeLegend} from './piece-details.js';

// Side names always use the original piece coordinates, as do the PDF labels.
export function mountEdgePicker(root, form, {fitas = {}, pieces = []} = {}) {
  const doc = root.ownerDocument;
  const values = Object.fromEntries(edgeSides.map(([side]) => [side, fitas[side] || '']));
  const finishes = new Set([...Object.values(values), ...pieces.flatMap(p => Object.values(p.fitas || {}))].map(s => String(s).trim()).filter(Boolean));
  let active = 'superior';
  root.innerHTML = `<legend>Fitas de borda</legend>
    <p class="muted">Clique no lado da peça e escolha a fita. Cada lado pode ter um acabamento diferente.</p>
    <div class="edge-picker-layout">
      <div class="edge-picker-diagram" role="group" aria-label="Lados da peça nas medidas originais">
        <div class="edge-picker-face"><strong data-edge-dimensions></strong><small>Medidas originais · sem giro</small></div>
      </div>
      <div class="edge-picker-controls">
        <label><span data-edge-heading></span><select data-edge-finish aria-label="Fita do lado selecionado"></select></label>
        <div data-edge-new hidden><label>Nome da nova fita<input data-edge-name maxlength="40" placeholder="Ex.: 19-0.4-Beige Matt" autocomplete="off"></label><button type="button" data-edge-add>Aplicar nova fita</button></div>
        <p class="muted">Para retirar a fita, escolha “Sem fita”.</p>
        <output data-edge-status aria-live="polite"></output>
      </div>
    </div>
    <ul class="edge-picker-summary" aria-label="Fitas da etiqueta"></ul>
    <small>Desenho esquemático. X na horizontal e Y na vertical, antes do giro no plano. B1, B2… identificam os acabamentos na etiqueta.</small>`;
  const diagram = root.querySelector('.edge-picker-diagram');
  const selector = root.querySelector('[data-edge-finish]');
  const newPanel = root.querySelector('[data-edge-new]');
  const newName = root.querySelector('[data-edge-name]');
  const status = root.querySelector('[data-edge-status]');
  const buttons = {}, fields = {};
  for (const [side, label] of edgeSides) {
    const input = doc.createElement('input');
    input.type = 'hidden'; input.name = 'fita_' + side; input.value = values[side];
    fields[side] = input; root.append(input);
    const button = doc.createElement('button');
    button.type = 'button'; button.dataset.edgeSide = side;
    button.className = 'edge-picker-side edge-picker-' + side;
    button.addEventListener('click', () => {
      if (newName.value.trim()) { newName.reportValidity(); newName.focus(); return; }
      active = side; refresh();
    });
    buttons[side] = button; diagram.append(button);
  }
  function refresh() {
    const legend = edgeLegend(values);
    for (const [side, label] of edgeSides) {
      const b = buttons[side];
      b.textContent = label + (legend.sides[side] ? ' · ' + legend.sides[side] : '');
      b.classList.toggle('has-band', Boolean(values[side]));
      b.setAttribute('aria-pressed', String(active === side));
      b.setAttribute('aria-label', label + ': ' + (values[side] || 'sem fita'));
      b.title = values[side] || 'Sem fita';
    }
    root.querySelector('[data-edge-heading]').textContent = 'Lado ' + edgeSides.find(([s]) => s === active)[1].toLowerCase();
    selector.replaceChildren();
    for (const [value, label] of [['', 'Sem fita'], ...[...finishes].sort((a,b) => a.localeCompare(b, 'pt-BR')).map(v => [v,v]), ['__new__', '+ Nova fita…']]) {
      const option = doc.createElement('option'); option.value = value; option.textContent = label; selector.append(option);
    }
    selector.value = values[active].trim();
    newPanel.hidden = true; newName.value = ''; newName.setCustomValidity('');
    const summary = root.querySelector('.edge-picker-summary'); summary.replaceChildren();
    for (const [side, label] of edgeSides) {
      const item = doc.createElement('li');
      item.textContent = label + ': ' + (values[side] ? legend.sides[side] + ' · ' + values[side] : 'Sem fita');
      summary.append(item);
    }
  }
  function apply(value) {
    values[active] = value; fields[active].value = value;
    if (value) finishes.add(value);
    refresh();
    status.textContent = edgeSides.find(([s]) => s === active)[1] + ': ' + (value || 'sem fita') + '. Salve a peça para confirmar.';
  }
  selector.addEventListener('change', () => {
    if (selector.value === '__new__') { newPanel.hidden = false; newName.focus(); }
    else apply(selector.value);
  });
  newName.addEventListener('input', () => newName.setCustomValidity(newName.value.trim() ? 'Clique em Aplicar nova fita para confirmar este acabamento.' : ''));
  function addFinish() {
    const value = newName.value.trim();
    if (!value || value.length > 40 || value === '__new__') {
      newName.setCustomValidity('Informe o nome da fita, com até 40 caracteres.'); newName.reportValidity(); return;
    }
    apply(value); selector.focus();
  }
  root.querySelector('[data-edge-add]').addEventListener('click', addFinish);
  newName.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addFinish(); } });
  function dimensions() {
    const x = Number(form.elements.largura.value), y = Number(form.elements.comprimento.value);
    root.querySelector('[data-edge-dimensions]').textContent = `${Number.isFinite(x) ? x.toLocaleString('pt-BR') : '—'} × ${Number.isFinite(y) ? y.toLocaleString('pt-BR') : '—'} mm`;
  }
  for (const name of ['largura', 'comprimento']) form.elements[name].addEventListener('input', dimensions);
  refresh(); dimensions();
}
