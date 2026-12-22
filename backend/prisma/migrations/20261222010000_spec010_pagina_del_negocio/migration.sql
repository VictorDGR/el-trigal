-- CreateEnum
CREATE TYPE "CategoriaFoto" AS ENUM ('PAN', 'LOCAL');

-- CreateTable
CREATE TABLE "ConfiguracionNegocio" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "heroTitulo" TEXT NOT NULL,
    "heroDestacado" TEXT NOT NULL,
    "heroSubtitulo" TEXT NOT NULL,
    "historia" TEXT NOT NULL,
    "direccion" TEXT,
    "enlaceMaps" TEXT,
    "whatsapp" TEXT,
    "franja" TEXT[],
    "horario" JSONB NOT NULL,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,
    "actualizadoPorId" INTEGER,

    CONSTRAINT "ConfiguracionNegocio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FotoNegocio" (
    "id" SERIAL NOT NULL,
    "categoria" "CategoriaFoto" NOT NULL,
    "tipoPanId" INTEGER,
    "mime" TEXT NOT NULL,
    "datos" BYTEA NOT NULL,
    "ancho" INTEGER NOT NULL,
    "alto" INTEGER NOT NULL,
    "version" TEXT NOT NULL,
    "textoAlternativo" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "creadaPorId" INTEGER,

    CONSTRAINT "FotoNegocio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FotoNegocio_categoria_tipoPanId_orden_idx" ON "FotoNegocio"("categoria", "tipoPanId", "orden");

-- AddForeignKey
ALTER TABLE "ConfiguracionNegocio" ADD CONSTRAINT "ConfiguracionNegocio_actualizadoPorId_fkey" FOREIGN KEY ("actualizadoPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FotoNegocio" ADD CONSTRAINT "FotoNegocio_tipoPanId_fkey" FOREIGN KEY ("tipoPanId") REFERENCES "TipoPan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FotoNegocio" ADD CONSTRAINT "FotoNegocio_creadaPorId_fkey" FOREIGN KEY ("creadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

