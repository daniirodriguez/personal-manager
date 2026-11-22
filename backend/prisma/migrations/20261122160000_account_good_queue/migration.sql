-- «Buena cola»: marca rápida para las cuentas de Ticketmaster que últimamente dan buenas colas.
ALTER TABLE "Account" ADD COLUMN "goodQueue" BOOLEAN NOT NULL DEFAULT false;
