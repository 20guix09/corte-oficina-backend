import {edgeLegend} from "../../public/piece-details.js";
import PDFDocument from "pdfkit";
import { measure } from "../../public/report.js";
import { ensure } from "../errors.js";

// Uma página por unidade física. Referências de borda permanecem no cadastro original.
export function labelData(report) {
  const labels = report.boards.flatMap(b => b.pieces.map(p => ({
    unidadeId: p.unitId,
    referencia: p.identificacao,
    codigo: p.codigo,
    descricao: p.descricao,
    observacao: p.observacao || "",
    modulo: p.modulo || "",
    fitas: p.fitas || {},
    chapa: b.numero,
    totalChapas: report.boards.length,
    material: [b.stock.classificacao,b.nomeOperacional, b.stock.descricaoMaterial || [b.stock.fornecedor, b.stock.linha, b.stock.acabamento, b.stock.material].filter(Boolean).join(" · ")].filter(Boolean).join(" · "),
    espessura: b.stock.espessura,
    largura: p.larguraOriginal || p.w,
    comprimento: p.comprimentoOriginal || p.h,
    giro: Number.isFinite(p.larguraOriginal) && Number.isFinite(p.comprimentoOriginal)
      ? Math.abs(p.w - p.larguraOriginal) > 0.001 || Math.abs(p.h - p.comprimentoOriginal) > 0.001
      : null,
    bordas: p.bordas || "Não informadas",
  })));
  ensure(labels.length > 0 && labels.length <= 500, "Plano sem peças ou acima de 500 etiquetas.", 409);
  ensure(new Set(labels.map(p => p.unidadeId)).size === labels.length, "Plano com unidades repetidas. Gere outro plano.", 409);
  return labels;
}

// Desenho de referência nas dimensões originais, sem inferir veio ou fita de borda.
export function labelSketch(largura, comprimento) {
  ensure([largura, comprimento].every(n => Number.isFinite(n) && n > 0), "Peça com medidas inválidas para etiqueta.", 409);
  const scale = Math.min(64 / largura, 40 / comprimento);
  const w = largura * scale, h = comprimento * scale;
  return { x: 207 + (64 - w) / 2, y: 79 + (40 - h) / 2, w, h };
}

function drawSketch(doc, p, rich=false) {
  const {x, y, w, h} = labelSketch(p.largura, p.comprimento);
  doc.save().translate(0,rich?-25:0).strokeColor("#222222").fillColor("#222222").lineWidth(0.7);
  doc.rect(x, y, w, h).stroke();
  if(rich) {
    const {sides}=edgeLegend(p.fitas);
    doc.font('Helvetica-Bold').fontSize(5);
    for(const [side,px,py,width] of [['superior',x,y-7,w],['inferior',x,y+h+1,w],['esquerda',x+2,y+h/2-3,10],['direita',x+w+1,y+h/2-3,10]])
      if(sides[side])doc.text(sides[side],px,py,{width:Math.max(10,width),height:7,align:'center',lineBreak:false});
  }
  doc.font("Helvetica-Bold").fontSize(7.5)
    .text(`${measure(p.largura)} cm`, 205, 66, {width: 68, height: 10, align: "center", lineBreak: false});
  doc.moveTo(x, y - 3).lineTo(x, 77).moveTo(x + w, y - 3).lineTo(x + w, 77).stroke();
  doc.save().translate(194, 122).rotate(-90)
    .text(`${measure(p.comprimento)} cm`, 0, 0, {width: 46, height: 10, align: "center", lineBreak: false}).restore();
  doc.font("Helvetica").fontSize(5.5)
    .text("Referência · medidas originais", 187, 124, {width: 86, height: 8, align: "center", lineBreak: false});
  doc.restore();
}

