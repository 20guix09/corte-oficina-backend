// Conferência local em memória. Os resultados ficam em uma pasta ignorada pelo Git.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { createSystem } from "../src/app.js";
import { buildCutSequence, sequenceCsv, PONTUAL_CONTROLLER } from "../src/services/cut-sequence.js";

export async function conferirXml(xml, output, scenario = {}) {
  const system = createSystem();
  const server = system.app.listen(0, "127.0.0.1");
  await new Promise(done => server.once("listening", done));
  const base = "http://127.0.0.1:" + server.address().port;
  let cookie = "";
  async function api(path, method = "GET", body) {
    const r = await fetch(base + path, {method, headers:{Cookie:cookie, ...(body ? {"Content-Type":"application/json"} : {})}, body:body ? JSON.stringify(body) : undefined});
    if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    if (r.ok && r.headers.get("content-type")?.startsWith("application/pdf")) return Buffer.from(await r.arrayBuffer());
    const result = await r.json();
    if (!r.ok) throw new Error(result.erro || "Falha na conferência.");
    return result.dados ?? result;
  }
  try {
    const password = "conferencia-temporaria-2026";
    await api("/api/auth/register", "POST", {nome:"Conferência local",empresa:"Ambiente temporário",email:"conferencia@example.test",senha:password,confirmar:password,termos:true});
    const machine = await api("/api/maquina");
    await api("/api/maquina", "PUT", {...machine, ...PONTUAL_CONTROLLER, ...scenario.maquina, perfilCadastros:"pontual"});
    const project = await api("/api/projetos", "POST", {nome:"Conferência do XML"});
    const path = "/api/projetos/" + project.id;
    const imported = await api(path + "/importar", "POST", {xml,versao:project.versao,substituir:true});
    const materials = await api("/api/materiais");
    for (let i = 0; i < materials.length; i++) {
      const m = materials[i];
      const adjustment = (scenario.formatos || []).find(f => f.acabamento === m.acabamento && f.espessura === m.espessura);
      if (scenario.refilos || adjustment) materials[i] = await api("/api/materiais/" + m.id, "PUT", {
        ...m, ...(scenario.refilos ? {refilos:scenario.refilos} : {}), ...adjustment,
      });
    }
    for (const [i, s] of (scenario.sobras || []).entries()) {
      const m = materials.find(m => m.acabamento === s.acabamento && m.espessura === s.espessura);
      if (!m) throw new Error("Material da sobra não encontrado no XML: " + s.acabamento);
      await api("/api/retalhos", "POST", {...m, ...s, codigo:"QA-" + (i+1), local:"Conferência isolada"});
    }
    const pieces = await api(path + "/pecas");
    const plan = await api(path + "/otimizar", "POST", {tentativas:200});
    const resumo = {
      xmlSha256:createHash("sha256").update(xml).digest("hex"),
      simulacao:true,
      cenario:scenario,
      condicoes:["Nomes e grupos do XML preservados", (scenario.sobras || []).length + " sobras anteriores cadastradas neste cenário", "Refilos padrão de 15 mm, salvo ajustes explícitos no cenário", "Convenção Pontual para posição Y/N (ainda exige conferência)", "Refilo interno e resto na fase registrados, ainda não aplicados ao cálculo"],
      importacao:imported,
      unidades:pieces.reduce((n,p)=>n+p.quantidade,0),
      unidadesPosicao90:pieces.filter(p=>p.rotacaoFixa===90).reduce((n,p)=>n+p.quantidade,0),
      metrics:plan.metrics,
      grupos:plan.analysis.grupos.map(g=>({acabamento:g.acabamento,espessura:g.espessura,unidades:g.unidades,chapasNovas:g.chapasNovas,maiorSobra:g.maiorSobra})),
      comparacaoPromobConcluida:false,
    };
    await mkdir(output,{recursive:true});
    await writeFile(join(output,"resumo.json"),JSON.stringify(resumo,null,2)+"\n");
    await writeFile(join(output,"plano.json"),JSON.stringify(plan,null,2)+"\n");
    const sequence = buildCutSequence(plan);
    await writeFile(join(output,"sequencia-conferencia.json"),JSON.stringify(sequence,null,2)+"\n");
    await writeFile(join(output,"sequencia-conferencia.csv"),sequenceCsv(sequence));
    await writeFile(join(output,"plano.pdf"),await api(path+"/planos/"+plan.id+"/relatorio.pdf"));
    return resumo;
  } finally {
    await new Promise(done=>server.close(done));
    await system.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const input = process.argv[2];
  if (!input) throw new Error("Informe o caminho do XML. Saída opcional como segundo argumento.");
  const output = resolve(process.argv[3] || "tmp/conferencia-xml");
  const scenario = process.argv[4] ? JSON.parse(await readFile(resolve(process.argv[4]),"utf8")) : {};
  const result = await conferirXml(await readFile(resolve(input),"utf8"),output,scenario);
  console.log(JSON.stringify({simulacao:true,unidades:result.unidades,chapasNovas:result.metrics.chapasNovas,unidadesPosicao90:result.unidadesPosicao90,pasta:output},null,2));
}
