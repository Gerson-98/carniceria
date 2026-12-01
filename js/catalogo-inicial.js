/**
 * catalogo-inicial.js — Catálogo de ejemplo de carnicería con fotos reales.
 * Lo carga y actualiza demo.js (Demo.asegurar). Precios y costos son de
 * referencia en quetzales por libra: se editan desde Productos.
 */

// Sube este número si cambias la lista o las fotos: demo.js vuelve a pasar
// por el catálogo y agrega lo que falte o renueva las fotos.
const CATALOGO_VERSION = 2;

const CATALOGO_INICIAL = [
  // Res
  { nombre: 'Lomito de res', categoria: 'Res', precio: 95, costo: 74, tipoVenta: 'peso', foto: 'lomito' },
  { nombre: 'Puyazo', categoria: 'Res', precio: 68, costo: 52, tipoVenta: 'peso', foto: 'puyazo' },
  { nombre: 'Rib eye', categoria: 'Res', precio: 88, costo: 68, tipoVenta: 'peso', foto: 'ribeye' },
  { nombre: 'T-bone', categoria: 'Res', precio: 72, costo: 55, tipoVenta: 'peso', foto: 'tbone' },
  { nombre: 'Carne para asar', categoria: 'Res', precio: 55, costo: 42, tipoVenta: 'peso', foto: 'carne-asar' },
  { nombre: 'Posta de res', categoria: 'Res', precio: 42, costo: 32, tipoVenta: 'peso', foto: 'posta' },
  { nombre: 'Costilla de res', categoria: 'Res', precio: 34, costo: 25, tipoVenta: 'peso', foto: 'costilla-res' },
  { nombre: 'Carne molida', categoria: 'Res', precio: 36, costo: 27, tipoVenta: 'peso', foto: 'molida' },
  { nombre: 'Hígado de res', categoria: 'Res', precio: 20, costo: 14, tipoVenta: 'peso', foto: 'higado' },
  // Cerdo
  { nombre: 'Chuleta de cerdo', categoria: 'Cerdo', precio: 32, costo: 24, tipoVenta: 'peso', foto: 'chuleta' },
  { nombre: 'Lomo de cerdo', categoria: 'Cerdo', precio: 38, costo: 29, tipoVenta: 'peso', foto: 'lomo-cerdo' },
  { nombre: 'Costilla de cerdo', categoria: 'Cerdo', precio: 34, costo: 26, tipoVenta: 'peso', foto: 'costilla-cerdo' },
  { nombre: 'Lonja de cerdo', categoria: 'Cerdo', precio: 30, costo: 22, tipoVenta: 'peso', foto: 'lonja' },
  { nombre: 'Tocino', categoria: 'Cerdo', precio: 45, costo: 34, tipoVenta: 'peso', foto: 'tocino' },
  { nombre: 'Chicharrón', categoria: 'Cerdo', precio: 55, costo: 38, tipoVenta: 'peso', foto: 'chicharron' },
  // Pollo
  { nombre: 'Pollo entero', categoria: 'Pollo', precio: 15, costo: 11, tipoVenta: 'peso', foto: 'pollo-entero' },
  { nombre: 'Pechuga de pollo', categoria: 'Pollo', precio: 24, costo: 18, tipoVenta: 'peso', foto: 'pechuga' },
  { nombre: 'Muslo de pollo', categoria: 'Pollo', precio: 17, costo: 12, tipoVenta: 'peso', foto: 'muslo' },
  { nombre: 'Pierna con muslo', categoria: 'Pollo', precio: 16, costo: 12, tipoVenta: 'peso', foto: 'pierna-muslo' },
  { nombre: 'Piernitas de pollo', categoria: 'Pollo', precio: 18, costo: 13, tipoVenta: 'peso', foto: 'piernitas' },
  // Embutidos
  { nombre: 'Chorizo', categoria: 'Embutidos', precio: 32, costo: 23, tipoVenta: 'peso', foto: 'chorizo' },
  { nombre: 'Longaniza', categoria: 'Embutidos', precio: 30, costo: 21, tipoVenta: 'peso', foto: 'longaniza' },
  { nombre: 'Salchicha', categoria: 'Embutidos', precio: 26, costo: 18, tipoVenta: 'peso', foto: 'salchicha' },
  { nombre: 'Jamón', categoria: 'Embutidos', precio: 40, costo: 30, tipoVenta: 'peso', foto: 'jamon' },
  { nombre: 'Salami', categoria: 'Embutidos', precio: 48, costo: 36, tipoVenta: 'peso', foto: 'salami' },
  // Mariscos
  { nombre: 'Camarón', categoria: 'Mariscos', precio: 75, costo: 58, tipoVenta: 'peso', foto: 'camaron' },
  { nombre: 'Filete de pescado', categoria: 'Mariscos', precio: 45, costo: 34, tipoVenta: 'peso', foto: 'filete-pescado' },
  { nombre: 'Salmón', categoria: 'Mariscos', precio: 120, costo: 95, tipoVenta: 'peso', foto: 'salmon' },
  { nombre: 'Huachinango', categoria: 'Mariscos', precio: 40, costo: 30, tipoVenta: 'peso', foto: 'huachinango' },
  // Otros (por unidad)
  { nombre: 'Huevo', categoria: 'Otros', precio: 1.5, costo: 1.1, tipoVenta: 'unidad', foto: 'huevo' },
  { nombre: 'Cartón de huevos (30)', categoria: 'Otros', precio: 42, costo: 33, tipoVenta: 'unidad', foto: 'carton-huevos' },
  { nombre: 'Carbón (bolsa)', categoria: 'Otros', precio: 25, costo: 17, tipoVenta: 'unidad', foto: 'carbon' },
];

// Nombres del catálogo anterior que cambiaron: se renombran en vez de duplicar.
const CATALOGO_RENOMBRES = {
  'carne de res': 'Posta de res',
};

const CatalogoInicial = {
  version: CATALOGO_VERSION,
  items: CATALOGO_INICIAL,
  renombres: CATALOGO_RENOMBRES,

  rutaFotos() {
    return location.pathname.includes('/pages/') ? '../img/productos/' : './img/productos/';
  },

  async foto(item) {
    try {
      const resp = await fetch(`${this.rutaFotos()}${item.foto}.webp`);
      if (resp.ok) return await resp.blob();
    } catch (err) {
      // Sin foto: el producto se crea igual.
    }
    return null;
  },
};

window.CatalogoInicial = CatalogoInicial;