export function renderLabelsPdf(report) {
  const labels = labelData(report), mm = 72 / 25.4;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({size: [100 * mm, 60 * mm], margin: 0, autoFirstPage: false,
      info: {Title: `Etiquetas - ${report.project.nome || "Projeto"}`, Author: report.company || "Corte Oficina"}}), chunks = [];
    doc.on("data", c => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    function text(value, y, size = 8, options = {}) {
      doc.font(options.bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor("#172f3a")
        .text(String(value ?? "").replace(/[\r\n\t]+/g, " "), 11, y, {
          width: 100 * mm - 22, height: 11, lineBreak: false, ellipsis: true, ...options,
        });
    }
    for (const [index, p] of labels.entries()) {
      doc.addPage();
      text(report.company || "Corte Oficina", 10, 10, {bold: true, width: 195});
      doc.font("Helvetica-Bold").fontSize(11).text(p.referencia, 213, 10, {width: 59, height: 14, align: "right", lineBreak: false, ellipsis: true});
      doc.moveTo(11, 25).lineTo(272, 25).lineWidth(0.5).strokeColor("#a2b3bc").stroke();
      text(`Cliente: ${report.project.cliente || report.importado.cliente || "Não informado"}`, 30);
      const rich=p.modulo || Object.values(p.fitas).some(Boolean);
      text(`Projeto: ${report.project.nome || "Não informado"}${rich?` · Pedido: ${report.project.pedido || report.importado.pedido || "—"}`:""}`, 42,rich?7:8,{width:rich?172:261});
      if(!rich)text(`Pedido: ${report.project.pedido || report.importado.pedido || "Não informado"}`,54);

      if(p.modulo || Object.values(p.fitas).some(Boolean)) {
        text(`Módulo: ${p.modulo || "Não informado"}`,65,7,{width:172,height:9});
        text(`Peça ${p.codigo} · ${p.descricao}`,52,8,{bold:true,width:172,height:13,lineBreak:true});
        // Módulo ocupa a linha abaixo da descrição, ao lado do desenho.
        text(`Material: ${p.material} · ${p.espessura} mm`,76,7,{width:172,height:13,lineBreak:true});
        text(`${measure(p.largura)} x ${measure(p.comprimento)} x ${measure(p.espessura)} cm`,90,9,{bold:true,width:172,height:12});
        drawSketch(doc,p,true);
        text(`Chapa ${p.chapa}/${p.totalChapas} · Giro no plano: ${p.giro ? "90 graus" : p.giro===null?"sem registro":"0 grau"}`,103,6,{width:172,height:8});
        const legend=edgeLegend(p.fitas);
        if(legend.names.length) legend.names.forEach((edge,i)=>text(`${edge.codigo}: ${edge.nome}`,112+i*8,6.5,{height:8}));
        else text(`Bordas (cadastro original): ${p.bordas}`,112,6.5,{height:27,lineBreak:true});
        if(p.observacao) {
          const note=`Obs.: ${p.observacao}`.replace(/[\r\n\t]+/g,' ');let size=7;
          doc.font('Helvetica-Bold');while(size>5&&doc.fontSize(size).heightOfString(note,{width:261})>18)size-=0.25;
          text(note,145,size,{bold:true,height:18,lineBreak:true});
        }
        text(`Rev. ${report.projectVersion ?? "?"} · ${report.status} · ${report.dateLabel} · ${index+1}/${labels.length}`,164,5,{height:6});
        continue;
      }
      text(`Peça ${p.codigo} · ${p.descricao}`, 69, 9, {bold: true, width: 172, height: 22, lineBreak: true});
      text(`Material: ${p.material} · ${p.espessura} mm`, p.observacao ? 91 : 94, 7.5, {width: 172, height: p.observacao ? 18 : 20, lineBreak: true});
      text(`${measure(p.largura)} x ${measure(p.comprimento)} x ${measure(p.espessura)} cm`, p.observacao ? 112 : 117, 10, {bold: true, width: 172, height: 13});
      drawSketch(doc, p);
      text(`Chapa ${p.chapa}/${p.totalChapas} · Giro no plano: ${p.giro === null ? "sem registro original" : p.giro ? "90 graus" : "0 grau"}`, p.observacao ? 125 : 134, 7, {width:p.observacao ? 172 : 261});
      text(`Bordas (cadastro original): ${p.bordas}`, p.observacao ? 135 : 145, 6.7, {height: p.observacao ? 9 : 12, lineBreak: true});
      if(p.observacao) {
        const note=`Obs.: ${p.observacao}`.replace(/[\r\n\t]+/g," ");
        let size=7;
        doc.font("Helvetica-Bold");
        while(size>5 && doc.fontSize(size).heightOfString(note,{width:261})>18)size-=0.25;
        text(note,145,size,{bold:true,height:18,lineBreak:true});
      }
      text(`Rev. ${report.projectVersion ?? "?"} · ${report.status} · ${report.dateLabel} · ${index + 1}/${labels.length}`, p.observacao ? 164 : 159, p.observacao ? 5 : 6, {height: p.observacao ? 6 : 8});
    }
    doc.end();
  });
}
