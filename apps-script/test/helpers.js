const crypto = require('node:crypto');

const HOY = '2026-11-25';

function criptoNode(reloj = { t: 1_800_000_000 }) {
  return {
    sha256Hex: (t) => crypto.createHash('sha256').update(t).digest('hex'),
    hmacHex: (k, m) => crypto.createHmac('sha256', k).update(m).digest('hex'),
    b64urlEncode: (t) => Buffer.from(t, 'utf8').toString('base64url'),
    b64urlDecode: (t) => Buffer.from(t, 'base64url').toString('utf8'),
    ahoraSeg: () => reloj.t,
    aleatorioHex: (n) => crypto.randomBytes(n).toString('hex'),
  };
}

function estadoVacio() {
  return {
    config: { tipos: ['Termómetro', 'Láser', 'Balanza', 'Otro'], estatus: ['Disponible', 'Vendido'] },
    modelos: [],
    equipos: [],
  };
}

// Mismo comportamiento que el repositorio de Sheets, pero en memoria.
function aplicarCambios(estado, cambios) {
  for (const c of cambios) {
    switch (c.op) {
      case 'agregarModelo': estado.modelos.push({ ...c.modelo }); break;
      case 'actualizarModelo': {
        const i = estado.modelos.findIndex((m) => m.codigo_barras === c.modelo.codigo_barras);
        estado.modelos[i] = { ...c.modelo }; break;
      }
      case 'eliminarModelo':
        estado.modelos = estado.modelos.filter((m) => m.codigo_barras !== c.codigo_barras); break;
      case 'agregarEquipo': estado.equipos.push({ ...c.equipo }); break;
      case 'actualizarEquipo': {
        const i = estado.equipos.findIndex((e) => e.numero_serie === c.equipo.numero_serie);
        estado.equipos[i] = { ...c.equipo }; break;
      }
      case 'eliminarEquipo':
        estado.equipos = estado.equipos.filter((e) => e.numero_serie !== c.numero_serie); break;
      default: throw new Error('op desconocida ' + c.op);
    }
  }
}

function repoMemoria(estado) {
  return {
    leer: () => JSON.parse(JSON.stringify(estado)),
    aplicar: (cambios) => aplicarCambios(estado, cambios),
  };
}

const MODELO_FLUKE = {
  codigo_barras: '0123456789012',
  tipo: 'Termómetro',
  marca: 'Fluke',
  modelo: '62 MAX',
  precio_venta: 2500,
};

module.exports = { HOY, criptoNode, estadoVacio, aplicarCambios, repoMemoria, MODELO_FLUKE };
