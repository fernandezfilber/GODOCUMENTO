import fs from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { decodeSignatureImage, generateContractPdfFile } from "../src/lib/pdf";

const signaturePng =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("contract PDF signatures", () => {
  it("accepts supported signature images and rejects malformed data URLs", () => {
    expect(decodeSignatureImage(signaturePng)).not.toBeNull();
    expect(decodeSignatureImage("data:image/gif;base64,AAAA")).toBeNull();
    expect(decodeSignatureImage("not-an-image")).toBeNull();
  });

  it("embeds signature images into the generated PDF", async () => {
    const fileName = `signature-test-${Date.now()}.pdf`;
    const result = await generateContractPdfFile(fileName, {
      contractNumber: "GD-TEST-0001",
      title: "Test Contract",
      companyName: "Example Company",
      companyRuc: "00000000000",
      clientName: "Example Client",
      clientDocType: "DNI",
      clientDocNumber: "12345678",
      clientEmail: "client@example.com",
      serviceType: "Testing",
      serviceDescription: "",
      amount: "10.00",
      currency: "PEN",
      durationMonths: 1,
      clauses: [],
      hasWatermark: false,
      signatures: [
        {
          signerName: "Company Signer",
          signerEmail: "owner@example.com",
          signatureImageData: signaturePng,
          signedAt: "2026-01-01T12:00:00.000Z",
          evidenceHash: "a".repeat(64),
          method: "DRAW",
        },
        {
          signerName: "Client Signer",
          signerEmail: "client@example.com",
          signatureImageData: signaturePng,
          signedAt: "2026-01-01T12:05:00.000Z",
          evidenceHash: "b".repeat(64),
          method: "DRAW",
        },
      ],
    });

    try {
      const pdf = await fs.readFile(result.fullPath);
      expect(pdf.toString("latin1")).toContain("/Subtype /Image");
    } finally {
      await fs.unlink(result.fullPath);
    }
  });
});
