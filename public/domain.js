// Identidade compartilhada entre o servidor e o editor. Não contém dados privados.
const normalize = (value) =>
  String(value ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR");
export const materialKey = (p) =>
  JSON.stringify([
    normalize(p.material),
    normalize(p.acabamento),
    Number(p.espessura),
    normalize(p.fornecedor),
    normalize(p.linha),
    ...(p.classificacao ? [normalize(p.classificacao)] : []),
  ]);
export const whiteRotationRule = (p) =>
  normalize(p.acabamento) === "branco" &&
  (!p.linha || normalize(p.linha) === "cores");
export const DEFAULT_SHEET = Object.freeze({
  comprimento: 2750,
  largura: 1830,
  refilos: Object.freeze({
    esquerda: 15,
    direita: 15,
    superior: 15,
    inferior: 15,
  }),
});
export const palette = [
  "#c5dee6",
  "#d2e4c8",
  "#ead8bd",
  "#ddd2e9",
  "#c8e1d8",
  "#e7cfd1",
  "#d6dcf1",
  "#e8e2bd",
];
export function pieceColor(id) {
  let value = 0;
  for (const c of String(id).split(":")[0])
    value = (value * 31 + c.charCodeAt(0)) >>> 0;
  return palette[value % palette.length];
}

// A posição exigida e a liberdade de giro são informações independentes.
export function pieceShapes(piece) {
  const width = piece.rotacaoFixa === 90 ? piece.comprimento : piece.largura;
  const height = piece.rotacaoFixa === 90 ? piece.largura : piece.comprimento;
  const shapes = [{ w: width, h: height }];
  if (piece.giroPermitido && width !== height) shapes.push({ w: height, h: width });
  return shapes;
}

export function importOrientation(piece, stock, profile = "literal") {
  const flag = String(piece.orientacaoXml || "").trim().toUpperCase();
  if (profile === "pontual" && (flag === "Y" || flag === "N")) {
    // Convenção conferida nas peças do PDF Vet Care recebido da Pontual.
    return { rotacaoFixa: flag === "Y" ? 90 : 0, giroPermitido: false, giroOrigem: "xml" };
  }
  if (flag && flag !== "NONE") {
    return { rotacaoFixa: 0, giroPermitido: false, giroOrigem: "xml" };
  }
  return { rotacaoFixa: 0, giroPermitido: stock?.giroPadrao === true, giroOrigem: "material" };
}
