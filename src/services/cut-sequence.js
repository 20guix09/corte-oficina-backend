import { createHash } from "node:crypto";
import { ensure } from "../errors.js";
import { validatePlan, verifyCutTree, useful } from "../cuts.js";
import { material, machine as validateMachine } from "../validation.js";

const EPS = 1e-6;
const rect = n => Object.fromEntries(["x", "y", "w", "h"].map(k => [k, n[k]]));
const area = b => b.w * b.h;
const canonical = value => JSON.stringify(value, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);

// Valores da foto do plugin da Pontual. Não são uma especificação do protocolo.
export const PONTUAL_CONTROLLER = Object.freeze({
  refiloInterno: 5, restoFase: 2.1, fasesMaquina: 6, empilhamentoMaximo: 60,
});

// Descreve somente a geometria de preparação. A margem TOTAL inclui a serra;
// sua conversão em um comando RY/RX depende da convenção do controlador.
function preparedTree(board, axisOrder, kerf, maxCut) {
  const stock = board.stock, margins = stock.refilos;
  let block = { x: 0, y: 0, w: stock.comprimento, h: stock.largura };
  const trims = [];
  for (const axis of axisOrder) {
    const dim = axis === "x" ? "w" : "h";
    const [low, high] = axis === "x" ? ["esquerda", "direita"] : ["superior", "inferior"];
    for (const side of [low, high]) {
      const margin = margins[side];
      if (!margin) continue;
      if (margin + EPS < kerf || (axis === "x" ? block.h : block.w) > maxCut + EPS) return null;
      const position = side === low ? block[axis] + margin - kerf : block[axis] + block[dim] - margin;
      const first = { ...block, [dim]: Math.max(0, position - block[axis]) };
      const second = { ...block, [axis]: position + kerf, [dim]: Math.max(0, block[axis] + block[dim] - position - kerf) };
      trims.push({ block, axis, position, first, second, keep: side === low ? 1 : 0, side });
      block = side === low ? second : first;
    }
  }
  if (!["x", "y", "w", "h"].every(k => Math.abs(block[k] - useful(stock)[k]) < EPS)) return null;
  let tree = board.tree;
  for (const t of trims.reverse()) {
    const children = [ { tipo: "descarte", ...t.first }, { tipo: "descarte", ...t.second } ];
    children[t.keep] = tree;
    tree = { tipo: "corte", ...t.block, eixo: t.axis, posicao: t.position,
      preparacao: true, lado: t.side, filhos: children };
  }
  return tree;
}

