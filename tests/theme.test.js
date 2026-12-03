import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";

const source=readFileSync(new URL("../public/theme-init.js",import.meta.url),"utf8");
const markup='<meta name="theme-color" content="#f5f6f4"><main><button type="button" data-theme-toggle><span>Tema</span></button></main>';
function start(t,value,blocked=false) {
  const dom=new JSDOM(markup,{url:"https://pontual.example",runScripts:"outside-only"});
  t.after(()=>dom.window.close());
  if(value)dom.window.localStorage.setItem("pontual-theme",value);
  if(blocked)Object.defineProperty(dom.window,"localStorage",{get(){throw new Error("Indisponível");}});
  dom.window.eval(source);
  return dom.window;
}
test("tema começa claro, muda por teclado/clique e preserva a preferência após renderizar telas",t=>{
  const w=start(t),root=w.document.documentElement;
  assert.equal(root.dataset.theme,"light");
  w.document.querySelector("button span").click();
  assert.equal(root.dataset.theme,"dark");
  assert.equal(w.localStorage.getItem("pontual-theme"),"dark");
  assert.equal(w.document.querySelector("button").getAttribute("aria-pressed"),"true");
  assert.match(w.document.querySelector("button").getAttribute("aria-label"),/claro/);
  assert.equal(w.document.querySelector("meta").content,"#252823");
  w.document.querySelector("main").innerHTML='<button type="button" data-theme-toggle>Tema na próxima tela</button>';
  w.document.querySelector("button").click();
  assert.equal(root.dataset.theme,"light");
  assert.equal(w.localStorage.getItem("pontual-theme"),"light");
});
test("tema restaura escolha salva e continua funcionando sem armazenamento local",t=>{
  assert.equal(start(t,"dark").document.documentElement.dataset.theme,"dark");
  assert.equal(start(t,"valor-inválido").document.documentElement.dataset.theme,"light");
  const w=start(t,null,true);
  w.document.querySelector("button").click();
  assert.equal(w.document.documentElement.dataset.theme,"dark");
  w.dispatchEvent(new w.StorageEvent("storage",{key:"pontual-theme",newValue:"light"}));
  assert.equal(w.document.documentElement.dataset.theme,"light");
});
