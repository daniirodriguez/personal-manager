ALTER TABLE "Product"
ADD COLUMN "reservationReleaseDate" DATE,
ADD COLUMN "reservationReminder20SentAt" TIMESTAMP(3);

CREATE INDEX "Product_reservation_reminder_idx"
ON "Product" ("reservationReleaseDate")
WHERE "status" = 'RESERVA' AND "reservationReminder20SentAt" IS NULL;
