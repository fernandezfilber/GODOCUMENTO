import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";
import { env } from "../config/env";

export interface ContractPdfInput {
  contractNumber: string;
  title: string;
  companyName: string;
  companyRuc: string;
  companyAddress?: string | null;
  companyPhone?: string | null;
  companyEmail?: string | null;
  primaryColor?: string;
  clientName: string;
  clientDocType: string;
  clientDocNumber: string;
  clientEmail: string;
  serviceType: string;
  serviceDescription: string;
  amount: string;
  currency: string;
  durationMonths: number;
  clauses: Array<{ title: string; body: string }>;
  hasWatermark: boolean;
  signature?: {
    signerName: string;
    signedAt: string;
    evidenceHash: string;
  } | null;
}

export async function generateContractPdfFile(
  storageFileName: string,
  input: ContractPdfInput
): Promise<{ fullPath: string; sizeBytes: number }> {
  const pdfDir = path.resolve(env.STORAGE_DIR, "pdfs");
  await fs.promises.mkdir(pdfDir, { recursive: true });
  const fullPath = path.join(pdfDir, storageFileName);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const stream = fs.createWriteStream(fullPath);

    doc.pipe(stream);

    const accent = /^#[0-9A-Fa-f]{6}$/.test(input.primaryColor || "")
      ? input.primaryColor!
      : "#1D4ED8";

    // Header bar
    doc.rect(50, 45, 495, 64).fill(accent);
    doc
      .fillColor("#FFFFFF")
      .fontSize(16)
      .font("Helvetica-Bold")
      .text(input.companyName.toUpperCase(), 65, 58, { width: 320 });
    doc
      .fontSize(9.5)
      .font("Helvetica")
      .text(`RUC: ${input.companyRuc}`, 65, 80);
    doc
      .fontSize(10)
      .font("Helvetica-Bold")
      .text(input.contractNumber, 395, 62, { width: 135, align: "right" });
    doc
      .fontSize(8.5)
      .font("Helvetica")
      .text("goDocumento", 395, 80, { width: 135, align: "right" });

    if (input.hasWatermark) {
      doc.save();
      doc
        .rotate(-35, { origin: [300, 420] })
        .fontSize(44)
        .fillColor("#E2E8F0")
        .opacity(0.45)
        .text("BORRADOR / PLAN GRATIS", 90, 400, { align: "center" });
      doc.restore();
    }

    doc.opacity(1).fillColor("#0F172A");
    doc.y = 130;

    // Title
    doc
      .font("Helvetica-Bold")
      .fontSize(15)
      .text(input.title.toUpperCase(), { align: "center" });
    doc.moveDown(0.8);

    // Client & Service box
    const boxY = doc.y;
    doc
      .roundedRect(50, boxY, 495, 92, 6)
      .fillAndStroke("#F8FAFC", "#CBD5E1");
    doc.fillColor("#1E293B").fontSize(10).font("Helvetica-Bold");
    doc.text("DATOS DEL CLIENTE Y SERVICIO", 64, boxY + 12);
    doc.font("Helvetica").fontSize(9.5);
    doc.text(`Cliente: ${input.clientName}`, 64, boxY + 30);
    doc.text(`${input.clientDocType}: ${input.clientDocNumber}`, 64, boxY + 46);
    doc.text(`Correo: ${input.clientEmail}`, 64, boxY + 62);
    doc.text(`Servicio: ${input.serviceType}`, 300, boxY + 30, { width: 230 });
    doc.text(`Monto: ${input.currency} ${input.amount}`, 300, boxY + 46);
    doc.text(`Vigencia: ${input.durationMonths} meses`, 300, boxY + 62);

    doc.y = boxY + 112;
    doc.fillColor("#0F172A");

    if (input.serviceDescription) {
      doc.font("Helvetica-Bold").fontSize(10.5).text("Descripción del Servicio");
      doc.moveDown(0.25);
      doc.font("Helvetica").fontSize(9.5).text(input.serviceDescription, { align: "justify" });
      doc.moveDown(0.8);
    }

    for (const clause of input.clauses) {
      doc.font("Helvetica-Bold").fontSize(10.5).fillColor(accent).text(clause.title);
      doc.moveDown(0.2);
      doc.font("Helvetica").fontSize(9.5).fillColor("#1E293B").text(clause.body, {
        align: "justify",
      });
      doc.moveDown(0.7);
    }

    doc.moveDown(1.4);
    const sigY = Math.min(doc.y, 700);
    doc.strokeColor("#94A3B8").lineWidth(1);
    doc.moveTo(70, sigY + 40).lineTo(240, sigY + 40).stroke();
    doc.moveTo(335, sigY + 40).lineTo(505, sigY + 40).stroke();

    doc.fontSize(9).fillColor("#334155");
    doc.text(input.companyName, 70, sigY + 46, { width: 170, align: "center" });
    doc.text(`RUC ${input.companyRuc}`, 70, sigY + 58, { width: 170, align: "center" });

    doc.text(input.clientName, 335, sigY + 46, { width: 170, align: "center" });
    doc.text(`${input.clientDocType} ${input.clientDocNumber}`, 335, sigY + 58, {
      width: 170,
      align: "center",
    });

    if (input.signature) {
      doc
        .fontSize(8)
        .fillColor("#059669")
        .text(
          `Firmado electrónicamente (Firma Simple) por ${input.signature.signerName} el ${input.signature.signedAt} | Hash: ${input.signature.evidenceHash.slice(0, 20)}...`,
          50,
          sigY + 80,
          { align: "center", width: 495 }
        );
    }

    doc.end();

    stream.on("finish", async () => {
      try {
        const stat = await fs.promises.stat(fullPath);
        resolve({ fullPath, sizeBytes: stat.size });
      } catch (e) {
        reject(e);
      }
    });
    stream.on("error", reject);
  });
}
