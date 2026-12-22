-- AlterEnum
ALTER TYPE "Rol" ADD VALUE 'CLIENTE';

-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "correo" TEXT,
ADD COLUMN     "googleSub" TEXT;

-- CreateTable
CREATE TABLE "PerfilCliente" (
    "id" SERIAL NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "celular" TEXT NOT NULL,
    "nombreTienda" TEXT NOT NULL,
    "clienteId" INTEGER,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PerfilCliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SolicitudVinculo" (
    "id" SERIAL NOT NULL,
    "perfilId" INTEGER NOT NULL,
    "nota" TEXT,
    "estado" "EstadoSolicitud" NOT NULL DEFAULT 'PENDIENTE',
    "clienteId" INTEGER,
    "resueltaPorId" INTEGER,
    "resueltaEn" TIMESTAMP(3),
    "comentarioAdmin" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SolicitudVinculo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PerfilCliente_usuarioId_key" ON "PerfilCliente"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "PerfilCliente_clienteId_key" ON "PerfilCliente"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_correo_key" ON "Usuario"("correo");

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_googleSub_key" ON "Usuario"("googleSub");

-- AddForeignKey
ALTER TABLE "PerfilCliente" ADD CONSTRAINT "PerfilCliente_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerfilCliente" ADD CONSTRAINT "PerfilCliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudVinculo" ADD CONSTRAINT "SolicitudVinculo_perfilId_fkey" FOREIGN KEY ("perfilId") REFERENCES "PerfilCliente"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudVinculo" ADD CONSTRAINT "SolicitudVinculo_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudVinculo" ADD CONSTRAINT "SolicitudVinculo_resueltaPorId_fkey" FOREIGN KEY ("resueltaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

