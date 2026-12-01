/**
 * venta.js — Pantalla de punto de venta (pages/venta.html).
 */

document.addEventListener('DOMContentLoaded', async () => {
  const sesion = Auth.requerirSesion('../index.html');
  if (!sesion) return;

  document.getElementById('nombre-usuario-activo').textContent = sesion.nombre;
  Auth.aplicarPermisosNav(sesion);

  const avisoCajaCerradaEl = document.getElementById('aviso-caja-cerrada');
  const ventaLayoutEl = document.getElementById('venta-layout');

  // Catálogo, perfiles y datos de ejemplo listos antes de mostrar nada.
  await Demo.listo;

  // ---------- Candado de caja: no se puede vender sin una caja abierta ----------
  // Nota: 'cerrada' es booleano y los índices de IndexedDB no aceptan
  // booleanos como clave de búsqueda (DataError) — se filtra en memoria.
  const todasLasCajas = await DB.obtenerTodos(DB.STORES.CAJAS);
  const cajasAbiertas = todasLasCajas.filter((c) => !c.cerrada);
  const cajaActiva = cajasAbiertas.length
    ? cajasAbiertas.sort((a, b) => b.fechaApertura - a.fechaApertura)[0]
    : null;

  if (!cajaActiva) {
    // Apertura rápida desde aquí mismo (igual que en Caja), sin salir de Vender.
    avisoCajaCerradaEl.classList.remove('oculto');
    ventaLayoutEl.classList.add('oculto');
    const montoEl = document.getElementById('caja-rapida-monto');
    const chipsMonto = Array.from(document.querySelectorAll('#caja-rapida-montos .chip-billete'));
    chipsMonto.forEach((chip) => chip.addEventListener('click', () => {
      montoEl.value = chip.dataset.monto;
      chipsMonto.forEach((c) => c.classList.toggle('activo', c === chip));
    }));
    montoEl.addEventListener('input', () => chipsMonto.forEach((c) => c.classList.remove('activo')));
    const botonAbrir = document.getElementById('caja-rapida-abrir');
    botonAbrir.addEventListener('click', async () => {
      const monto = parseFloat(montoEl.value);
      if (isNaN(monto) || monto < 0) {
        montoEl.focus();
        return;
      }
      if (botonAbrir.disabled) return;
      botonAbrir.disabled = true;
      const responsable = await Pin.pedir('Abrir caja');
      try {
        await DB.agregar(DB.STORES.CAJAS, {
          usuarioId: responsable ? responsable.id : null,
          fechaApertura: Date.now(),
          montoInicial: monto,
          fechaCierre: null,
          montoContado: null,
          diferencia: null,
          cerrada: false,
        });
        location.reload();
      } catch (err) {
        botonAbrir.disabled = false;
      }
    });
    return;
  }

  const buscadorVentaEl = document.getElementById('buscador-venta');
  const categoriasEl = document.getElementById('venta-categorias');
  const grillaEl = document.getElementById('venta-grilla');
  const estadoVacioProductosEl = document.getElementById('venta-estado-vacio');

  const carritoListaEl = document.getElementById('carrito-lista');
  const carritoVacioEl = document.getElementById('carrito-vacio');
  const carritoTotalMontoEl = document.getElementById('carrito-total-monto');
  const ventaErrorEl = document.getElementById('venta-error');
  const botonConfirmarEl = document.getElementById('boton-confirmar-venta');

  const chipsPago = Array.from(document.querySelectorAll('.chip-pago'));
  const campoEfectivoRecibidoWrap = document.getElementById('campo-efectivo-recibido');
  const efectivoRecibidoEl = document.getElementById('efectivo-recibido');
  const resultadoVueltoEl = document.getElementById('resultado-vuelto');

  const fondoRecibo = document.getElementById('fondo-recibo');
  const reciboContenidoEl = document.getElementById('recibo-contenido');
  const reciboCanvas = document.getElementById('recibo-canvas');
  const botonCompartirRecibo = document.getElementById('boton-compartir-recibo');
  const botonImprimirDirecto = document.getElementById('boton-imprimir-directo');
  const botonNuevaVenta = document.getElementById('boton-nueva-venta');
  const enlaceDescargaRecibo = document.getElementById('enlace-descarga-recibo');
  let ultimaVentaParaRecibo = null;

  let productos = [];
  let categoriaActiva = 'Todos';
  let carrito = []; // { lineaId, productoId, nombre, precio, cantidad, extra, nota }
  let siguienteLineaId = 1;
  let metodoPago = null;
  let telefonoNegocio = '';
  let direccionNegocio = '';

  async function cargarAjustes() {
    try {
      const ajustes = await DB.obtenerPorId(DB.STORES.AJUSTES, 1);
      telefonoNegocio = ajustes && ajustes.telefonoNegocio ? ajustes.telefonoNegocio : '';
      direccionNegocio = ajustes && ajustes.direccionNegocio ? ajustes.direccionNegocio : '';
    } catch (err) {
      telefonoNegocio = '';
      direccionNegocio = '';
    }
  }
  let ultimoReciboBlob = null;
  // Una URL por foto de producto, reutilizada entre filtros (cambiar de
  // categoría no vuelve a decodificar ni parpadea).
  const urlsFotos = new Map();
  function obtenerUrlFoto(producto) {
    if (!producto || !producto.imagenBlob) return '';
    if (!urlsFotos.has(producto.id)) urlsFotos.set(producto.id, URL.createObjectURL(producto.imagenBlob));
    return urlsFotos.get(producto.id);
  }
  let clientes = [];

  // ---------- Entrega: mostrador o domicilio ----------
  const chipsEntrega = Array.from(document.querySelectorAll('.chip-entrega'));
  const domicilioCamposEl = document.getElementById('domicilio-campos');
  const domicilioNombreEl = document.getElementById('domicilio-nombre');
  const domicilioTelefonoEl = document.getElementById('domicilio-telefono');
  const domicilioDireccionEl = document.getElementById('domicilio-direccion');
  const domicilioCostoEnvioEl = document.getElementById('domicilio-costo-envio');
  const domicilioTelefonoAlternoEl = document.getElementById('domicilio-telefono-alterno');
  const domicilioNotasEl = document.getElementById('domicilio-notas');
  const domicilioExtrasManualEl = document.getElementById('domicilio-extras-manual');
  const pedidosYaCamposEl = document.getElementById('pedidosya-campos');
  const pedidosYaNombreEl = document.getElementById('pedidosya-nombre');
  const contenedorMetodoPagoEl = document.querySelector('.metodo-pago');
  let esDomicilio = false;
  let esPedidosYa = false;

  // ---------- Cliente opcional ----------
  const ventaClienteSelectEl = document.getElementById('venta-cliente-select');
  const domicilioCamposClienteManualEl = document.getElementById('domicilio-campos-cliente-manual');
  const domicilioClienteInfoEl = document.getElementById('domicilio-cliente-info');
  const domicilioClienteInfoNombreEl = document.getElementById('domicilio-cliente-info-nombre');

  async function cargarClientes() {
    try {
      clientes = await DB.obtenerTodos(DB.STORES.CLIENTES);
      clientes.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
    } catch (err) {
      clientes = [];
    }
    ventaClienteSelectEl.innerHTML = '<option value="">— Sin cliente —</option>';
    clientes.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = String(c.id);
      // El teléfono ayuda a distinguir clientes con el mismo nombre.
      opt.textContent = c.telefono ? `${c.nombre} · ${c.telefono}` : c.nombre;
      ventaClienteSelectEl.appendChild(opt);
    });
  }

  const ventaClienteTelefonoEl = document.getElementById('venta-cliente-telefono');

  function actualizarTelefonoClienteSeleccionado() {
    const cliente = obtenerClienteSeleccionado();
    if (cliente && cliente.telefono) {
      ventaClienteTelefonoEl.textContent = `📞 ${cliente.telefono}`;
      ventaClienteTelefonoEl.classList.remove('oculto');
    } else {
      ventaClienteTelefonoEl.textContent = '';
      ventaClienteTelefonoEl.classList.add('oculto');
    }
  }

  // ---------- Modal rápido: nuevo cliente desde Vender ----------
  const fondoNuevoClienteEl = document.getElementById('fondo-nuevo-cliente');
  const nuevoClienteNombreEl = document.getElementById('nuevo-cliente-nombre');
  const nuevoClienteTelefonoEl = document.getElementById('nuevo-cliente-telefono');
  const nuevoClienteDireccionEl = document.getElementById('nuevo-cliente-direccion');
  const errorNuevoClienteEl = document.getElementById('error-nuevo-cliente');
  const botonNuevoClienteRapidoEl = document.getElementById('boton-nuevo-cliente-rapido');
  const botonCancelarNuevoClienteEl = document.getElementById('boton-cancelar-nuevo-cliente');
  const botonGuardarNuevoClienteEl = document.getElementById('boton-guardar-nuevo-cliente');

  botonNuevoClienteRapidoEl.addEventListener('click', () => {
    nuevoClienteNombreEl.value = '';
    nuevoClienteTelefonoEl.value = '';
    nuevoClienteDireccionEl.value = '';
    errorNuevoClienteEl.classList.remove('visible');
    fondoNuevoClienteEl.classList.remove('oculto');
    nuevoClienteNombreEl.focus();
  });

  botonCancelarNuevoClienteEl.addEventListener('click', () => {
    fondoNuevoClienteEl.classList.add('oculto');
  });

  document.getElementById('boton-cerrar-nuevo-cliente-x').addEventListener('click', () => {
    fondoNuevoClienteEl.classList.add('oculto');
  });

  fondoNuevoClienteEl.addEventListener('click', (e) => {
    if (e.target === fondoNuevoClienteEl) fondoNuevoClienteEl.classList.add('oculto');
  });

  botonGuardarNuevoClienteEl.addEventListener('click', async () => {
    const nombre = nuevoClienteNombreEl.value.trim();
    const telefono = nuevoClienteTelefonoEl.value.trim();
    const direccion = nuevoClienteDireccionEl.value.trim();

    if (!nombre || !telefono) {
      errorNuevoClienteEl.textContent = 'Ingresa al menos nombre y teléfono.';
      errorNuevoClienteEl.classList.add('visible');
      return;
    }

    if (botonGuardarNuevoClienteEl.disabled) return;
    botonGuardarNuevoClienteEl.disabled = true;

    try {
      const nuevoId = await DB.agregar(DB.STORES.CLIENTES, {
        nombre,
        telefono,
        telefonoAlterno: '',
        direccion,
        notas: '',
        creadoEn: Date.now(),
      });

      await cargarClientes();
      ventaClienteSelectEl.value = String(nuevoId);
      ventaClienteSelectEl.dispatchEvent(new Event('change'));
      fondoNuevoClienteEl.classList.add('oculto');
    } catch (err) {
      errorNuevoClienteEl.textContent = 'No se pudo guardar el cliente.';
      errorNuevoClienteEl.classList.add('visible');
    } finally {
      botonGuardarNuevoClienteEl.disabled = false;
    }
  });

  function obtenerClienteSeleccionado() {
    const idSeleccionado = ventaClienteSelectEl.value ? parseInt(ventaClienteSelectEl.value, 10) : null;
    if (!idSeleccionado) return null;
    return clientes.find((c) => c.id === idSeleccionado) || null;
  }

  // Con un cliente ya elegido no tiene sentido volver a pedirle nombre,
  // teléfono y dirección a mano: esos datos se toman del cliente y solo se
  // muestran los campos que de verdad varían venta a venta (envío, teléfono
  // alterno, nota de esa entrega en particular).
  function actualizarCamposDomicilioSegunCliente() {
    const cliente = obtenerClienteSeleccionado();

    if (cliente && esDomicilio) {
      domicilioNombreEl.value = cliente.nombre || '';
      domicilioTelefonoEl.value = cliente.telefono || '';
      domicilioDireccionEl.value = cliente.direccion || '';

      // Si al cliente le falta teléfono o dirección (el teléfono ya es
      // opcional), se muestran los campos para completarlos en esta venta.
      const datosCompletos = !!(cliente.telefono && cliente.direccion);
      domicilioCamposClienteManualEl.classList.toggle('oculto', datosCompletos);
      domicilioClienteInfoNombreEl.textContent = cliente.nombre;
      domicilioClienteInfoEl.classList.toggle('oculto', !datosCompletos);
    } else {
      domicilioCamposClienteManualEl.classList.remove('oculto');
      domicilioClienteInfoEl.classList.add('oculto');
    }

    // Con cliente elegido, teléfono alterno y referencias salen de su ficha
    // en Clientes (sin pedirlos de nuevo en cada venta).
    domicilioExtrasManualEl.classList.toggle('oculto', !!(cliente && esDomicilio));
  }

  ventaClienteSelectEl.addEventListener('change', () => {
    actualizarTelefonoClienteSeleccionado();
    actualizarCamposDomicilioSegunCliente();
    const cliente = obtenerClienteSeleccionado();
    if (esPedidosYa && cliente) pedidosYaNombreEl.value = cliente.nombre || '';
  });

  chipsEntrega.forEach((chip) => {
    chip.addEventListener('click', () => {
      esDomicilio = chip.dataset.tipo === 'domicilio';
      esPedidosYa = chip.dataset.tipo === 'pedidosya';
      chipsEntrega.forEach((c) => c.classList.toggle('activo', c === chip));
      domicilioCamposEl.classList.toggle('oculto', !esDomicilio);
      pedidosYaCamposEl.classList.toggle('oculto', !esPedidosYa);
      actualizarCamposDomicilioSegunCliente();
      aplicarModoPedidosYa();
      renderizarCarrito();
      ocultarError();
    });
  });

  // Pedidos Ya se cobra a su propia cuenta: no se elige efectivo/tarjeta/
  // depósito, y en caja y reportes va aparte.
  function aplicarModoPedidosYa() {
    if (esPedidosYa) {
      metodoPago = 'pedidosya';
      chipsPago.forEach((c) => c.classList.remove('activo'));
      contenedorMetodoPagoEl.classList.add('oculto');
      campoEfectivoRecibidoWrap.classList.add('oculto');
      efectivoRecibidoEl.value = '';
      resultadoVueltoEl.classList.add('oculto');
      actualizarCamposDePagoElectronico();
      const cliente = obtenerClienteSeleccionado();
      if (cliente && !pedidosYaNombreEl.value) pedidosYaNombreEl.value = cliente.nombre || '';
    } else {
      contenedorMetodoPagoEl.classList.remove('oculto');
      if (metodoPago === 'pedidosya') metodoPago = null;
    }
  }

  function obtenerCostoEnvio() {
    const valor = parseFloat(domicilioCostoEnvioEl.value);
    return isNaN(valor) || valor < 0 ? 0 : valor;
  }

  domicilioCostoEnvioEl.addEventListener('input', () => renderizarCarrito());

  // ---------- Formato ----------

  function formatearMoneda(monto) {
    return 'Q ' + monto.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // Quita acentos para que buscar "bionico" también encuentre "Biónico".
  function normalizarTexto(texto) {
    return texto
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  function escaparHtml(texto) {
    const div = document.createElement('div');
    div.textContent = texto;
    return div.innerHTML;
  }

  // ---------- Carga de productos ----------

  async function cargarProductos() {
    const todos = await DB.obtenerTodos(DB.STORES.PRODUCTOS);
    productos = todos.filter((p) => p.activo !== false);
    const ordenCat = ['res', 'cerdo', 'pollo', 'embutidos', 'mariscos', 'otros'];
    const posCat = (p) => { const i = ordenCat.indexOf(normalizarTexto(p.categoria || '')); return i === -1 ? ordenCat.length : i; };
    productos.sort((a, b) => posCat(a) - posCat(b) || a.nombre.localeCompare(b.nombre));
    renderizarCategorias();
    renderizarGrilla();
  }

  function renderizarCategorias() {
    const categoriasSet = new Set();
    productos.forEach((p) => {
      if (p.categoria && p.categoria.trim()) categoriasSet.add(p.categoria.trim());
    });
    // Orden natural de una carnicería; lo que no esté en la lista va al final.
    const ORDEN = ['res', 'cerdo', 'pollo', 'embutidos', 'mariscos', 'otros'];
    const posicion = (c) => {
      const i = ORDEN.indexOf(normalizarTexto(c));
      return i === -1 ? ORDEN.length : i;
    };
    const categorias = ['Todos', ...Array.from(categoriasSet).sort((a, b) => posicion(a) - posicion(b) || a.localeCompare(b))];
    const ICONOS_CATEGORIA = { todos: '⭐', res: '🥩', cerdo: '🐖', pollo: '🍗', embutidos: '🌭', mariscos: '🦐', otros: '🥚' };

    categoriasEl.innerHTML = '';
    categorias.forEach((cat) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.setAttribute('role', 'tab');
      chip.setAttribute('aria-selected', cat === categoriaActiva ? 'true' : 'false');
      chip.className = 'cv-categoria' + (cat === categoriaActiva ? ' activo' : '');
      const icono = ICONOS_CATEGORIA[normalizarTexto(cat)] || '🔖';
      chip.innerHTML = `<span class="cv-categoria__icono" aria-hidden="true">${icono}</span><span>${escaparHtml(cat)}</span>`;
      chip.addEventListener('click', () => {
        categoriaActiva = cat;
        renderizarCategorias();
        renderizarGrilla();
      });
      categoriasEl.appendChild(chip);
    });
  }

  buscadorVentaEl.addEventListener('input', () => renderizarGrilla());

  function renderizarGrilla() {
    const porCategoria =
      categoriaActiva === 'Todos'
        ? productos
        : productos.filter((p) => (p.categoria || '').trim() === categoriaActiva);

    const busqueda = normalizarTexto(buscadorVentaEl.value.trim());
    const visibles = busqueda
      ? porCategoria.filter((p) => normalizarTexto(p.nombre).includes(busqueda))
      : porCategoria;

    grillaEl.innerHTML = '';

    if (visibles.length === 0) {
      estadoVacioProductosEl.classList.remove('oculto');
      return;
    }
    estadoVacioProductosEl.classList.add('oculto');

    visibles.forEach((producto) => {
      const tarjeta = document.createElement('button');
      tarjeta.type = 'button';
      tarjeta.className = 'cv-mosaico';
      tarjeta.dataset.productoId = String(producto.id);
      if (pesoProducto && pesoProducto.id === producto.id) tarjeta.classList.add('seleccionado');

      let fotoHtml = '<span class="cv-mosaico__sinfoto" aria-hidden="true">🥩</span>';
      if (producto.imagenBlob) {
        const url = obtenerUrlFoto(producto);
        fotoHtml = `<img src="${url}" class="cv-mosaico__foto" alt="" loading="lazy" />`;
      }
      const esPeso = producto.tipoVenta === 'peso';

      tarjeta.innerHTML = `
        ${fotoHtml}
        <span class="cv-mosaico__etiqueta">${esPeso ? '⚖️ por libra' : 'por unidad'}</span>
        <span class="cv-mosaico__pie">
          <span class="cv-mosaico__nombre">${escaparHtml(producto.nombre)}</span>
          <span class="cv-mosaico__precio">${formatearMoneda(producto.precio)}<small>${esPeso ? ' /lb' : ' c/u'}</small></span>
        </span>
      `;
      tarjeta.addEventListener('click', () => agregarAlCarrito(producto));
      grillaEl.appendChild(tarjeta);
    });
  }

  // ---------- Carrito ----------

  function agregarAlCarrito(producto) {
    // Los productos por peso se pesan en la báscula del panel derecho.
    if (producto.tipoVenta === 'peso') {
      abrirModalPeso(producto);
      return;
    }
    // Solo se suma a la línea "normal" (sin extra ni nota) del producto:
    // las líneas con extra son unidades distintas y no se mezclan.
    const linea = carrito.find(
      (l) => l.productoId === producto.id && !l.esPeso && !(l.extra > 0) && !l.nota
    );
    let lineaId;
    if (linea) {
      linea.cantidad += 1;
      lineaId = linea.lineaId;
    } else {
      lineaId = siguienteLineaId++;
      carrito.push({
        lineaId,
        productoId: producto.id,
        nombre: producto.nombre,
        precio: producto.precio,
        costo: producto.costo || 0,
        cantidad: 1,
        extra: 0,
        nota: '',
      });
    }
    if (pesoProducto) cerrarModalPeso();
    lineaResaltada = lineaId;
    renderizarCarrito();
    if (window.mostrarAviso) mostrarAviso(`+1 ${producto.nombre}`);
  }

  // ---------- Báscula (productos por peso) ----------
  const panelEl = document.getElementById('cv-panel');
  const ticketEl = document.getElementById('cv-ticket');
  const basculaEl = document.getElementById('cv-bascula');
  const basculaFotoEl = document.getElementById('bascula-foto');
  const pesoTituloEl = document.getElementById('peso-titulo');
  const pesoPrecioLbEl = document.getElementById('peso-precio-lb');
  const pesoPreviewEl = document.getElementById('peso-total-preview');
  const basculaEquivalenteEl = document.getElementById('bascula-equivalente');
  const basculaRapidosEl = document.getElementById('bascula-rapidos');
  const pesoErrorEl = document.getElementById('peso-error');
  const botonGuardarPesoEl = document.getElementById('boton-guardar-peso');
  const camposBascula = Array.from(document.querySelectorAll('.cv-campo'));
  const modosBascula = Array.from(document.querySelectorAll('.cv-modos button'));
  const valoresCampo = {
    lb: document.getElementById('campo-lb'),
    oz: document.getElementById('campo-oz'),
    dec: document.getElementById('campo-dec'),
    q: document.getElementById('campo-q'),
  };
  // Producto que se está pesando, o línea del carrito cuyo peso se corrige.
  let pesoProducto = null;
  let pesoLineaId = null;
  let lineaResaltada = null;
  // Lo que se va escribiendo en cada casilla, como texto (permite "2." o "0.5").
  const entrada = { lb: '', oz: '', dec: '', q: '' };
  let modoBascula = 'lboz';
  let campoActivo = 'lb';

  // Redondeo a centavos para que lo cobrado coincida con lo mostrado.
  function redondear2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  // El peso se guarda con 4 decimales: así "Q50 de carne molida" cobra
  // exactamente Q50.00 aunque el peso equivalente no sea redondo.
  function redondearPeso(n) {
    return Math.round((n + Number.EPSILON) * 10000) / 10000;
  }

  function subtotalLinea(l) {
    return redondear2((l.precio + (l.extra || 0)) * l.cantidad);
  }

  function gananciaLinea(l) {
    return redondear2(subtotalLinea(l) - (l.costo || 0) * l.cantidad);
  }

  // 2.5 → "2 lb 8 oz"; 0.25 → "4 oz"; 3 → "3 lb".
  function formatearPeso(libras) {
    const onzasTotales = Math.round(libras * 16 * 10) / 10;
    const lb = Math.floor(onzasTotales / 16 + 1e-9);
    const oz = Math.round((onzasTotales - lb * 16) * 10) / 10;
    const ozTexto = Number.isInteger(oz) ? String(oz) : oz.toFixed(1);
    if (lb && oz) return `${lb} lb ${ozTexto} oz`;
    if (lb) return `${lb} lb`;
    return `${ozTexto} oz`;
  }

  function textoCantidad(l) {
    return l.esPeso ? formatearPeso(l.cantidad) : String(l.cantidad);
  }

  function numero(texto) {
    const n = parseFloat(texto);
    return isNaN(n) ? 0 : n;
  }

  function pesoDeLaBascula() {
    if (!pesoProducto) return 0;
    if (modoBascula === 'lboz') return redondearPeso(numero(entrada.lb) + numero(entrada.oz) / 16);
    if (modoBascula === 'lb') return redondearPeso(numero(entrada.dec));
    const precio = pesoProducto.precio || 0;
    return precio > 0 ? redondearPeso(numero(entrada.q) / precio) : 0;
  }

  const RAPIDOS = {
    peso: [
      { texto: '¼ lb', lb: 0.25 },
      { texto: '½ lb', lb: 0.5 },
      { texto: '1 lb', lb: 1 },
      { texto: '2 lb', lb: 2 },
      { texto: '3 lb', lb: 3 },
      { texto: '5 lb', lb: 5 },
    ],
    q: [10, 20, 25, 50, 100, 200],
  };

  function pintarRapidos() {
    basculaRapidosEl.innerHTML = '';
    const lista = modoBascula === 'q'
      ? RAPIDOS.q.map((q) => ({ texto: `Q${q}`, q }))
      : RAPIDOS.peso;
    lista.forEach((r) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cv-rapido';
      b.textContent = r.texto;
      b.addEventListener('click', () => {
        if (r.q != null) {
          entrada.q = String(r.q);
        } else if (modoBascula === 'lb') {
          entrada.dec = String(r.lb);
        } else {
          entrada.lb = String(Math.floor(r.lb));
          entrada.oz = String(Math.round((r.lb - Math.floor(r.lb)) * 16));
          if (entrada.lb === '0') entrada.lb = '';
          if (entrada.oz === '0') entrada.oz = '';
        }
        pintarBascula();
      });
      basculaRapidosEl.appendChild(b);
    });
  }

  function pintarBascula() {
    camposBascula.forEach((c) => {
      const visible = c.dataset.modos === modoBascula;
      c.classList.toggle('oculto', !visible);
      c.classList.toggle('activo', visible && c.dataset.campo === campoActivo);
    });
    modosBascula.forEach((b) => {
      const activo = b.dataset.modo === modoBascula;
      b.classList.toggle('activo', activo);
      b.setAttribute('aria-selected', activo ? 'true' : 'false');
    });
    Object.keys(valoresCampo).forEach((k) => {
      valoresCampo[k].textContent = entrada[k] || '0';
    });

    const peso = pesoDeLaBascula();
    const total = pesoProducto ? redondear2(peso * pesoProducto.precio) : 0;
    pesoPreviewEl.textContent = formatearMoneda(modoBascula === 'q' ? numero(entrada.q) : total);
    if (peso > 0) {
      basculaEquivalenteEl.textContent = modoBascula === 'lb'
        ? `= ${formatearPeso(peso)}`
        : modoBascula === 'q'
          ? `≈ ${formatearPeso(peso)} (${peso.toFixed(2)} lb)`
          : `= ${peso.toFixed(peso * 100 % 1 ? 3 : 2)} lb`;
    } else {
      basculaEquivalenteEl.textContent = 'Escribe el peso de la pesa';
    }
    botonGuardarPesoEl.disabled = !(peso > 0);
    botonGuardarPesoEl.textContent = peso > 0
      ? `${pesoLineaId != null ? 'Guardar peso' : 'Agregar al ticket'} · ${pesoPreviewEl.textContent}`
      : (pesoLineaId != null ? 'Guardar peso' : 'Agregar al ticket');
  }

  function cambiarModo(modo) {
    // Al cambiar de modo se conserva el peso ya escrito.
    const peso = pesoDeLaBascula();
    modoBascula = modo;
    entrada.lb = entrada.oz = entrada.dec = entrada.q = '';
    if (peso > 0) {
      if (modo === 'lboz') {
        const onzas = Math.round(peso * 16 * 10) / 10;
        const lb = Math.floor(onzas / 16 + 1e-9);
        const oz = Math.round((onzas - lb * 16) * 10) / 10;
        entrada.lb = lb ? String(lb) : '';
        entrada.oz = oz ? String(oz) : '';
      } else if (modo === 'lb') {
        entrada.dec = String(redondear2(peso));
      } else {
        entrada.q = String(redondear2(peso * pesoProducto.precio));
      }
    }
    campoActivo = modo === 'lboz' ? 'lb' : modo === 'lb' ? 'dec' : 'q';
    pesoErrorEl.classList.remove('visible');
    pintarRapidos();
    pintarBascula();
  }

  function presionarTecla(tecla) {
    if (!pesoProducto) return;
    pesoErrorEl.classList.remove('visible');
    let actual = entrada[campoActivo];
    if (tecla === 'borrar') {
      actual = actual.slice(0, -1);
    } else if (tecla === '.') {
      if (actual.includes('.')) return;
      actual = (actual || '0') + '.';
    } else {
      if (actual === '0') actual = '';
      const decimales = actual.includes('.') ? actual.split('.')[1].length : 0;
      const maxDecimales = campoActivo === 'q' ? 2 : campoActivo === 'oz' ? 1 : 3;
      if (actual.includes('.') && decimales >= maxDecimales) return;
      if (!actual.includes('.') && actual.length >= 4) return;
      actual += tecla;
    }
    // Una libra tiene 16 onzas: más que eso no cabe en la casilla de onzas.
    if (campoActivo === 'oz' && numero(actual) >= 16) {
      sacudir();
      pesoErrorEl.textContent = 'Las onzas van de 0 a 15. Para 16 onzas o más, suma una libra.';
      pesoErrorEl.classList.add('visible');
      return;
    }
    entrada[campoActivo] = actual;
    pintarBascula();
  }

  function sacudir() {
    const display = document.getElementById('bascula-display');
    display.classList.remove('cv-display--error');
    void display.offsetWidth;
    display.classList.add('cv-display--error');
  }

  function abrirModalPeso(producto, linea = null) {
    pesoProducto = producto;
    pesoLineaId = linea ? linea.lineaId : null;
    pesoTituloEl.textContent = producto.nombre;
    pesoPrecioLbEl.textContent = `${formatearMoneda(producto.precio)} por libra`;
    const url = obtenerUrlFoto(producto);
    basculaFotoEl.src = url || '';
    basculaFotoEl.classList.toggle('oculto', !url);
    pesoErrorEl.classList.remove('visible');

    entrada.lb = entrada.oz = entrada.dec = entrada.q = '';
    if (linea) modoBascula = 'lboz';
    campoActivo = modoBascula === 'lboz' ? 'lb' : modoBascula === 'lb' ? 'dec' : 'q';
    if (linea) {
      // Corregir el peso: se parte del peso ya cobrado, en libras y onzas.
      const onzas = Math.round(linea.cantidad * 16 * 10) / 10;
      const lb = Math.floor(onzas / 16 + 1e-9);
      const oz = Math.round((onzas - lb * 16) * 10) / 10;
      entrada.lb = lb ? String(lb) : '';
      entrada.oz = oz ? String(oz) : '';
    }

    ticketEl.classList.add('oculto');
    basculaEl.classList.remove('oculto');
    panelEl.classList.add('cv-panel--pesando');
    document.querySelectorAll('.cv-mosaico').forEach((t) => {
      t.classList.toggle('seleccionado', t.dataset.productoId === String(producto.id));
    });
    pintarRapidos();
    pintarBascula();
  }

  function cerrarModalPeso() {
    basculaEl.classList.add('oculto');
    ticketEl.classList.remove('oculto');
    panelEl.classList.remove('cv-panel--pesando');
    pesoProducto = null;
    pesoLineaId = null;
    document.querySelectorAll('.cv-mosaico.seleccionado').forEach((t) => t.classList.remove('seleccionado'));
  }

  function guardarPeso() {
    const peso = pesoDeLaBascula();
    if (!(peso > 0)) {
      sacudir();
      pesoErrorEl.textContent = 'Escribe el peso que marca la pesa.';
      pesoErrorEl.classList.add('visible');
      return;
    }
    const nombre = pesoProducto.nombre;
    if (pesoLineaId != null) {
      const linea = carrito.find((l) => l.lineaId === pesoLineaId);
      if (linea) linea.cantidad = peso;
      lineaResaltada = pesoLineaId;
    } else {
      // Cada pesada es una línea propia (un pollo = una línea).
      lineaResaltada = siguienteLineaId++;
      carrito.push({
        lineaId: lineaResaltada,
        productoId: pesoProducto.id,
        nombre: pesoProducto.nombre,
        precio: pesoProducto.precio,
        costo: pesoProducto.costo || 0,
        cantidad: peso,
        esPeso: true,
        extra: 0,
        nota: '',
      });
    }
    cerrarModalPeso();
    renderizarCarrito();
    if (window.mostrarAviso) mostrarAviso(`${formatearPeso(peso)} de ${nombre} agregado`);
  }

  modosBascula.forEach((b) => b.addEventListener('click', () => cambiarModo(b.dataset.modo)));
  camposBascula.forEach((c) => c.addEventListener('click', () => {
    campoActivo = c.dataset.campo;
    pintarBascula();
  }));
  document.querySelectorAll('#bascula-teclado button').forEach((b) => {
    b.addEventListener('click', () => presionarTecla(b.dataset.tecla));
  });
  botonGuardarPesoEl.addEventListener('click', guardarPeso);
  document.getElementById('boton-cerrar-peso-x').addEventListener('click', cerrarModalPeso);

  // Teclado físico (o de la tablet con funda): números, punto, borrar,
  // Enter para agregar, Esc para cerrar y Tab para saltar de libras a onzas.
  document.addEventListener('keydown', (e) => {
    if (!pesoProducto) return;
    if (document.querySelector('.fondo-modal:not(.oculto)')) return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (/^\d$/.test(e.key)) presionarTecla(e.key);
    else if (e.key === '.' || e.key === ',') presionarTecla('.');
    else if (e.key === 'Backspace') presionarTecla('borrar');
    else if (e.key === 'Enter') guardarPeso();
    else if (e.key === 'Escape') cerrarModalPeso();
    else if (e.key === 'Tab' && modoBascula === 'lboz') {
      campoActivo = campoActivo === 'lb' ? 'oz' : 'lb';
      pintarBascula();
    } else return;
    e.preventDefault();
  });

  // ---------- Modal de extra/nota por línea ----------
  const fondoExtraLineaEl = document.getElementById('fondo-extra-linea');
  const extraLineaTituloEl = document.getElementById('extra-linea-titulo');
  const extraLineaMontoEl = document.getElementById('extra-linea-monto');
  const extraLineaNotaEl = document.getElementById('extra-linea-nota');
  const botonGuardarExtraLineaEl = document.getElementById('boton-guardar-extra-linea');
  const botonCancelarExtraLineaEl = document.getElementById('boton-cancelar-extra-linea');
  let lineaIdEditandoExtra = null;
  const campoExtraUnidadesEl = document.getElementById('campo-extra-unidades');
  const extraLineaUnidadesEl = document.getElementById('extra-linea-unidades');
  const extraLineaUnidadesAyudaEl = document.getElementById('extra-linea-unidades-ayuda');

  function abrirModalExtra(linea) {
    lineaIdEditandoExtra = linea.lineaId;
    extraLineaTituloEl.textContent = `Ajustar: ${linea.nombre}`;
    extraLineaMontoEl.value = linea.extra ? String(linea.extra) : '';
    extraLineaNotaEl.value = linea.nota || '';

    // Con más de una unidad se puede aplicar el extra solo a algunas
    // (ej. de 2 bionicos, uno con topping y otro normal).
    if (linea.cantidad > 1) {
      campoExtraUnidadesEl.classList.remove('oculto');
      extraLineaUnidadesEl.max = String(linea.cantidad);
      extraLineaUnidadesEl.value = String(linea.cantidad);
      extraLineaUnidadesAyudaEl.textContent =
        `Hay ${linea.cantidad} unidades. Las que no elijas quedan como están.`;
    } else {
      campoExtraUnidadesEl.classList.add('oculto');
    }
    fondoExtraLineaEl.classList.remove('oculto');
  }

  function cerrarModalExtra() {
    fondoExtraLineaEl.classList.add('oculto');
    lineaIdEditandoExtra = null;
  }

  botonCancelarExtraLineaEl.addEventListener('click', cerrarModalExtra);
  document.getElementById('boton-cerrar-extra-linea-x').addEventListener('click', cerrarModalExtra);
  fondoExtraLineaEl.addEventListener('click', (e) => {
    if (e.target === fondoExtraLineaEl) cerrarModalExtra();
  });

  // Une líneas "normales" (sin extra ni nota) del mismo producto.
  function fusionarLineasNormales() {
    const resultado = [];
    carrito.forEach((linea) => {
      const esNormal = !linea.esPeso && !(linea.extra > 0) && !linea.nota;
      const destino = esNormal
        ? resultado.find((l) => l.productoId === linea.productoId && !l.esPeso && !(l.extra > 0) && !l.nota)
        : null;
      if (destino) destino.cantidad += linea.cantidad;
      else resultado.push(linea);
    });
    carrito = resultado;
  }

  botonGuardarExtraLineaEl.addEventListener('click', () => {
    if (lineaIdEditandoExtra == null) return;
    const indice = carrito.findIndex((l) => l.lineaId === lineaIdEditandoExtra);
    if (indice === -1) return;
    const linea = carrito[indice];

    const valorExtra = parseFloat(extraLineaMontoEl.value);
    const extra = isNaN(valorExtra) || valorExtra < 0 ? 0 : valorExtra;
    const nota = extraLineaNotaEl.value.trim();

    let unidades = linea.cantidad;
    if (linea.cantidad > 1) {
      const pedidas = parseInt(extraLineaUnidadesEl.value, 10);
      if (!isNaN(pedidas)) unidades = Math.min(Math.max(pedidas, 1), linea.cantidad);
    }

    if (unidades < linea.cantidad) {
      // Solo algunas unidades llevan el extra: se separan en otra línea.
      if (extra > 0 || nota) {
        linea.cantidad -= unidades;
        carrito.splice(indice + 1, 0, {
          lineaId: siguienteLineaId++,
          productoId: linea.productoId,
          nombre: linea.nombre,
          precio: linea.precio,
          cantidad: unidades,
          extra,
          nota,
        });
      }
    } else {
      linea.extra = extra;
      linea.nota = nota;
    }

    fusionarLineasNormales();
    cerrarModalExtra();
    renderizarCarrito();
  });

  function cambiarCantidad(lineaId, delta) {
    const linea = carrito.find((l) => l.lineaId === lineaId);
    if (!linea) return;
    linea.cantidad += delta;
    if (linea.cantidad <= 0) {
      carrito = carrito.filter((l) => l.lineaId !== lineaId);
    }
    renderizarCarrito();
  }

  function eliminarLinea(lineaId) {
    carrito = carrito.filter((l) => l.lineaId !== lineaId);
    renderizarCarrito();
  }

  function calcularSubtotalProductos() {
    return redondear2(carrito.reduce((acc, l) => acc + subtotalLinea(l), 0));
  }

  function calcularTotal() {
    const envio = esDomicilio ? obtenerCostoEnvio() : 0;
    return calcularSubtotalProductos() + envio;
  }

  const botonCobrarEl = document.getElementById('boton-cobrar');
  const ticketCuentaEl = document.getElementById('cv-ticket-cuenta');
  const cobroTotalEl = document.getElementById('cobro-total');

  function renderizarCarrito() {
    carritoListaEl.innerHTML = '';

    if (carrito.length === 0) {
      carritoVacioEl.classList.remove('oculto');
    } else {
      carritoVacioEl.classList.add('oculto');

      carrito.forEach((linea) => {
        const extra = linea.extra || 0;
        const subtotal = subtotalLinea(linea);
        const extraHtml = extra > 0
          ? `<span class="cv-linea__extra">+ ${formatearMoneda(extra)} extra</span>`
          : '';
        const notaHtml = linea.nota
          ? `<span class="cv-linea__nota">${escaparHtml(linea.nota)}</span>`
          : '';
        const producto = productos.find((p) => p.id === linea.productoId);
        const url = obtenerUrlFoto(producto);
        const fila = document.createElement('div');
        fila.className = 'cv-linea' + (linea.lineaId === lineaResaltada ? ' cv-linea--nueva' : '');
        fila.innerHTML = `
          ${url ? `<img src="${url}" class="cv-linea__foto" alt="" />` : '<span class="cv-linea__foto cv-linea__foto--vacia" aria-hidden="true">🥩</span>'}
          <div class="cv-linea__info">
            <span class="cv-linea__nombre">${escaparHtml(linea.nombre)}</span>
            <span class="cv-linea__detalle">${linea.esPeso ? `<strong>${textoCantidad(linea)}</strong> × ${formatearMoneda(linea.precio)}/lb` : `${formatearMoneda(linea.precio)} c/u`}</span>
            ${extraHtml}
            ${notaHtml}
          </div>
          <div class="cv-linea__acciones">
            ${linea.esPeso ? '' : `<span class="cv-stepper">
              <button type="button" class="cv-stepper__boton" data-accion="restar" aria-label="Quitar uno">−</button>
              <span class="cv-stepper__cantidad">${textoCantidad(linea)}</span>
              <button type="button" class="cv-stepper__boton" data-accion="sumar" aria-label="Agregar uno">+</button>
            </span>`}
            <span class="cv-linea__subtotal">${formatearMoneda(subtotal)}</span>
          </div>
          <div class="cv-linea__botones">
            <button type="button" class="cv-icono carrito-linea__extra-boton" aria-label="${linea.esPeso ? 'Corregir peso' : 'Cargo extra o nota'}" title="${linea.esPeso ? 'Corregir peso' : 'Cargo extra / nota'}">
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/></svg>
            </button>
            <button type="button" class="cv-icono cv-icono--eliminar carrito-linea__eliminar" aria-label="Quitar del ticket" title="Quitar">
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg>
            </button>
          </div>
        `;

        if (!linea.esPeso) {
          fila.querySelector('[data-accion="restar"]').addEventListener('click', () =>
            cambiarCantidad(linea.lineaId, -1)
          );
          fila.querySelector('[data-accion="sumar"]').addEventListener('click', () =>
            cambiarCantidad(linea.lineaId, 1)
          );
        }
        fila.querySelector('.carrito-linea__eliminar').addEventListener('click', () =>
          eliminarLinea(linea.lineaId)
        );
        fila.querySelector('.carrito-linea__extra-boton').addEventListener('click', async () => {
          if (!linea.esPeso) return abrirModalExtra(linea);
          const prod = producto || (await DB.obtenerPorId(DB.STORES.PRODUCTOS, linea.productoId));
          abrirModalPeso(prod || { id: linea.productoId, nombre: linea.nombre, precio: linea.precio }, linea);
        });

        carritoListaEl.appendChild(fila);
        if (linea.lineaId === lineaResaltada) {
          fila.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
    }
    lineaResaltada = null;

    const total = calcularTotal();
    carritoTotalMontoEl.textContent = formatearMoneda(total);
    cobroTotalEl.textContent = formatearMoneda(total);
    const n = carrito.length;
    ticketCuentaEl.textContent = n === 0 ? 'Vacío' : n === 1 ? '1 producto' : `${n} productos`;
    botonCobrarEl.disabled = n === 0;
    botonCobrarEl.textContent = n === 0 ? 'Cobrar' : `Cobrar ${formatearMoneda(calcularSubtotalProductos())}`;
    if (metodoPago === 'efectivo') actualizarVuelto();
    ocultarError();
  }

  // ---------- Ventana de cobro ----------
  const fondoCobroEl = document.getElementById('fondo-cobro');
  function abrirCobro() {
    if (carrito.length === 0) return;
    if (pesoProducto) cerrarModalPeso();
    renderizarCarrito();
    fondoCobroEl.classList.remove('oculto');
    // Efectivo es lo más común en mostrador: queda elegido de una vez.
    if (!metodoPago) {
      const chipEfectivo = chipsPago.find((c) => c.dataset.metodo === 'efectivo');
      if (chipEfectivo && !esPedidosYa) chipEfectivo.click();
    }
  }
  function cerrarCobro() {
    fondoCobroEl.classList.add('oculto');
  }
  botonCobrarEl.addEventListener('click', abrirCobro);
  document.getElementById('boton-cerrar-cobro-x').addEventListener('click', cerrarCobro);
  fondoCobroEl.addEventListener('click', (e) => {
    if (e.target === fondoCobroEl) cerrarCobro();
  });

  function limpiarCamposDomicilio() {
    domicilioNombreEl.value = '';
    domicilioTelefonoEl.value = '';
    domicilioDireccionEl.value = '';
    domicilioCostoEnvioEl.value = '';
    domicilioTelefonoAlternoEl.value = '';
    domicilioNotasEl.value = '';
    esDomicilio = false;
    esPedidosYa = false;
    pedidosYaNombreEl.value = '';
    chipsEntrega.forEach((c) => c.classList.toggle('activo', c.dataset.tipo === 'mostrador'));
    domicilioCamposEl.classList.add('oculto');
    pedidosYaCamposEl.classList.add('oculto');
    contenedorMetodoPagoEl.classList.remove('oculto');
    ventaClienteSelectEl.value = '';
    actualizarCamposDomicilioSegunCliente();
  }

  // ---------- Método de pago ----------

  chipsPago.forEach((chip) => {
    chip.addEventListener('click', () => {
      metodoPago = chip.dataset.metodo;
      chipsPago.forEach((c) => c.classList.toggle('activo', c === chip));
      ocultarError();

      if (metodoPago === 'efectivo') {
        campoEfectivoRecibidoWrap.classList.remove('oculto');
        actualizarVuelto();
      } else {
        campoEfectivoRecibidoWrap.classList.add('oculto');
        efectivoRecibidoEl.value = '';
        resultadoVueltoEl.classList.add('oculto');
      }

      actualizarCamposDePagoElectronico();
    });
  });

  // ---------- Banco / cuenta / transacción (tarjeta y depósito) ----------

  const campoBancoPagoEl = document.getElementById('campo-banco-pago');
  const bancoSelectEl = document.getElementById('venta-banco-select');
  const botonNuevoBancoEl = document.getElementById('boton-nuevo-banco');
  const campoCuentaClienteEl = document.getElementById('campo-cuenta-cliente');
  const cuentaClienteEl = document.getElementById('venta-cuenta-cliente');
  const campoNumeroTransaccionEl = document.getElementById('campo-numero-transaccion');
  const numeroTransaccionEl = document.getElementById('venta-numero-transaccion');
  let bancos = [];

  async function cargarBancos(idASeleccionar) {
    try {
      bancos = await DB.obtenerTodos(DB.STORES.BANCOS);
      bancos.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
    } catch (err) {
      bancos = [];
    }
    bancoSelectEl.innerHTML = '<option value="">— Sin especificar —</option>';
    bancos.forEach((b) => {
      const opt = document.createElement('option');
      opt.value = String(b.id);
      opt.textContent = b.nombre;
      bancoSelectEl.appendChild(opt);
    });
    if (idASeleccionar != null) bancoSelectEl.value = String(idASeleccionar);
  }

  function actualizarCamposDePagoElectronico() {
    const esTarjeta = metodoPago === 'tarjeta';
    const esDeposito = metodoPago === 'deposito';
    campoBancoPagoEl.classList.toggle('oculto', !(esTarjeta || esDeposito));
    campoNumeroTransaccionEl.classList.toggle('oculto', !esTarjeta);
    campoCuentaClienteEl.classList.toggle('oculto', !esDeposito);
    if (!esTarjeta) numeroTransaccionEl.value = '';
    if (!esDeposito) cuentaClienteEl.value = '';
    if (!esTarjeta && !esDeposito) bancoSelectEl.value = '';
  }

  botonNuevoBancoEl.addEventListener('click', async () => {
    const nombreIngresado = window.prompt('Nombre del banco:');
    const nombre = nombreIngresado ? nombreIngresado.trim() : '';
    if (!nombre) return;

    const existente = bancos.find((b) => (b.nombre || '').toLowerCase() === nombre.toLowerCase());
    if (existente) {
      bancoSelectEl.value = String(existente.id);
      return;
    }

    try {
      const nuevoId = await DB.agregar(DB.STORES.BANCOS, { nombre });
      await cargarBancos(nuevoId);
    } catch (err) {
      mostrarError('No se pudo guardar el banco.');
    }
  });

  function datosPagoParaGuardar() {
    if (metodoPago !== 'tarjeta' && metodoPago !== 'deposito') return {};
    const bancoId = bancoSelectEl.value ? parseInt(bancoSelectEl.value, 10) : null;
    const banco = bancos.find((b) => b.id === bancoId);
    const datos = { bancoId, bancoNombre: banco ? banco.nombre : '' };
    if (metodoPago === 'deposito') datos.numeroCuenta = cuentaClienteEl.value.trim();
    if (metodoPago === 'tarjeta') datos.numeroTransaccion = numeroTransaccionEl.value.trim();
    return datos;
  }

  function actualizarVuelto() {
    const recibido = parseFloat(efectivoRecibidoEl.value);
    if (isNaN(recibido)) {
      resultadoVueltoEl.classList.add('oculto');
      return;
    }
    const total = calcularTotal();
    const vuelto = recibido - total;

    resultadoVueltoEl.classList.remove('oculto');
    if (vuelto < 0) {
      resultadoVueltoEl.textContent = `Falta ${formatearMoneda(Math.abs(vuelto))}`;
      resultadoVueltoEl.classList.add('resultado-vuelto--falta');
      resultadoVueltoEl.classList.remove('resultado-vuelto--ok');
    } else {
      resultadoVueltoEl.textContent = `Vuelto: ${formatearMoneda(vuelto)}`;
      resultadoVueltoEl.classList.add('resultado-vuelto--ok');
      resultadoVueltoEl.classList.remove('resultado-vuelto--falta');
    }
  }

  efectivoRecibidoEl.addEventListener('input', actualizarVuelto);

  document.querySelectorAll('.chip-billete').forEach((chip) => {
    chip.addEventListener('click', () => {
      const monto = chip.dataset.monto === 'exacto' ? calcularTotal() : parseFloat(chip.dataset.monto);
      efectivoRecibidoEl.value = String(Math.round(monto * 100) / 100);
      actualizarVuelto();
      ocultarError();
    });
  });

  function etiquetaMetodoPago(metodo) {
    switch (metodo) {
      case 'efectivo':
        return 'Efectivo';
      case 'tarjeta':
        return 'Tarjeta';
      case 'deposito':
        return 'Depósito';
      case 'pedidosya':
        return 'Pedidos Ya';
      default:
        return '';
    }
  }

  function mostrarError(mensaje) {
    ventaErrorEl.textContent = mensaje;
    ventaErrorEl.classList.add('visible');
  }

  function ocultarError() {
    ventaErrorEl.classList.remove('visible');
  }

  // ---------- Confirmar venta ----------

  botonConfirmarEl.addEventListener('click', async () => {
    if (carrito.length === 0) {
      mostrarError('Agrega al menos un producto al carrito.');
      return;
    }
    if (!metodoPago) {
      mostrarError('Selecciona un método de pago.');
      return;
    }

    if (metodoPago === 'efectivo') {
      const recibido = parseFloat(efectivoRecibidoEl.value);
      if (isNaN(recibido)) {
        mostrarError('Escribe con cuánto paga el cliente (o toca "Exacto").');
        efectivoRecibidoEl.focus();
        return;
      }
      if (recibido < calcularTotal() - 0.005) {
        mostrarError(`Lo que paga el cliente no alcanza: faltan ${formatearMoneda(calcularTotal() - recibido)}.`);
        efectivoRecibidoEl.focus();
        return;
      }
    }

    const clienteSeleccionado = obtenerClienteSeleccionado();
    const nombrePedidosYa = pedidosYaNombreEl.value.trim() || (clienteSeleccionado ? clienteSeleccionado.nombre : '');
    if (esPedidosYa && !nombrePedidosYa) {
      mostrarError('Para Pedidos Ya, escribe el nombre del cliente.');
      pedidosYaNombreEl.focus();
      return;
    }

    const nombreCliente = domicilioNombreEl.value.trim();
    const telefonoCliente = domicilioTelefonoEl.value.trim();
    const direccionCliente = domicilioDireccionEl.value.trim();
    // Con cliente elegido, el teléfono alterno y las referencias salen de su
    // ficha en Clientes; sin cliente, de los campos manuales.
    const telefonoAlterno = clienteSeleccionado
      ? (clienteSeleccionado.telefonoAlterno || '')
      : domicilioTelefonoAlternoEl.value.trim();
    const notasEntrega = clienteSeleccionado
      ? (clienteSeleccionado.notas || '')
      : domicilioNotasEl.value.trim();
    const clienteId = ventaClienteSelectEl.value ? parseInt(ventaClienteSelectEl.value, 10) : null;

    // El botón se bloquea ya mismo (antes de pedir el código) para que un
    // doble toque no registre la venta dos veces.
    botonConfirmarEl.disabled = true;

    const vendedor = await Pin.pedir('Confirmar venta');
    if (!vendedor) {
      botonConfirmarEl.disabled = false;
      return;
    }

    try {
      // Siguiente recibo = mayor número guardado + 1, leído del índice
      // (tiempo constante aunque haya decenas de miles de ventas).
      const ultimoRecibo = await DB.ultimaClaveDeIndice(DB.STORES.VENTAS, 'numeroRecibo');
      const numeroRecibo = (ultimoRecibo || 0) + 1;

      const costoEnvio = esDomicilio ? obtenerCostoEnvio() : 0;
      const total = calcularTotal();
      const fecha = Date.now();

      const ventaId = await DB.agregar(DB.STORES.VENTAS, {
        numeroRecibo,
        fecha,
        usuarioId: vendedor.id,
        metodoPago,
        total,
        ganancia: redondear2(carrito.reduce((acc, l) => acc + gananciaLinea(l), 0)),
        cajaId: cajaActiva.id,
        ...datosPagoParaGuardar(),
        esDomicilio,
        esPedidosYa,
        tipoEntrega: esPedidosYa ? 'pedidosya' : esDomicilio ? 'domicilio' : 'local',
        costoEnvio,
        clienteId,
        clienteNombre: esDomicilio ? nombreCliente : esPedidosYa ? nombrePedidosYa : '',
        clienteTelefono: esDomicilio ? telefonoCliente : '',
        clienteDireccion: esDomicilio ? direccionCliente : '',
        telefonoAlterno: esDomicilio ? telefonoAlterno : '',
        notasEntrega: esDomicilio ? notasEntrega : '',
      });

      for (const linea of carrito) {
        const extra = linea.extra || 0;
        await DB.agregar(DB.STORES.DETALLE_VENTA, {
          ventaId,
          productoId: linea.productoId,
          nombreProducto: linea.nombre,
          precioUnitario: linea.precio,
          costoUnitario: linea.costo || 0,
          cantidad: linea.cantidad,
          esPeso: !!linea.esPeso,
          extra,
          nota: linea.nota || '',
          subtotal: subtotalLinea(linea),
          ganancia: gananciaLinea(linea),
        });
      }

      cerrarCobro();
      mostrarRecibo({
        numeroRecibo,
        fecha,
        cajero: vendedor.nombre,
        metodoPago,
        lineas: carrito.slice(),
        subtotal: calcularSubtotalProductos(),
        costoEnvio,
        total,
        esDomicilio,
        esPedidosYa,
        telefonoNegocio,
        direccionNegocio,
        clienteNombre: esPedidosYa ? nombrePedidosYa : nombreCliente,
        clienteTelefono: telefonoCliente,
        clienteDireccion: direccionCliente,
        telefonoAlterno,
        notasEntrega,
      });

      carrito = [];
      metodoPago = null;
      chipsPago.forEach((c) => c.classList.remove('activo'));
      campoEfectivoRecibidoWrap.classList.add('oculto');
      efectivoRecibidoEl.value = '';
      resultadoVueltoEl.classList.add('oculto');
      actualizarCamposDePagoElectronico();
      limpiarCamposDomicilio();
      renderizarCarrito();
    } catch (err) {
      mostrarError('No se pudo registrar la venta. Intenta de nuevo.');
    } finally {
      botonConfirmarEl.disabled = false;
    }
  });

  // ---------- Recibo ----------

  function mostrarRecibo(venta) {
    ultimaVentaParaRecibo = venta;
    const fechaTexto = new Date(venta.fecha).toLocaleString('es-GT', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    let filasHtml = '';
    venta.lineas.forEach((linea) => {
      const extra = linea.extra || 0;
      const subtotal = subtotalLinea(linea);
      const nombreConExtra = extra > 0
        ? `${escaparHtml(linea.nombre)} (+${formatearMoneda(extra)} extra c/u)`
        : escaparHtml(linea.nombre);
      const notaHtml = linea.nota
        ? `<div class="recibo-linea-nota"><em>${escaparHtml(linea.nota)}</em></div>`
        : '';
      filasHtml += `
        <div class="recibo-linea">
          <span>${textoCantidad(linea)} × ${nombreConExtra}</span>
          <span>${formatearMoneda(subtotal)}</span>
        </div>
        ${notaHtml}
      `;
    });

    const envioHtml =
      venta.esDomicilio && venta.costoEnvio > 0
        ? `<div class="recibo-linea"><span>Envío a domicilio</span><span>${formatearMoneda(venta.costoEnvio)}</span></div>`
        : '';

    const domicilioHtml = venta.esDomicilio
      ? `
        <div class="recibo-domicilio">
          <strong>🛵 Entrega a domicilio</strong>
          ${venta.clienteNombre ? `<div>${escaparHtml(venta.clienteNombre)}</div>` : ''}
          ${venta.clienteTelefono ? `<div>${escaparHtml(venta.clienteTelefono)}</div>` : ''}
          ${venta.clienteDireccion ? `<div>${escaparHtml(venta.clienteDireccion)}</div>` : ''}
          ${venta.telefonoAlterno ? `<div>Tel. alterno: ${escaparHtml(venta.telefonoAlterno)}</div>` : ''}
          ${venta.notasEntrega ? `<div><em>${escaparHtml(venta.notasEntrega)}</em></div>` : ''}
        </div>
      `
      : '';

    reciboContenidoEl.innerHTML = `
      <h3 class="recibo-titulo">Carnicería</h3>
      ${venta.direccionNegocio ? `<p class="recibo-meta">${escaparHtml(venta.direccionNegocio)}</p>` : ''}
      ${venta.telefonoNegocio ? `<p class="recibo-meta">Tel: ${escaparHtml(venta.telefonoNegocio)}</p>` : ''}
      <p class="recibo-meta">${fechaTexto}</p>
      <p class="recibo-meta">Recibo #${venta.numeroRecibo}</p>
      <p class="recibo-meta">Atendió: ${escaparHtml(venta.cajero)}</p>
      <hr class="recibo-separador" />
      <div class="recibo-lineas">${filasHtml}</div>
      ${envioHtml}
      <hr class="recibo-separador" />
      <div class="recibo-total">
        <span>Total</span>
        <span>${formatearMoneda(venta.total)}</span>
      </div>
      <p class="recibo-metodo">Método de pago: ${etiquetaMetodoPago(venta.metodoPago)}</p>
      ${domicilioHtml}
      ${venta.esPedidosYa ? `<div class="recibo-domicilio"><strong>🛍️ Pedidos Ya</strong><div>Cliente: ${escaparHtml(venta.clienteNombre || '')}</div></div>` : ''}
      <p class="recibo-gracias">¡Gracias por su compra!</p>
    `;

    dibujarReciboCanvas(venta);

    fondoRecibo.classList.remove('oculto');
  }

  function dibujarReciboCanvas(venta) {
    const ancho = 384;
    const margenX = 24;
    const alturaLinea = 24;
    const alturaNota = 16;
    const tieneEnvio = venta.esDomicilio && venta.costoEnvio > 0;
    let lineasDomicilio = venta.esDomicilio ? 3 : 0; // título + teléfono + dirección
    if (venta.esDomicilio && venta.telefonoAlterno) lineasDomicilio += 1;
    if (venta.esDomicilio && venta.notasEntrega) lineasDomicilio += 1;
    let alturaFija = 220; // encabezado + separadores + total + pie
    if (tieneEnvio) alturaFija += alturaLinea;
    if (venta.esDomicilio) alturaFija += lineasDomicilio * 18 + 20;
    if (venta.telefonoNegocio) alturaFija += 20;
    const lineasDireccionNegocio = venta.direccionNegocio ? ImpresoraBLE.partirTexto(venta.direccionNegocio, 44) : [];
    alturaFija += lineasDireccionNegocio.length * 20;
    if (venta.esPedidosYa) alturaFija += 44;
    const cantidadNotas = venta.lineas.filter((l) => l.nota).length;
    // Margen extra al final: sin esto, el corte automático de la impresora
    // cae encima del último texto en vez de dejarlo completo antes de cortar.
    const margenInferior = 70;
    const alto = alturaFija + venta.lineas.length * alturaLinea + cantidadNotas * alturaNota + margenInferior;

    // Se dibuja a 1.5x y se escala el contexto (no las coordenadas de abajo)
    // para que la imagen final tenga ~576px de ancho — la resolución
    // estándar de impresoras térmicas de 80mm a 203dpi — y se vea nítida
    // al imprimirse, en vez de pixelada.
    const escalaImpresion = 1.5;
    reciboCanvas.width = ancho * escalaImpresion;
    reciboCanvas.height = alto * escalaImpresion;

    const ctx = reciboCanvas.getContext('2d');
    ctx.scale(escalaImpresion, escalaImpresion);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    let y = 20;

    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Carnicería', ancho / 2, y);
    y += 30;

    ctx.font = '13px sans-serif';
    for (const lineaDireccion of lineasDireccionNegocio) {
      ctx.fillText(lineaDireccion, ancho / 2, y);
      y += 20;
    }

    if (venta.telefonoNegocio) {
      ctx.fillText(`Tel: ${venta.telefonoNegocio}`, ancho / 2, y);
      y += 20;
    }

    const fechaTexto = new Date(venta.fecha).toLocaleString('es-GT', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    ctx.font = '13px sans-serif';
    ctx.fillText(fechaTexto, ancho / 2, y);
    y += 20;
    ctx.fillText(`Recibo #${venta.numeroRecibo}`, ancho / 2, y);
    y += 20;
    ctx.fillText(`Atendió: ${venta.cajero}`, ancho / 2, y);
    y += 20;

    ctx.textAlign = 'left';
    ctx.strokeStyle = '#cccccc';
    ctx.beginPath();
    ctx.moveTo(margenX, y);
    ctx.lineTo(ancho - margenX, y);
    ctx.stroke();
    y += 14;

    ctx.font = '13px sans-serif';
    venta.lineas.forEach((linea) => {
      const extra = linea.extra || 0;
      const subtotal = subtotalLinea(linea);
      const precioTexto = extra > 0
        ? `${formatearMoneda(linea.precio)} +${formatearMoneda(extra)} extra`
        : formatearMoneda(linea.precio);
      const textoIzq = `${textoCantidad(linea)} x ${linea.nombre} (${precioTexto}${linea.esPeso ? '/lb' : ''})`;
      const textoDer = formatearMoneda(subtotal);
      ctx.textAlign = 'left';
      ctx.font = '13px sans-serif';
      ctx.fillText(recortarTexto(ctx, textoIzq, ancho - margenX * 2 - 70), margenX, y);
      ctx.textAlign = 'right';
      ctx.fillText(textoDer, ancho - margenX, y);
      y += alturaLinea;
      if (linea.nota) {
        ctx.textAlign = 'left';
        ctx.font = 'italic 11px sans-serif';
        ctx.fillText(recortarTexto(ctx, linea.nota, ancho - margenX * 2), margenX, y);
        y += alturaNota;
      }
    });

    if (tieneEnvio) {
      ctx.textAlign = 'left';
      ctx.fillText('Envío a domicilio', margenX, y);
      ctx.textAlign = 'right';
      ctx.fillText(formatearMoneda(venta.costoEnvio), ancho - margenX, y);
      y += alturaLinea;
    }

    ctx.textAlign = 'left';
    ctx.beginPath();
    ctx.moveTo(margenX, y);
    ctx.lineTo(ancho - margenX, y);
    ctx.stroke();
    y += 16;

    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Total', margenX, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatearMoneda(venta.total), ancho - margenX, y);
    y += 30;

    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Método de pago: ${etiquetaMetodoPago(venta.metodoPago)}`, ancho / 2, y);
    y += 24;

    if (venta.esPedidosYa) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('🛍️ Pedidos Ya', margenX, y);
      y += 18;
      ctx.font = '13px sans-serif';
      ctx.fillText(recortarTexto(ctx, `Cliente: ${venta.clienteNombre || ''}`, ancho - margenX * 2), margenX, y);
      y += 26;
    }

    if (venta.esDomicilio) {
      ctx.textAlign = 'left';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('🛵 Entrega a domicilio', margenX, y);
      y += 18;
      ctx.font = '13px sans-serif';
      if (venta.clienteNombre) {
        ctx.fillText(venta.clienteNombre, margenX, y);
        y += 18;
      }
      if (venta.clienteTelefono) {
        ctx.fillText(venta.clienteTelefono, margenX, y);
        y += 18;
      }
      if (venta.clienteDireccion) {
        ctx.fillText(recortarTexto(ctx, venta.clienteDireccion, ancho - margenX * 2), margenX, y);
        y += 18;
      }
      if (venta.telefonoAlterno) {
        ctx.fillText(`Tel. alterno: ${venta.telefonoAlterno}`, margenX, y);
        y += 18;
      }
      if (venta.notasEntrega) {
        ctx.font = 'italic 13px sans-serif';
        ctx.fillText(recortarTexto(ctx, venta.notasEntrega, ancho - margenX * 2), margenX, y);
        y += 18;
      }
      y += 2;
    }

    ctx.font = 'italic 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('¡Gracias por su compra!', ancho / 2, y);

    // Las impresoras térmicas solo imprimen blanco o negro puro (sin grises).
    // Sin este paso, el suavizado (antialiasing) del texto queda en tonos
    // grises que la app de impresión convierte de forma inconsistente,
    // resultando en un ticket borroso o "pixelado". Aquí se convierte cada
    // píxel a blanco o negro puro antes de compartir la imagen.
    binarizarCanvas(reciboCanvas);
  }

  function binarizarCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    const imagenDatos = ctx.getImageData(0, 0, width, height);
    const datos = imagenDatos.data;
    const umbral = 180;
    for (let i = 0; i < datos.length; i += 4) {
      const luminancia = 0.299 * datos[i] + 0.587 * datos[i + 1] + 0.114 * datos[i + 2];
      const valor = luminancia < umbral ? 0 : 255;
      datos[i] = valor;
      datos[i + 1] = valor;
      datos[i + 2] = valor;
    }
    ctx.putImageData(imagenDatos, 0, 0);
  }

  function recortarTexto(ctx, texto, maxAncho) {
    if (ctx.measureText(texto).width <= maxAncho) return texto;
    let recortado = texto;
    while (recortado.length > 0 && ctx.measureText(recortado + '…').width > maxAncho) {
      recortado = recortado.slice(0, -1);
    }
    return recortado + '…';
  }

  // Imprime directo por Bluetooth (Web Bluetooth): solo funciona en Bluefy.
  botonImprimirDirecto.addEventListener('click', async () => {
    if (!ultimaVentaParaRecibo) return;
    if (!ImpresoraBLE.disponible()) {
      window.alert('Este navegador no permite imprimir. Abre la app en Bluefy para imprimir el recibo.');
      return;
    }
    try {
      await ImpresoraBLE.imprimir(ultimaVentaParaRecibo);
    } catch (error) {
      if (error.name === 'NotFoundError') return; // el usuario canceló la selección
      window.alert(`No se pudo imprimir: ${error.message}`);
    }
  });

  botonCompartirRecibo.addEventListener('click', async () => {
    enlaceDescargaRecibo.classList.add('oculto');

    reciboCanvas.toBlob(async (blob) => {
      if (!blob) return;
      ultimoReciboBlob = blob;

      const archivo = new File([blob], `recibo-${Date.now()}.png`, { type: 'image/png' });

      if (navigator.canShare && navigator.canShare({ files: [archivo] }) && navigator.share) {
        try {
          await navigator.share({ files: [archivo], title: 'Recibo' });
          return;
        } catch (err) {
          // el usuario canceló o falló; caemos al método alternativo
        }
      }

      const dataUrl = reciboCanvas.toDataURL('image/png');
      enlaceDescargaRecibo.href = dataUrl;
      enlaceDescargaRecibo.download = `recibo-${Date.now()}.png`;
      enlaceDescargaRecibo.classList.remove('oculto');
    }, 'image/png');
  });

  botonNuevaVenta.addEventListener('click', () => {
    fondoRecibo.classList.add('oculto');
    enlaceDescargaRecibo.classList.add('oculto');
    reciboContenidoEl.innerHTML = '';
  });

  document.getElementById('boton-cerrar-recibo-x').addEventListener('click', () => {
    botonNuevaVenta.click();
  });

  fondoRecibo.addEventListener('click', (e) => {
    if (e.target === fondoRecibo) {
      fondoRecibo.classList.add('oculto');
    }
  });

  await Demo.listo;
  await cargarProductos();
  await cargarClientes();
  await cargarBancos();
  await cargarAjustes();
  renderizarCarrito();
});
