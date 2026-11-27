// Leitura de referência para preparar a homologação. Nenhum comando é executado.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { parseTitanium, compareTitanium } from "../src/services/titanium.js";
import { parsePromob } from "../src/xml.js";

export function auditarLote(lote, xml) {
  const reference = parseTitanium(lote);
  return {
    tipo:"conferencia-titanium",
    loteSha256:createHash("sha256").update(lote).digest("hex"),
    resumo:reference.resumo,
    versaoFormato:reference.versaoFormato,
    tiposComando:reference.tiposComando,
    materiais:reference.materiais,
    programas:reference.programas,
    comparacao:xml ? compareTitanium(reference,parsePromob(xml),{perfilCadastros:"pontual"}).comparacao : null,
    execucaoValidada:false,
    pendencias:["Confirmar semântica de cada tipo de comando com o controlador", "Conferir unidade e referência dos eixos", "Modelar refilos externos e internos e resto na fase", "Validar pinças, apoios e movimentação dos blocos", "Conferir empilhamento, etiquetas e identificação de sobras", "Comparar arquivo gerado em simulação e teste acompanhado pelo operador"],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const input = process.argv[2];
  if (!input) throw new Error("Informe o lote. XML correspondente e pasta de saída são opcionais.");
  const result = auditarLote(await readFile(resolve(input),"utf8"), process.argv[3] ? await readFile(resolve(process.argv[3]),"utf8") : undefined);
  const output = resolve(process.argv[4] || "tmp/auditoria-titanium");
  await mkdir(output,{recursive:true});
  await writeFile(join(output,"auditoria.json"),JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify({execucaoValidada:false,resumo:result.resumo,pasta:output},null,2));
}
