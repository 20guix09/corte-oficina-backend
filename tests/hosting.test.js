import test from "node:test";
import assert from "node:assert/strict";
import { proxyApi } from "../functions/api/[[path]].js";
import { createSystem } from "../src/app.js";

test("Pages preserva sessão, origem, consulta e PDF e usa somente o segredo do servidor",async()=>{
  let sent;
  const response=await proxyApi(new Request("https://oficina.pages.dev/api/projetos?ordem=1",{
    method:"POST",headers:{"Content-Type":"application/json",Origin:"https://oficina.pages.dev",Cookie:"session=token","X-Corte-Proxy-Token":"forjado","X-Forwarded-For":"falso","CF-Connecting-IP":"203.0.113.1"},body:'{"nome":"Teste"}',
  }),{BACKEND_ORIGIN:"https://api.example.test",PROXY_TOKEN:"segredo"},async request=>{
    sent=request;
    assert.equal(await request.text(),'{"nome":"Teste"}');
    return new Response("%PDF-exemplo",{headers:{"Content-Type":"application/pdf","Set-Cookie":"session=nova; Path=/; HttpOnly; Secure; SameSite=Strict"}});
  });
  assert.equal(sent.url,"https://api.example.test/api/projetos?ordem=1");
  assert.equal(sent.headers.get("origin"),"https://oficina.pages.dev");
  assert.equal(sent.headers.get("cookie"),"session=token");
  assert.equal(sent.headers.get("x-corte-proxy-token"),"segredo");
  assert.equal(sent.headers.get("x-forwarded-for"),"203.0.113.1");
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.match(response.headers.get("Set-Cookie"),/session=nova/);
  assert.equal(await response.text(),"%PDF-exemplo");
});

test("Pages mantém redirecionamento e apresenta erro configurável sem revelar segredos",async()=>{
  const req=new Request("https://oficina.pages.dev/api/auth/google/start");
  assert.equal((await proxyApi(req,{})).status,503);
  assert.equal((await proxyApi(req,{BACKEND_ORIGIN:"http://localhost",PROXY_TOKEN:"x"})).status,503);
  const env={BACKEND_ORIGIN:"https://api.example.test",PROXY_TOKEN:"x"};
  const redirect=await proxyApi(req,env,async request=>{assert.equal(request.redirect,"manual");return new Response(null,{status:302,headers:{Location:"https://accounts.google.com/"}});});
  assert.equal(redirect.status,302);
  assert.equal(redirect.headers.get("location"),"https://accounts.google.com/");
  const failure=await proxyApi(req,env,async()=>{throw new Error("segredo da conexão");});
  assert.equal(failure.status,502);assert.doesNotMatch(await failure.text(),/segredo/);
});

test("backend protege entrada direta, exige convite e aceita sessão pela origem do Pages",async t=>{
  const system=createSystem({appOrigin:"https://oficina.pages.dev",secureCookie:true,proxyToken:"proxy",registrationToken:"convite"});
  const server=system.app.listen(0,"127.0.0.1");await new Promise(done=>server.once("listening",done));
  t.after(async()=>{await new Promise(done=>server.close(done));await system.close();});
  const base="http://127.0.0.1:"+server.address().port;
  assert.equal((await fetch(base+"/api/auth/options")).status,403);
  const headers={"Content-Type":"application/json","X-Corte-Proxy-Token":"proxy",Origin:"https://oficina.pages.dev"};
  const user={nome:"Teste",empresa:"Oficina",email:"teste@example.test",senha:"senha-exemplo-123",confirmar:"senha-exemplo-123",termos:true};
  const post=body=>fetch(base+"/api/auth/register",{method:"POST",headers,body:JSON.stringify(body)});
  assert.equal((await post(user)).status,403);
  const created=await post({...user,convite:"convite"});assert.equal(created.status,201);
  assert.match(created.headers.get("Set-Cookie"),/HttpOnly; SameSite=Strict.*Secure/);
  const cookie=created.headers.get("Set-Cookie").split(";")[0];
  assert.equal((await fetch(base+"/api/projetos",{headers:{...headers,Cookie:cookie}})).status,200);
  assert.equal((await fetch(base+"/api/projetos",{method:"POST",headers:{...headers,Origin:"https://outro.test",Cookie:cookie},body:'{"nome":"Intruso"}'})).status,403);
});

test("Pages converte página HTML de inicialização em indisponibilidade JSON sem repetir POST",async()=>{
  let sends=0;
  const result=await proxyApi(new Request('https://oficina.pages.dev/api/auth/login',{method:'POST',body:'{}'}),{BACKEND_ORIGIN:'https://api.example.test',PROXY_TOKEN:'privado'},async()=>{
    sends++;return new Response('<!DOCTYPE html><p>informação interna do provedor</p>',{headers:{'Content-Type':'text/html; charset=utf-8'}});
  });
  assert.equal(sends,1);assert.equal(result.status,503);assert.equal(result.headers.get('Retry-After'),'3');
  assert.equal(result.headers.get('Cache-Control'),'no-store');
  const body=await result.json();assert.equal(body.retryable,true);assert.doesNotMatch(JSON.stringify(body),/privado|DOCTYPE|interna/);
});
