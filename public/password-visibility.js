const mounted = new WeakMap();
let sequence = 0;
const icons = '<svg class="password-eye-open" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg><svg class="password-eye-closed" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m3 3 18 18M10.6 5.1A12 12 0 0 1 12 5c6 0 10 7 10 7a19 19 0 0 1-3 3.7M6.2 6.2A20 20 0 0 0 2 12s4 7 10 7a12 12 0 0 0 5.8-1.8M10 10a3 3 0 0 0 4 4"/></svg>';

// Preserva o próprio input, seu valor, autocomplete e validação. Nenhuma senha é copiada.
export function enhancePasswords(root) {
  for (const input of root.querySelectorAll('input[type="password"],input[data-password-field]')) {
    if (mounted.has(input)) continue;
    const doc = input.ownerDocument;
    const label = (input.getAttribute('aria-label') || input.labels?.[0]?.textContent || 'senha')
      .trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
    if (!input.id) {
      do { input.id = 'password-field-' + (++sequence); } while (doc.getElementById(input.id) !== input);
    }
    input.dataset.passwordField = '';
    let wrap = input.parentElement;
    if (!wrap.matches('.input-line,.password-control')) {
      wrap = doc.createElement('span');wrap.className = 'password-control';
      input.before(wrap);wrap.append(input);
    }
    let button = wrap.querySelector('[data-eye],[data-password-toggle]');
    if (!button) { button = doc.createElement('button');wrap.append(button); }
    button.type = 'button';button.classList.add('password-toggle');
    button.dataset.eye = input.name || input.id;button.dataset.passwordToggle = '';
    button.setAttribute('aria-controls',input.id);button.setAttribute('aria-pressed','false');
    button.setAttribute('aria-label','Mostrar ' + label);button.disabled = input.disabled;
    button.innerHTML = icons;
    button.onclick = () => {
      const show = input.type === 'password', start = input.selectionStart, end = input.selectionEnd;
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed',String(show));
      button.setAttribute('aria-label',(show ? 'Ocultar ' : 'Mostrar ') + label);
      try { if (start !== null && end !== null) input.setSelectionRange(start,end); } catch {}
    };
    mounted.set(input,button);
  }
}
