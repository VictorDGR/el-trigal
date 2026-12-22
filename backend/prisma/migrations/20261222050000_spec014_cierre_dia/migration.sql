-- CreateEnum
CREATE TYPE "EstadoCierre" AS ENUM ('VIGENTE', 'REABIERTO');

-- CreateEnum
CREATE TYPE "EstadoAnalisis" AS ENUM ('PENDIENTE', 'VALIDADO', 'REQUIERE_REVISION', 'NO_RECIBIDO');

-- AlterTable
ALTER TABLE "ConfiguracionAutomatizacion" ADD COLUMN     "maxResumenesParcialesPorDia" INTEGER NOT NULL DEFAULT 2;

-- CreateTable
CREATE TABLE "CierreDia" (
    "id" SERIAL NOT NULL,
    "fecha" DATE NOT NULL,
    "version" INTEGER NOT NULL,
    "estado" "EstadoCierre" NOT NULL DEFAULT 'VIGENTE',
    "forzado" BOOLEAN NOT NULL DEFAULT false,
    "consolidado" JSONB NOT NULL,
    "creadoPorId" INTEGER,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reabiertoEn" TIMESTAMP(3),
    "reabiertoPorId" INTEGER,
    "motivoReapertura" TEXT,
    "envioExternoId" INTEGER,

    CONSTRAINT "CierreDia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalisisIA" (
    "id" SERIAL NOT NULL,
    "cierreDiaId" INTEGER,
    "resumenParcialId" INTEGER,
    "estado" "EstadoAnalisis" NOT NULL DEFAULT 'PENDIENTE',
    "contenido" JSONB,
    "discrepancias" JSONB,
    "reintentos" INTEGER NOT NULL DEFAULT 0,
    "recibidoEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalisisIA_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CierreDia_envioExternoId_key" ON "CierreDia"("envioExternoId");

-- CreateIndex
CREATE UNIQUE INDEX "CierreDia_fecha_version_key" ON "CierreDia"("fecha", "version");

-- CreateIndex
CREATE UNIQUE INDEX "AnalisisIA_cierreDiaId_key" ON "AnalisisIA"("cierreDiaId");

-- CreateIndex
CREATE UNIQUE INDEX "AnalisisIA_resumenParcialId_key" ON "AnalisisIA"("resumenParcialId");

-- AddForeignKey
ALTER TABLE "CierreDia" ADD CONSTRAINT "CierreDia_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CierreDia" ADD CONSTRAINT "CierreDia_reabiertoPorId_fkey" FOREIGN KEY ("reabiertoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CierreDia" ADD CONSTRAINT "CierreDia_envioExternoId_fkey" FOREIGN KEY ("envioExternoId") REFERENCES "EnvioExterno"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalisisIA" ADD CONSTRAINT "AnalisisIA_cierreDiaId_fkey" FOREIGN KEY ("cierreDiaId") REFERENCES "CierreDia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalisisIA" ADD CONSTRAINT "AnalisisIA_resumenParcialId_fkey" FOREIGN KEY ("resumenParcialId") REFERENCES "ResumenParcial"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- SPEC-014 §3: un solo cierre VIGENTE por fecha (también con dos pedidos simultáneos).
CREATE UNIQUE INDEX "CierreDia_fecha_vigente_key" ON "CierreDia"("fecha") WHERE "estado" = 'VIGENTE';
