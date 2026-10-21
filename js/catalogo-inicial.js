/**
 * catalogo-inicial.js — Carga, solo la primera vez y solo si no hay productos,
 * un catálogo de ejemplo de carnicería con fotos. Precios y costos son de
 * referencia: se editan desde Productos.
 */

const CATALOGO_INICIAL = [
  { nombre: 'Pollo entero', categoria: 'Pollo', precio: 14, costo: 10, tipoVenta: 'peso', foto: 'pollo-entero' },
  { nombre: 'Pechuga de pollo', categoria: 'Pollo', precio: 22, costo: 16, tipoVenta: 'peso', foto: 'pechuga' },
  { nombre: 'Muslo de pollo', categoria: 'Pollo', precio: 15, costo: 11, tipoVenta: 'peso', foto: 'muslo' },
  { nombre: 'Carne de res', categoria: 'Res', precio: 38, costo: 30, tipoVenta: 'peso', foto: 'res' },
  { nombre: 'Carne molida', categoria: 'Res', precio: 32, costo: 25, tipoVenta: 'peso', foto: 'molida' },
  { nombre: 'Hígado de res', categoria: 'Res', precio: 18, costo: 13, tipoVenta: 'peso', foto: 'higado' },
  { nombre: 'Costilla de cerdo', categoria: 'Cerdo', precio: 30, costo: 23, tipoVenta: 'peso', foto: 'costilla' },
  { nombre: 'Chuleta de cerdo', categoria: 'Cerdo', precio: 28, costo: 21, tipoVenta: 'peso', foto: 'chuleta' },
  { nombre: 'Tocino', categoria: 'Cerdo', precio: 40, costo: 32, tipoVenta: 'peso', foto: 'tocino' },
  { nombre: 'Chorizo', categoria: 'Embutidos', precio: 30, costo: 22, tipoVenta: 'peso', foto: 'chorizo' },
  { nombre: 'Longaniza', categoria: 'Embutidos', precio: 28, costo: 20, tipoVenta: 'peso', foto: 'longaniza' },
  { nombre: 'Huevo', categoria: 'Otros', precio: 1.5, costo: 1.1, tipoVenta: 'unidad', foto: 'huevos' },
];

const CatalogoInicial = {
  async asegurar() {
    try {
      const ajustes = (await DB.obtenerPorId(DB.STORES.AJUSTES, 1)) || { id: 1 };
      if (ajustes.catalogoInicialCargado) return;
      const existentes = await DB.contar(DB.STORES.PRODUCTOS);
      if (existentes > 0) return;

      // La marca se guarda al final: si algo falla (ej. sin fotos en caché)
      // se reintenta en la próxima apertura.
      const ruta = location.pathname.includes('/pages/') ? '../img/productos/' : './img/productos/';
      for (const item of CATALOGO_INICIAL) {
        const producto = {
          nombre: item.nombre,
          categoria: item.categoria,
          precio: item.precio,
          costo: item.costo,
          tipoVenta: item.tipoVenta,
          activo: true,
          creadoEn: Date.now(),
        };
        try {
          const resp = await fetch(`${ruta}${item.foto}.jpg`);
          if (resp.ok) producto.imagenBlob = await resp.blob();
        } catch (err) {
          // Sin foto: el producto se crea igual.
        }
        await DB.agregar(DB.STORES.PRODUCTOS, producto);
      }
      ajustes.catalogoInicialCargado = true;
      await DB.actualizar(DB.STORES.AJUSTES, ajustes);
    } catch (err) {
      // Si falla, la app arranca vacía como antes.
    }
  },
};

window.CatalogoInicial = CatalogoInicial;
