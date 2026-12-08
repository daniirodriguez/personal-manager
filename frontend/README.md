# Frontend

Aplicación web del ERP, hecha con Next.js (App Router), React y Tailwind CSS.

```bash
cp .env.example .env.local
npm install
npm run dev        # http://localhost:3001
```

- `app/`: páginas (Inicio, Negocio, Finanzas, Inversiones).
- `components/`: interfaz. `components/ui` son componentes base de shadcn/ui.
- `lib/`: cliente de la API y de Supabase, cálculos fiscales, generación de PDF e importación de Excel.
- `tests/`: pruebas de los cálculos de IVA (`npm run test:sale-tax`, `npm run test:purchase-tax`).

Consulta el [README principal](../README.md) para la visión general.
