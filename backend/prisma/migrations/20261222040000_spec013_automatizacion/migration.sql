-- CreateEnum
CREATE TYPE "TipoEnvio" AS ENUM ('TURNO_CERRADO', 'DESCUADRE', 'AUDITORIA', 'CIERRE_DIA', 'RESUMEN_PARCIAL', 'PRUEBA');

-- CreateEnum
CREATE TYPE "EstadoEnvio" AS ENUM ('PENDIENTE', 'ENVIADO', 'FALLIDO');

-- CreateTable
CREATE TABLE "EnvioExterno" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoEnvio" NOT NULL,
    "subtipo" TEXT,
    "claveIdempotencia" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "estado" "EstadoEnvio" NOT NULL DEFAULT 'PENDIENTE',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "siguienteIntento" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimoError" TEXT,
    "codigoRespuesta" INTEGER,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviadoEn" TIMESTAMP(3),

    CONSTRAINT "EnvioExterno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConfiguracionAutomatizacion" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "umbralDescuadreCentavos" INTEGER NOT NULL DEFAULT 500,
    "horaCierre" TEXT NOT NULL DEFAULT '20:00',
    "cierreAutomaticoActivo" BOOLEAN NOT NULL DEFAULT true,
    "horaCierreForzado" TEXT NOT NULL DEFAULT '23:30',
    "minutosEntreResumenes" INTEGER NOT NULL DEFAULT 15,

    CONSTRAINT "ConfiguracionAutomatizacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResumenParcial" (
    "id" SERIAL NOT NULL,
    "fecha" DATE NOT NULL,
    "hasta" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "creadoPorId" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "envioExternoId" INTEGER NOT NULL,

    CONSTRAINT "ResumenParcial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EnvioExterno_claveIdempotencia_key" ON "EnvioExterno"("claveIdempotencia");

-- CreateIndex
CREATE INDEX "EnvioExterno_estado_siguienteIntento_idx" ON "EnvioExterno"("estado", "siguienteIntento");

-- CreateIndex
CREATE UNIQUE INDEX "ResumenParcial_envioExternoId_key" ON "ResumenParcial"("envioExternoId");

-- AddForeignKey
ALTER TABLE "ResumenParcial" ADD CONSTRAINT "ResumenParcial_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResumenParcial" ADD CONSTRAINT "ResumenParcial_envioExternoId_fkey" FOREIGN KEY ("envioExternoId") REFERENCES "EnvioExterno"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

