-- AlterTable
ALTER TABLE "ConfiguracionNegocio" ADD COLUMN     "reservaRecordatorioMin" INTEGER NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "LineaReserva" ADD COLUMN     "cantidadPedida" INTEGER;

-- AlterTable
ALTER TABLE "Reserva" ADD COLUMN     "confirmadaConCambios" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "listoA" TIMESTAMP(3),
ADD COLUMN     "notaCajera" TEXT,
ADD COLUMN     "ventaId" INTEGER;

-- AlterTable
ALTER TABLE "Venta" ADD COLUMN     "reservaId" INTEGER;

-- CreateTable
CREATE TABLE "HistorialReserva" (
    "id" SERIAL NOT NULL,
    "reservaId" INTEGER NOT NULL,
    "estadoAnterior" "EstadoReserva",
    "estadoNuevo" "EstadoReserva" NOT NULL,
    "usuarioId" INTEGER,
    "motivo" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistorialReserva_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HistorialReserva_reservaId_idx" ON "HistorialReserva"("reservaId");

-- CreateIndex
CREATE UNIQUE INDEX "Reserva_ventaId_key" ON "Reserva"("ventaId");

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_reservaId_fkey" FOREIGN KEY ("reservaId") REFERENCES "Reserva"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reserva" ADD CONSTRAINT "Reserva_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistorialReserva" ADD CONSTRAINT "HistorialReserva_reservaId_fkey" FOREIGN KEY ("reservaId") REFERENCES "Reserva"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistorialReserva" ADD CONSTRAINT "HistorialReserva_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

