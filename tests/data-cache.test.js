import test from 'node:test';
import assert from 'node:assert/strict';
import {createDataCache} from '../public/data-cache.js';
import {brandCompletion} from '../public/loading.js';

test('menu reaproveita leitura recente, compartilha consultas e atualiza após expirar',async()=>{
  let calls=0,time=0,release;
  const cache=createDataCache(()=>{calls++;return new Promise(resolve=>{release=resolve;});},{maxAge:30,now:()=>time});
  const a=cache.read(),b=cache.read();assert.equal(a,b);
  await Promise.resolve();release({version:1});await a;
  for(let i=0;i<20;i++)assert.equal((await cache.read()).version,1);
  assert.equal(calls,1);
  time=31;assert.equal(cache.fresh(),false);assert.equal(cache.peek().version,1);
  const fresh=cache.read();await Promise.resolve();release({version:2});await fresh;
  assert.equal(cache.peek().version,2);assert.equal(calls,2);
});

test('limpar sessão ou gravar impede que uma resposta antiga reponha o cache',async()=>{
  const resolvers=[];const cache=createDataCache(()=>new Promise(resolve=>resolvers.push(resolve)));
  const old=cache.read();await Promise.resolve();cache.clear();assert.equal(cache.peek(),undefined);
  const next=cache.read();await Promise.resolve();resolvers[1]({company:'B'});await next;
  resolvers[0]({company:'A'});await old;
  assert.equal(cache.peek().company,'B');
  cache.clear();assert.equal(cache.fresh(),false);
});

test('erro não vira cache e uma nova leitura pode recuperar a conexão',async()=>{
  let fail=true;const cache=createDataCache(async()=>{if(fail)throw new Error('offline');return 1;});
  await assert.rejects(cache.read(),/offline/);assert.equal(cache.peek(),undefined);
  fail=false;assert.equal(await cache.read(),1);
});

test('animação completa três segundos sem somar espera à rede lenta ou movimento reduzido',async()=>{
  let time=0;const waits=[];const options={now:()=>time,wait:async ms=>{waits.push(ms);}};
  const fast=brandCompletion(options);time=150;await fast();assert.deepEqual(waits,[2850]);
  const slow=brandCompletion(options);time=4000;await slow();assert.deepEqual(waits,[2850]);
  await brandCompletion({...options,reducedMotion:true})();
  await brandCompletion({...options,duration:0})();assert.deepEqual(waits,[2850]);
});