export function buildCutSequence(record) {
  ensure(record && Array.isArray(record.pecasSnapshot) && record.pecasSnapshot.length,
    "Este plano não preservou as peças originais. Gere uma nova revisão para conferir a sequência.", 409);
  const config = validateMachine(record.machine);
  const machine = { ...record.machine, ...config };
  // Um exportador não deve consertar silenciosamente uma árvore adulterada.
  for (const board of record.boards || []) {
    material(board.stock);
    ensure(verifyCutTree(board.tree, useful(board.stock), board.pieces, machine),
      "A árvore salva não corresponde às peças e aos limites do plano. Valide e salve novamente.", 409);
  }
  const plan = validatePlan({ ...record, machine }, record.pecasSnapshot, { improveCuts: false });
  const issues = [], boards = [], operations = [];
  const issue = (codigo, mensagem, chapa = null) => issues.push({ codigo, mensagem, chapa });
  const controller = Object.fromEntries(Object.keys(PONTUAL_CONTROLLER).map(k => [k, record.machine[k] ?? null]));
  if (Object.values(controller).some(v => v === null))
    issue("PARAMETROS_NAO_REGISTRADOS", "Registre refilo interno, resto de fase, máximo de fases e empilhamento no perfil. O plano antigo não preservou esses valores.");
  if (controller.refiloInterno > 0 || controller.restoFase > 0)
    issue("SOBREMETAL_DE_FASE", "Refilo interno e resto de fase estão registrados, mas a reserva e o retrabalho em cada troca de fase ainda não são simulados.");
  if (controller.fasesMaquina !== null && machine.fases > controller.fasesMaquina)
    issue("FASES_MAQUINA", "O limite de fases do plano excede o limite da máquina.");
  issue("PROTOCOLO_TITANIUM", "Falta confirmar a referência de medida dos comandos de refilo, a delimitação U*/V* e a retomada dos blocos no Titanium Version1.");
  issue("APOIO_E_PINCAS", "Pinças, apoio mínimo dos blocos e forma de reposicionamento ainda precisam de conferência no equipamento.");

  for (const board of plan.boards) {
    const stock = board.stock, r = stock.refilos;
    for (const [a, b] of [["esquerda", "direita"], ["superior", "inferior"]]) {
      if (Boolean(r[a]) !== Boolean(r[b])) issue("REFILOS_OPOSTOS", "O plugin exige refilos em lados opostos.", board.id);
      if ([r[a], r[b]].some(n => n > 0 && n + EPS < machine.serra))
        issue("REFILO_MENOR_QUE_SERRA", "Um refilo externo é menor que a espessura da serra.", board.id);
    }
    if (controller.empilhamentoMaximo !== null && stock.espessura > controller.empilhamentoMaximo)
      issue("ESPESSURA_MAIOR_QUE_EMPILHAMENTO", "Uma única chapa ultrapassa a altura máxima de empilhamento.", board.id);
    const fullTree = preparedTree(board, ["x", "y"], machine.serra, machine.corteMaximo)
      || preparedTree(board, ["y", "x"], machine.serra, machine.corteMaximo);
    if (!fullTree) issue("PREPARACAO_EXTERNA", "Não foi possível preparar os refilos externos com cortes passantes dentro do alcance configurado.", board.id);
    const tree = fullTree || board.tree;
    const leaves = [], firstOperation = operations.length;
    let sawdust = 0;
    function visit(node, id, dependency = null, lastAxis = null, geometricPhase = 0) {
      if (node.tipo !== "corte") {
        if (node.w > EPS && node.h > EPS) leaves.push({ bloco: id, tipo: node.tipo, ...rect(node), ...(node.unitId ? { unidade: node.unitId } : {}) });
        return;
      }
      const phase = geometricPhase + (node.eixo === lastAxis ? 0 : 1);
      const opId = `${board.id}:op${operations.length - firstOperation + 1}`;
      const dim = node.eixo === "x" ? "w" : "h";
      const position = node.posicao - node[node.eixo];
      ensure(position >= -EPS && position + machine.serra <= node[dim] + EPS,
        "Corte fora do bloco disponível.", 409);
      const span = node.eixo === "x" ? node.h : node.w;
      ensure(span <= machine.corteMaximo + EPS, "Corte maior que o alcance da máquina.", 409);
      const childIds = [`${id}.0`, `${id}.1`];
      operations.push({ ordem: operations.length + 1, id: opId, chapa: board.id,
        dependeDe: dependency, bloco: id, dimensoesBloco: rect(node), eixoDesenho: node.eixo,
        posicaoLocal: position, posicaoDesenho: node.posicao, serra: machine.serra,
        percurso: span, passante: true, faseGeometrica: phase,
        fasePlano: node.preparacao ? null : node.fase,
        operacao: node.preparacao ? "refilo-externo" : "separacao",
        ...(node.lado ? { lado: node.lado } : {}),
        saidas: node.filhos.map((child, i) => ({ bloco: childIds[i], ...rect(child), tipo: child.tipo })) });
      sawdust += span * machine.serra;
      node.filhos.forEach((child, i) => visit(child, childIds[i], opId, node.eixo, phase));
    }
    visit(tree, `${board.id}:raiz`);
    const inputArea = fullTree ? stock.comprimento * stock.largura : area(useful(stock));
    const leafArea = leaves.reduce((n, l) => n + area(l), 0);
    ensure(Math.abs(inputArea - leafArea - sawdust) < Math.max(EPS, inputArea * 1e-10),
      "A sequência não conserva a área entre peças, sobras e serra.", 409);
    boards.push({ id: board.id, stock, blocoInicial: `${board.id}:raiz`,
      entrada: fullTree ? "chapa-bruta" : "area-util-preparada",
      preparacaoExternaIncluida: Boolean(fullTree), folhas: leaves,
      areaEntrada: inputArea, areaFolhas: leafArea, areaSerra: sawdust,
      unidades: board.pieces.map(p => p.unitId),
      empilhamento: { chapasPorPacote: 1, altura: stock.espessura, limite: controller.empilhamentoMaximo } });
  }
  const payload = { formato: "pontual-sequencia-geometrica-v1", unidade: "mm", planoId: record.id ?? null,
    versaoPlano: record.versao ?? null, versaoProjeto: record.projectVersion ?? null,
    projeto: record.projetoSnapshot ?? {}, pecas: record.pecasSnapshot, machine: record.machine,
    parametrosControlador: controller, boards, operacoes: operations, pendencias: issues,
    geometriaValidada: true, liberadoParaMaquina: false,
    convencao: "Origem superior esquerda do desenho; a cota local parte da borda do bloco e aponta o início da faixa consumida pela serra. Não é a referência do painel Titanium.",
    aviso: "Sequência para conferência. Não é um arquivo .lote nem autoriza execução na máquina. A aprovação no aplicativo não homologa o controlador." };
  return { ...payload, integridade: { algoritmo: "SHA-256", escopo: "JSON canônico sem o campo integridade", sha256: createHash("sha256").update(canonical(payload)).digest("hex") } };
}

export function sequenceCsv(packet) {
  // Evita fórmulas de planilha em códigos e identificadores vindos do usuário.
  const cell = value => '"' + String(value ?? "").replace(/^[=+@\-\t\r]/, m => "'" + m).replaceAll('"', '""') + '"';
  const rows = [["CONFERENCIA — NAO EXECUTAR NA TITANIUM", packet.integridade.sha256],
    ["Origem do desenho: superior esquerda. Cota local: início da faixa da serra em mm."],
    ["Ordem", "Chapa", "Operacao", "Bloco", "Depende de", "Eixo desenho", "Cota local mm", "Percurso passante mm", "Serra mm", "Saida 1", "Saida 2"]];
  for (const o of packet.operacoes) rows.push([o.ordem, o.chapa, o.operacao, o.bloco, o.dependeDe,
    o.eixoDesenho, o.posicaoLocal, o.percurso, o.serra, ...o.saidas.map(s => s.bloco)]);
  return "\uFEFF" + rows.map(row => row.map(cell).join(";")).join("\r\n") + "\r\n";
}
