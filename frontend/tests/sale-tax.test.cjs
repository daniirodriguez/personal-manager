const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

function loadHelper(name) {
  const source = readFileSync(path.join(__dirname, '../lib', `${name}.ts`), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
  })
  const context = { exports: {}, require: dependency => loadHelper(dependency) }
  vm.runInNewContext(outputText, context)
  return context.exports
}
const { calculateGrossProfit, calculateSaleTax } = loadHelper('sale-tax')
const sale = { purchasePrice: 121, sellPrice: 242, purchaseFiscalRegime: 'GENERAL_21', fiscalRegime: 'GENERAL_21' }

test('calculates net profit from purchase and sale VAT instead of a fixed discount', () => {
  assert.equal(calculateGrossProfit(sale), 121)
  assert.equal(calculateSaleTax(sale).netProfit, 100)
})

test('retains full shipping and extra costs', () => {
  const product = { ...sale, additionalPrice: 5, outboundShippingCost: 10 }
  assert.equal(calculateGrossProfit(product), 106)
  assert.equal(calculateSaleTax(product).netProfit, 85)
})

test('extracts REBU VAT from the positive margin', () => {
  const result = calculateSaleTax({ ...sale, purchaseFiscalRegime: 'REBU', fiscalRegime: 'REBU' })
  assert.equal(result.vat, 21)
  assert.equal(result.netProfit, 100)
})

test('keeps losses and zero profit rather than replacing them with gross profit', () => {
  assert.equal(calculateSaleTax({ ...sale, sellPrice: 121 }).netProfit, 0)
  assert.equal(calculateSaleTax({ ...sale, purchaseFiscalRegime: 'REBU', fiscalRegime: 'REBU', sellPrice: 100 }).netProfit, -21)
})

test('requires both purchase and sale taxation for ordinary sales', () => {
  assert.equal(calculateSaleTax({ ...sale, purchaseFiscalRegime: null }), null)
  assert.equal(calculateSaleTax({ ...sale, fiscalRegime: null }), null)
  assert.equal(calculateSaleTax({ ...sale, fiscalRegime: 'UNKNOWN' }), null)
  assert.equal(calculateSaleTax({ ...sale, purchaseFiscalRegime: 'CUSTOM_VAT', purchaseVatRate: null }), null)
})

test('supports custom purchase rates and sales without VAT', () => {
  const result = calculateSaleTax({ ...sale, purchasePrice: 110, sellPrice: 210, purchaseFiscalRegime: 'CUSTOM_VAT', purchaseVatRate: 10, fiscalRegime: 'EXPORTACION' })
  assert.equal(result.netProfit, 110)
})

test('uses the existing cash convention consistently with the item sheet', () => {
  const result = calculateSaleTax({ ...sale, fiscalRegime: null, sellPlatform: 'Efectivo' })
  assert.equal(result.netProfit, 142)
})

test('a mixed monthly total sums net amounts and falls back to gross per operation', () => {
  const products = [sale, { ...sale, sellPrice: 121 }, { purchasePrice: 10, sellPrice: 55 },
    { ...sale, purchasePrice: 121, sellPrice: 100, purchaseFiscalRegime: 'REBU', fiscalRegime: 'REBU' }]
  const total = products.reduce((sum, p) => sum + (calculateSaleTax(p)?.netProfit ?? calculateGrossProfit(p)), 0)
  assert.equal(total, 124)
})

test('sums the cents displayed in each sheet without accumulated hidden fractions', () => {
  const product = { ...sale, purchasePrice: 100, sellPrice: 130, purchaseFiscalRegime: 'REBU', fiscalRegime: 'REBU' }
  const net = calculateSaleTax(product).netProfit
  assert.equal(net, 24.79)
  assert.equal((net * 3).toFixed(2), '74.37')
})
