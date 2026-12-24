import {
  materialKey,
  whiteRotationRule,
  DEFAULT_SHEET,
  importOrientation,
} from "../../public/domain.js";
import { material } from "../validation.js";
const dimension = (value, fallback) => {
  const n = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 30 && n <= 100000 ? n : fallback;
};
// Deve ser chamado dentro da transação da importação/preparação.
export async function ensureCatalog(store, company, lines) {
  const catalog = (await store.list(company, "material")),
    mapping = new Map();
  let defaultWidth;
  let created = 0,
    reused = 0;
  for (const p of lines) {
    const key = materialKey(p);
    if (mapping.has(key)) continue;
    let stock = catalog.find((m) => materialKey(m) === key);
    if (stock) {
      const additions = {};
      for (const k of [
        "fornecedor",
        "linha",
        "descricaoMaterial",
        "codigoMaterial",
      ])
        if (!stock[k] && p[k]) additions[k] = p[k];
      if (stock.giroPadrao === undefined)
        additions.giroPadrao = whiteRotationRule(p);
      if (Object.keys(additions).length)
        stock = (await store.update(
          company,
          "material",
          stock.id,
          { ...stock, ...additions },
          stock.versao,
        ));
      reused++;
    } else {
      if(!defaultWidth)defaultWidth=(await store.list(company,"machine"))[0]?.perfilCadastros==="pontual"?1850:DEFAULT_SHEET.largura;
      stock = (await store.create(company, "material", {
        ...material({
          material: p.material,
          acabamento: p.acabamento,
          espessura: p.espessura,
          fornecedor: p.fornecedor,
          linha: p.linha,
          classificacao:p.classificacao,
          descricaoMaterial: p.descricaoMaterial,
          codigoMaterial: p.codigoMaterial,
          comprimento: dimension(
            p.chapaXml?.comprimento,
            DEFAULT_SHEET.comprimento,
          ),
          largura: dimension(p.chapaXml?.largura, defaultWidth),
          custo: 0,
          refilos: { ...DEFAULT_SHEET.refilos },
          giroPadrao: whiteRotationRule(p),
        }),
        origemCadastro: "xml",
        dimensoesOrigem:
          p.chapaXml?.comprimento && p.chapaXml?.largura
            ? "xml"
            : "padrao-oficina",
      }));
      catalog.push(stock);
      created++;
    }
    mapping.set(key, stock);
  }
  return { mapping, created, reused, materials: [...mapping.values()] };
}

// Evita executar a preparação transacional a cada abertura de um projeto já atualizado.
export function needsCatalogPreparation(pieces, materials, machine, produced = false) {
  const catalog = new Map(materials.map(m => [materialKey(m),m]));
  return pieces.some(p => {
    const stock = catalog.get(materialKey(p));
    if (!stock || stock.giroPadrao === undefined ||
        ["fornecedor","linha","descricaoMaterial","codigoMaterial"].some(k => !stock[k] && p[k])) return true;
    if (produced || p.giroOrigem === "manual") return false;
    const fixedFlag = (machine?.perfilCadastros === "pontual" || p.giroOrigem==="xml") && ["Y","N"].includes(String(p.orientacaoXml || "").trim().toUpperCase());
    const legacyWhite = p.giroOrigem === undefined && p.orientacaoXml && !p.giroPermitido && stock.giroPadrao === true;
    if (!fixedFlag && !legacyWhite) return false;
    const orientation = importOrientation(p,stock,machine?.perfilCadastros);
    return (p.rotacaoFixa ?? 0) !== orientation.rotacaoFixa || p.giroPermitido !== orientation.giroPermitido || p.giroOrigem !== orientation.giroOrigem;
  });
}
