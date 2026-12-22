/** Une clases ignorando valores vacíos. */
export function cx(...clases: Array<string | false | null | undefined>): string {
  return clases.filter(Boolean).join(' ');
}

type Opciones = Record<string, Record<string, string>>;
type Elegidas<V extends Opciones> = { [K in keyof V]?: keyof V[K] };

/**
 * Helper mínimo de variantes (reemplaza a class-variance-authority, SPEC-008 §9).
 * variantes('base', { tamano: { md: '…', lg: '…' } }, { tamano: 'md' })({ tamano: 'lg' })
 */
export function variantes<V extends Opciones>(base: string, opciones: V, porDefecto: { [K in keyof V]: keyof V[K] }) {
  return (elegidas: Elegidas<V> = {}): string =>
    cx(base, ...Object.keys(opciones).map((k) => opciones[k]![String(elegidas[k] ?? porDefecto[k])]));
}
