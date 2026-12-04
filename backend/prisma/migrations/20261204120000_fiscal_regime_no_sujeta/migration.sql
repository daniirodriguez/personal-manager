-- Nuevo régimen de venta: operación no sujeta al IVA español
-- (por ejemplo, entradas de eventos que se celebran fuera de España).
ALTER TYPE "FiscalRegime" ADD VALUE 'NO_SUJETA';
