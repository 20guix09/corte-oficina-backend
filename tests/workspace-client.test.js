import test from 'node:test';
import assert from 'node:assert/strict';
import {readWorkspace} from '../public/workspace-client.js';
test('abertura usa uma chamada e não contorna falhas de sessão ou projeto inexistente',async()=>{
  let calls=0;
  const result=await readWorkspace(async url=>{calls++;assert.equal(url,'/api/workspace');return {dados:{user:{name:'Equipe'}}};});
  assert.equal(calls,1);assert.equal(result.dados.user.name,'Equipe');
  for(const status of [401,403,404,500]) {
    calls=0;const error=Object.assign(new Error('Registro não encontrado.'),{status});
    await assert.rejects(readWorkspace(async()=>{calls++;throw error;},'privado'),error);
    assert.equal(calls,1);
  }
});
test('publicação aceita servidor anterior somente quando a rota ainda não existe',async()=>{
  const calls=[],records={'/api/auth/me':{name:'Equipe'},'/api/materiais':[],'/api/retalhos':[], '/api/maquina':{},'/api/projetos':[{id:'p'}]};
  const data=await readWorkspace(async(url,...args)=>{
    assert.equal(args.length,0);calls.push(url);
    if(url==='/api/workspace')throw Object.assign(new Error('Rota não encontrada.'),{status:404});
    return {dados:records[url]};
  });
  assert.equal(calls.length,6);assert.deepEqual(data.dados.projects,[{id:'p'}]);
  assert.equal(data.dados.user.name,'Equipe');
});
