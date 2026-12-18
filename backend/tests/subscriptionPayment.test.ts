import { describe, expect, it } from "vitest";
import { isEligibleApprovedPayment } from "../src/lib/subscriptionPayment";
import { MercadoPagoPayment } from "../src/lib/mercadoPago";

const approvedPayment: MercadoPagoPayment = {
  id: 194839686415,
  status: "approved",
  external_reference: "checkout-reference",
  transaction_amount: 19.9,
  currency_id: "PEN",
  transaction_details: { net_received_amount: 17.9 },
};

describe("approved subscription payment eligibility", () => {
  it("allows a matching approved payment to recover a previously rejected checkout", () => {
    expect(
      isEligibleApprovedPayment(approvedPayment, { amount: 19.9, status: "REJECTED" })
    ).toBe(true);
  });

  it("does not mistake the net payout for the amount charged to the customer", () => {
    expect(
      isEligibleApprovedPayment(approvedPayment, { amount: 17.9, status: "REJECTED" })
    ).toBe(false);
  });

  it("does not recover rejected checkouts when the amount or currency does not match", () => {
    expect(
      isEligibleApprovedPayment(approvedPayment, { amount: 39.9, status: "REJECTED" })
    ).toBe(false);
    expect(
      isEligibleApprovedPayment(
        { ...approvedPayment, currency_id: "USD" },
        { amount: 19.9, status: "REJECTED" }
      )
    ).toBe(false);
  });

  it("does not reactivate payments already approved or refunded", () => {
    expect(
      isEligibleApprovedPayment(approvedPayment, { amount: 19.9, status: "APPROVED" })
    ).toBe(false);
    expect(
      isEligibleApprovedPayment(approvedPayment, { amount: 19.9, status: "REFUNDED" })
    ).toBe(false);
  });
});
