-- CreateTable
CREATE TABLE "AppAsset" (
    "key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppAsset_pkey" PRIMARY KEY ("key")
);


-- Solo el backend (rol del servidor) accede a la tabla.
ALTER TABLE "AppAsset" ENABLE ROW LEVEL SECURITY;
