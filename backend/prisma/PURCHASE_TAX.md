# Tributación de compra

La migración `20261103120000_add_purchase_fiscal_data` añade campos opcionales al producto:

- `purchaseFiscalRegime`: `REBU`, `GENERAL_21`, `CUSTOM_VAT`, `IMPORT_EXEMPT` o `VAT_0`.
- `purchaseVatRate`: porcentaje entre 0 y 100, obligatorio solo para `CUSTOM_VAT`.

Los productos existentes conservan un régimen de compra nulo, sin cambiar sus importes.
`purchasePrice` sigue siendo el precio del producto con IVA incluido, sin envío ni extras.
La ficha calcula el IVA incluido y el coste neto del producto. Los importes brutos
siguen disponibles para el inventario y los indicadores de desembolsos existentes.

## Despliegue

Desde `backend`, aplicar la migración en la base de datos de destino antes de
arrancar el backend actualizado y publicar el frontend:

```sh
npx prisma migrate deploy
npx prisma generate
npm run build
```

La migración debe aplicarse en cada base de datos de destino antes de usar el
backend actualizado. Si faltan las columnas, la consulta de productos devuelve
un error 500. `npx prisma migrate status` permite comprobar si está pendiente.
