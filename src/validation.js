import { materialKey } from "../public/domain.js";
import { accessFieldError } from "../public/access-rules.js";
import { ensure } from "./errors.js";
export function object(value) {
  ensure(
    value && typeof value === "object" && !Array.isArray(value),
    "Envie um objeto JSON.",
  );
  return value;
}
export function text(value, name, max = 200) {
  ensure(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.trim().length <= max,
    `${name}: informe um texto de 1 a ${max} caracteres.`,
  );
  return value.trim();
}
export function number(value, name, min = 0, max = 100000) {
  ensure(
    typeof value === "number" &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max,
    `${name}: informe número entre ${min} e ${max}.`,
  );
  return value;
}
export function integer(value, name, min, max) {
  number(value, name, min, max);
  ensure(Number.isSafeInteger(value), `${name} deve ser inteiro.`);
  return value;
}
export function bool(value, fallback = false) {
  if (value === undefined) return fallback;
  ensure(typeof value === "boolean", "Use true ou false para giroPermitido.");
  return value;
}
const metadata = (body) => {
  ensure(["","Primeira","PD","LD"].includes(body.classificacao ?? ""),"Classificação inválida.");
  return {classificacao:body.classificacao ?? "",...Object.fromEntries(
    ["fornecedor", "linha", "descricaoMaterial", "codigoMaterial"].map((k) => [
      k,
      typeof body[k] === "string" ? body[k].trim().slice(0, 200) : "",
    ]),
  )};
};
export function piece(body) {
  object(body);
  ensure(body.observacao === undefined || (typeof body.observacao === "string" && body.observacao.trim().length <= 120), "Observação: use até 120 caracteres.");
  ensure(body.rotacaoFixa === undefined || [0, 90].includes(body.rotacaoFixa), "Posição exigida deve ser 0 ou 90 graus.");
  if (body.idsOriginais !== undefined) ensure(Array.isArray(body.idsOriginais) && body.idsOriginais.length <= 500 &&
    body.idsOriginais.every(id => typeof id === "string" && id.trim().length > 0 && id.length <= 100),
    "Identificadores individuais do XML inválidos.");
  const optional=(value,name,max)=>{ensure(value===undefined || (typeof value==='string'&&value.trim().length<=max),`${name}: use até ${max} caracteres.`);return (value??'').trim();};
  const fitas=body.fitas===undefined?{}:object(body.fitas);
  return {
    modulo:optional(body.modulo,'Módulo',100),
    fitas:Object.fromEntries(['superior','direita','inferior','esquerda'].map(side=>[side,optional(fitas[side],'Fita '+side,40)])),
    ...metadata(body),
    ...(body.idsOriginais !== undefined ? {idsOriginais:body.idsOriginais.map(id => id.trim())} : {}),
    codigo: text(body.codigo, "Código"),
    descricao: text(body.descricao, "Descrição"),
    observacao: (body.observacao ?? "").trim(),
    largura: number(body.largura, "Largura", 0.001),
    comprimento: number(body.comprimento, "Comprimento", 0.001),
    espessura: number(body.espessura, "Espessura", 0.001, 200),
    quantidade: integer(body.quantidade, "Quantidade", 1, 500),
    material: text(body.material, "Material"),
    acabamento: text(body.acabamento, "Acabamento"),
    rotacaoFixa: integer(body.rotacaoFixa ?? 0, "Posição exigida", 0, 90),
    giroPermitido: bool(body.giroPermitido),
    giroOrigem: ["xml", "material", "manual"].includes(body.giroOrigem)
      ? body.giroOrigem
      : "manual",
    bordas: text(body.bordas || "Não informadas", "Bordas", 1000),
    referencia:
      typeof body.referencia === "string" ? body.referencia.slice(0, 500) : "",
    orientacaoXml:
      typeof body.orientacaoXml === "string"
        ? body.orientacaoXml.slice(0, 100)
        : "",
    ...(body.chapaXml && typeof body.chapaXml === "object"
      ? {
          chapaXml: {
            comprimento: String(body.chapaXml.comprimento ?? "").slice(0, 40),
            largura: String(body.chapaXml.largura ?? "").slice(0, 40),
          },
        }
      : {}),
  };
}
export function project(body) {
  object(body);
  return {
    nome: text(body.nome, "Nome"),
    cliente:
      typeof body.cliente === "string" ? body.cliente.slice(0, 200).trim() : "",
    pedido:
      typeof body.pedido === "string" ? body.pedido.slice(0, 200).trim() : "",
    observacoes:
      typeof body.observacoes === "string"
        ? body.observacoes.slice(0, 2000)
        : "",
    status: "rascunho",
  };
}
export function margins(body) {
  object(body);
  return Object.fromEntries(
    ["esquerda", "direita", "superior", "inferior"].map((key) => [
      key,
      number(body[key], `Refilo ${key}`, 0, 1000),
    ]),
  );
}
export function material(body) {
  object(body);
  const data = {
    ...metadata(body),
    giroPadrao: bool(body.giroPadrao),
    material: text(body.material, "Material"),
    acabamento: text(body.acabamento, "Acabamento"),
    espessura: number(body.espessura, "Espessura", 0.001, 200),
    largura: number(body.largura, "Largura da chapa", 1),
    comprimento: number(body.comprimento, "Comprimento da chapa", 1),
    custo: number(body.custo ?? 0, "Custo", 0, 1000000),
    refilos: margins(body.refilos),
  };
  ensure(
    data.comprimento > data.refilos.esquerda + data.refilos.direita &&
      data.largura > data.refilos.superior + data.refilos.inferior,
    "Refilos eliminam a área útil.",
  );
  return data;
}
export function scrap(body) {
  const data = material(body);
  return {
    ...data,
    codigo: text(body.codigo, "Código"),
    local: text(body.local, "Local"),
    status: "disponivel",
  };
}
export function machine(body) {
  object(body);
  const profile = body.perfilCadastros ?? "literal";
  ensure(["literal", "pontual"].includes(profile), "Convenção de cadastros inválida.");
  const fasesMaquina = integer(body.fasesMaquina ?? (profile === "pontual" ? 6 : 20), "Máximo de fases da máquina", 1, 20);
  const fases = integer(body.fases, "Fases", 1, fasesMaquina);
  return {
    perfilCadastros: profile,
    nome: text(body.nome, "Nome"),
    serra: number(body.serra, "Serra", 0.01, 20),
    corteMaximo: number(body.corteMaximo, "Corte máximo", 1),
    fases,
    fasesMaquina,
    refiloInterno: number(body.refiloInterno ?? (profile === "pontual" ? 5 : 0), "Refilo interno", 0, 1000),
    restoFase: number(body.restoFase ?? (profile === "pontual" ? 2.1 : 0), "Resto de fase", 0, 1000),
    empilhamentoMaximo: number(body.empilhamentoMaximo ?? 60, "Empilhamento máximo", 0.001, 1000),
    minimoRetalhoLargura: number(
      body.minimoRetalhoLargura,
      "Largura mínima do retalho",
      1,
    ),
    minimoRetalhoComprimento: number(
      body.minimoRetalhoComprimento,
      "Comprimento mínimo do retalho",
      1,
    ),
  };
}
export const groupKey = materialKey;
export function expandPieces(lines) {
  ensure(lines.length > 0, "Cadastre ou importe as peças primeiro.");
  const total = lines.reduce((sum, p) => sum + p.quantidade, 0);
  ensure(
    total <= 500,
    "O piloto aceita até 500 unidades por projeto. Divida pedidos maiores.",
  );
  return lines.flatMap((line) =>
    Array.from({ length: line.quantidade }, (_, i) => ({
      ...line,
      unitId: `${line.id}:${i + 1}`,
    })),
  );
}

export function accessFields(body, fields, newPassword = false) {
  object(body);
  for (const name of fields) {
    const error = accessFieldError(name, body[name], body, newPassword);
    ensure(!error, error);
  }
  for (const flag of ["lembrar", "vincularGoogle"]) {
    ensure(body[flag] === undefined || typeof body[flag] === "boolean", flag + ": use true ou false.");
  }
}
