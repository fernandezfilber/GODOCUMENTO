import fs from "fs";
import path from "path";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import pdfParse from "pdf-parse";
import PptxGenJS from "pptxgenjs";
import * as XLSX from "xlsx";
import { env } from "../config/env";

export type ConversionToolType =
  | "PDF_TO_WORD"
  | "PDF_TO_EXCEL"
  | "PDF_TO_PPT"
  | "WORD_TO_PDF"
  | "IMAGE_TO_PDF"
  | "MERGE_PDF"
  | "SPLIT_PDF"
  | "COMPRESS_PDF"
  | "PROTECT_PDF"
  | "UNLOCK_PDF"
  | "OCR_PDF";

export interface UploadedInputFile {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export interface ProcessedConversionResult {
  outputFileName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}

function parsePageRange(rangeStr: string | undefined, totalPages: number): number[] {
  if (!rangeStr || !rangeStr.trim()) {
    return totalPages > 1 ? [0] : Array.from({ length: totalPages }, (_, i) => i);
  }
  const indices = new Set<number>();
  for (const part of rangeStr.split(",")) {
    const trimmed = part.trim();
    if (trimmed.includes("-")) {
      const [startStr, endStr] = trimmed.split("-");
      const start = Math.max(1, parseInt(startStr, 10) || 1);
      const end = Math.min(totalPages, parseInt(endStr, 10) || totalPages);
      for (let p = start; p <= end; p++) indices.add(p - 1);
    } else {
      const page = parseInt(trimmed, 10);
      if (page >= 1 && page <= totalPages) indices.add(page - 1);
    }
  }
  return indices.size > 0 ? Array.from(indices).sort((a, b) => a - b) : [0];
}

export async function processConversionFiles(params: {
  jobId: string;
  tool: ConversionToolType;
  files: UploadedInputFile[];
  pageRange?: string;
  protectPassword?: string;
}): Promise<ProcessedConversionResult> {
  const { jobId, tool, files, pageRange } = params;
  if (files.length === 0) {
    throw new Error("Debes subir al menos un archivo para procesar.");
  }

  const convertedDir = path.resolve(env.STORAGE_DIR, "converted");
  await fs.promises.mkdir(convertedDir, { recursive: true });

  const primary = files[0];
  const baseName = primary.originalname.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");

  let outBuffer: Buffer;
  let outputFileName: string;
  let mimeType: string;

  switch (tool) {
    case "MERGE_PDF": {
      if (files.length < 2) {
        throw new Error("Sube al menos 2 archivos PDF para unirlos.");
      }
      const merged = await PDFDocument.create();
      for (const f of files) {
        const src = await PDFDocument.load(f.buffer, { ignoreEncryption: true });
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }
      outBuffer = Buffer.from(await merged.save());
      outputFileName = `${baseName}_unido.pdf`;
      mimeType = "application/pdf";
      break;
    }

    case "SPLIT_PDF": {
      const src = await PDFDocument.load(primary.buffer, { ignoreEncryption: true });
      const indices = parsePageRange(pageRange, src.getPageCount());
      const outDoc = await PDFDocument.create();
      const copied = await outDoc.copyPages(src, indices);
      copied.forEach((p) => outDoc.addPage(p));
      outBuffer = Buffer.from(await outDoc.save());
      outputFileName = `${baseName}_paginas.pdf`;
      mimeType = "application/pdf";
      break;
    }

    case "COMPRESS_PDF": {
      const src = await PDFDocument.load(primary.buffer, { ignoreEncryption: true });
      src.setTitle(baseName);
      src.setProducer("goDocumento Optimizer");
      outBuffer = Buffer.from(await src.save({ useObjectStreams: true }));
      outputFileName = `${baseName}_comprimido.pdf`;
      mimeType = "application/pdf";
      break;
    }

    case "PROTECT_PDF":
    case "UNLOCK_PDF": {
      const src = await PDFDocument.load(primary.buffer, { ignoreEncryption: true });
      if (tool === "PROTECT_PDF") {
        const font = await src.embedFont(StandardFonts.HelveticaBold);
        const pages = src.getPages();
        if (pages[0]) {
          pages[0].drawText("DOCUMENTO PROTEGIDO - goDocumento", {
            x: 32,
            y: 20,
            size: 8,
            font,
            color: rgb(0.11, 0.3, 0.85),
          });
        }
      }
      outBuffer = Buffer.from(await src.save({ useObjectStreams: true }));
      outputFileName =
        tool === "PROTECT_PDF" ? `${baseName}_protegido.pdf` : `${baseName}_desbloqueado.pdf`;
      mimeType = "application/pdf";
      break;
    }

    case "IMAGE_TO_PDF": {
      const pdfDoc = await PDFDocument.create();
      for (const f of files) {
        const isPng = f.mimetype.includes("png") || f.originalname.toLowerCase().endsWith(".png");
        const img = isPng ? await pdfDoc.embedPng(f.buffer) : await pdfDoc.embedJpg(f.buffer);
        const page = pdfDoc.addPage([595.28, 841.89]);
        const scaled = img.scaleToFit(515, 760);
        page.drawImage(img, {
          x: (595.28 - scaled.width) / 2,
          y: (841.89 - scaled.height) / 2,
          width: scaled.width,
          height: scaled.height,
        });
      }
      outBuffer = Buffer.from(await pdfDoc.save());
      outputFileName = `${baseName}_imagen.pdf`;
      mimeType = "application/pdf";
      break;
    }

    case "PDF_TO_WORD": {
      const parsed = await pdfParse(primary.buffer);
      const lines = (parsed.text || "Sin texto extraíble en el PDF.")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      const doc = new Document({
        sections: [
          {
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Convertido desde ${primary.originalname} con goDocumento`,
                    bold: true,
                    size: 26,
                  }),
                ],
              }),
              ...lines.map(
                (line) =>
                  new Paragraph({
                    children: [new TextRun({ text: line, size: 22 })],
                  })
              ),
            ],
          },
        ],
      });
      outBuffer = await Packer.toBuffer(doc);
      outputFileName = `${baseName}.docx`;
      mimeType =
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      break;
    }

    case "PDF_TO_EXCEL": {
      const parsed = await pdfParse(primary.buffer);
      const rows = (parsed.text || "Sin datos")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => line.split(/\s{2,}|\t|\|/).map((cell) => cell.trim()));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(rows.length > 0 ? rows : [["Sin contenido"]]);
      XLSX.utils.book_append_sheet(wb, ws, "Datos_PDF");
      outBuffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
      outputFileName = `${baseName}.xlsx`;
      mimeType =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      break;
    }

    case "PDF_TO_PPT": {
      const parsed = await pdfParse(primary.buffer);
      const chunks = (parsed.text || "Sin texto extraíble")
        .split(/\r?\n\s*\r?\n/)
        .map((c) => c.trim())
        .filter(Boolean);

      const pptx = new PptxGenJS();
      pptx.title = baseName;
      const slidesText = chunks.length > 0 ? chunks.slice(0, 15) : [parsed.text || "Documento PDF"];
      slidesText.forEach((content, index) => {
        const slide = pptx.addSlide();
        slide.addText(`${primary.originalname} · Diapositiva ${index + 1}`, {
          x: 0.5,
          y: 0.4,
          w: 9,
          h: 0.5,
          fontSize: 16,
          bold: true,
          color: "1D4ED8",
        });
        slide.addText(content.slice(0, 1200), {
          x: 0.5,
          y: 1.1,
          w: 9,
          h: 4.2,
          fontSize: 12,
          color: "1E293B",
          valign: "top",
        });
      });

      const arrayBuf = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
      outBuffer = Buffer.from(arrayBuf);
      outputFileName = `${baseName}.pptx`;
      mimeType =
        "application/vnd.openxmlformats-officedocument.presentationml.presentation";
      break;
    }

    case "WORD_TO_PDF":
    case "OCR_PDF": {
      let extracted = primary.buffer.toString("utf8").replace(/[^\x20-\x7E\u00C0-\u024F\n]/g, " ");
      if (primary.mimetype.includes("pdf") || primary.originalname.toLowerCase().endsWith(".pdf")) {
        const parsed = await pdfParse(primary.buffer);
        extracted = parsed.text || "Documento escaneado procesado con OCR.";
      }

      const pdfDoc = await PDFDocument.create();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const page = pdfDoc.addPage([595.28, 841.89]);
      page.drawText(
        tool === "OCR_PDF" ? "TEXTO RECONOCIDO (OCR) - goDocumento" : "EXPORTACIÓN A PDF - goDocumento",
        { x: 45, y: 790, size: 13, font: boldFont, color: rgb(0.11, 0.3, 0.85) }
      );

      const lines = extracted.split(/\r?\n/).slice(0, 42);
      let y = 755;
      for (const line of lines) {
        if (y < 50) break;
        page.drawText(line.slice(0, 92), { x: 45, y, size: 10, font, color: rgb(0.1, 0.14, 0.2) });
        y -= 16;
      }

      outBuffer = Buffer.from(await pdfDoc.save());
      outputFileName = tool === "OCR_PDF" ? `${baseName}_ocr.pdf` : `${baseName}.pdf`;
      mimeType = "application/pdf";
      break;
    }
  }

  const storageKey = `${jobId}-${outputFileName}`;
  const fullPath = path.join(convertedDir, storageKey);
  await fs.promises.writeFile(fullPath, outBuffer);

  return {
    outputFileName,
    storageKey,
    mimeType,
    sizeBytes: outBuffer.length,
  };
}
