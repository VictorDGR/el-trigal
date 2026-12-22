import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  normalizarCelular,
  PerfilClienteSchema,
  type MiPerfilApi,
  type PerfilClienteApi,
  type PerfilClienteEntrada,
  type SolicitarVinculoEntrada,
} from '@el-trigal/shared';
import { mensajeDeError, pedir } from '../api/cliente';
import { Aviso } from '../componentes/Aviso';
import { Boton } from '../ui/Boton';
import { Campo, clasesEntrada } from '../ui/Campo';
import { SelectorSegmentado } from '../ui/Selector';

type Respuesta = 'si' | 'nuevo';

/**
 * Formulario del perfil del cliente (SPEC-009 §5). Con `conVinculo` (bienvenida) agrega
 * "¿Ya compras en El Trigal?" y, al guardar, envía también el pedido de vínculo.
 */
export function FormPerfil({
  inicial,
  conVinculo,
  textoBoton,
  onListo,
  onCancelar,
}: {
  inicial: PerfilClienteApi;
  conVinculo: boolean;
  textoBoton: string;
  onListo: () => void;
  onCancelar?: () => void;
}) {
  const [nombre, setNombre] = useState(inicial.nombre);
  const [celular, setCelular] = useState(inicial.celular);
  const [tienda, setTienda] = useState(inicial.nombreTienda);
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  const [nota, setNota] = useState('');
  const [errores, setErrores] = useState<Partial<Record<'nombre' | 'celular' | 'nombreTienda' | 'respuesta', string>>>({});
  const [error, setError] = useState<string | null>(null);

  const guardar = useMutation({
    mutationFn: async (datos: { perfil: PerfilClienteEntrada; vinculo?: SolicitarVinculoEntrada }) => {
      await pedir<PerfilClienteApi>('/portal/perfil', { metodo: 'PUT', cuerpo: datos.perfil });
      if (datos.vinculo) await pedir<MiPerfilApi['vinculo']>('/portal/vinculo', { metodo: 'POST', cuerpo: datos.vinculo });
    },
    onSuccess: onListo,
    onError: (e) => setError(mensajeDeError(e)),
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const r = PerfilClienteSchema.safeParse({ nombre, celular, nombreTienda: tienda });
    const nuevos: typeof errores = {};
    if (!r.success) {
      for (const i of r.error.issues) {
        const campo = i.path[0] as 'nombre' | 'celular' | 'nombreTienda';
        nuevos[campo] ??= i.message;
      }
    }
    if (conVinculo && !respuesta) nuevos.respuesta = 'Indica si ya compras en El Trigal';
    setErrores(nuevos);
    if (!r.success || Object.keys(nuevos).length > 0) return;
    guardar.mutate({
      perfil: r.data,
      vinculo: conVinculo ? (respuesta === 'si' ? { yaCompro: true, nota: nota.trim() || undefined } : { yaCompro: false }) : undefined,
    });
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Campo etiqueta="Tu nombre" error={errores.nombre}>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" maxLength={80} aria-invalid={!!errores.nombre} className={clasesEntrada} />
      </Campo>
      <Campo etiqueta="Celular" ayuda="8 dígitos, puedes poner +591" error={errores.celular}>
        <input
          value={celular}
          onChange={(e) => setCelular(e.target.value)}
          onBlur={() => {
            const n = normalizarCelular(celular);
            if (n) setCelular(n);
          }}
          inputMode="tel"
          autoComplete="tel"
          placeholder="71234567"
          aria-invalid={!!errores.celular}
          className={clasesEntrada}
        />
      </Campo>
      <Campo etiqueta="Nombre de tu tienda" error={errores.nombreTienda}>
        <input value={tienda} onChange={(e) => setTienda(e.target.value)} maxLength={80} aria-invalid={!!errores.nombreTienda} className={clasesEntrada} />
      </Campo>

      {conVinculo && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">¿Ya compras en El Trigal?</span>
          <SelectorSegmentado
            etiqueta="¿Ya compras en El Trigal?"
            tamano="lg"
            valor={respuesta}
            onCambiar={(v) => {
              setRespuesta(v);
              setErrores((x) => ({ ...x, respuesta: undefined }));
            }}
            opciones={[
              { valor: 'si', texto: 'Sí' },
              { valor: 'nuevo', texto: 'Soy nuevo' },
            ]}
          />
          {errores.respuesta && <span className="text-sm font-medium text-peligro">{errores.respuesta}</span>}
          {respuesta === 'si' && (
            <div className="animate-aparecer">
              <Campo etiqueta="¿Cómo te conocen en la panadería? (opcional)" ayuda="Así el administrador te encuentra más rápido.">
                <textarea
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  maxLength={200}
                  rows={2}
                  placeholder="Ej.: Doña Rosa, tienda en la calle Bolívar"
                  className={`${clasesEntrada} py-3`}
                />
              </Campo>
            </div>
          )}
          {respuesta === 'nuevo' && <p className="animate-aparecer text-sm text-texto-suave">Creamos tu ficha de cliente al guardar.</p>}
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {onCancelar && (
          <Boton variante="secundario" tamano="lg" onClick={onCancelar}>
            Cancelar
          </Boton>
        )}
        <Boton type="submit" tamano="lg" anchoCompleto={!onCancelar} disabled={guardar.isPending}>
          {guardar.isPending ? 'Guardando…' : textoBoton}
        </Boton>
      </div>
    </form>
  );
}
