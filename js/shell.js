/**
 * shell.js — Cabecera, barra de navegación inferior y cambio de perfil.
 * Se carga en todas las páginas justo después de auth.js y antes del script
 * de cada pantalla: dibuja la navegación de inmediato, así cada pantalla puede
 * seguir ocultando lo que un vendedor no debe ver (Auth.aplicarPermisosNav).
 */
(() => {
  const ICONOS = {
    vender: '<path d="M4 7h16l-1.4 9.1a2 2 0 0 1-2 1.7H7.4a2 2 0 0 1-2-1.7L4 7Z"/><path d="M9 7V5.5a3 3 0 0 1 6 0V7"/>',
    caja: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v5M17.5 9.5v5"/>',
    productos: '<path d="M14.5 3.5c3 0 6 2.6 6 6.2 0 4.6-4.4 8.8-9.6 8.8-2.2 0-4-.7-5.2-1.9"/><path d="M5.7 16.6C4.6 15.5 4 14 4 12.4 4 7.4 9 3.5 14.5 3.5"/><circle cx="9.5" cy="11.5" r="2.2"/><path d="M3 21l3-3"/>',
    clientes: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6"/>',
    resumen: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
    reportes: '<path d="M4 4v16h16"/><path d="m7 15 4-4 3 3 5-6"/>',
    respaldo: '<path d="M7 18a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17.5 18Z"/><path d="m9.5 13 2.5-2.5 2.5 2.5M12 10.6V16"/>',
    usuarios: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5"/><circle cx="17" cy="9" r="2.3"/><path d="M15.8 14.2c2.4-.3 4.3 1.4 4.7 4.3"/>',
  };

  const SECCIONES = [
    { href: 'venta.html', texto: 'Vender', icono: 'vender' },
    { href: 'caja.html', texto: 'Caja', icono: 'caja' },
    { href: 'productos.html', texto: 'Productos', icono: 'productos' },
    { href: 'clientes.html', texto: 'Clientes', icono: 'clientes' },
    { href: 'inicio.html', texto: 'Resumen', icono: 'resumen' },
    { href: 'reportes.html', texto: 'Reportes', icono: 'reportes', id: 'nav-reportes' },
    { href: 'respaldo.html', texto: 'Respaldo', icono: 'respaldo', id: 'nav-respaldo' },
    { href: 'usuarios.html', texto: 'Perfiles', icono: 'usuarios', id: 'nav-usuarios' },
  ];

  function svg(nombre) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONOS[nombre]}</svg>`;
  }

  const paginaActual = (location.pathname.split('/').pop() || '').toLowerCase();
  const shell = document.querySelector('.app-shell');
  let nav = document.querySelector('.app-nav');
  if (!nav && shell) {
    nav = document.createElement('nav');
    nav.className = 'app-nav';
    shell.appendChild(nav);
  }
  if (nav) {
    nav.setAttribute('aria-label', 'Secciones');
    nav.innerHTML = SECCIONES.map((s) => `
      <a href="${s.href}"${s.id ? ` id="${s.id}"` : ''}${paginaActual === s.href ? ' class="activo" aria-current="page"' : ''}>
        ${svg(s.icono)}<span>${s.texto}</span>
      </a>`).join('');
  }

  // ---------- Reloj de la cabecera ----------
  const horaEl = document.getElementById('app-hora');
  function pintarHora() {
    if (!horaEl) return;
    const ahora = new Date();
    horaEl.textContent = ahora.toLocaleDateString('es-GT', { weekday: 'short', day: 'numeric', month: 'short' })
      + ' · ' + ahora.toLocaleTimeString('es-GT', { hour: 'numeric', minute: '2-digit' });
  }
  pintarHora();
  setInterval(pintarHora, 30000);

  // ---------- Perfil activo y cambio de perfil ----------
  const botonPerfil = document.getElementById('boton-perfil');
  const nombreEl = document.getElementById('nombre-usuario-activo');
  const inicialEl = document.getElementById('perfil-inicial');

  function pintarPerfil() {
    const sesion = Auth.obtenerSesion();
    if (!sesion) return;
    if (nombreEl) nombreEl.textContent = sesion.nombre;
    if (inicialEl) inicialEl.textContent = (sesion.nombre || '?').trim().charAt(0).toUpperCase();
    if (botonPerfil) {
      botonPerfil.dataset.rol = Auth.esAdministrador(sesion) ? 'dueño' : 'vendedor';
    }
  }
  pintarPerfil();
  if (window.Demo) Demo.listo.then(pintarPerfil);

  function escapar(texto) {
    const d = document.createElement('div');
    d.textContent = texto || '';
    return d.innerHTML;
  }

  async function abrirCambioPerfil() {
    if (window.Demo) await Demo.listo;
    const usuarios = (await DB.obtenerTodos(DB.STORES.USUARIOS)).filter((u) => u.activo !== false);
    const sesion = Auth.obtenerSesion();
    const fondo = document.createElement('div');
    fondo.className = 'fondo-modal perfil-fondo';
    fondo.innerHTML = `
      <div class="tarjeta-modal perfil-tarjeta" role="dialog" aria-modal="true" aria-labelledby="perfil-titulo">
        <button type="button" class="boton-cerrar-modal-x" aria-label="Cerrar">✕</button>
        <h3 id="perfil-titulo">¿Quién está atendiendo?</h3>
        <p class="perfil-ayuda">Las ventas y movimientos de caja quedan a nombre del perfil elegido.</p>
        <div class="perfil-lista">
          ${usuarios.map((u) => {
            const esDueno = u.rol === 'administrador' || u.rol === 'dueña';
            return `<button type="button" class="perfil-opcion${sesion && sesion.id === u.id ? ' activo' : ''}" data-id="${u.id}">
              <span class="perfil-opcion__avatar">${escapar((u.nombre || '?').charAt(0).toUpperCase())}</span>
              <span class="perfil-opcion__texto"><strong>${escapar(u.nombre)}</strong><small>${esDueno ? 'Dueño · acceso completo' : 'Vendedor'}</small></span>
            </button>`;
          }).join('')}
        </div>
      </div>`;
    const cerrar = () => fondo.remove();
    fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(); });
    fondo.querySelector('.boton-cerrar-modal-x').addEventListener('click', cerrar);
    fondo.querySelectorAll('.perfil-opcion').forEach((b) => {
      b.addEventListener('click', () => {
        const u = usuarios.find((x) => String(x.id) === b.dataset.id);
        if (!u) return;
        Auth.entrarComo(u);
        const esDueno = Auth.esAdministrador(Auth.obtenerSesion());
        const restringida = ['reportes.html', 'respaldo.html', 'usuarios.html'].includes(paginaActual);
        if (!esDueno && restringida) location.href = 'venta.html';
        else location.reload();
      });
    });
    document.body.appendChild(fondo);
  }

  if (botonPerfil) botonPerfil.addEventListener('click', abrirCambioPerfil);

  // ---------- Aviso breve (toast) compartido ----------
  window.mostrarAviso = function mostrarAviso(texto) {
    let el = document.getElementById('aviso-flotante');
    if (!el) {
      el = document.createElement('div');
      el.id = 'aviso-flotante';
      el.className = 'aviso-flotante';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = texto;
    el.classList.remove('visible');
    void el.offsetWidth;
    el.classList.add('visible');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('visible'), 1800);
  };
})();
