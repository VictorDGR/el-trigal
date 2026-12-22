-- CreateEnum
CREATE TYPE "OrigenVenta" AS ENUM ('ONLINE', 'OFFLINE');

-- CreateEnum
CREATE TYPE "TipoSincronizacion" AS ENUM ('VENTA', 'CARRO');

-- AlterTable
ALTER TABLE "Carro" ADD COLUMN     "creadoEnDispositivo" TIMESTAMP(3),
ADD COLUMN     "relojDudoso" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sincronizadoEn" TIMESTAMP(3),
ADD COLUMN     "sincronizadoTrasCierre" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "uuid" TEXT;

-- AlterTable
ALTER TABLE "Turno" ADD COLUMN     "esAjuste" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Venta" ADD COLUMN     "creadaEnDispositivo" TIMESTAMP(3),
ADD COLUMN     "diferenciaPrecio" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "diferenciaPrecioCentavos" INTEGER,
ADD COLUMN     "origen" "OrigenVenta" NOT NULL DEFAULT 'ONLINE',
ADD COLUMN     "relojDudoso" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sincronizadaEn" TIMESTAMP(3),
ADD COLUMN     "sincronizadaTrasCierre" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "uuid" TEXT;

-- CreateTable
CREATE TABLE "HistorialPrecio" (
    "id" SERIAL NOT NULL,
    "tipoPanId" INTEGER NOT NULL,
    "precioCentavos" INTEGER NOT NULL,
    "vendajePorcentaje" INTEGER NOT NULL,
    "umbralVendajeCentavos" INTEGER NOT NULL,
    "vigenteDesde" TIMESTAMP(3) NOT NULL,
    "vigenteHasta" TIMESTAMP(3),
    "cambiadoPorId" INTEGER,

    CONSTRAINT "HistorialPrecio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SincronizacionRechazo" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoSincronizacion" NOT NULL,
    "uuid" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "motivo" TEXT NOT NULL,
    "cajeroId" INTEGER NOT NULL,
    "dispositivo" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resuelto" BOOLEAN NOT NULL DEFAULT false,
    "resueltoPorId" INTEGER,
    "resueltoEn" TIMESTAMP(3),
    "notaResolucion" TEXT,
    "ventaId" INTEGER,

    CONSTRAINT "SincronizacionRechazo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HistorialPrecio_tipoPanId_vigenteDesde_idx" ON "HistorialPrecio"("tipoPanId", "vigenteDesde");

-- CreateIndex
CREATE UNIQUE INDEX "SincronizacionRechazo_tipo_uuid_key" ON "SincronizacionRechazo"("tipo", "uuid");

-- CreateIndex
CREATE UNIQUE INDEX "Carro_uuid_key" ON "Carro"("uuid");

-- CreateIndex
CREATE UNIQUE INDEX "Venta_uuid_key" ON "Venta"("uuid");

-- AddForeignKey
ALTER TABLE "HistorialPrecio" ADD CONSTRAINT "HistorialPrecio_tipoPanId_fkey" FOREIGN KEY ("tipoPanId") REFERENCES "TipoPan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SincronizacionRechazo" ADD CONSTRAINT "SincronizacionRechazo_cajeroId_fkey" FOREIGN KEY ("cajeroId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- SPEC-015 §9: fila inicial del historial con el precio vigente de cada tipo de pan.
INSERT INTO "HistorialPrecio" ("tipoPanId", "precioCentavos", "vendajePorcentaje", "umbralVendajeCentavos", "vigenteDesde")
SELECT "id", "precioCentavos", "vendajePorcentaje", "umbralVendajeCentavos", TIMESTAMP '2000-01-01 00:00:00' FROM "TipoPan";
