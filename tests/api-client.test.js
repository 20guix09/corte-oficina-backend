import test from "node:test";
import assert from "node:assert/strict";
import {requestJson,readJson,ApiRequestError} from "../public/api-client.js";

test("respostas HTML/ilegíveis não expõem documento, SyntaxError ou dados da infraestrutura", async()=>{
  for(const response of [new Response('<!DOCTYPE html><html>segredo interno</html>',{status:200}),new Response('',{status:502}),new Response('null'),new Response('[]')]) {
    await assert.rejects(()=>readJson(response),error=>error instanceof ApiRequestError && !/DOCTYPE|SyntaxError|segredo interno|Unexpected/.test(error.message));
  }
  assert.deepEqual(await readJson(new Response(null,{status:204})),{});
  await assert.rejects(()=>readJson(Response.json({erro:"E-mail ou senha incorretos."},{status:401})),error=>error.status===401 && error.message==="E-mail ou senha incorretos." && !error.retryable);
});

test("consulta inicial aguarda servidor e autenticação nunca é reenviada automaticamente", async()=>{
  let calls=0,waits=0;
  const options=await requestJson('/api/auth/options','GET',undefined,{send:async()=>++calls<3 ? new Response('<!DOCTYPE html>iniciando',{status:503}) : Response.json({registrationEnabled:false}),wait:async()=>{waits++;}});
  assert.equal(options.registrationEnabled,false);assert.equal(calls,3);assert.equal(waits,2);
  calls=0;
  await assert.rejects(()=>requestJson('/api/auth/login','POST',{email:'teste@example.test',senha:'somente-teste'}, {send:async(url,request)=>{
    calls++;assert.equal(request.headers.Accept,'application/json');assert.equal(request.credentials,'same-origin');
    return new Response('<!DOCTYPE html>iniciando',{status:200});
  },wait:async()=>{throw new Error('não deveria repetir POST');}}),ApiRequestError);
  assert.equal(calls,1);
});

test("limita consultas automáticas e respeita erros de autenticação/validação",async()=>{
  let calls=0;
  await assert.rejects(()=>requestJson('/api/auth/options','GET',undefined,{send:async()=>{calls++;throw new TypeError('Failed to fetch');},wait:async()=>{}}),/conectar/);
  assert.equal(calls,4);calls=0;
  await assert.rejects(()=>requestJson('/api/auth/options','GET',undefined,{send:async()=>{calls++;return Response.json({erro:'Acesso bloqueado.'},{status:403});},wait:async()=>{}}),/bloqueado/);
  assert.equal(calls,1);
});
