import { calculatePurchaseTax, type PurchaseFiscalRegime } from "./purchase-tax"

export interface SaleTaxProduct {
  purchasePrice?: number | null
  additionalPrice?: number | null
  outboundShippingCost?: number | null
  sellPrice?: number | null
  purchaseFiscalRegime?: PurchaseFiscalRegime | "" | null
  purchaseVatRate?: number | null
  fiscalRegime?: string | null
  sellPlatform?: string | null
}

export function calculateGrossProfit(product: SaleTaxProduct) {
  return (
    Number(product.sellPrice ?? 0) -
    Number(product.purchasePrice ?? 0) -
    Number(product.additionalPrice ?? 0) -
    Number(product.outboundShippingCost ?? 0)
  )
}

function roundMoney(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

// Both the sheet and the monthly chart use the same calculation.
// Missing taxation returns null so the caller can use gross profit.
export function calculateSaleTax(
  product: SaleTaxProduct,
  isCash = product.sellPlatform?.toLowerCase() === "efectivo",
) {
  if (product.sellPrice == null || !product.purchaseFiscalRegime) return null
  const purchasePrice = Number(product.purchasePrice ?? 0)
  const salePrice = Number(product.sellPrice)
  const purchaseTax = calculatePurchaseTax(
    purchasePrice,
    product.purchaseFiscalRegime,
    product.purchaseVatRate,
  )
  if (!purchaseTax.isValid) return null
  const netTotalCost =
    purchaseTax.netPrice +
    Number(product.additionalPrice ?? 0) +
    Number(product.outboundShippingCost ?? 0)

  // Convención operativa solicitada para el ERP: cobros en efectivo se muestran
  // sin desglose de IVA y el beneficio se calcula como venta menos costes registrados.
  // El medio de cobro, por sí solo, no determina legalmente el régimen de IVA.
  if (isCash) {
    return {
      vat: 0,
      description: "IVA desglosado (criterio interno para efectivo)",
      warning:
        "Según el criterio configurado en este ERP, el cobro en efectivo se muestra con IVA desglosado de 0 €. Recuerda que fiscalmente pagar en efectivo no exime por sí solo de aplicar el IVA que corresponda.",
      netProfit: roundMoney(salePrice - netTotalCost),
    }
  }

  if (!product.fiscalRegime) return null

  let vat = 0
  let description = ""
  let warning = ""

  switch (product.fiscalRegime) {
    case "REBU": {
      const positiveMargin = Math.max(0, salePrice - purchasePrice)
      vat = positiveMargin * (21 / 121)
      description = "IVA incluido en el margen REBU (21 %)"
      warning =
        "En REBU el IVA se calcula sobre el margen positivo de la operación, no sobre el precio total de venta."
      break
    }
    case "GENERAL_21":
      vat = salePrice * (21 / 121)
      description = "IVA incluido en el precio de venta (21 %)"
      warning =
        "El beneficio utiliza el coste de compra sin el IVA desglosado indicado. Los gastos extra y el envío se conservan íntegros."
      break
    case "GENERAL_10":
      vat = salePrice * (10 / 110)
      description = "IVA incluido en el precio de venta (10 %)"
      warning =
        "El beneficio utiliza el coste de compra sin el IVA desglosado indicado. Los gastos extra y el envío se conservan íntegros."
      break
    case "INTRACOMUNITARIA":
      vat = 0
      description = "IVA de venta estimado"
      warning =
        "Se muestra 0 € como estimación provisional. El tratamiento depende del tipo de operación, del cliente y de las obligaciones aplicables."
      break
    case "NO_APTO":
      vat = 0
      description = "Venta personal"
      warning = "Venta «No apto»: algo tuyo que no es del negocio. No lleva factura ni cuenta en el IVA ni en las exportaciones."
      break
    case "NO_SUJETA":
      vat = 0
      description = "Sin IVA español"
      warning = "Operación no sujeta: se realiza fuera del territorio del IVA español (por ejemplo, un evento en el extranjero)."
      break
    case "EXPORTACION":
      vat = 0
      description = "IVA de venta estimado"
      warning =
        "Se muestra 0 € como estimación provisional. La exención depende de que la operación y su documentación cumplan los requisitos fiscales."
      break
    default:
      return null
  }

  return {
    vat,
    description,
    warning,
    netProfit: roundMoney(salePrice - netTotalCost - vat),
  }
}
