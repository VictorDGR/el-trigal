import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { PaginaLogin } from './login/PaginaLogin';
import { LayoutCaja } from './caja/LayoutCaja';
import { PaginaCaja } from './caja/PaginaCaja';
import { PaginaVender } from './caja/PaginaVender';
import { PaginaCerrarCaja } from './caja/PaginaCerrarCaja';
import { PaginaCarros } from './caja/PaginaCarros';
import { PaginaCarrosAdmin } from './admin/PaginaCarrosAdmin';
import { PaginaMisVentas } from './caja/PaginaMisVentas';
import { PaginaClientesCaja } from './caja/PaginaClientesCaja';
import { PaginaReservasCaja } from './caja/reservas/PaginaReservasCaja';
import { PaginaAnulaciones } from './admin/PaginaAnulaciones';
import { PaginaClientesAdmin } from './admin/PaginaClientesAdmin';
import { PaginaVentasAdmin } from './admin/PaginaVentasAdmin';
import { PaginaReportes } from './admin/PaginaReportes';
import { PaginaPanes } from './admin/PaginaPanes';
import { LayoutAdmin } from './admin/LayoutAdmin';
import { InicioAdmin } from './admin/InicioAdmin';
import { PaginaCajeros } from './admin/PaginaCajeros';
import { PaginaTurnos } from './admin/PaginaTurnos';
import { PaginaMiCuenta } from './admin/PaginaMiCuenta';
import { PaginaNegocio } from './admin/PaginaNegocio';
import { PaginaAutomatizacion } from './admin/PaginaAutomatizacion';
import { PaginaCierres } from './admin/cierres/PaginaCierres';
import { PaginaCierreDetalle } from './admin/cierres/PaginaCierreDetalle';
import { PaginaSincronizacion } from './admin/PaginaSincronizacion';
import { PaginaGoogle } from './login/PaginaGoogle';
import { LayoutPortal } from './portal/LayoutPortal';
import { PaginaBienvenida } from './portal/PaginaBienvenida';
import { PaginaEntrarPortal } from './portal/PaginaEntrarPortal';
import { PaginaCuentaCliente } from './portal/PaginaCuentaCliente';
import { PaginaReservar } from './portal/reservas/PaginaReservar';
import { PaginaReservasAdmin } from './admin/PaginaReservasAdmin';
import { PaginaPortada } from './portal/portada/PaginaPortada';
import { Raiz, RedirigirAlInicio, RequiereCliente, RequiereRol } from './rutas/RequiereRol';
import { PaginaPrivacidad } from './portal/PaginaPrivacidad';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<PaginaLogin />} />
        <Route path="/auth/google" element={<PaginaGoogle />} />
        <Route path="/" element={<Raiz />} />
        <Route path="/portal" element={<PaginaPortada />} />
        <Route path="/portal/entrar" element={<PaginaEntrarPortal />} />
        <Route path="/privacidad" element={<PaginaPrivacidad />} />
        <Route
          element={
            <RequiereCliente>
              <LayoutPortal />
            </RequiereCliente>
          }
        >
          <Route path="/portal/bienvenida" element={<PaginaBienvenida />} />
          <Route path="/portal/cuenta" element={<PaginaCuentaCliente />} />
          <Route path="/portal/reservar" element={<PaginaReservar />} />
        </Route>
        <Route
          path="/caja"
          element={
            <RequiereRol rol="CAJERO">
              <LayoutCaja />
            </RequiereRol>
          }
        >
          <Route index element={<PaginaCaja />} />
          <Route path="vender" element={<PaginaVender />} />
          <Route path="cerrar" element={<PaginaCerrarCaja />} />
          <Route path="carros" element={<PaginaCarros />} />
          <Route path="ventas" element={<PaginaMisVentas />} />
          <Route path="clientes" element={<PaginaClientesCaja />} />
          <Route path="reservas" element={<PaginaReservasCaja />} />
        </Route>
        <Route
          path="/admin"
          element={
            <RequiereRol rol="ADMIN">
              <LayoutAdmin />
            </RequiereRol>
          }
        >
          <Route index element={<InicioAdmin />} />
          <Route path="ventas" element={<PaginaVentasAdmin />} />
          <Route path="reportes" element={<PaginaReportes />} />
          <Route path="panes" element={<PaginaPanes />} />
          <Route path="turnos" element={<PaginaTurnos />} />
          <Route path="carros" element={<PaginaCarrosAdmin />} />
          <Route path="anulaciones" element={<PaginaAnulaciones />} />
          <Route path="clientes" element={<PaginaClientesAdmin />} />
          <Route path="cajeros" element={<PaginaCajeros />} />
          <Route path="cuenta" element={<PaginaMiCuenta />} />
          <Route path="negocio" element={<PaginaNegocio />} />
          <Route path="automatizacion" element={<PaginaAutomatizacion />} />
          <Route path="cierres" element={<PaginaCierres />} />
          <Route path="cierres/:fecha" element={<PaginaCierreDetalle />} />
          <Route path="sincronizacion" element={<PaginaSincronizacion />} />
          <Route path="reservas" element={<PaginaReservasAdmin />} />
          <Route path="password" element={<Navigate to="/admin/cuenta" replace />} />
        </Route>
        <Route path="*" element={<RedirigirAlInicio />} />
      </Routes>
    </BrowserRouter>
  );
}
