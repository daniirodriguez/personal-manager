-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "receivedDate" TIMESTAMP(3),
ADD COLUMN     "returnDeadline" TIMESTAMP(3),
ADD COLUMN     "returnEligible" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "returnReminder3SentAt" TIMESTAMP(3),
ADD COLUMN     "returnReminder7SentAt" TIMESTAMP(3),
ADD COLUMN     "returnWindowDays" INTEGER;
