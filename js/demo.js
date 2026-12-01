/**
 * demo.js — Deja la app lista para usar sin iniciar sesión.
 *
 * Demo.listo es una promesa que, al resolverse, garantiza:
 *   1. Que exista al menos un perfil de dueño (y dos vendedores de ejemplo
 *      en una instalación nueva).
 *   2. Que haya una sesión activa con un perfil real (por defecto el dueño).
 *   3. Que el catálogo de carnicería con fotos esté cargado y al día.
 *   4. En una instalación nueva: clientes, bancos, dos semanas de ventas de
 *      ejemplo y la caja de hoy abierta, para que reportes y caja se vean
 *      con datos desde el primer minuto.
 * Nunca borra datos existentes: si ya hay ventas o cajas, no toca el historial.
 */

const Demo = (() => {
  function normalizar(texto) {
    return (texto || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim();
  }

  // Generador pseudoaleatorio con semilla: el historial sale igual siempre.
  function crearAzar(semilla) {
    let s = semilla >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function r2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  async function asegurarUsuarios() {
    let usuarios = await DB.obtenerTodos(DB.STORES.USUARIOS);
    if (usuarios.length === 0) {
      const ahora = Date.now();
      await DB.agregar(DB.STORES.USUARIOS, {
        nombre: 'Carlos Méndez', usuario: 'carlos', rol: 'administrador', activo: true, creadoEn: ahora,
      });
      await DB.agregar(DB.STORES.USUARIOS, { nombre: 'Ana López', rol: 'vendedor', activo: true, creadoEn: ahora });
      await DB.agregar(DB.STORES.USUARIOS, { nombre: 'José Pérez', rol: 'vendedor', activo: true, creadoEn: ahora });
      usuarios = await DB.obtenerTodos(DB.STORES.USUARIOS);
    }
    return usuarios;
  }

  // La sesión siempre apunta a un perfil real y activo; si no, entra el dueño.
  function asegurarSesion(usuarios) {
    const activos = usuarios.filter((u) => u.activo !== false);
    const actual = Auth.obtenerSesion();
    let elegido = actual && actual.id != null ? activos.find((u) => u.id === actual.id) : null;
    if (!elegido) {
      elegido = activos.find((u) => u.rol === 'administrador' || u.rol === 'dueña') || activos[0];
    }
    if (elegido) Auth.entrarComo(elegido);
  }

  async function asegurarCatalogo() {
    const ajustes = (await DB.obtenerPorId(DB.STORES.AJUSTES, 1)) || { id: 1 };
    if ((ajustes.catalogoVersion || 0) >= CatalogoInicial.version) return;

    const existentes = await DB.obtenerTodos(DB.STORES.PRODUCTOS);
    for (const p of existentes) {
      const nuevoNombre = CatalogoInicial.renombres[normalizar(p.nombre)];
      if (nuevoNombre) p.nombre = nuevoNombre;
    }
    const porNombre = new Map(existentes.map((p) => [normalizar(p.nombre), p]));

    for (const item of CatalogoInicial.items) {
      const foto = await CatalogoInicial.foto(item);
      const actual = porNombre.get(normalizar(item.nombre));
      if (actual) {
        // Mismo producto del catálogo anterior: foto y categoría nuevas, sin
        // tocar precio ni costo (pudieron haberse editado).
        if (foto) actual.imagenBlob = foto;
        actual.categoria = item.categoria;
        await DB.actualizar(DB.STORES.PRODUCTOS, actual);
      } else {
        const producto = {
          nombre: item.nombre,
          categoria: item.categoria,
          precio: item.precio,
          costo: item.costo,
          tipoVenta: item.tipoVenta,
          activo: true,
          creadoEn: Date.now(),
        };
        if (foto) producto.imagenBlob = foto;
        await DB.agregar(DB.STORES.PRODUCTOS, producto);
      }
    }
    const ajustesFinal = (await DB.obtenerPorId(DB.STORES.AJUSTES, 1)) || { id: 1 };
    ajustesFinal.catalogoVersion = CatalogoInicial.version;
    ajustesFinal.catalogoInicialCargado = true;
    await DB.actualizar(DB.STORES.AJUSTES, ajustesFinal);
  }

  async function asegurarClientesYBancos() {
    if ((await DB.contar(DB.STORES.BANCOS)) === 0) {
      for (const nombre of ['Banco Industrial', 'Banrural', 'BAM']) {
        await DB.agregar(DB.STORES.BANCOS, { nombre });
      }
    }
    if ((await DB.contar(DB.STORES.CLIENTES)) === 0) {
      const ahora = Date.now();
      const lista = [
        { nombre: 'Restaurante El Fogón', telefono: '5521-3344', direccion: '4a. avenida 3-21, zona 1', notas: 'Pide costilla y puyazo los viernes' },
        { nombre: 'Doña Marta Gómez', telefono: '4478-1290', direccion: 'Colonia Las Flores, casa 12', notas: 'Portón verde' },
        { nombre: 'Comedor La Bendición', telefono: '3312-8876', direccion: 'Mercado municipal, local 8', notas: '' },
        { nombre: 'Hotel Posada del Valle', telefono: '7765-4400', direccion: 'Km 52 carretera al Pacífico', notas: 'Factura a nombre del hotel' },
      ];
      for (const c of lista) {
        await DB.agregar(DB.STORES.CLIENTES, { ...c, telefonoAlterno: '', creadoEn: ahora });
      }
    }
  }

  // Dos semanas de ventas de ejemplo + caja de hoy abierta. Solo en una
  // instalación nueva (sin ninguna venta ni caja).
  async function asegurarHistorial(usuarios) {
    const ajustes = (await DB.obtenerPorId(DB.STORES.AJUSTES, 1)) || { id: 1 };
    if (ajustes.demoHistorialCargado) return;
    const [nVentas, nCajas] = await Promise.all([DB.contar(DB.STORES.VENTAS), DB.contar(DB.STORES.CAJAS)]);
    if (nVentas > 0 || nCajas > 0) {
      ajustes.demoHistorialCargado = true;
      await DB.actualizar(DB.STORES.AJUSTES, ajustes);
      return;
    }

    const productos = (await DB.obtenerTodos(DB.STORES.PRODUCTOS)).filter((p) => p.activo !== false);
    const clientes = await DB.obtenerTodos(DB.STORES.CLIENTES);
    const bancos = await DB.obtenerTodos(DB.STORES.BANCOS);
    const activos = usuarios.filter((u) => u.activo !== false);
    if (!productos.length || !activos.length) return;

    const azar = crearAzar(20261130);
    const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
    // Los cortes más comunes salen más seguido.
    const populares = ['Pollo entero', 'Pechuga de pollo', 'Carne molida', 'Posta de res', 'Chuleta de cerdo', 'Costilla de res', 'Chorizo', 'Muslo de pollo', 'Carne para asar', 'Longaniza'];
    const bolsa = [];
    for (const p of productos) {
      const peso = populares.includes(p.nombre) ? 5 : 1;
      for (let i = 0; i < peso; i++) bolsa.push(p);
    }
    const pesos = [0.5, 0.75, 1, 1, 1, 1.5, 2, 2, 2.5, 3, 3, 4, 5];

    const ventas = [];
    const detalles = [];
    const cajas = [];
    const gastos = [];
    let recibo = 0;
    let idVenta = 0;
    let idDetalle = 0;

    const hoy = new Date();
    const DIAS = 14;
    for (let d = DIAS; d >= 0; d--) {
      const dia = new Date(hoy);
      dia.setDate(hoy.getDate() - d);
      dia.setHours(7, 0, 0, 0);
      const esHoy = d === 0;
      const apertura = esHoy && Date.now() < dia.getTime() ? Date.now() - 30 * 60000 : dia.getTime();
      const cajaId = cajas.length + 1;
      const responsable = activos[0];
      const caja = {
        id: cajaId,
        usuarioId: responsable.id,
        fechaApertura: apertura,
        montoInicial: 500,
        fechaCierre: null,
        montoContado: null,
        diferencia: null,
        cerrada: false,
      };
      cajas.push(caja);

      const finJornada = esHoy ? Math.min(Date.now() - 5 * 60000, dia.getTime() + 11 * 3600000) : dia.getTime() + 11 * 3600000;
      const domingo = dia.getDay() === 0;
      const sabado = dia.getDay() === 6;
      const cantidadVentas = esHoy
        ? Math.max(0, Math.floor(((finJornada - apertura) / 3600000) * 1.6))
        : Math.round((domingo ? 9 : sabado ? 22 : 14) + azar() * 6);

      let efectivoDelDia = 0;
      for (let v = 0; v < cantidadVentas && finJornada > apertura; v++) {
        const fecha = Math.round(apertura + ((v + azar()) / cantidadVentas) * (finJornada - apertura));
        const nLineas = 1 + Math.floor(azar() * azar() * 4);
        const lineas = [];
        const usados = new Set();
        for (let k = 0; k < nLineas; k++) {
          const p = elegir(bolsa);
          if (usados.has(p.id)) continue;
          usados.add(p.id);
          const esPeso = p.tipoVenta === 'peso';
          const cantidad = esPeso ? elegir(pesos) : (p.precio < 5 ? elegir([6, 10, 12, 15]) : 1);
          const subtotal = r2(p.precio * cantidad);
          lineas.push({ p, esPeso, cantidad, subtotal, ganancia: r2(subtotal - (p.costo || 0) * cantidad) });
        }
        const r = azar();
        const metodoPago = r < 0.68 ? 'efectivo' : r < 0.88 ? 'tarjeta' : 'deposito';
        const esDomicilio = azar() < 0.12;
        const cliente = (esDomicilio || azar() < 0.15) && clientes.length ? elegir(clientes) : null;
        const costoEnvio = esDomicilio ? 15 : 0;
        const subtotalProductos = r2(lineas.reduce((a, l) => a + l.subtotal, 0));
        const total = r2(subtotalProductos + costoEnvio);
        if (metodoPago === 'efectivo') efectivoDelDia += total;
        const banco = metodoPago !== 'efectivo' && bancos.length ? elegir(bancos) : null;
        const vendedor = elegir(activos);

        idVenta += 1;
        recibo += 1;
        ventas.push({
          id: idVenta,
          numeroRecibo: recibo,
          fecha,
          usuarioId: vendedor.id,
          metodoPago,
          total,
          ganancia: r2(lineas.reduce((a, l) => a + l.ganancia, 0)),
          cajaId,
          ...(banco ? { bancoId: banco.id, bancoNombre: banco.nombre } : {}),
          esDomicilio,
          esPedidosYa: false,
          tipoEntrega: esDomicilio ? 'domicilio' : 'local',
          costoEnvio,
          clienteId: cliente ? cliente.id : null,
          clienteNombre: esDomicilio && cliente ? cliente.nombre : '',
          clienteTelefono: esDomicilio && cliente ? cliente.telefono : '',
          clienteDireccion: esDomicilio && cliente ? cliente.direccion : '',
          telefonoAlterno: '',
          notasEntrega: esDomicilio && cliente ? cliente.notas || '' : '',
        });
        for (const l of lineas) {
          idDetalle += 1;
          detalles.push({
            id: idDetalle,
            ventaId: idVenta,
            productoId: l.p.id,
            nombreProducto: l.p.nombre,
            precioUnitario: l.p.precio,
            costoUnitario: l.p.costo || 0,
            cantidad: l.cantidad,
            esPeso: l.esPeso,
            extra: 0,
            nota: '',
            subtotal: l.subtotal,
            ganancia: l.ganancia,
          });
        }
      }

      let gastosDelDia = 0;
      if (!esHoy && azar() < 0.5) {
        const monto = elegir([35, 50, 60, 80]);
        gastosDelDia += monto;
        gastos.push({
          id: gastos.length + 1,
          fecha: dia.getTime() + 4 * 3600000,
          usuarioId: responsable.id,
          cajaId,
          descripcion: elegir(['Hielo para la vitrina', 'Bolsas y papel encerado', 'Gas para la estufa', 'Flete de la carne']),
          monto,
          tipo: 'gasto',
        });
      }

      if (!esHoy) {
        caja.fechaCierre = dia.getTime() + 11.5 * 3600000;
        caja.montoContado = r2(caja.montoInicial + efectivoDelDia - gastosDelDia);
        caja.diferencia = 0;
        caja.motivoDiferencia = '';
        caja.usuarioCierreId = responsable.id;
        caja.cerrada = true;
      }
    }

    await DB.reemplazarTodo({
      [DB.STORES.CAJAS]: cajas,
      [DB.STORES.VENTAS]: ventas,
      [DB.STORES.DETALLE_VENTA]: detalles,
      [DB.STORES.GASTOS]: gastos,
    });

    const ajustesFinal = (await DB.obtenerPorId(DB.STORES.AJUSTES, 1)) || { id: 1 };
    ajustesFinal.demoHistorialCargado = true;
    if (!ajustesFinal.telefonoNegocio) ajustesFinal.telefonoNegocio = '2233-4455';
    if (!ajustesFinal.direccionNegocio) ajustesFinal.direccionNegocio = 'Mercado central, local 14';
    await DB.actualizar(DB.STORES.AJUSTES, ajustesFinal);
  }

  async function asegurar() {
    try {
      const usuarios = await asegurarUsuarios();
      asegurarSesion(usuarios);
      await asegurarCatalogo();
      await asegurarClientesYBancos();
      await asegurarHistorial(usuarios);
    } catch (err) {
      console.warn('No se pudieron preparar los datos de demostración:', err);
    }
  }

  return { listo: asegurar() };
})();

window.Demo = Demo;
