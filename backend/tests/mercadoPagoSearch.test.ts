import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Mercado Pago payment lookup by reference", () => {
  it("uses the authenticated API and fetches the exact matching payment", async () => {
    vi.stubEnv("MERCADO_PAGO_ACCESS_TOKEN", "test-access-token");
    vi.resetModules();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [{ id: 12345, external_reference: "reference-1", status: "approved" }],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 12345,
            status: "approved",
            external_reference: "reference-1",
            transaction_amount: 19.9,
            currency_id: "PEN",
          }),
          { status: 200 }
        )
      );

    const { findMercadoPagoPaymentByReference } = await import("../src/lib/mercadoPago");
    const payment = await findMercadoPagoPaymentByReference("reference-1");

    expect(payment?.id).toBe(12345);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const searchUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(searchUrl.searchParams.get("external_reference")).toBe("reference-1");
    expect(searchUrl.searchParams.get("sort")).toBe("date_created");
    expect(searchUrl.searchParams.get("criteria")).toBe("desc");
    expect(searchUrl.searchParams.get("range")).toBe("date_created");
    expect(searchUrl.searchParams.get("begin_date")).toBe("NOW-12MONTHS");
    expect(searchUrl.searchParams.get("end_date")).toBe("NOW");
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
      Authorization: "Bearer test-access-token",
    });
    expect(String(fetchMock.mock.calls[1][0])).toContain("/v1/payments/12345");
  });

  it("does not fetch or return a payment when the reference is absent", async () => {
    vi.stubEnv("MERCADO_PAGO_ACCESS_TOKEN", "test-access-token");
    vi.resetModules();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [] }), { status: 200 })
      );

    const { findMercadoPagoPaymentByReference } = await import("../src/lib/mercadoPago");

    await expect(findMercadoPagoPaymentByReference("unknown-reference")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
