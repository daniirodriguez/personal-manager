export type PurchaseFiscalRegime =
  | "REBU"
  | "GENERAL_21"
  | "CUSTOM_VAT"
  | "IMPORT_EXEMPT"
  | "VAT_0"
  | "NO_APTO" // IVA de la compra no deducible: coste íntegro, como en REBU

// The product price includes VAT. Shipping and extra costs are added separately.
export function calculatePurchaseTax(
  grossPrice: number,
  regime?: PurchaseFiscalRegime | "" | null,
  customRate?: number | null,
) {
  const rate = regime === "GENERAL_21" ? 21 : regime === "CUSTOM_VAT" ? customRate : 0
  const isValid = rate != null && Number.isFinite(rate) && rate >= 0 && rate <= 100
  if (!isValid) return { rate: null, vat: 0, netPrice: grossPrice, isValid: false }

  const vat = Math.round((grossPrice * rate / (100 + rate) + Number.EPSILON) * 100) / 100
  const netPrice = Math.round((grossPrice - vat + Number.EPSILON) * 100) / 100
  return { rate, vat, netPrice, isValid: true }
}
