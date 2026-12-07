import { createHash } from "node:crypto";
import { ensure } from "../errors.js";
import { buildReport } from "../../public/report.js";
import { renderPlanPdf } from "./pdf.js";
import { renderLabelsPdf } from "./labels.js";
import { buildCutSequence, sequenceCsv } from "./cut-sequence.js";

// ZIP sem compressão: evita dependências e preserva os PDFs já comprimidos.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
export function zipFiles(files) {
  const local = [], central = [];
  let offset = 0;
  ensure(files.length > 0 && files.length < 100, "Quantidade de arquivos inválida.");
  const names = new Set();
  for (const { name, bytes } of files) {
    ensure(/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(name) && !names.has(name), "Nome de arquivo inválido.");
    names.add(name);
    const data = Buffer.from(bytes), filename = Buffer.from(name), crc = crc32(data);
    ensure(offset + data.length < 100 * 1024 * 1024, "Pacote excede 100 MB.");
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6); header.writeUInt16LE(33, 12); // 1980-01-01
    header.writeUInt32LE(crc, 14); header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22); header.writeUInt16LE(filename.length, 26);
    local.push(header, filename, data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x800, 8); entry.writeUInt16LE(33, 14);
    entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(filename.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, filename);
    offset += header.length + filename.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

export async function buildJobPackage(record, company) {
  ensure(record.projetoSnapshot && record.pecasSnapshot?.length,
    "Este plano antigo não preservou a ficha completa. Gere uma nova revisão.", 409);
  const sequence = buildCutSequence(record);
  const report = buildReport(record, record.projetoSnapshot, record.pecasSnapshot, company);
  ensure(report, "O plano não contém o desenho completo.", 409);
  const files = [
    { name: "plano.pdf", bytes: await renderPlanPdf(report) },
    { name: "etiquetas.pdf", bytes: await renderLabelsPdf(report) },
    { name: "sequencia-conferencia.json", bytes: JSON.stringify(sequence, null, 2) },
    { name: "sequencia-conferencia.csv", bytes: sequenceCsv(sequence) },
    { name: "LEIA-ME.txt", bytes: [
      "PONTUAL — PACOTE DE CONFERÊNCIA",
      `Plano: ${record.id} | Versão do plano: ${record.versao} | Revisão do projeto: ${record.projectVersion}`,
      `Situação: ${record.status}. A aprovação da revisão não homologa a integração com a máquina.`,
      "",
      "1. Compare peças, quantidades, medidas, veios, acabamento e espessura com o pedido original.",
      "2. Separe Rosa (Branco de uma face) de Branco. ISOPOR é um apelido: confira as dimensões cadastradas.",
      "3. Confira cada chapa e as sobras físicas disponíveis. Os cortes atravessam o bloco indicado na sequência.",
      "4. Imprima etiquetas em tamanho real (100%), papel 100 × 60 mm. As medidas das etiquetas estão em cm.",
      "5. Registre as sobras no sistema somente depois da produção e da conferência física.",
      "",
      "ESTE ZIP NÃO CONTÉM UM PROGRAMA TITANIUM. Não renomeie JSON/CSV para .lote.",
      "O arquivo sequencia-conferencia.json registra as limitações da sequência geométrica.",
      "A abertura no controlador e o corte piloto dependem de um exportador nativo validado.",
      "Os arquivos pertencem à mesma revisão salva; o manifesto identifica seus hashes SHA-256.",
      "",
    ].join("\r\n") },
  ];
  const manifest = {
    formato: "pontual-pacote-conferencia-v1", planoId: record.id, versao: record.versao,
    revisaoProjeto: record.projectVersion, status: record.status, geradoEm: new Date().toISOString(),
    liberadoParaMaquina: false, pendencias: sequence.pendencias,
    arquivos: files.map(({ name, bytes }) => ({ nome: name, bytes: Buffer.byteLength(bytes),
      sha256: createHash("sha256").update(bytes).digest("hex") })),
  };
  return zipFiles([...files, { name: "manifesto.json", bytes: JSON.stringify(manifest, null, 2) }]);
}
