import { cx } from './cx';

/** Bloques de carga con pulso suave; con movimiento reducido no late (SPEC-008 §3 y §4). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-ds-md bg-superficie-hundida motion-reduce:animate-none', className)} />;
}

export function SkeletonTarjetas({ cantidad = 3, alto = 'h-24' }: { cantidad?: number; alto?: string }) {
  return (
    <div role="status" aria-label="Cargando" className="flex flex-col gap-3">
      {Array.from({ length: cantidad }, (_, i) => (
        <Skeleton key={i} className={cx('w-full rounded-ds-lg', alto)} />
      ))}
    </div>
  );
}
