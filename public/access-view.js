import { accessFieldError } from "./access-rules.js";
import { escapeHtml as esc } from "./report.js";
import { icon, themeControl } from "./interface.js";

const eye = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const terms = '<a href="/informacoes.html#termos" target="_blank" rel="noopener">Termos de uso</a> e <a href="/informacoes.html#privacidade" target="_blank" rel="noopener">Política de privacidade</a>';
function input(name, title, type, auto, options = "") {
  const secret = type === "password";
  return `<div class="access-field"><label for="f-${name}">${title}</label><div class="input-line"><input id="f-${name}" name="${name}" type="${type}" autocomplete="${auto}" aria-describedby="msg-${name}" ${name === "email" ? 'placeholder="Seu e-mail de acesso"' : secret ? 'placeholder="Digite sua senha"' : ""} ${options}>${secret ? `<button type="button" class="eye" data-eye="${name}" aria-label="Mostrar ${title.toLowerCase()}" aria-pressed="false">${eye}</button>` : ""}</div><small id="msg-${name}" class="field-message"></small></div>`;
}
const views = {
  login:["Bom ter você por aqui.", "Entre para continuar o planejamento da sua oficina.", "Entrar no sistema", "Entrando…"],
  register:["Crie sua empresa", "Você será o primeiro administrador da oficina.", "Criar empresa", "Criando empresa…"],
  forgot:["Recuperar acesso", "Use o e-mail que você cadastrou na oficina.", "Enviar link", "Enviando…"],
  reset:["Escolha uma nova senha", "Use a nova senha no próximo acesso.", "Salvar nova senha", "Salvando…"]
};
function formatPhone(value) {
  const digits = value.replace(/\D/g, "").slice(0,11);
  if (!digits) return "";
  if (digits.length <= 2) return "(" + digits;
  const prefix = digits.length > 10 ? 7 : 6;
  return "(" + digits.slice(0,2) + ") " + digits.slice(2,prefix) + (digits.length > prefix ? "-" + digits.slice(prefix) : "");
}
export async function mountAccess(root, api, boot) {
  const hash = window.location.hash;
  const reset = hash.startsWith("#redefinir=") ? hash.slice("#redefinir=".length) : "";
  let mode = reset ? "reset" : "login", notice = hash === "#google-erro" ? "O acesso com Google foi interrompido. Tente novamente ou entre com sua senha." : "";
  let options = {google:false, mail:false, registrationEnabled:false};
  let connecting = true, connectionError = "", registrationEnabled = false, google = null;
  async function connect() {
    connecting = true; connectionError = ""; render(true);
    try {
      options = await api("/api/auth/options");
      registrationEnabled = options.registrationEnabled !== false;
      google = hash === "#google" ? options.pending : null;
      if (google) mode = google.existing || !registrationEnabled ? "login" : "register";
      if (hash === "#google" && !google) notice = "Autorização expirada. Tente entrar com Google novamente.";
    } catch (error) { connectionError = error.message; }
    connecting = false; render(true);
  }
  if (hash === "#google" || hash === "#google-erro" || reset) window.history.replaceState(null,"",window.location.pathname + window.location.search);
  function render(preserve = false) {
    const previous = preserve ? root.querySelector("form") : null;
    const values = previous ? Object.fromEntries(new FormData(previous)) : {};
    const remembered = previous?.elements.namedItem("lembrar")?.checked;
    const activeName = previous?.contains(window.document.activeElement) ? window.document.activeElement.name : null;

    const [title,sub,action,busy] = views[mode];
    const signup = mode === "register", login = mode === "login", forgot = mode === "forgot", newPass = signup || mode === "reset";
    const linking = !!google && ((signup && !google.existing) || (login && google.existing));
    root.innerHTML = `<main class="auth auth-pontual"><section class="auth-box" aria-labelledby="access-title">
      <div class="access-top"><a class="access-brand" href="/" aria-label="Pontual Móveis, início"><img class="brand-logo" src="/assets/pontual-logo.png" alt="Pontual Móveis" width="1568" height="334"></a>${themeControl()}</div>
      <div class="access-form-wrap"><div class="workspace-label">${icon("maquina")}<span>ESPAÇO DA EQUIPE</span></div><form id="auth-form" novalidate>
      <header><h2 id="access-title">${title}</h2><p class="muted">${linking ? (login ? "Confirme sua senha uma vez para vincular sua conta Google." : "Confirme os dados da oficina e defina uma senha alternativa.") : sub}</p></header>
      ${notice ? `<p class="access-notice" role="status">${esc(notice)}</p>` : ""}
      ${signup ? input("empresa","Nome da empresa","text","organization","required maxlength=120") + input("nome","Seu nome","text","name","required maxlength=120") + input("telefone","WhatsApp ou telefone (opcional)","tel","tel-national",'inputmode="tel" placeholder="(11) 99999-9999"') : ""}
      ${signup && options.registrationRestricted ? input("convite","Código de convite da instalação","password","off","required maxlength=256") : ""}
      ${mode !== "reset" && (!forgot || options.mail) ? input("email","E-mail","email","username",linking ? `required readonly value="${esc(google.email)}"` : "required maxlength=180") : ""}
      ${login || newPass ? input("senha",newPass ? "Nova senha" : "Senha","password",newPass ? "new-password" : "current-password","required maxlength=128") : ""}
      ${newPass ? '<div id="length-rule" class="length-rule"><progress max="10" value="0" aria-label="Comprimento da senha"></progress><small>Mínimo de 10 caracteres</small></div>' + input("confirmar","Confirmar senha","password","new-password","required maxlength=128") : ""}
      ${login ? '<div class="access-options"><label class="check"><input type="checkbox" name="lembrar">Manter conectado neste computador</label><button type="button" class="link" data-mode="forgot">Esqueci minha senha</button></div>' : ""}
      ${signup ? `<label class="check consent"><input name="termos" type="checkbox" required><span>Li e aceito os ${terms}.</span></label><small class="field-message" id="msg-termos"></small>` : ""}
      ${forgot ? `<p class="access-notice">${options.mail ? "Você também pode" : "Para recuperar sua conta, você pode"} pedir um link ao administrador da oficina. Ele pode gerá-lo na tela Equipe.${options.mail ? "" : " Se você administra a oficina, fale com quem mantém a instalação para habilitar a recuperação por e-mail."}</p>` : ""}
      <div class="access-connection" role="status" ${!connecting && !connectionError ? 'hidden' : ''}>${connecting ? '<span class="connection-dot"></span><span>Conectando ao servidor… Aguarde alguns instantes.</span>' : '<span>Não foi possível conectar. Tente novamente em alguns instantes.</span><button type="button" class="link" id="retry-connection">Tentar novamente</button>'}</div>
      <div class="error" role="alert" id="auth-error" hidden></div>
      ${!forgot || options.mail ? `<button type="submit" class="primary wide" ${connecting || connectionError ? "disabled" : ""}><span>${action}</span>${icon("arrow")}</button>` : ""}
      ${options.google && (login || signup) && !linking ? '<a href="/api/auth/google/start" class="google-entry">Continuar com Google</a>' : ""}
      ${login ? `<div class="access-footer">${registrationEnabled ? '<p>É dono ou gestor? <button type="button" class="link" id="toggle-auth" data-mode="register">Criar uma nova empresa</button></p>' : ''}<p>${options.installation ? 'Acesso exclusivo à ' + esc(options.installation.name) + '. ' : ''}Peça seu acesso ao administrador.</p></div>` : '<button type="button" class="link back-link" data-mode="login">← Voltar para entrar</button>'}
      </form></div><footer class="access-legal"><span>Pontual Móveis · Planejamento de corte</span><a href="/informacoes.html#privacidade" target="_blank" rel="noopener">Privacidade e termos ${icon("shield")}</a></footer></section>
      <aside class="auth-showcase" aria-label="Planejamento de corte Pontual"><img class="showcase-photo" src="/assets/pontual-workspace.jpg" alt="Ambiente com armários de madeira e acabamento em tons naturais" width="1400" height="933" fetchpriority="high">
      <div class="showcase-top"><span class="product-status">Planejamento de corte</span><span class="showcase-edition">PONTUAL / OFICINA</span></div>
      <div class="showcase-content"><span class="showcase-eyebrow">DO PROJETO À PRODUÇÃO</span><h1>O cuidado começa<br>no planejamento.</h1><p>Menos desperdício.<br>Mais espaço para o que você cria.</p>
      <div class="showcase-workflow"><span><b>01</b> Importe</span><i aria-hidden="true">→</i><span><b>02</b> Planeje</span><i aria-hidden="true">→</i><span><b>03</b> Produza</span></div>
      <a class="demo-link" href="/exemplo-editor.html?projeto=promob"><span>Conheça o editor<small>Explore um projeto de demonstração</small></span><span class="demo-arrow" aria-hidden="true">${icon("arrow")}</span></a></div>
      <a class="showcase-credit" href="https://unsplash.com/pt-br/fotografias/armarios-de-cozinha-de-madeira-vintage-com-backsplash-de-azulejos--arHnjrOy_0" target="_blank" rel="noopener">Imagem ilustrativa · Clay Banks / Unsplash</a></aside></main>`;
    const form = root.querySelector("form");
    const field = name => form.elements.namedItem(name);
    if (previous) {
      for (const [name, value] of Object.entries(values)) { const el = field(name); if (el && !el.readOnly && el.type !== "checkbox") el.value = value; }
      if (field("lembrar")) field("lembrar").checked = !!remembered;
      if (activeName) field(activeName)?.focus();
    }
    const retry = root.querySelector("#retry-connection");
    if (retry) retry.onclick = connect;
    const message = (el, text) => {
      const hint = form.querySelector("#msg-" + el.name);
      if (hint) hint.textContent = text;
      el.setAttribute("aria-invalid", String(!!text));
    };
    const validate = el => {
      if (!el.name) return true;
      const value = el.type === "checkbox" ? el.checked : el.value;
      const problem = accessFieldError(el.name, value, {senha:field("senha")?.value}, newPass);
      message(el, problem);
      return !problem;
    };
    for (const el of form.querySelectorAll("input")) {
      el.onblur = () => validate(el);
      el.oninput = () => {
        if (el.name === "telefone") el.value = formatPhone(el.value);
        if (el.name === "senha" && newPass) {
          const count = el.value.trim().length, rule = form.querySelector("#length-rule");
          rule.querySelector("progress").value = Math.min(count,10);
          rule.querySelector("small").textContent = count >= 10 ? "Comprimento suficiente" : count + " de 10 caracteres";
          rule.classList.toggle("met", count >= 10);
          if (field("confirmar").value) validate(field("confirmar"));
        }
        validate(el);
      };
    }
    form.querySelectorAll("[data-eye]").forEach(button => {
      button.onclick = () => {
        const el = field(button.dataset.eye), show = el.type === "password";
        el.type = show ? "text" : "password";
        button.setAttribute("aria-pressed", String(show));
        button.setAttribute("aria-label",(show ? "Ocultar " : "Mostrar ") + el.labels[0].textContent.toLowerCase());
      };
    });
    form.querySelectorAll("[data-mode]").forEach(button => button.onclick = () => {
      mode = button.dataset.mode; notice = ""; render();
      root.querySelector("#access-title").setAttribute("tabindex","-1");
      root.querySelector("#access-title").focus();
    });
    const entry = form.querySelector(".google-entry");
    if (entry && field("lembrar")) field("lembrar").onchange = () => { entry.href = "/api/auth/google/start?remember=" + Number(field("lembrar").checked); };
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector("[type=submit]");
      if (!button || button.disabled) return;
      const invalid = Array.from(form.querySelectorAll("input")).filter(el => !validate(el));
      if (invalid.length) return invalid[0].focus();
      const error = form.querySelector("#auth-error");
      error.hidden = true;
      const body = Object.fromEntries(new FormData(form));
      if (login) body.lembrar = field("lembrar").checked;
      if (signup) body.termos = field("termos").checked;
      if (linking) body.vincularGoogle = true;
      if (mode === "reset") body.token = reset;
      const buttonMarkup = button.innerHTML;
      button.disabled = true; button.textContent = busy; form.setAttribute("aria-busy","true");
      form.querySelectorAll("[data-mode]").forEach(b => b.disabled = true);
      try {
        const result = await api("/api/auth/" + mode, "POST", body);
        if (forgot || mode === "reset") { notice = result.mensagem; mode = "login"; render(); }
        else await boot();
      } catch (e) {
        const target = /já cadastrado|mail inválido/i.test(e.message) ? field("email") : /senha incorret/i.test(e.message) ? field("senha") : null;
        if (target) { message(target,e.message); target.focus(); }
        else { error.textContent = e.message; error.hidden = false; }
      } finally {
        button.disabled = false; button.innerHTML = buttonMarkup; form.removeAttribute("aria-busy");
        form.querySelectorAll("[data-mode]").forEach(b => b.disabled = false);
      }
    };
  }
  render();
  await connect();
}
