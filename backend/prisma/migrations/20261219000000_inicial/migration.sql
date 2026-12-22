-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Rol" AS ENUM ('ADMIN', 'CAJERO');

-- CreateEnum
CREATE TYPE "ModoVenta" AS ENUM ('CANTIDAD', 'BOLIVIANOS');

-- CreateEnum
CREATE TYPE "MetodoPago" AS ENUM ('EFECTIVO', 'QR');

-- CreateEnum
CREATE TYPE "EstadoPago" AS ENUM ('REGISTRADO_MANUAL', 'CONFIRMADO_BANCO');

-- CreateEnum
CREATE TYPE "EstadoVenta" AS ENUM ('VALIDA', 'ANULADA');

-- CreateEnum
CREATE TYPE "EstadoTurno" AS ENUM ('ABIERTO', 'CERRADO');

-- CreateEnum
CREATE TYPE "EstadoSolicitud" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA');

-- CreateTable
CREATE TABLE "Usuario" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "rol" "Rol" NOT NULL,
    "usuario" TEXT,
    "passwordHash" TEXT,
    "pinHash" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "intentosFallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueadoHasta" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TipoPan" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "precioCentavos" INTEGER NOT NULL,
    "vendajePorcentaje" INTEGER NOT NULL DEFAULT 0,
    "umbralVendajeCentavos" INTEGER NOT NULL DEFAULT 0,
    "panesPorLata" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TipoPan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cliente" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "celular" TEXT,
    "ciNit" TEXT,
    "direccionTienda" TEXT,
    "creadoPorId" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cliente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Turno" (
    "id" SERIAL NOT NULL,
    "cajeroId" INTEGER NOT NULL,
    "estado" "EstadoTurno" NOT NULL DEFAULT 'ABIERTO',
    "abiertoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "efectivoInicialCentavos" INTEGER NOT NULL,
    "cerradoEn" TIMESTAMP(3),
    "efectivoEsperadoCentavos" INTEGER,
    "efectivoContadoCentavos" INTEGER,
    "diferenciaCentavos" INTEGER,
    "observacionCierre" TEXT,

    CONSTRAINT "Turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venta" (
    "id" SERIAL NOT NULL,
    "turnoId" INTEGER NOT NULL,
    "cajeroId" INTEGER NOT NULL,
    "clienteId" INTEGER,
    "fechaNegocio" DATE NOT NULL,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "totalCentavos" INTEGER NOT NULL,
    "metodoPago" "MetodoPago" NOT NULL,
    "estadoPago" "EstadoPago" NOT NULL DEFAULT 'REGISTRADO_MANUAL',
    "estado" "EstadoVenta" NOT NULL DEFAULT 'VALIDA',

    CONSTRAINT "Venta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LineaVenta" (
    "id" SERIAL NOT NULL,
    "ventaId" INTEGER NOT NULL,
    "tipoPanId" INTEGER NOT NULL,
    "modo" "ModoVenta" NOT NULL,
    "valorIngresado" INTEGER NOT NULL,
    "precioCentavosSnapshot" INTEGER NOT NULL,
    "vendajePorcentajeSnapshot" INTEGER NOT NULL,
    "umbralVendajeSnapshot" INTEGER NOT NULL,
    "panesPagados" INTEGER NOT NULL,
    "panesVendaje" INTEGER NOT NULL,
    "panesEntregados" INTEGER NOT NULL,
    "montoCentavos" INTEGER NOT NULL,

    CONSTRAINT "LineaVenta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Carro" (
    "id" SERIAL NOT NULL,
    "fechaNegocio" DATE NOT NULL,
    "numeroDelDia" INTEGER NOT NULL,
    "tipoPanId" INTEGER NOT NULL,
    "latasCompletas" INTEGER NOT NULL,
    "panesPorLata" INTEGER NOT NULL,
    "panesUltimaLata" INTEGER NOT NULL DEFAULT 0,
    "totalPanes" INTEGER NOT NULL,
    "registradoPorId" INTEGER NOT NULL,
    "registradoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Carro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SolicitudAnulacion" (
    "id" SERIAL NOT NULL,
    "ventaId" INTEGER NOT NULL,
    "solicitadaPorId" INTEGER NOT NULL,
    "motivo" TEXT NOT NULL,
    "estado" "EstadoSolicitud" NOT NULL DEFAULT 'PENDIENTE',
    "resueltaPorId" INTEGER,
    "resueltaEn" TIMESTAMP(3),
    "comentarioAdmin" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SolicitudAnulacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Usuario_usuario_key" ON "Usuario"("usuario");

-- CreateIndex
CREATE UNIQUE INDEX "TipoPan_nombre_key" ON "TipoPan"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "Carro_fechaNegocio_numeroDelDia_key" ON "Carro"("fechaNegocio", "numeroDelDia");

-- AddForeignKey
ALTER TABLE "Cliente" ADD CONSTRAINT "Cliente_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Turno" ADD CONSTRAINT "Turno_cajeroId_fkey" FOREIGN KEY ("cajeroId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_turnoId_fkey" FOREIGN KEY ("turnoId") REFERENCES "Turno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_cajeroId_fkey" FOREIGN KEY ("cajeroId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venta" ADD CONSTRAINT "Venta_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaVenta" ADD CONSTRAINT "LineaVenta_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LineaVenta" ADD CONSTRAINT "LineaVenta_tipoPanId_fkey" FOREIGN KEY ("tipoPanId") REFERENCES "TipoPan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Carro" ADD CONSTRAINT "Carro_tipoPanId_fkey" FOREIGN KEY ("tipoPanId") REFERENCES "TipoPan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Carro" ADD CONSTRAINT "Carro_registradoPorId_fkey" FOREIGN KEY ("registradoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudAnulacion" ADD CONSTRAINT "SolicitudAnulacion_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "Venta"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudAnulacion" ADD CONSTRAINT "SolicitudAnulacion_solicitadaPorId_fkey" FOREIGN KEY ("solicitadaPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SolicitudAnulacion" ADD CONSTRAINT "SolicitudAnulacion_resueltaPorId_fkey" FOREIGN KEY ("resueltaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

