// Executa antes da folha de estilos para restaurar o tema sem piscar a tela.
(() => {
  const key="pontual-theme",root=document.documentElement;
  function apply(value,save=false) {
    const theme=value === "dark" ? "dark" : "light";
    root.dataset.theme=theme;
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.content=theme === "dark" ? "#252823" : "#f5f6f4";
    document.querySelectorAll("[data-theme-toggle]").forEach(button=>{
      button.setAttribute("aria-pressed",String(theme === "dark"));
      button.setAttribute("aria-label","Ativar modo "+(theme === "dark" ? "claro" : "escuro"));
    });
    if(save)try{localStorage.setItem(key,theme);}catch{}
  }
  let saved;
  try{saved=localStorage.getItem(key);}catch{}
  apply(saved);
  document.addEventListener("click",event=>{
    if(event.target.closest?.("[data-theme-toggle]"))apply(root.dataset.theme === "dark" ? "light" : "dark",true);
  });
  window.addEventListener("storage",event=>{if(event.key === key)apply(event.newValue);});
})();
