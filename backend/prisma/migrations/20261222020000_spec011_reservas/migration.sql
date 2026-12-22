-- CreateEnum
CREATE TYPE "EstadoReserva" AS ENUM ('PENDIENTE', 'CONFIRMADA', 'ENTREGADA', 'CANCELADA', 'RECHAZADA', 'VENCIDA');

-- AlterTable
ALTER TABLE "ConfiguracionNegocio" ADD COLUMN     "reservaAnticipacionMin" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "reservaCancelarHastaMin" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "reservaCupoFuturo" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "reservaDiasMaximos" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "reservaMaxActivasPorDia" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "reservaMaxPanes" INTEGER NOT NULL DEFAULT 200,
ADD COLUMN     "reservaToleranciaMin" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "reservasActivas" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "Reserva" (
    "id" SERIAL NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "fechaRetiro" DATE NOT NULL,
    "retiroEn" TIMESTAMP(3) NOT NULL,
    "limiteEn" TIMESTAMP(3) NOT NULL,
    "estado" "EstadoReserva" NOT NULL DEFAULT 'PENDIENTE',
    "montoEstimadoCentavos" INTEGER NOT NULL,
    "nota" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmadaEn" TIMESTAMP(3),
    "confirmadaPorId" INTEGER,
    "cerradaEn" TIMESTAMP(3),
    "cerradaPorId" INTEGER,
    "motivo" TEXT,

    CONSTRAINT "Reserva_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineaReserva" (
    "id" SERIAL NOT NULL,
    "reservaId" INTEGER NOT NULL,
    "tipoPanId" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "panesEntregados" INTEGER NOT NULL,
    "precioCentavosSnapshot" INTEGER NOT NULL,
    "montoEstimadoCentavos" INTEGER NOT NULL,

    CONSTRAINT "LineaReserva_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reserva_fechaRetiro_estado_idx" ON "Reserva"("fechaRetiro", "estado");

-- CreateIndex
CREATE INDEX "Reserva_clienteId_fechaRetiro_idx" ON "Reserva"("clienteId", "fechaRetiro");

-- CreateIndex
CREATE INDEX "Reserva_estado_limiteEn_idx" ON "Reserva"("estado", "limiteEn");

-- CreateIndex
CREATE UNIQUE INDEX "LineaReserva_reservaId_tipoPanId_key" ON "LineaReserva"("reservaId", "tipoPanId");

-- AddForeignKey
ALTER TABLE "Reserva" ADD CONSTRAINT "Reserva_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reserva" ADD CONSTRAINT "Reserva_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reserva" ADD CONSTRAINT "Reserva_confirmadaPorId_fkey" FOREIGN KEY ("confirmadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reserva" ADD CONSTRAINT "Reserva_cerradaPorId_fkey" FOREIGN KEY ("cerradaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaReserva" ADD CONSTRAINT "LineaReserva_reservaId_fkey" FOREIGN KEY ("reservaId") REFERENCES "Reserva"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaReserva" ADD CONSTRAINT "LineaReserva_tipoPanId_fkey" FOREIGN KEY ("tipoPanId") REFERENCES "TipoPan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Cupo inicial para días futuros (SPEC-011, P2): 150 para hamburguesa, 300 para los demás tipos activos.
-- Solo llena la columna nueva; no toca otros datos.
UPDATE "ConfiguracionNegocio"
SET "reservaCupoFuturo" = COALESCE(
  (SELECT jsonb_object_agg("id"::text, CASE WHEN "nombre" ILIKE '%hamburgues%' THEN 150 ELSE 300 END)
   FROM "TipoPan" WHERE "activo"),
  '{}'::jsonb)
WHERE "reservaCupoFuturo" = '{}'::jsonb;
