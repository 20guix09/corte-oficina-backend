// Revelação da marca original; a duração mínima é exclusiva da abertura inicial.
export function loadingMarkup(stage = 'Preparando seu ambiente…') {
  return `<section class="brand-loading" role="status" aria-live="polite" aria-label="Carregamento da Pontual"><div class="loader-content"><svg class="loader-brand" viewBox="0 0 1568 334" aria-hidden="true"><defs><clipPath id="pontual-symbol"><rect width="390" height="334"/></clipPath><clipPath id="pontual-name"><rect x="480" width="1088" height="334"/></clipPath><mask id="pontual-build"><path class="loader-draw" pathLength="1" d="M50 300V72L125 47H205C345 47 345 238 205 238H30" fill="none" stroke="white" stroke-width="125" stroke-linejoin="round"/></mask><mask id="pontual-ink"><image href="/assets/pontual-logo.png" width="1568" height="334"/></mask><linearGradient id="pontual-beam"><stop stop-color="white" stop-opacity="0"/><stop offset=".5" stop-color="white" stop-opacity=".85"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient></defs><image href="/assets/pontual-logo.png" width="1568" height="334" clip-path="url(#pontual-symbol)" mask="url(#pontual-build)"/><g class="loader-name" clip-path="url(#pontual-name)"><image href="/assets/pontual-logo.png" width="1568" height="334"/></g><g mask="url(#pontual-ink)"><rect class="loader-beam" x="-400" width="300" height="334" fill="url(#pontual-beam)"/></g></svg><p data-loading-stage>${stage}</p><div class="loader-line" aria-hidden="true"></div></div></section>`;
}
export function showLoading(root, stage) {
  root.innerHTML = loadingMarkup(stage);
  return text => { const node = root.querySelector('[data-loading-stage]'); if (node) node.textContent = text; };
}
export function brandCompletion({duration = 3000, reducedMotion = false,
  now = () => performance.now(), wait = ms => new Promise(resolve => setTimeout(resolve,ms))} = {}) {
  const started = now();
  return () => {
    const remaining = reducedMotion ? 0 : Math.max(0,duration - (now() - started));
    return remaining ? wait(remaining) : Promise.resolve();
  };
}
export function taskLoading(text, {delay = 0} = {}) {
  const doc = window.document;
  let host = doc.querySelector('#task-loading');
  if (!host) { host = doc.createElement('div'); host.id = 'task-loading'; host.className = 'task-loading no-print'; host.setAttribute('role','status'); host.setAttribute('aria-live','polite'); doc.body.append(host); }
  const token = Symbol(); host.taskToken = token;
  host.replaceChildren();
  const mark = doc.createElement('span'), label = doc.createElement('span');
  mark.className = 'task-spinner'; mark.setAttribute('aria-hidden','true'); label.textContent = text;
  host.append(mark,label); host.hidden = delay > 0;
  const timer = delay > 0 ? window.setTimeout(() => { if (host.taskToken === token) host.hidden = false; },delay) : null;
  return () => { if (timer !== null) window.clearTimeout(timer); if (host.taskToken === token) host.hidden = true; };
}
