/**
 * pin.js — Identifica quién hace cada venta, caja, gasto o cancelación.
 *
 * Antes pedía un código de 4 dígitos en cada acción. Ahora la app abre
 * directo, sin inicio de sesión ni códigos: se usa el perfil activo, que se
 * cambia tocando el nombre en la cabecera (ver shell.js).
 *
 * Pin.pedir(titulo) devuelve una promesa con { id, nombre } del perfil activo.
 */
const Pin = (() => {
  async function pedir() {
    if (window.Demo && Demo.listo) {
      try {
        await Demo.listo;
      } catch (err) {
        // Sin datos de demo, se sigue con la sesión que haya.
      }
    }
    const sesion = Auth.obtenerSesion();
    return sesion ? { id: sesion.id, nombre: sesion.nombre } : null;
  }

  return { pedir };
})();
