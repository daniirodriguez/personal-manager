const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

const source = readFileSync(path.join(__dirname, '../lib/purchase-tax.ts'), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2017 },
})
const context = { exports: {} }
vm.runInNewContext(outputText, context)
const { calculatePurchaseTax } = context.exports

test('extracts included VAT rather than applying a percentage discount', () => {
  const result = calculatePurchaseTax(121, 'GENERAL_21')
  assert.equal(result.netPrice, 100)
  assert.equal(result.vat, 21)
  assert.equal(result.netPrice + 10 + 5, 115, 'extras and shipping retain their full cost')
})

test('supports fractional custom rates and rounds currency to cents', () => {
  const result = calculatePurchaseTax(123.45, 'CUSTOM_VAT', 7.5)
  assert.equal(result.netPrice, 114.84)
  assert.equal(result.vat, 8.61)
  assert.equal(Math.round((result.netPrice + result.vat) * 100), 12345)
})

for (const regime of ['REBU', 'IMPORT_EXEMPT', 'VAT_0', '', null, undefined]) {
  test(`keeps the full cost for ${String(regime)}`, () => {
    const result = calculatePurchaseTax(121, regime)
    assert.equal(result.netPrice, 121)
    assert.equal(result.vat, 0)
  })
}

test('accepts a custom zero rate and a zero purchase amount', () => {
  assert.equal(calculatePurchaseTax(121, 'CUSTOM_VAT', 0).netPrice, 121)
  assert.equal(calculatePurchaseTax(0, 'GENERAL_21').vat, 0)
})

for (const rate of [undefined, null, -1, 101, NaN, Infinity]) {
  test(`does not produce a net deduction for invalid custom rate ${String(rate)}`, () => {
    const result = calculatePurchaseTax(121, 'CUSTOM_VAT', rate)
    assert.equal(result.isValid, false)
    assert.equal(result.netPrice, 121)
    assert.equal(result.vat, 0)
  })
}
