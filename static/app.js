// ProPyME — frontend (JavaScript simple, sin compilación) 
// Rutas:  #/                 -> mis empresas
//         #/e/ID             -> procedimientos de una empresa
//         #/e/ID/nuevo       -> nuevo procedimiento
//         #/e/ID/p/PID       -> editar procedimiento guardado

const app = document.getElementById('app');
const modal = document.getElementById('modal');

const estado = {
  empresas: [],
  empresa: null,        // empresa abierta
  proceso: null,        // { id, nombre, descripcion_original, datos, version }
  modo: 'si',           // 'si' (Super Intelligence) | 'manual' al crear
  cambios: false,       // hay cambios sin guardar
  pendAbierto: true,    // popup de datos faltantes desplegado
  puestosModal: [],     // filas de puestos en el formulario de empresa
};

const GIROS = [
  'Alimentos y bebidas', 'Restaurante / cocina', 'Pescadería / carnicería', 'Panadería / repostería',
  'Cafetería / nevería', 'Manufactura', 'Comercio', 'Servicios', 'Otro',
];
const GIROS_ALIMENTO = GIROS.slice(0, 5);

const NUTRI_VACIA = () => ({
  es_alimento: false, estado: 'solido', energia_kcal: '', azucares_libres_g: '', grasas_saturadas_g: '',
  grasas_trans_g: '', sodio_mg: '', azucar_anadida: false, grasa_anadida: false, sodio_anadido: false,
  cafeina: false, edulcorantes: false,
});

const VACIOS = {
  insumos: () => ({ nombre: '', cantidad: '', unidad: '', especificacion: '' }),
  equipo: () => ({ nombre: '', especificacion: '' }),
  condiciones: () => ({ parametro: '', valor: '' }),
  pasos: () => ({ tipo: 'accion', descripcion: '', tiempo: '', responsable: '', control: '', imagen: '', ramas: [] }),
  subpaso: () => ({ descripcion: '', tiempo: '', responsable: '', control: '', imagen: '' }),
  rama: () => ({ condicion: '', insumos: [], pasos: [VACIOS.subpaso()] }),
  decision: () => ({
    tipo: 'decision', descripcion: '', tiempo: '', responsable: '', control: '', imagen: '',
    ramas: [VACIOS.rama(), Object.assign(VACIOS.rama(), { condicion: 'En cualquier otro caso' })],
  }),
  puntos_criticos: () => '',
};

// Colores de las ramas (A, B, C…)
const COLORES_RAMA = ['#2E3F86', '#12876F', '#C2185B', '#0E7C9B', '#7A3FB0', '#B4531A']; // añil, jade, rosa mexicano, turquesa, morado, barro
const colorRama = (j) => COLORES_RAMA[j % COLORES_RAMA.length];
const letra = (j) => String.fromCharCode(65 + j);

const EJEMPLO_DESCRIPCION =
  'La malteada de vainilla se prepara con leche entera fría y se licúa hasta que no queden grumos. ' +
  'Si el local está a más de 25 grados, primero se enfría el vaso 5 minutos en el congelador; si no, se usa el vaso directo. ' +
  'Antes de las 8 de la noche se usan dos bolas de nieve premium con la cuchara número 3; después de las 8, como la premium se acaba, ' +
  'se usan tres bolas de nieve estándar. Se sirve en vaso de 16 oz con popote y se entrega de inmediato.';

// ================================================================== utilidades
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function api(ruta, opciones = {}) {
  const r = await fetch(ruta, {
    method: opciones.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
  });
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).detail || msg; } catch (_) { /* sin json */ }
    throw new Error(msg);
  }
  return r.json();
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Notificaciones apilables con entrada elástica, barra de tiempo y salida animada
function toast(texto, tipo = 'ok') {
  const cont = document.getElementById('toasts');
  const estilos = {
    ok: { color: '#12876F', fondo: '#E8F6F2', icono: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path class="trazo" d="M5 12.5l4.5 4.5L19 7.5"/></svg>' },
    aviso: { color: '#D48A06', fondo: '#FFF8E6', icono: '!' },
    error: { color: '#D2453B', fondo: '#FDECEA', icono: '✕' },
  }[tipo] || {};
  const duracion = tipo === 'error' ? 6000 : 3800;
  const el = document.createElement('div');
  el.className = `toast ${tipo}`;
  el.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  el.innerHTML = `
    <div class="ico" style="background:${estilos.fondo};color:${estilos.color}">${estilos.icono}</div>
    <div class="flex-1 text-sm font-medium text-marca-900">${esc(texto)}</div>
    <button aria-label="Cerrar notificación" class="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0">✕</button>
    <div class="barra" style="background:${estilos.color};animation-duration:${duracion}ms"></div>`;
  cont.appendChild(el);
  while (cont.children.length > 3) cont.firstElementChild.remove();
  const cerrar = () => {
    if (el.dataset.saliendo) return;
    el.dataset.saliendo = '1';
    el.classList.add('sale');
    setTimeout(() => el.remove(), 270);
  };
  el.querySelector('button').onclick = cerrar;
  el.querySelector('.barra').addEventListener('animationend', cerrar);
}

// Cierra una capa (modal, diálogo, cargador) con animación de salida
function cerrarCapa(cont, alTerminar) {
  const fondo = cont.firstElementChild;
  if (!fondo) { if (alTerminar) alTerminar(); return; }
  fondo.classList.replace('fondo-in', 'fondo-out');
  fondo.querySelector('.caja-in')?.classList.replace('caja-in', 'caja-out');
  setTimeout(() => {
    if (cont.firstElementChild === fondo) cont.innerHTML = '';
    if (alTerminar) alTerminar();
  }, 200);
}

function sacudir(el) {
  if (!el) return;
  el.classList.remove('sacudir');
  void el.offsetWidth; // reinicia la animación
  el.classList.add('sacudir');
}

// Diálogo de confirmación con la estética de la app (reemplaza confirm() del navegador)
function confirmar({ titulo, mensaje = '', textoOk = 'Confirmar', peligro = false }) {
  return new Promise((resolve) => {
    const cont = document.getElementById('dialogo');
    cont.innerHTML = `
    <div id="dlg-fondo" class="fixed inset-0 fondo z-[60] flex items-center justify-center p-4 fondo-in">
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 caja-in" role="dialog" aria-modal="true">
        <div class="flex gap-4">
          <div class="w-12 h-12 rounded-2xl ${peligro ? 'bg-red-50 text-red-600' : 'bg-cempa-100 text-cempa-700'} flex items-center justify-center shrink-0">
            <span class="${peligro ? 'icono-peligro' : ''} inline-block text-xl font-bold">${peligro ? '🗑' : '!'}</span>
          </div>
          <div>
            <h3 class="font-bold text-xl leading-tight text-marca-900">${esc(titulo)}</h3>
            ${mensaje ? `<p class="text-sm text-slate-500 mt-1.5">${esc(mensaje)}</p>` : ''}
          </div>
        </div>
        <div class="flex justify-end gap-3 mt-7">
          <button id="dlg-no" class="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold">Cancelar</button>
          <button id="dlg-si" class="px-5 py-2.5 rounded-xl ${peligro ? 'bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/25' : 'btn-primario'} font-semibold">${esc(textoOk)}</button>
        </div>
      </div>
    </div>`;
    const cerrar = (valor) => { document.removeEventListener('keydown', teclas); cerrarCapa(cont); resolve(valor); };
    const teclas = (e) => { if (e.key === 'Escape') cerrar(false); if (e.key === 'Enter') { e.preventDefault(); cerrar(true); } };
    document.addEventListener('keydown', teclas);
    document.getElementById('dlg-no').onclick = () => cerrar(false);
    document.getElementById('dlg-si').onclick = () => cerrar(true);
    document.getElementById('dlg-fondo').onclick = (e) => { if (e.target.id === 'dlg-fondo') cerrar(false); };
    document.getElementById('dlg-si').focus();
  });
}

function logoHTML(e, tam = 'w-16 h-16', texto = 'text-2xl') {
  if (e.logo) return `<img src="${e.logo}" class="${tam} object-contain rounded-xl bg-white" alt="">`;
  const inicial = esc((e.nombre || '?').trim().charAt(0).toUpperCase());
  return `<div class="${tam} ${texto} rounded-xl bg-marca-100 text-marca-700 font-extrabold flex items-center justify-center">${inicial}</div>`;
}

// Lee una imagen y la reduce para no llenar la base de datos
function leerImagen(archivo, max = 256, tipo = 'image/png', calidad = 0.85) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => {
      const img = new Image();
      img.onload = () => {
        const escala = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * escala);
        c.height = Math.round(img.height * escala);
        const ctx = c.getContext('2d');
        if (tipo === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(tipo, calidad));
      };
      img.onerror = reject;
      img.src = lector.result;
    };
    lector.onerror = reject;
    lector.readAsDataURL(archivo);
  });
}

// Puestos de la empresa: JSON [{puesto, descripcion}] (acepta el formato viejo con comas)
function puestosDe(empresa) {
  const crudo = empresa?.puestos || '';
  try {
    const v = JSON.parse(crudo);
    if (Array.isArray(v)) return v.filter((p) => p && p.puesto);
  } catch (_) { /* formato viejo */ }
  return crudo.split(',').map((s) => s.trim()).filter(Boolean).map((p) => ({ puesto: p, descripcion: '' }));
}

// Garantiza que un procedimiento (nuevo o viejo) tenga todas las secciones
function normalizar(d) {
  for (const lista of ['insumos', 'equipo', 'condiciones', 'pasos', 'puntos_criticos', 'datos_faltantes', 'puestos_involucrados']) {
    if (!Array.isArray(d[lista])) d[lista] = [];
  }
  d.nutricion = Object.assign(NUTRI_VACIA(), d.nutricion || {});
  d.imagen = d.imagen || '';
  d.pasos.forEach((p) => {
    p.tipo = p.tipo === 'decision' ? 'decision' : 'accion';
    p.imagen = p.imagen || '';
    p.ramas = Array.isArray(p.ramas) ? p.ramas : [];
    p.ramas.forEach((r) => {
      r.condicion = r.condicion || '';
      r.insumos = Array.isArray(r.insumos) ? r.insumos : [];
      r.pasos = Array.isArray(r.pasos) ? r.pasos : [];
      r.pasos.forEach((s) => { s.imagen = s.imagen || ''; });
    });
  });
  return d;
}

// Insumos que solo aplican en una condición: [{paso, rama, condicion, insumo}]
function insumosCondicionales(d) {
  const lista = [];
  d.pasos.forEach((p, i) => {
    if (p.tipo !== 'decision') return;
    p.ramas.forEach((r, j) => r.insumos.forEach((x) => lista.push({ paso: i + 1, rama: letra(j), color: colorRama(j), condicion: r.condicion, pregunta: p.descripcion, insumo: x })));
  });
  return lista;
}

// ================================================================== diagrama de flujo (pantalla y PDF)
function diagramaHTML(d) {
  const corto = (t, n = 80) => {
    t = String(t || '').trim();
    return t ? esc(t.length > n ? t.slice(0, n - 1) + '…' : t) : '<i style="color:#94a3b8">(sin descripción)</i>';
  };
  const flecha = '<div class="f-flecha"></div>';
  const caja = (num, texto, color) => `<div class="f-caja"><span class="f-num" style="background:${color}">${num}</span><span>${corto(texto)}</span></div>`;

  let h = '<div class="flujo"><div class="f-term">Inicio</div>';
  d.pasos.forEach((p, i) => {
    h += flecha;
    if (p.tipo !== 'decision' || !p.ramas.length) {
      h += caja(i + 1, p.descripcion, p.tipo === 'decision' ? '#D48A06' : '#2E3F86');
      return;
    }
    h += `<div class="f-dec"><span class="f-num" style="background:#D48A06">${i + 1}</span><span>${corto(p.descripcion, 60)}</span></div><div class="f-linea"></div>`;
    h += '<div class="f-ramas">' + p.ramas.map((r, j) => {
      const c = colorRama(j), L = letra(j);
      const insumos = r.insumos.length
        ? `<div class="f-ins">Usa: ${r.insumos.map((x) => esc([x.cantidad, x.unidad, x.nombre].filter(Boolean).join(' '))).join(', ')}</div>` : '';
      return `<div class="f-rama"><div class="f-linea"></div>
        <div class="f-cond" style="background:${c}">${L} · ${corto(r.condicion, 40)}</div>${insumos}
        ${r.pasos.map((s, k) => flecha + caja(`${i + 1}${L}.${k + 1}`, s.descripcion, c)).join('')}
        <div class="f-relleno"></div></div>`;
    }).join('') + '</div>';
  });
  h += flecha + '<div class="f-term">Fin</div></div>';
  return h;
}

function encabezado(extra = '') {
  return `
  <header class="barra-sup border-b border-marca-100 sticky top-0 z-30">
    <div class="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
      <a href="#/" onclick="ir('#/'); return false;" class="flex items-center gap-3 group" aria-label="ProPyME, inicio">
        <svg viewBox="0 0 36 36" class="w-9 h-9 transition-transform group-hover:-rotate-6" aria-hidden="true">
          <rect width="36" height="36" rx="10" fill="#2E3F86"/>
          <rect x="9" y="10" width="18" height="3.2" rx="1.6" fill="#fff"/>
          <rect x="9" y="16.4" width="18" height="3.2" rx="1.6" fill="#fff" opacity=".75"/>
          <rect x="9" y="22.8" width="11" height="3.2" rx="1.6" fill="#F2A516"/>
        </svg>
        <div>
          <div class="font-display font-bold text-xl leading-none text-marca-900">ProPyME</div>
          <div class="text-[11px] text-slate-500 leading-none mt-1">Estandariza tu negocio con Super Intelligence</div>
        </div>
      </a>
      <div class="flex items-center gap-2">${extra}</div>
    </div>
  </header>`;
}

// ================================================================== sellos NOM-051
// Cálculo determinista (no lo hace el modelo). Valores por 100 g (sólido) o 100 ml (líquido).
function calcularSellos(n) {
  const r = { evaluado: false, sinAnadidos: false, sellos: [], leyendas: [] };
  if (!n || !n.es_alimento) return r;
  const v = (x) => { const k = parseFloat(String(x ?? '').replace(',', '.')); return isNaN(k) ? null : k; };
  const kcal = v(n.energia_kcal), az = v(n.azucares_libres_g), gs = v(n.grasas_saturadas_g), gt = v(n.grasas_trans_g), na = v(n.sodio_mg);
  if (n.cafeina) r.leyendas.push('CONTIENE CAFEÍNA — EVITAR EN NIÑOS');
  if (n.edulcorantes) r.leyendas.push('CONTIENE EDULCORANTES — NO RECOMENDABLE EN NIÑOS');
  if ([kcal, az, gs, gt, na].every((x) => x === null)) return r;
  r.evaluado = true;

  const liquido = n.estado === 'liquido';
  const E = kcal ?? 0;
  const kcalAzucar = (az ?? 0) * 4;
  const algunoAnadido = n.azucar_anadida || n.grasa_anadida || n.sodio_anadido;
  r.sinAnadidos = !algunoAnadido;

  if (algunoAnadido && (liquido ? (E >= 70 || kcalAzucar >= 8) : E >= 275)) r.sellos.push('CALORÍAS');
  if (n.azucar_anadida && E > 0 && kcalAzucar / E >= 0.10) r.sellos.push('AZÚCARES');
  if (n.grasa_anadida && E > 0 && ((gs ?? 0) * 9) / E >= 0.10) r.sellos.push('GRASAS SATURADAS');
  if (n.grasa_anadida && E > 0 && ((gt ?? 0) * 9) / E >= 0.01) r.sellos.push('GRASAS TRANS');
  if (n.sodio_anadido && na !== null) {
    const bebidaSinCalorias = liquido && E < 4;
    if (bebidaSinCalorias ? na >= 45 : (na >= 300 || (E > 0 && na / E >= 1))) r.sellos.push('SODIO');
  }
  return r;
}

function htmlSellos(n) {
  const r = calcularSellos(n);
  const leyendas = r.leyendas.map((l) => `<div class="leyenda">${l}</div>`).join('');
  if (!r.evaluado) return `<p style="font-size:13px;color:#64748b">Captura los valores nutrimentales para calcular los sellos.</p>${leyendas}`;
  if (!r.sellos.length) {
    const msg = r.sinAnadidos ? 'Sin azúcar, grasa ni sodio añadidos: no aplican sellos.' : '✓ No requiere sellos de advertencia.';
    return `<p style="font-size:13px;font-weight:700;color:#2E3F86">${msg}</p>${leyendas}`;
  }
  return `<div class="sellos">${r.sellos.map((s) => `<div class="octa"><div class="octa-in"><span>EXCESO<br>${s}</span></div></div>`).join('')}</div>${leyendas}`;
}

// ================================================================== router
async function router() {
  const pend = document.getElementById('pendientes');
  pend.innerHTML = '';
  pend.dataset.modo = '';
  modal.innerHTML = '';
  const partes = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try {
    if (partes[0] === 'e' && partes[1]) {
      const eid = Number(partes[1]);
      if (partes[2] === 'docs' && partes[3] === 'nuevo') await vistaAsistente(eid);
      else if (partes[2] === 'docs' && partes[3]) await vistaDocumento(eid, Number(partes[3]));
      else if (partes[2] === 'docs') await vistaDocumentos(eid);
      else if (partes[2] === 'nuevo') await vistaEditor(eid, null);
      else if (partes[2] === 'p' && partes[3]) await vistaEditor(eid, Number(partes[3]));
      else await vistaEmpresa(eid);
    } else {
      await vistaInicio();
    }
  } catch (err) {
    app.innerHTML = encabezado() + `<div class="max-w-xl mx-auto mt-24 text-center"><p class="text-red-600 font-semibold">${esc(err.message)}</p><a href="#/" class="text-marca-600 underline mt-4 inline-block">Volver a tus empresas</a></div>`;
  }
  // Transición de entrada solo al cambiar de vista (no en cada edición)
  window.scrollTo(0, 0);
  app.classList.remove('entrada');
  void app.offsetWidth;
  app.classList.add('entrada');
}

window.addEventListener('hashchange', router);
window.addEventListener('beforeunload', (ev) => {
  if (estado.cambios) { ev.preventDefault(); ev.returnValue = ''; }
});

async function ir(hash) {
  if (estado.cambios) {
    const salir = await confirmar({ titulo: '¿Salir sin guardar?', mensaje: 'Perderás los cambios que hiciste en este procedimiento.', textoOk: 'Salir sin guardar', peligro: true });
    if (!salir) return;
  }
  estado.cambios = false;
  if (location.hash === hash) router(); else location.hash = hash;
}

// ================================================================== vista: inicio
function heroeFlujo() {
  // Diagrama abstracto que se dibuja solo: inicio → paso → decisión → dos ramas → fin
  const t = (d, retraso) => `<path class="trazo-heroe" pathLength="1" style="animation-delay:${retraso}ms" d="${d}"/>`;
  const n = (svg, retraso) => svg.replace('<', `<g class="nodo-heroe" style="animation-delay:${retraso}ms"><`) + '</g>';
  return `
  <svg viewBox="0 0 380 220" class="absolute right-0 top-1/2 -translate-y-1/2 w-[520px] max-w-[48%] hidden md:block" aria-hidden="true">
    ${n('<circle cx="30" cy="110" r="7" fill="#fff" opacity=".85"/>', 200)}
    ${t('M37 110 H70', 300)}
    ${n('<rect x="70" y="94" width="66" height="32" rx="8" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.55)" stroke-width="1.6"/>', 500)}
    ${t('M136 110 H164', 650)}
    ${n('<path d="M164 110 L188 86 L212 110 L188 134 Z" fill="#F2A516"/>', 850)}
    ${t('M212 110 H228 V58 H250', 1050)}
    ${t('M212 110 H228 V162 H250', 1050)}
    ${n('<rect x="250" y="42" width="66" height="32" rx="8" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.55)" stroke-width="1.6"/>', 1300)}
    ${n('<rect x="250" y="146" width="66" height="32" rx="8" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.55)" stroke-width="1.6"/>', 1380)}
    ${t('M316 58 H334 V110', 1550)}
    ${t('M316 162 H334 V110', 1550)}
    ${t('M334 110 H352', 1800)}
    ${n('<circle cx="359" cy="110" r="7" fill="#F2A516"/>', 1950)}
  </svg>`;
}

async function vistaInicio() {
  estado.cambios = false;
  const empresas = await api('/api/empresas');
  estado.empresas = empresas;
  const totalProcesos = empresas.reduce((s, e) => s + e.total_procesos, 0);
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  const tarjetas = empresas.map((e, k) => `
    <div class="escalon" style="--i:${k + 1}">
      <div class="group relative tarjeta tarjeta-viva rounded-2xl p-6 cursor-pointer h-full" onclick="ir('#/e/${e.id}')" tabindex="0" onkeydown="if(event.key==='Enter') ir('#/e/${e.id}')">
        <button title="Eliminar empresa" aria-label="Eliminar ${esc(e.nombre)}" onclick="event.stopPropagation(); eliminarEmpresa(${e.id})"
          class="absolute top-3 right-3 w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 focus:opacity-100">✕</button>
        <div class="flex flex-col items-center text-center gap-3">
          <div class="transition-transform duration-300 group-hover:scale-105">${logoHTML(e, 'w-20 h-20', 'text-3xl')}</div>
          <div>
            <div class="font-display font-bold text-lg text-marca-900 leading-tight">${esc(e.nombre)}</div>
            <div class="text-sm text-slate-500 mt-0.5">${esc(e.giro || 'Giro sin definir')}</div>
          </div>
          <div class="flex gap-2 flex-wrap justify-center">
            <span class="text-xs bg-marca-50 text-marca-700 px-3 py-1 rounded-full font-semibold">${plural(e.total_procesos, 'procedimiento', 'procedimientos')}</span>
            <span class="text-xs bg-cempa-50 text-cempa-800 px-3 py-1 rounded-full font-semibold">${plural(e.total_documentos || 0, 'documento', 'documentos')}</span>
            <span class="text-xs bg-slate-100 text-slate-600 px-3 py-1 rounded-full font-semibold">${plural(puestosDe(e).length, 'puesto', 'puestos')}</span>
          </div>
        </div>
      </div>
    </div>`).join('');

  app.innerHTML = encabezado() + `
  <section class="heroe">
    ${heroeFlujo()}
    <div class="max-w-6xl mx-auto px-6 pt-12 pb-28 relative">
      <h1 class="font-display text-4xl md:text-5xl font-bold text-white max-w-xl leading-[1.05]">Tus empresas</h1>
      <p class="text-marca-100 mt-4 max-w-md text-lg leading-relaxed">Convierte la forma en que trabaja cada negocio en procedimientos que cualquiera de tu equipo puede seguir.</p>
      <p class="text-sm text-marca-200 mt-5">${plural(empresas.length, 'empresa', 'empresas')} y ${plural(totalProcesos, 'procedimiento estandarizado', 'procedimientos estandarizados')}</p>
    </div>
  </section>
  <main class="max-w-6xl mx-auto px-6 -mt-16 pb-16 relative">
    <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
      <div class="escalon" style="--i:0">
        <button onclick="abrirModalEmpresa()" class="group w-full h-full rounded-2xl border-2 border-dashed border-marca-200 bg-white hover:border-marca-500 shadow-sm transition p-6 flex flex-col items-center justify-center gap-3 min-h-[236px] text-marca-600">
          <span class="w-14 h-14 rounded-2xl bg-marca-50 group-hover:bg-marca-600 group-hover:text-white text-3xl font-light flex items-center justify-center transition-all duration-300 group-hover:rotate-90">+</span>
          <span class="font-semibold">Agregar empresa</span>
        </button>
      </div>
      ${tarjetas}
    </div>
  </main>`;
}

async function eliminarEmpresa(id) {
  const nombre = (estado.empresas.find((e) => e.id === id) || {}).nombre || 'esta empresa';
  const ok = await confirmar({ titulo: `¿Eliminar "${nombre}"?`, mensaje: 'Se borrarán también todos sus procedimientos. Esta acción no se puede deshacer.', textoOk: 'Eliminar empresa', peligro: true });
  if (!ok) return;
  await api(`/api/empresas/${id}`, { method: 'DELETE' });
  toast('Empresa eliminada');
  vistaInicio();
}

// ================================================================== modal empresa
function abrirModalEmpresa(empresa = null) {
  const e = empresa || { nombre: '', logo: '', giro: '', descripcion: '', ubicacion: '', puestos: '' };
  estado.puestosModal = puestosDe(e).map((p) => ({ puesto: p.puesto, descripcion: p.descripcion || '' }));
  if (!estado.puestosModal.length) estado.puestosModal.push({ puesto: '', descripcion: '' });

  modal.innerHTML = `
  <div class="fixed inset-0 fondo z-40 flex items-center justify-center p-4 fondo-in" onclick="if(event.target===this) cerrarModal()">
    <form id="form-empresa" novalidate class="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto caja-in">
      <div class="heroe px-7 pt-6 pb-7 rounded-t-3xl">
        <h2 class="font-display text-2xl font-bold text-white">${empresa ? 'Editar empresa' : 'Agregar empresa'}</h2>
        <p class="text-sm text-marca-100 mt-1">Con estos datos adaptamos cada procedimiento a tu negocio.</p>
      </div>
      <div class="p-7 -mt-4 bg-white rounded-t-3xl relative">
        <div class="flex items-center gap-4 mb-5">
          <div id="logo-preview">${logoHTML(e, 'w-20 h-20', 'text-3xl')}</div>
          <label class="text-sm font-semibold text-marca-600 cursor-pointer hover:text-marca-800 border border-marca-200 hover:border-marca-400 rounded-xl px-4 py-2">
            ${e.logo ? 'Cambiar logo' : 'Subir logo'}<input type="file" accept="image/*" class="hidden" id="logo-input">
          </label>
          <input type="hidden" name="logo" value="${esc(e.logo)}">
        </div>

        <label class="block text-sm font-semibold mb-1 text-marca-900" for="f-nombre">Nombre de la empresa</label>
        <input id="f-nombre" name="nombre" oninput="this.classList.remove('inp-vacio')" class="inp mb-4" value="${esc(e.nombre)}" placeholder="Ej. Que Ricura Que Sabor">

        <div class="grid grid-cols-2 gap-4 mb-4">
          <div>
            <label class="block text-sm font-semibold mb-1 text-marca-900">Giro</label>
            <select name="giro" class="inp">
              <option value="">Selecciona…</option>
              ${GIROS.map((g) => `<option ${g === e.giro ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block text-sm font-semibold mb-1 text-marca-900">Ubicación</label>
            <input name="ubicacion" class="inp" value="${esc(e.ubicacion)}" placeholder="Ciudad, Estado">
          </div>
        </div>

        <label class="block text-sm font-semibold mb-1 text-marca-900">¿Qué hace tu negocio?</label>
        <textarea name="descripcion" rows="2" class="inp mb-6" placeholder="Ej. Pescadería que vende mariscos frescos a menudeo y a restaurantes">${esc(e.descripcion)}</textarea>

        <div class="rounded-2xl bg-marca-50/60 border border-marca-100 p-4">
          <div class="font-semibold text-marca-900">Puestos de tu equipo</div>
          <p class="text-xs text-slate-500 mb-3">Los puestos con los que opera tu negocio. Se asignan como responsables en cada procedimiento.</p>
          <div class="grid grid-cols-[1fr_1.4fr_2.5rem] gap-2 text-xs font-semibold text-slate-500 mb-1 px-1">
            <span>Puesto</span><span>Descripción (opcional)</span><span></span>
          </div>
          <div id="filas-puestos" class="space-y-2"></div>
        </div>

        <div class="flex justify-end gap-3 mt-7">
          <button type="button" onclick="cerrarModal()" class="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold">Cancelar</button>
          <button class="px-6 py-2.5 rounded-xl btn-primario font-semibold">${empresa ? 'Guardar cambios' : 'Agregar empresa'}</button>
        </div>
      </div>
    </form>
  </div>`;
  pintarFilasPuestos();
  setTimeout(() => { if (!modal.contains(document.activeElement)) document.getElementById('f-nombre')?.focus(); }, 60);

  document.getElementById('logo-input').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    try {
      const dataUrl = await leerImagen(archivo, 256, 'image/png');
      document.querySelector('#form-empresa [name=logo]').value = dataUrl;
      document.getElementById('logo-preview').innerHTML = `<img src="${dataUrl}" class="w-20 h-20 object-contain rounded-xl bg-white border escalon" style="--i:0">`;
    } catch (_) { toast('No se pudo leer la imagen. Prueba con un archivo JPG o PNG.', 'error'); }
  });

  document.getElementById('form-empresa').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const datos = Object.fromEntries(new FormData(ev.target).entries());
    if (!datos.nombre.trim()) {
      const campoNombre = document.getElementById('f-nombre');
      campoNombre.classList.add('inp-vacio');
      sacudir(campoNombre);
      campoNombre.focus();
      return toast('Escribe el nombre de la empresa', 'aviso');
    }
    const puestos = estado.puestosModal
      .map((p) => ({ puesto: p.puesto.trim(), descripcion: p.descripcion.trim() }))
      .filter((p) => p.puesto);
    datos.puestos = JSON.stringify(puestos);
    try {
      if (empresa) {
        await api(`/api/empresas/${empresa.id}`, { method: 'PUT', body: datos });
        cerrarModal();
        toast('Empresa actualizada');
        vistaEmpresa(empresa.id);
      } else {
        const r = await api('/api/empresas', { method: 'POST', body: datos });
        cerrarModal();
        toast(`${datos.nombre} agregada`);
        location.hash = `#/e/${r.id}`;
      }
    } catch (err) { toast(err.message, 'error'); }
  });
}

function pintarFilasPuestos(nueva = -1) {
  const filas = estado.puestosModal;
  document.getElementById('filas-puestos').innerHTML = filas.map((p, i) => `
    <div class="grid grid-cols-[1fr_1.4fr_2.5rem] gap-2 items-center ${i === nueva ? 'fila-nueva' : ''}">
      <input class="inp" data-fila="${i}" placeholder="Ej. Cocinero" value="${esc(p.puesto)}" oninput="estado.puestosModal[${i}].puesto = this.value">
      <input class="inp" placeholder="Ej. Prepara cocteles y ceviches" value="${esc(p.descripcion)}" oninput="estado.puestosModal[${i}].descripcion = this.value">
      ${i === filas.length - 1
        ? `<button type="button" onclick="agregarFilaPuesto()" title="Agregar puesto" aria-label="Agregar puesto" class="w-10 h-10 rounded-xl btn-primario font-bold text-xl">+</button>`
        : `<button type="button" onclick="quitarFilaPuesto(${i})" title="Quitar puesto" aria-label="Quitar puesto" class="w-10 h-10 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50">✕</button>`}
    </div>`).join('');
  if (nueva >= 0) document.querySelector(`[data-fila="${nueva}"]`)?.focus();
}

function agregarFilaPuesto() {
  estado.puestosModal.push({ puesto: '', descripcion: '' });
  pintarFilasPuestos(estado.puestosModal.length - 1);
}

function quitarFilaPuesto(i) {
  estado.puestosModal.splice(i, 1);
  pintarFilasPuestos();
}

function cerrarModal() { cerrarCapa(modal); }

// ================================================================== vista: empresa
async function vistaEmpresa(eid) {
  estado.cambios = false;
  const [empresa, procesos] = await Promise.all([api(`/api/empresas/${eid}`), api(`/api/empresas/${eid}/procesos`)]);
  estado.empresa = empresa;
  const puestos = puestosDe(empresa);

  const lista = procesos.length
    ? procesos.map((p, k) => {
        const d = normalizar(p.datos);
        const pend = d.datos_faltantes.length;
        const s = calcularSellos(d.nutricion);
        const decisiones = d.pasos.filter((x) => x.tipo === 'decision').length;
        const miniatura = d.imagen
          ? `<img src="${d.imagen}" class="w-20 h-20 rounded-xl object-cover border border-marca-100 shrink-0 transition-transform duration-300 group-hover:scale-105">`
          : `<div class="w-20 h-20 rounded-xl bg-marca-50 text-marca-300 flex items-center justify-center shrink-0"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg></div>`;
        return `
        <div class="escalon" style="--i:${k}">
          <div class="group tarjeta tarjeta-viva rounded-2xl p-4 flex items-center gap-4">
            <div class="cursor-pointer flex-1 flex items-center gap-4 min-w-0" onclick="ir('#/e/${eid}/p/${p.id}')" tabindex="0" onkeydown="if(event.key==='Enter') ir('#/e/${eid}/p/${p.id}')">
              ${miniatura}
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-xs font-semibold text-marca-400">${codigoSOP(p.id)} v${p.version}</span>
                  ${pend ? `<span class="text-xs bg-cempa-100 text-cempa-800 px-2 py-0.5 rounded-full font-semibold">${pend} pendiente${pend === 1 ? '' : 's'}</span>` : `<span class="text-xs bg-jade-50 text-jade-700 px-2 py-0.5 rounded-full font-semibold">Completo</span>`}
                  ${decisiones ? `<span class="text-xs bg-cempa-50 text-cempa-800 border border-cempa-200 px-2 py-0.5 rounded-full font-semibold">◆ ${decisiones} decisi${decisiones === 1 ? 'ón' : 'ones'}</span>` : ''}
                  ${s.evaluado ? `<span class="text-xs bg-marca-900 text-white px-2 py-0.5 rounded-full font-semibold">${s.sellos.length} sello${s.sellos.length === 1 ? '' : 's'}</span>` : ''}
                </div>
                <div class="font-display font-bold text-lg mt-1 text-marca-900 truncate">${esc(p.nombre)}</div>
                <div class="text-sm text-slate-500">${d.insumos.length} insumos, ${d.pasos.length} pasos, ${d.puestos_involucrados.length} puestos. Actualizado ${esc(p.actualizado)}</div>
              </div>
            </div>
            <div class="flex gap-2 shrink-0">
              <button onclick="descargarPDFGuardado(${p.id})" class="px-3.5 py-2 rounded-xl border border-marca-200 text-marca-700 hover:bg-marca-50 hover:border-marca-400 text-sm font-semibold">PDF</button>
              <button onclick="eliminarProceso(${p.id}, ${eid})" class="px-3 py-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 text-sm">Eliminar</button>
            </div>
          </div>
        </div>`;
      }).join('')
    : `<div class="escalon text-center py-16 tarjeta rounded-2xl border-dashed">
         <div class="w-14 h-14 mx-auto rounded-2xl bg-marca-50 text-marca-400 flex items-center justify-center mb-4"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg></div>
         <p class="font-display font-bold text-lg text-marca-900">Aún no hay procedimientos</p>
         <p class="text-slate-500 text-sm mt-1 mb-5">Crea el primero para convertir tu forma de trabajar en un estándar.</p>
         <button onclick="ir('#/e/${eid}/nuevo')" class="px-5 py-2.5 rounded-xl btn-primario font-semibold">Crear procedimiento</button>
       </div>`;

  app.innerHTML = encabezado(`<a href="#/" class="text-sm font-semibold text-slate-500 hover:text-marca-700">← Tus empresas</a>`) + `
  ${heroEmpresa(empresa, 'proc', `<button onclick="ir('#/e/${eid}/nuevo')" class="px-5 py-3 rounded-xl bg-cempa-500 hover:bg-cempa-400 text-marca-900 font-bold shadow-lg shadow-black/20 hover:-translate-y-0.5">+ Nuevo procedimiento</button>`)}
  <main class="max-w-6xl mx-auto px-6 -mt-14 pb-16 relative">
    <div class="space-y-3">${lista}</div>
  </main>`;
}

async function eliminarProceso(pid, eid) {
  const ok = await confirmar({ titulo: '¿Eliminar este procedimiento?', mensaje: 'Esta acción no se puede deshacer.', textoOk: 'Eliminar', peligro: true });
  if (!ok) return;
  await api(`/api/procesos/${pid}`, { method: 'DELETE' });
  toast('Procedimiento eliminado');
  vistaEmpresa(eid);
}

function codigoSOP(id) { return id ? `SOP-${String(id).padStart(3, '0')}` : 'SOP-NUEVO'; }

// ================================================================== vista: editor
async function vistaEditor(eid, pid) {
  estado.empresa = await api(`/api/empresas/${eid}`);
  if (pid) {
    const p = await api(`/api/procesos/${pid}`);
    estado.proceso = { id: p.id, nombre: p.nombre, descripcion_original: p.descripcion_original, datos: normalizar(p.datos), version: p.version };
    estado.pendAbierto = false; // en procesos guardados, los pendientes aparecen minimizados
  } else {
    estado.proceso = { id: null, nombre: '', descripcion_original: '', datos: null, version: 0 };
    estado.modo = 'si';
    estado.pendAbierto = true;
  }
  estado.cambios = false;
  pintarEditor();
}

function pintarEditor(cargando = false) {
  const { empresa, proceso } = estado;
  const d = proceso.datos;
  const cuerpo = d ? bloqueRegenerar(cargando) + pintarEstructura(d) : bloqueNuevo(cargando);

  app.innerHTML = encabezado(`<button onclick="ir('#/e/${empresa.id}')" class="text-sm font-semibold text-slate-500 hover:text-slate-800">← ${esc(empresa.nombre)}</button>`) + `
  <main class="max-w-5xl mx-auto px-6 py-8 pb-32 space-y-6">
    <div class="flex items-center gap-3">
      ${logoHTML(empresa, 'w-12 h-12', 'text-xl')}
      <div>
        <div class="text-xs font-mono text-slate-400">${codigoSOP(proceso.id)}${proceso.version ? ' · v' + proceso.version : ''}</div>
        <h1 id="titulo-proceso" class="font-display text-3xl font-bold text-marca-900">${esc(d?.nombre || proceso.nombre || 'Nuevo procedimiento')}</h1>
      </div>
    </div>
    ${cuerpo}
  </main>
  ${d ? barraAcciones() : ''}`;

  enlazarCampos();
  pintarPendientes();
}

// ---------- paso 0: nombre + elegir modo (Super Intelligence o manual)
function bloqueNuevo(cargando) {
  const p = estado.proceso;
  const modo = estado.modo;
  const tarjeta = (valor, titulo, texto, etiqueta = '') => `
    <button type="button" onclick="cambiarModo('${valor}')" class="text-left p-4 rounded-xl border-2 transition ${modo === valor ? 'border-marca-500 bg-marca-50 shadow-[0_0_0_4px_rgba(61,82,168,.1)]' : 'border-marca-100 hover:border-marca-300 bg-white'}">
      <div class="font-bold flex items-center gap-2">${titulo}${etiqueta}</div>
      <div class="text-sm text-slate-500 mt-1">${texto}</div>
    </button>`;

  return `
  <section class="tarjeta rounded-2xl p-6">
    <label class="block font-display font-bold text-xl text-marca-900 mb-1" for="nombre-nuevo">Nombre del procedimiento</label>
    <p class="text-sm text-slate-500 mb-3">Ej. "Coctel de camarón 500 ml", "Limpieza de mostrador", "Recepción de pescado fresco".</p>
    <input id="nombre-nuevo" class="inp !text-lg !py-3" value="${esc(p.nombre)}" placeholder="Escribe el nombre"
      oninput="this.classList.remove('inp-vacio'); estado.proceso.nombre = this.value; document.getElementById('titulo-proceso').textContent = this.value || 'Nuevo procedimiento'">

    <div class="font-display font-bold text-xl text-marca-900 mt-8 mb-3">¿Cómo quieres crearlo?</div>
    <div class="grid md:grid-cols-2 gap-3">
      ${tarjeta('si', '<span class="chispa">✦</span> Con Super Intelligence', 'Descríbelo con tus palabras y lo convertimos en un procedimiento estructurado.', '<span class="text-[11px] bg-cempa-400 text-cempa-950 px-2 py-0.5 rounded-full">Recomendado</span>')}
      ${tarjeta('manual', '✎ Manual', 'Llena tú mismo cada sección: insumos, equipo, pasos y controles.')}
    </div>

    ${modo === 'si' ? `
    <div class="mt-6">
      <div class="flex items-center justify-between mb-1">
        <label class="font-semibold">Cuéntanos cómo lo haces</label>
        <button onclick="usarEjemplo()" class="text-xs text-marca-700 font-semibold hover:underline">Usar ejemplo</button>
      </div>
      <p class="text-sm text-slate-500 mb-2">Como se lo explicarías a un empleado nuevo: ingredientes, cantidades, utensilios, temperaturas, tiempos y trucos.</p>
      <textarea id="descripcion" rows="8" class="inp" placeholder="${esc(EJEMPLO_DESCRIPCION)}"
        oninput="estado.proceso.descripcion_original = this.value">${esc(p.descripcion_original)}</textarea>
      <div class="flex justify-end mt-3">${botonGenerar(cargando, false)}</div>
    </div>` : `
    <div class="flex justify-end mt-6">
      <button onclick="iniciarManual()" class="px-5 py-2.5 rounded-xl btn-primario font-bold">Comenzar a llenar →</button>
    </div>`}
  </section>`;
}

function botonGenerar(cargando, regenerar) {
  return `<button id="btn-generar" onclick="generar()" ${cargando ? 'disabled' : ''}
    class="px-5 py-3 rounded-xl btn-si font-bold flex items-center gap-2">
    <span class="chispa">✦</span> ${regenerar ? 'Volver a generar' : 'Generar procedimiento con Super Intelligence'}
  </button>`;
}

function bloqueRegenerar(cargando) {
  const p = estado.proceso;
  return `
  <details class="tarjeta rounded-2xl px-6 py-4" ${cargando ? 'open' : ''}>
    <summary class="font-bold cursor-pointer select-none text-slate-600">✦ ${p.descripcion_original ? 'Descripción original y regenerar con Super Intelligence' : 'Generar con Super Intelligence a partir de una descripción'}</summary>
    <textarea id="descripcion" rows="4" class="inp mt-3" placeholder="${esc(EJEMPLO_DESCRIPCION)}"
      oninput="estado.proceso.descripcion_original = this.value">${esc(p.descripcion_original)}</textarea>
    <div class="flex justify-between items-center mt-3 gap-3">
      <span class="text-xs text-slate-400">Al regenerar se reemplaza el contenido actual (se conserva el nombre y la imagen del producto).</span>
      ${botonGenerar(cargando, true)}
    </div>
  </details>`;
}

// ---------- editor estructurado
function enlazarCampos() {
  app.querySelectorAll('[data-ruta]').forEach((el) => {
    const evento = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(evento, () => {
      const valor = el.type === 'checkbox' ? el.checked : el.value;
      asignarRuta(estado.proceso.datos, el.dataset.ruta, valor);
      estado.cambios = true;
      if (el.dataset.requerido === '1') el.classList.toggle('inp-vacio', !String(valor).trim());
      if (el.dataset.ruta === 'nombre') document.getElementById('titulo-proceso').textContent = valor || 'Nuevo procedimiento';
      if (el.dataset.repintar) pintarYConservarScroll();
      else if (el.dataset.ruta.startsWith('pasos.')) {
        const dg = document.getElementById('diagrama');
        if (dg) dg.innerHTML = diagramaHTML(estado.proceso.datos);
      } else if (el.dataset.ruta.startsWith('nutricion.')) {
        const prev = document.getElementById('sellos-preview');
        if (prev) prev.innerHTML = htmlSellos(estado.proceso.datos.nutricion);
      }
    });
  });
}

function asignarRuta(obj, ruta, valor) {
  const llaves = ruta.split('.');
  let o = obj;
  for (let i = 0; i < llaves.length - 1; i++) o = o[isNaN(llaves[i]) ? llaves[i] : Number(llaves[i])];
  const ultima = llaves[llaves.length - 1];
  o[isNaN(ultima) ? ultima : Number(ultima)] = valor;
}

function campo(ruta, valor, placeholder = '', requerido = false, extra = '') {
  const vacio = requerido && !String(valor ?? '').trim();
  return `<input data-ruta="${ruta}" data-requerido="${requerido ? 1 : 0}" class="inp ${vacio ? 'inp-vacio' : ''}" value="${esc(valor)}" placeholder="${esc(placeholder)}" ${extra}>`;
}

function area(ruta, valor, placeholder = '', filas = 2) {
  return `<textarea data-ruta="${ruta}" rows="${filas}" class="inp" placeholder="${esc(placeholder)}">${esc(valor)}</textarea>`;
}

function casilla(ruta, valor, etiqueta, repintar = false) {
  return `<label class="inline-flex items-center gap-2 cursor-pointer select-none">
    <input type="checkbox" data-ruta="${ruta}" ${repintar ? 'data-repintar="1"' : ''} ${valor ? 'checked' : ''} class="w-4 h-4 ">${etiqueta}</label>`;
}

function btnIcono(icono, accion, titulo, peligro = false) {
  return `<button type="button" title="${titulo}" onclick="${accion}" class="w-8 h-8 rounded-lg ${peligro ? 'text-slate-400 hover:text-red-600 hover:bg-red-50' : 'text-slate-500 hover:bg-slate-100'} flex items-center justify-center shrink-0">${icono}</button>`;
}

function seccion(titulo, subtitulo, contenido, lista = null, textoAgregar = '') {
  return `
  <section class="tarjeta rounded-2xl p-6">
    <h2 class="font-display font-bold text-xl text-marca-900">${titulo}</h2>
    ${subtitulo ? `<p class="text-sm text-slate-500 mb-4">${subtitulo}</p>` : '<div class="mb-4"></div>'}
    ${contenido}
    ${lista ? `<button onclick="agregar('${lista}')" class="mt-3 text-sm font-semibold text-marca-700 hover:underline">+ ${textoAgregar}</button>` : ''}
  </section>`;
}

function pintarEstructura(d) {
  return seccionGeneral(d) + seccionPuestos(d) + seccionInsumos(d) + seccionEquipo(d) + seccionCondiciones(d)
    + seccionPasos(d) + seccionDiagrama(d) + seccionCriticos(d) + seccionNutricion(d);
}

function seccionGeneral(d) {
  const entradaImg = `<input type="file" accept="image/*" class="hidden" onchange="subirImagenProceso(this)">`;
  const imagen = d.imagen
    ? `<div class="relative group">
        <img src="${d.imagen}" class="w-full h-44 object-cover rounded-xl border border-slate-200">
        <div class="absolute inset-x-0 bottom-0 flex gap-1 p-2 opacity-0 group-hover:opacity-100 transition">
          <label class="flex-1 text-center text-xs bg-white/95 rounded-md py-1.5 font-semibold cursor-pointer">Cambiar${entradaImg}</label>
          <button onclick="quitarImagenProceso()" class="flex-1 text-xs bg-white/95 text-red-600 rounded-md py-1.5 font-semibold">Quitar</button>
        </div>
      </div>`
    : `<label class="w-full h-44 rounded-xl border-2 border-dashed border-slate-300 hover:border-marca-500 hover:bg-marca-50 flex flex-col items-center justify-center text-slate-400 hover:text-marca-700 cursor-pointer text-sm font-semibold text-center transition">
        <span class="text-3xl mb-1">📷</span>Imagen del producto<span class="text-xs font-normal">(opcional)</span>${entradaImg}
      </label>`;

  return seccion('Información general', 'Todo es editable. Los campos amarillos están vacíos y conviene llenarlos.', `
    <div class="grid md:grid-cols-[190px_1fr] gap-5">
      <div>${imagen}</div>
      <div class="grid md:grid-cols-3 gap-4 content-start">
        <div class="md:col-span-2"><label class="text-xs font-semibold text-slate-500">Nombre</label>${campo('nombre', d.nombre, 'Nombre del procedimiento', true)}</div>
        <div><label class="text-xs font-semibold text-slate-500">Tipo</label>
          <select data-ruta="tipo" class="inp">${['receta', 'producto', 'proceso', 'servicio'].map((t) => `<option ${t === d.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="md:col-span-3"><label class="text-xs font-semibold text-slate-500">Objetivo</label>${campo('objetivo', d.objetivo, 'Para qué sirve este procedimiento')}</div>
        <div class="md:col-span-2"><label class="text-xs font-semibold text-slate-500">Rendimiento</label>${campo('rendimiento', d.rendimiento, 'Ej. 1 vaso de 16 oz', true)}</div>
        <div><label class="text-xs font-semibold text-slate-500">Tiempo total</label>${campo('tiempo_total', d.tiempo_total, 'Ej. 5 min', true)}</div>
      </div>
    </div>`);
}

function seccionPuestos(d) {
  const deEmpresa = puestosDe(estado.empresa);
  const descripcion = Object.fromEntries(deEmpresa.map((p) => [p.puesto, p.descripcion]));
  const disponibles = deEmpresa.filter((p) => !d.puestos_involucrados.includes(p.puesto));

  const chips = d.puestos_involucrados.map((p, i) => `
    <span class="inline-flex items-center gap-2 bg-marca-50 border border-marca-100 text-marca-900 rounded-full pl-4 pr-1 py-1">
      <span class="font-semibold text-sm">${esc(p)}</span>
      ${descripcion[p] ? `<span class="text-xs text-marca-700 hidden md:inline">· ${esc(descripcion[p])}</span>` : ''}
      <button onclick="quitar('puestos_involucrados', ${i})" title="Quitar" class="w-6 h-6 rounded-full hover:bg-white text-marca-700">✕</button>
    </span>`).join('');

  let agregarHTML;
  if (disponibles.length) {
    agregarHTML = `<select class="inp !w-auto" onchange="agregarPuesto(this.value)">
      <option value="">+ Agregar puesto…</option>${disponibles.map((p) => `<option value="${esc(p.puesto)}">${esc(p.puesto)}</option>`).join('')}</select>`;
  } else if (deEmpresa.length) {
    agregarHTML = '<span class="text-sm text-slate-400">Todos los puestos de la empresa ya están asignados.</span>';
  } else {
    agregarHTML = '<span class="text-sm text-cempa-700">Tu empresa aún no tiene puestos. Agrégalos en "Editar" desde la vista de la empresa.</span>';
  }

  return seccion('Puestos que realizan este proceso', 'Quién es responsable de ejecutarlo. Los pasos solo pueden asignarse a estos puestos.', `
    <div class="flex flex-wrap items-center gap-2">
      ${chips || '<span class="text-sm text-slate-400 mr-2">Sin puestos asignados.</span>'}
      ${agregarHTML}
    </div>`);
}

function seccionInsumos(d) {
  return seccion('Insumos / ingredientes', 'Lo que se consume en cada preparación.', `
    <div class="hidden md:grid grid-cols-[2fr_1fr_1fr_2fr_auto] gap-2 text-xs font-semibold text-slate-500 mb-1 px-1">
      <span>Insumo</span><span>Cantidad</span><span>Unidad</span><span>Especificación / calidad</span><span class="w-8"></span></div>
    <div class="space-y-2">
      ${d.insumos.map((x, i) => `
      <div class="grid md:grid-cols-[2fr_1fr_1fr_2fr_auto] gap-2 items-center">
        ${campo(`insumos.${i}.nombre`, x.nombre, 'Insumo', true)}
        ${campo(`insumos.${i}.cantidad`, x.cantidad, 'Cant.', true)}
        ${campo(`insumos.${i}.unidad`, x.unidad, 'g, ml, pza', true)}
        ${campo(`insumos.${i}.especificacion`, x.especificacion, 'Marca, calidad, temperatura')}
        ${btnIcono('✕', `quitar('insumos', ${i})`, 'Eliminar', true)}
      </div>`).join('')}
    </div>`, 'insumos', 'Agregar insumo');
}

function seccionEquipo(d) {
  return seccion('Equipo y utensilios', '', `
    <div class="space-y-2">
      ${d.equipo.map((x, i) => `
      <div class="grid md:grid-cols-[2fr_3fr_auto] gap-2 items-center">
        ${campo(`equipo.${i}.nombre`, x.nombre, 'Utensilio', true)}
        ${campo(`equipo.${i}.especificacion`, x.especificacion, 'Tamaño, número, modelo')}
        ${btnIcono('✕', `quitar('equipo', ${i})`, 'Eliminar', true)}
      </div>`).join('')}
    </div>`, 'equipo', 'Agregar utensilio');
}

function seccionCondiciones(d) {
  return seccion('Condiciones de operación', 'Temperaturas, ambiente, reposos.', `
    <div class="space-y-2">
      ${d.condiciones.map((x, i) => `
      <div class="grid md:grid-cols-[2fr_3fr_auto] gap-2 items-center">
        ${campo(`condiciones.${i}.parametro`, x.parametro, 'Parámetro', true)}
        ${campo(`condiciones.${i}.valor`, x.valor, 'Valor', true)}
        ${btnIcono('✕', `quitar('condiciones', ${i})`, 'Eliminar', true)}
      </div>`).join('')}
    </div>`, 'condiciones', 'Agregar condición');
}

function selectResponsable(ruta, valor, opciones) {
  const ops = [...opciones];
  if (valor && !ops.includes(valor)) ops.unshift(valor);
  return `<select data-ruta="${ruta}.responsable" class="inp ${valor ? '' : 'inp-vacio'}">
    <option value="">Responsable…</option>${ops.map((o) => `<option ${o === valor ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
}

function botonesOrden(lista, i, total) {
  return `<div class="flex flex-col gap-1">
    ${i > 0 ? btnIcono('↑', `moverEn('${lista}', ${i}, -1)`, 'Subir') : '<div class="w-8 h-8"></div>'}
    ${i < total - 1 ? btnIcono('↓', `moverEn('${lista}', ${i}, 1)`, 'Bajar') : '<div class="w-8 h-8"></div>'}
    ${btnIcono('✕', `quitarEn('${lista}', ${i})`, 'Eliminar', true)}
  </div>`;
}

function imagenPasoHTML(ruta, imagen) {
  return imagen
    ? `<div class="flex items-end gap-3"><img src="${imagen}" class="h-28 max-w-[240px] rounded-lg border border-slate-200 object-cover">
         <button onclick="quitarImagenEn('${ruta}')" class="text-xs text-red-600 font-semibold hover:underline">Quitar imagen</button></div>`
    : `<label class="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-marca-700 cursor-pointer">📷 Agregar imagen (opcional)
         <input type="file" accept="image/*" class="hidden" onchange="subirImagenEn('${ruta}', this)"></label>`;
}

// Paso de acción (principal o dentro de una rama)
function pasoHTML(ruta, x, num, lista, i, total, opciones, color = null) {
  const enRama = !!color;
  return `
  <li class="flex gap-3 border border-slate-200 rounded-xl p-3 ${enRama ? 'bg-white' : 'bg-slate-50/50'}">
    <div class="${enRama ? 'h-7 px-2 text-xs rounded-md' : 'w-9 h-9 rounded-full'} text-white font-extrabold flex items-center justify-center shrink-0" style="background:${color || '#2E3F86'}">${num}</div>
    <div class="flex-1 space-y-2 min-w-0">
      ${area(`${ruta}.descripcion`, x.descripcion, 'Describe la acción')}
      <div class="grid ${enRama ? 'grid-cols-2' : 'md:grid-cols-[1fr_1fr_2fr]'} gap-2">
        ${campo(`${ruta}.tiempo`, x.tiempo, 'Tiempo')}
        ${selectResponsable(ruta, x.responsable, opciones)}
        <div class="${enRama ? 'col-span-2' : ''}">${campo(`${ruta}.control`, x.control, '✓ Control de calidad')}</div>
      </div>
      ${imagenPasoHTML(ruta, x.imagen)}
    </div>
    ${botonesOrden(lista, i, total)}
  </li>`;
}

// Punto de decisión con sus ramas
function decisionHTML(i, x, total, opciones) {
  const ruta = `pasos.${i}`;
  const siguiente = i + 2 <= total ? `el paso ${i + 2}` : 'el final del procedimiento';
  return `
  <li class="border-2 border-cempa-300 rounded-xl p-3 bg-cempa-50/60">
    <div class="flex gap-3">
      <div class="w-9 h-9 rounded-lg bg-cempa-500 text-white font-extrabold flex items-center justify-center shrink-0">${i + 1}</div>
      <div class="flex-1 space-y-2 min-w-0">
        <div class="text-sm font-semibold text-cempa-800">◆ Punto de decisión: los pasos cambian según la condición</div>
        <div class="grid md:grid-cols-[2fr_1fr] gap-2">
          ${campo(`${ruta}.descripcion`, x.descripcion, '¿Qué se revisa? Ej. Revisa la humedad del ambiente', true)}
          ${selectResponsable(ruta, x.responsable, opciones)}
        </div>
      </div>
      ${botonesOrden('pasos', i, total)}
    </div>
    <div class="grid md:grid-cols-2 gap-3 mt-3">
      ${x.ramas.map((r, j) => ramaHTML(i, j, r, opciones)).join('')}
    </div>
    <div class="flex items-center justify-between flex-wrap gap-2 mt-3">
      <button onclick="agregarEn('${ruta}.ramas', 'rama')" class="px-3.5 py-1.5 rounded-lg border border-dashed border-cempa-400 text-cempa-800 text-sm font-semibold hover:bg-cempa-100">+ Agregar condición</button>
      <span class="text-xs font-semibold text-cempa-800">Al terminar cualquier condición, se continúa con ${siguiente}.</span>
    </div>
  </li>`;
}

function ramaHTML(i, j, r, opciones) {
  const base = `pasos.${i}.ramas.${j}`;
  const c = colorRama(j), L = letra(j);
  return `
  <div class="bg-white rounded-xl border border-slate-200 border-t-4 p-3 space-y-3 min-w-0" style="border-top-color:${c}">
    <div class="flex items-center gap-2">
      <span class="w-7 h-7 rounded-md text-white text-sm font-extrabold flex items-center justify-center shrink-0" style="background:${c}">${L}</span>
      <span class="text-sm font-bold text-slate-500">Si</span>
      ${campo(`${base}.condicion`, r.condicion, 'Ej. Humedad ≥ 20%', true)}
      ${btnIcono('✕', `quitarEn('pasos.${i}.ramas', ${j})`, 'Quitar condición', true)}
    </div>
    <ol class="space-y-2">
      ${r.pasos.map((s, k) => pasoHTML(`${base}.pasos.${k}`, s, `${i + 1}${L}.${k + 1}`, `${base}.pasos`, k, r.pasos.length, opciones, c)).join('')}
    </ol>
    <button onclick="agregarEn('${base}.pasos', 'subpaso')" class="text-sm font-semibold hover:underline" style="color:${c}">+ Paso en esta condición</button>
    <div class="border-t border-slate-100 pt-2">
      <div class="text-xs font-semibold text-slate-500 mb-1">Insumos que solo se usan en esta condición (opcional)</div>
      ${r.insumos.map((x, k) => `
      <div class="grid grid-cols-[2fr_1fr_1fr_auto] gap-1 mb-1">
        ${campo(`${base}.insumos.${k}.nombre`, x.nombre, 'Insumo', true)}
        ${campo(`${base}.insumos.${k}.cantidad`, x.cantidad, 'Cant.', true)}
        ${campo(`${base}.insumos.${k}.unidad`, x.unidad, 'Unidad', true)}
        ${btnIcono('✕', `quitarEn('${base}.insumos', ${k})`, 'Eliminar', true)}
      </div>`).join('')}
      <button onclick="agregarEn('${base}.insumos', 'insumos')" class="text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline">+ Insumo de esta condición</button>
    </div>
  </div>`;
}

function seccionPasos(d) {
  const total = d.pasos.length;
  const opciones = d.puestos_involucrados.length ? d.puestos_involucrados : puestosDe(estado.empresa).map((p) => p.puesto);
  return seccion('Pasos del procedimiento', 'Reordena con las flechas. Usa un <b>punto de decisión</b> cuando los pasos o insumos cambien según una condición (humedad, hora, tipo de pedido…).', `
    <ol class="space-y-3">
      ${d.pasos.map((x, i) => (x.tipo === 'decision'
        ? decisionHTML(i, x, total, opciones)
        : pasoHTML(`pasos.${i}`, x, i + 1, 'pasos', i, total, opciones))).join('')}
    </ol>
    <div class="flex flex-wrap gap-3 mt-4">
      <button onclick="agregarEn('pasos', 'pasos')" class="px-4 py-2 rounded-lg border border-marca-500 text-marca-700 font-semibold text-sm hover:bg-marca-50">+ Agregar paso</button>
      <button onclick="agregarEn('pasos', 'decision')" class="px-4 py-2 rounded-lg border border-cempa-400 text-cempa-700 font-semibold text-sm hover:bg-cempa-50">◆ Agregar punto de decisión</button>
    </div>`);
}

function seccionDiagrama(d) {
  const decisiones = d.pasos.filter((p) => p.tipo === 'decision').length;
  return `
  <details class="tarjeta rounded-2xl p-6" ${decisiones ? 'open' : ''}>
    <summary class="cursor-pointer select-none">
      <span class="font-display font-bold text-xl text-marca-900">Diagrama de flujo</span>
      <span class="text-sm text-slate-500 ml-2">${decisiones ? `${decisiones} punto${decisiones === 1 ? '' : 's'} de decisión` : 'flujo lineal'} · se actualiza en vivo</span>
    </summary>
    <div id="diagrama" class="mt-5 overflow-x-auto">${diagramaHTML(d)}</div>
  </details>`;
}

function seccionCriticos(d) {
  return seccion('Puntos críticos de calidad e inocuidad', 'Lo que nunca se debe fallar.', `
    <div class="space-y-2">
      ${d.puntos_criticos.map((x, i) => `
      <div class="flex gap-2 items-center">${campo(`puntos_criticos.${i}`, x, 'Punto crítico')}${btnIcono('✕', `quitar('puntos_criticos', ${i})`, 'Eliminar', true)}</div>`).join('')}
    </div>`, 'puntos_criticos', 'Agregar punto crítico');
}

function seccionNutricion(d) {
  const n = d.nutricion;
  const por = n.estado === 'liquido' ? '100 ml' : '100 g';
  const numero = (clave, etiqueta) => `
    <div><label class="text-xs font-semibold text-slate-500">${etiqueta}</label>
    <input type="number" step="any" min="0" data-ruta="nutricion.${clave}" class="inp" value="${esc(n[clave])}" placeholder="0"></div>`;

  return `
  <section class="tarjeta rounded-2xl p-6">
    <div class="flex items-start justify-between flex-wrap gap-3">
      <div>
        <h2 class="font-display font-bold text-xl text-marca-900">Etiquetado frontal · sellos NOM-051</h2>
        <p class="text-sm text-slate-500">Los sellos se calculan automáticamente con los valores nutrimentales del producto terminado.</p>
      </div>
      <label class="inline-flex items-center gap-2 font-semibold text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer">
        <input type="checkbox" data-ruta="nutricion.es_alimento" data-repintar="1" ${n.es_alimento ? 'checked' : ''} class="w-4 h-4 "> Es alimento o bebida
      </label>
    </div>
    ${n.es_alimento ? `
    <div class="grid lg:grid-cols-[3fr_2fr] gap-6 mt-5">
      <div>
        <div class="grid grid-cols-2 md:grid-cols-3 gap-3">
          <div><label class="text-xs font-semibold text-slate-500">Presentación</label>
            <select data-ruta="nutricion.estado" data-repintar="1" class="inp">
              <option value="solido" ${n.estado !== 'liquido' ? 'selected' : ''}>Sólido (por 100 g)</option>
              <option value="liquido" ${n.estado === 'liquido' ? 'selected' : ''}>Líquido (por 100 ml)</option>
            </select></div>
          ${numero('energia_kcal', 'Energía (kcal)')}
          ${numero('azucares_libres_g', 'Azúcares libres (g)')}
          ${numero('grasas_saturadas_g', 'Grasas saturadas (g)')}
          ${numero('grasas_trans_g', 'Grasas trans (g)')}
          ${numero('sodio_mg', 'Sodio (mg)')}
        </div>
        <div class="text-xs font-semibold text-slate-500 mt-5 mb-2">La receta lleva…</div>
        <div class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          ${casilla('nutricion.azucar_anadida', n.azucar_anadida, 'Azúcar añadida')}
          ${casilla('nutricion.grasa_anadida', n.grasa_anadida, 'Grasa o aceite añadido')}
          ${casilla('nutricion.sodio_anadido', n.sodio_anadido, 'Sal o sodio añadido')}
          ${casilla('nutricion.cafeina', n.cafeina, 'Cafeína')}
          ${casilla('nutricion.edulcorantes', n.edulcorantes, 'Edulcorantes')}
        </div>
      </div>
      <div class="bg-slate-50 rounded-xl p-4">
        <div class="text-xs font-semibold text-slate-500 mb-3">Sellos resultantes (por ${por})</div>
        <div id="sellos-preview">${htmlSellos(n)}</div>
      </div>
    </div>
    <p class="text-xs text-slate-400 mt-4">Valores estimados a partir de la receta. Antes de imprimir etiquetas para venta, confírmalos con un análisis de laboratorio o un cálculo nutrimental validado.</p>` : ''}
  </section>`;
}

function barraAcciones() {
  return `
  <div class="fixed bottom-0 inset-x-0 barra-sup border-t border-marca-100 z-30">
    <div class="max-w-5xl mx-auto px-6 py-3 flex items-center justify-between gap-3">
      <span class="text-sm text-slate-500 flex items-center gap-2">
        <span class="w-2 h-2 rounded-full ${estado.proceso.id ? 'bg-jade-500' : 'bg-cempa-500'}"></span>
        ${estado.proceso.id ? `Editando ${codigoSOP(estado.proceso.id)}, versión ${estado.proceso.version}` : 'Borrador sin guardar'}
      </span>
      <div class="flex gap-3">
        <button onclick="descargarPDF()" class="px-5 py-2.5 rounded-xl border border-marca-200 text-marca-700 hover:bg-marca-50 hover:border-marca-400 font-semibold">Descargar PDF</button>
        <button onclick="guardar()" class="px-6 py-2.5 rounded-xl btn-primario font-semibold">Guardar procedimiento</button>
      </div>
    </div>
  </div>`;
}

// ---------- popup superior de datos faltantes
function pintarPendientes() {
  const cont = document.getElementById('pendientes');
  const lista = estado.proceso?.datos?.datos_faltantes || [];
  if (!lista.length) { cont.innerHTML = ''; cont.dataset.modo = ''; return; }

  // Solo se anima cuando cambia de estado (abierto/minimizado), no en cada edición
  const modo = estado.pendAbierto ? 'abierto' : 'minimizado';
  const animar = cont.dataset.modo !== modo;
  cont.dataset.modo = modo;

  if (!estado.pendAbierto) {
    cont.innerHTML = `
    <button onclick="estado.pendAbierto = true; pintarPendientes()" class="fixed top-20 right-6 z-40 bg-cempa-400 hover:bg-cempa-300 text-cempa-950 font-bold text-sm px-4 py-2 rounded-full latido ${animar ? 'caer' : ''}">
      ${lista.length} dato${lista.length === 1 ? '' : 's'} pendiente${lista.length === 1 ? '' : 's'}
    </button>`;
    return;
  }
  cont.innerHTML = `
  <div class="fixed top-20 inset-x-0 z-40 flex justify-center px-4 pointer-events-none">
    <div class="pointer-events-auto w-full max-w-2xl bg-white border border-cempa-300 rounded-2xl shadow-2xl overflow-hidden ${animar ? 'caer' : ''}">
      <div class="h-1 bg-cempa-400"></div>
      <div class="p-5">
        <div class="flex justify-between items-start gap-3">
          <div class="flex gap-3">
            <div class="w-9 h-9 rounded-xl bg-cempa-100 text-cempa-700 font-bold flex items-center justify-center shrink-0">!</div>
            <div>
              <div class="font-display font-bold text-lg text-marca-900">Faltan datos en tu descripción</div>
              <div class="text-sm text-slate-600">No inventamos cantidades ni tiempos. Complétalos en los campos amarillos y marca cada uno como resuelto.</div>
            </div>
          </div>
          <button onclick="estado.pendAbierto = false; pintarPendientes()" title="Minimizar" aria-label="Minimizar pendientes" class="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0">✕</button>
        </div>
        <ul class="mt-4 space-y-2 max-h-56 overflow-y-auto">
          ${lista.map((f, i) => `
          <li class="flex items-center gap-2 bg-cempa-50 rounded-xl px-3 py-2 border border-cempa-200 ${animar ? 'escalon' : ''}" style="--i:${i}">
            <span class="flex-1 text-sm text-marca-900">${esc(f)}</span>
            <button onclick="resolverPendiente(${i}, this)" class="text-xs font-semibold text-jade-700 bg-white border border-jade-100 hover:bg-jade-50 px-2.5 py-1 rounded-lg shrink-0">Resuelto</button>
          </li>`).join('')}
        </ul>
      </div>
    </div>
  </div>`;
}

function resolverPendiente(i, boton) {
  const fila = boton?.closest('li');
  const quitar = () => {
    estado.proceso.datos.datos_faltantes.splice(i, 1);
    estado.cambios = true;
    pintarPendientes();
    if (!estado.proceso.datos.datos_faltantes.length) toast('Todos los pendientes están resueltos');
  };
  if (!fila) return quitar();
  fila.style.transition = 'opacity .22s, transform .22s';
  fila.style.opacity = '0';
  fila.style.transform = 'translateX(24px)';
  setTimeout(quitar, 220);
}

// ================================================================== acciones del editor
function cambiarModo(modo) {
  estado.modo = modo;
  pintarEditor();
}

function usarEjemplo() {
  estado.proceso.descripcion_original = EJEMPLO_DESCRIPCION;
  document.getElementById('descripcion').value = EJEMPLO_DESCRIPCION;
  if (!estado.proceso.nombre) {
    estado.proceso.nombre = 'Malteada de vainilla';
    document.getElementById('nombre-nuevo').value = estado.proceso.nombre;
    document.getElementById('titulo-proceso').textContent = estado.proceso.nombre;
  }
}

function pedirNombre() {
  toast('Escribe primero el nombre del procedimiento', 'aviso');
  const el = document.getElementById('nombre-nuevo');
  if (el) { el.classList.add('inp-vacio'); sacudir(el); el.focus(); }
}


function iniciarManual() {
  const nombre = (estado.proceso.nombre || '').trim();
  if (!nombre) return pedirNombre();
  const alimento = GIROS_ALIMENTO.includes(estado.empresa.giro);
  estado.proceso.datos = normalizar({
    nombre, tipo: alimento ? 'receta' : 'proceso', objetivo: '', rendimiento: '', tiempo_total: '',
    insumos: [VACIOS.insumos()], equipo: [VACIOS.equipo()], condiciones: [], pasos: [VACIOS.pasos()],
    puntos_criticos: [], datos_faltantes: [], puestos_involucrados: [],
    nutricion: Object.assign(NUTRI_VACIA(), { es_alimento: alimento }),
  });
  estado.cambios = true;
  pintarEditor();
  revelarSecciones();
  toast('Llena cada sección a tu ritmo');
}

// Cargador por etapas mientras Super Intelligence trabaja
function mostrarCargando(
  etapas = ['Leyendo tu descripción', 'Identificando insumos y utensilios', 'Ordenando pasos y condiciones', 'Definiendo puntos de control', 'Estimando información nutrimental'],
  titulo = 'Estandarizando tu proceso', subtitulo = 'Super Intelligence está estructurando tu descripción',
) {
  const cont = document.getElementById('cargando');
  cont.innerHTML = `
  <div class="fixed inset-0 fondo z-[65] flex items-center justify-center p-4 fondo-in">
    <div class="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden caja-in" role="status" aria-live="polite">
      <div class="heroe px-7 py-6 flex items-center gap-4">
        <div class="rombos"><span></span><span></span><span></span></div>
        <div>
          <div class="font-display font-bold text-xl text-white">${titulo}</div>
          <div class="text-sm text-marca-100">${subtitulo}</div>
        </div>
      </div>
      <div class="px-7 py-6">
        <ul class="space-y-3.5">${etapas.map((e) => `<li class="paso-carga"><span class="punto"></span>${e}</li>`).join('')}</ul>
        <div class="progreso mt-6"><div></div></div>
      </div>
    </div>
  </div>`;
  const items = cont.querySelectorAll('.paso-carga');
  let actual = 0;
  const pintar = () => items.forEach((li, k) => {
    li.classList.toggle('hecho', k < actual);
    li.classList.toggle('activo', k === actual);
  });
  pintar();
  const reloj = setInterval(() => { if (actual < items.length - 1) { actual++; pintar(); } }, 900);
  return async (exito = true) => {
    clearInterval(reloj);
    if (exito) { actual = items.length; pintar(); await esperar(350); }
    await new Promise((r) => cerrarCapa(cont, r));
  };
}

// Revela las secciones del editor una tras otra (solo al generar o iniciar)
function revelarSecciones() {
  document.querySelectorAll('main > section, main > details').forEach((el, i) => {
    el.style.setProperty('--i', i);
    el.classList.add('revelar');
  });
}

// Sello de tinta que confirma el guardado
function svgSello(codigo, version, leyenda = 'ESTANDARIZADO') {
  const fecha = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '').toUpperCase();
  return `
  <svg class="sello" viewBox="0 0 240 240" role="img" aria-label="${codigo}: ${leyenda.toLowerCase()}">
    <defs>
      <path id="arco-sup" d="M 40 120 A 80 80 0 0 1 200 120"/>
      <path id="arco-inf" d="M 30 120 A 90 90 0 0 0 210 120"/>
      <filter id="tinta"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="7"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.6 0 0 0 2.45"/>
        <feComposite in="SourceGraphic" operator="in"/></filter>
    </defs>
    <g filter="url(#tinta)" font-family="'Bricolage Grotesque', 'Instrument Sans', sans-serif" fill="currentColor">
      <circle cx="120" cy="120" r="113" fill="none" stroke="currentColor" stroke-width="6"/>
      <circle cx="120" cy="120" r="101" fill="none" stroke="currentColor" stroke-width="1.6"/>
      <circle cx="120" cy="120" r="60" fill="none" stroke="currentColor" stroke-width="1.6"/>
      <text font-size="19" font-weight="800" letter-spacing="3"><textPath href="#arco-sup" startOffset="50%" text-anchor="middle">${leyenda}</textPath></text>
      <text font-size="12" font-weight="700" letter-spacing="2.5"><textPath href="#arco-inf" startOffset="50%" text-anchor="middle">${esc(fecha)}</textPath></text>
      <text x="120" y="118" text-anchor="middle" font-size="24" font-weight="800">${codigo}</text>
      <text x="120" y="142" text-anchor="middle" font-size="13" font-weight="700" letter-spacing="1.5">VERSIÓN ${version}</text>
    </g>
    <path d="M14 120 l6 -6 l6 6 l-6 6z M214 120 l6 -6 l6 6 l-6 6z" fill="#F2A516"/>
  </svg>`;
}

function estampar(codigo, version, leyenda = 'ESTANDARIZADO') {
  return new Promise((resolve) => {
    const cont = document.getElementById('sello');
    cont.innerHTML = `<div class="sello-fondo fondo-in"><div class="sello-caja"><div class="onda"></div>${svgSello(codigo, version, leyenda)}</div></div>`;
    setTimeout(() => cont.firstElementChild?.classList.replace('fondo-in', 'fondo-out'), 1350);
    setTimeout(() => { cont.innerHTML = ''; resolve(); }, 1560);
  });
}

async function generar() {
  const p = estado.proceso;
  const nombre = (p.datos?.nombre || p.nombre || '').trim();
  if (!nombre) return pedirNombre();
  const texto = (p.descripcion_original || '').trim();
  if (texto.length < 20) {
    sacudir(document.getElementById('descripcion'));
    return toast('Describe el proceso con más detalle: ingredientes, cantidades y pasos', 'aviso');
  }
  if (p.datos) {
    const ok = await confirmar({ titulo: '¿Volver a generar?', mensaje: 'Se reemplazará lo que editaste, incluidas las imágenes de los pasos. Se conservan el nombre y la imagen del producto.', textoOk: 'Volver a generar' });
    if (!ok) return;
  }
  const anterior = p.datos;
  const terminar = mostrarCargando();
  const inicio = Date.now();
  try {
    const r = await api(`/api/empresas/${estado.empresa.id}/generar`, { method: 'POST', body: { nombre, descripcion: texto } });
    await esperar(Math.max(0, 2600 - (Date.now() - inicio))); // deja ver las etapas aunque la respuesta sea instantánea
    await terminar(true);
    p.datos = normalizar(r.datos);
    p.datos.nombre = nombre;
    if (anterior?.imagen) p.datos.imagen = anterior.imagen;
    estado.cambios = true;
    estado.pendAbierto = true;
    pintarEditor();
    window.scrollTo(0, 0);
    revelarSecciones();
    if (r.demo) toast('Modo demo: falta OPENAI_API_KEY en .env, se muestra un ejemplo', 'aviso');
    else toast('Procedimiento generado. Revísalo y ajústalo');
  } catch (err) {
    await terminar(false);
    toast(err.message, 'error');
  }
}

// ---------- operaciones genéricas por ruta ('pasos', 'pasos.2.ramas.0.pasos', …)
function obtener(ruta) {
  return ruta.split('.').reduce((o, k) => o[isNaN(k) ? k : Number(k)], estado.proceso.datos);
}

function marcarYPintar() {
  estado.cambios = true;
  pintarYConservarScroll();
}

function agregarEn(ruta, plantilla) {
  obtener(ruta).push(VACIOS[plantilla]());
  marcarYPintar();
}

function quitarEn(ruta, i) {
  obtener(ruta).splice(i, 1);
  marcarYPintar();
}

function moverEn(ruta, i, dir) {
  const lista = obtener(ruta);
  const j = i + dir;
  if (j < 0 || j >= lista.length) return;
  [lista[i], lista[j]] = [lista[j], lista[i]];
  marcarYPintar();
}

async function subirImagenEn(ruta, input) {
  const archivo = input.files[0];
  if (!archivo) return;
  try {
    obtener(ruta).imagen = await leerImagen(archivo, 700, 'image/jpeg', 0.78);
    marcarYPintar();
  } catch (_) { toast('No se pudo leer la imagen', 'error'); }
}

function quitarImagenEn(ruta) {
  obtener(ruta).imagen = '';
  marcarYPintar();
}

function agregar(lista) { agregarEn(lista, lista); }
function quitar(lista, i) { quitarEn(lista, i); }

function agregarPuesto(puesto) {
  if (!puesto) return;
  estado.proceso.datos.puestos_involucrados.push(puesto);
  estado.cambios = true;
  pintarYConservarScroll();
}

async function subirImagenProceso(input) {
  const archivo = input.files[0];
  if (!archivo) return;
  try {
    estado.proceso.datos.imagen = await leerImagen(archivo, 900, 'image/jpeg', 0.82);
    estado.cambios = true;
    pintarYConservarScroll();
  } catch (_) { toast('No se pudo leer la imagen', 'error'); }
}

function quitarImagenProceso() {
  estado.proceso.datos.imagen = '';
  estado.cambios = true;
  pintarYConservarScroll();
}

function pintarYConservarScroll() {
  const y = window.scrollY;
  pintarEditor();
  window.scrollTo(0, y);
}

async function guardar() {
  const p = estado.proceso;
  if (!p.datos.nombre?.trim()) {
    const campoNombre = document.querySelector("[data-ruta='nombre']");
    sacudir(campoNombre);
    campoNombre?.focus();
    return toast('Ponle nombre al procedimiento', 'aviso');
  }
  const cuerpo = { nombre: p.datos.nombre.trim(), descripcion_original: p.descripcion_original, datos: p.datos };
  try {
    let id = p.id;
    if (p.id) await api(`/api/procesos/${p.id}`, { method: 'PUT', body: cuerpo });
    else id = (await api(`/api/empresas/${estado.empresa.id}/procesos`, { method: 'POST', body: cuerpo })).id;
    estado.cambios = false;
    document.getElementById('pendientes').innerHTML = '';
    await estampar(codigoSOP(id), p.id ? p.version + 1 : 1);
    location.hash = `#/e/${estado.empresa.id}`; // regresa a la lista de procedimientos
    toast(`${cuerpo.nombre} guardado`);
  } catch (err) { toast(err.message, 'error'); }
}

// ================================================================== PDF
async function descargarPDF() {
  const d = estado.proceso.datos;
  const pend = d.datos_faltantes.length;
  if (pend) {
    const ok = await confirmar({ titulo: `Hay ${pend} dato${pend === 1 ? '' : 's'} pendiente${pend === 1 ? '' : 's'}`, mensaje: 'Aparecerán marcados en el PDF. ¿Descargar de todos modos?', textoOk: 'Descargar PDF' });
    if (!ok) return;
  }
  imprimir(estado.empresa, estado.proceso);
}

async function descargarPDFGuardado(pid) {
  const p = await api(`/api/procesos/${pid}`);
  imprimir(estado.empresa, { id: p.id, version: p.version, datos: normalizar(p.datos) });
}

// Filas de la tabla de pasos del PDF, incluidas las decisiones y sus ramas
function filasPasos(d) {
  const img = (x) => (x.imagen ? `<img src="${x.imagen}" class="sop-img-paso">` : '');
  const filas = [];
  d.pasos.forEach((x, i) => {
    if (x.tipo !== 'decision') {
      filas.push(`<tr><td class="sop-num">${i + 1}</td><td>${esc(x.descripcion)}${img(x)}</td>
        <td>${esc(x.tiempo)}</td><td>${esc(x.responsable)}</td><td>${esc(x.control)}</td></tr>`);
      return;
    }
    filas.push(`<tr class="sop-dec"><td class="sop-num">◆${i + 1}</td>
      <td colspan="2"><b>Punto de decisión:</b> ${esc(x.descripcion)}</td><td>${esc(x.responsable)}</td>
      <td style="font-size:8.5pt">Sigue solo la condición que aplique</td></tr>`);
    x.ramas.forEach((r, j) => {
      const c = colorRama(j), L = letra(j);
      const insumos = r.insumos.length
        ? `<div style="font-size:8.5pt;color:#475569;margin-top:2px">Usa: ${r.insumos.map((y) => esc([y.cantidad, y.unidad, y.nombre].filter(Boolean).join(' '))).join(', ')}</div>` : '';
      filas.push(`<tr class="sop-rama"><td class="sop-num" style="color:${c}">${i + 1}${L}</td>
        <td colspan="4" style="border-left:4px solid ${c}"><b style="color:${c}">Si ${esc(r.condicion) || '—'}</b>${insumos}</td></tr>`);
      r.pasos.forEach((s, k) => filas.push(`<tr><td class="sop-num" style="font-size:8pt;color:${c}">${i + 1}${L}.${k + 1}</td>
        <td style="border-left:4px solid ${c};padding-left:10px">${esc(s.descripcion)}${img(s)}</td>
        <td>${esc(s.tiempo)}</td><td>${esc(s.responsable)}</td><td>${esc(s.control)}</td></tr>`));
    });
  });
  return filas;
}

function imprimir(empresa, proceso) {
  const d = proceso.datos;
  const fecha = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
  const v = (x) => esc(x) || '<span style="color:#b45309">— pendiente —</span>';
  let num = 0;
  const titulo = (t) => `<h3>${++num}. ${t}</h3>`;
  const tabla = (cabeceras, filas) => filas.length ? `
    <table class="sop-tab"><thead><tr>${cabeceras.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${filas.join('')}</tbody></table>` : '<p style="color:#777">No aplica.</p>';
  const funciones = Object.fromEntries(puestosDe(empresa).map((p) => [p.puesto, p.descripcion]));
  const n = d.nutricion;
  const por = n.estado === 'liquido' ? '100 ml' : '100 g';
  const val = (x, u) => (String(x ?? '').trim() === '' ? '—' : `${esc(x)} ${u}`);
  const condicionales = insumosCondicionales(d);
  const hayDecisiones = d.pasos.some((p) => p.tipo === 'decision');

  document.getElementById('print-area').innerHTML = `
    <div class="sop-head">
      <div class="logo">${empresa.logo ? `<img src="${empresa.logo}">` : `<b style="font-size:22pt;color:#2E3F86">${esc(empresa.nombre.charAt(0))}</b>`}</div>
      <div class="tit">
        <div class="emp">${esc(empresa.nombre)}</div>
        <div class="doc">Procedimiento Estándar de Operación</div>
        <div class="nom">${esc(d.nombre)}</div>
      </div>
      <div class="meta">
        <b>Código:</b> ${codigoSOP(proceso.id)}<br>
        <b>Versión:</b> ${proceso.version || 1}<br>
        <b>Fecha:</b> ${fecha}<br>
        <b>Tipo:</b> ${esc(d.tipo)}
      </div>
    </div>

    <div class="sop-sec">${titulo('Objetivo')}
      <div style="display:flex;gap:14px;align-items:flex-start">
        <div style="flex:1">
          <p>${v(d.objetivo)}</p>
          <p style="margin-top:6px"><b>Rendimiento:</b> ${v(d.rendimiento)}</p>
          <p><b>Tiempo total:</b> ${v(d.tiempo_total)}</p>
        </div>
        ${d.imagen ? `<img src="${d.imagen}" class="sop-img-prod">` : ''}
      </div>
    </div>

    <div class="sop-sec">${titulo('Personal involucrado')}
      ${tabla(['Puesto', 'Funciones'], d.puestos_involucrados.map((p) => `<tr><td><b>${esc(p)}</b></td><td>${esc(funciones[p] || '')}</td></tr>`))}</div>

    <div class="sop-sec">${titulo('Insumos / ingredientes')}
      ${tabla(['Insumo', 'Cantidad', 'Unidad', 'Especificación'], d.insumos.map((x) => `<tr><td>${v(x.nombre)}</td><td>${v(x.cantidad)}</td><td>${v(x.unidad)}</td><td>${esc(x.especificacion)}</td></tr>`))}
      ${condicionales.length ? `
      <div style="font-weight:700;font-size:9.5pt;margin:10px 0 4px">Insumos que dependen de una condición</div>
      ${tabla(['Condición', 'Insumo', 'Cantidad', 'Unidad', 'Especificación'], condicionales.map((c) => `
        <tr><td style="border-left:4px solid ${c.color}"><b>${c.paso}${c.rama}</b> · Si ${esc(c.condicion)}</td>
        <td>${v(c.insumo.nombre)}</td><td>${v(c.insumo.cantidad)}</td><td>${v(c.insumo.unidad)}</td><td>${esc(c.insumo.especificacion)}</td></tr>`))}` : ''}
    </div>

    <div class="sop-sec">${titulo('Equipo y utensilios')}
      ${tabla(['Equipo', 'Especificación'], d.equipo.map((x) => `<tr><td>${v(x.nombre)}</td><td>${esc(x.especificacion)}</td></tr>`))}</div>

    <div class="sop-sec">${titulo('Condiciones de operación')}
      ${tabla(['Parámetro', 'Valor'], d.condiciones.map((x) => `<tr><td>${v(x.parametro)}</td><td>${v(x.valor)}</td></tr>`))}</div>

    <div class="sop-sec" style="page-break-inside:auto">${titulo('Procedimiento')}
      ${tabla(['#', 'Actividad', 'Tiempo', 'Responsable', 'Control de calidad'], filasPasos(d))}</div>

    ${hayDecisiones ? `
    <div class="sop-sec" style="break-before:page;page-break-before:always">${titulo('Diagrama de flujo')}
      <div style="padding:6px 0">${diagramaHTML(d)}</div></div>` : ''}

    <div class="sop-sec">${titulo('Puntos críticos de calidad e inocuidad')}
      ${d.puntos_criticos.length ? `<ul style="padding-left:18px;list-style:disc">${d.puntos_criticos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p style="color:#777">Ninguno registrado.</p>'}</div>

    ${n.es_alimento ? `
    <div class="sop-sec">${titulo('Etiquetado frontal estimado (NOM-051)')}
      <div style="display:flex;gap:18px;align-items:flex-start">
        <div style="flex:1">${htmlSellos(n)}</div>
        <table class="sop-tab" style="width:240px">
          <thead><tr><th colspan="2">Valores por ${por}</th></tr></thead>
          <tbody>
            <tr><td>Energía</td><td>${val(n.energia_kcal, 'kcal')}</td></tr>
            <tr><td>Azúcares libres</td><td>${val(n.azucares_libres_g, 'g')}</td></tr>
            <tr><td>Grasas saturadas</td><td>${val(n.grasas_saturadas_g, 'g')}</td></tr>
            <tr><td>Grasas trans</td><td>${val(n.grasas_trans_g, 'g')}</td></tr>
            <tr><td>Sodio</td><td>${val(n.sodio_mg, 'mg')}</td></tr>
          </tbody>
        </table>
      </div>
      <p class="sop-nota">Estimación calculada a partir de la receta con los criterios de la NOM-051-SCFI/SSA1-2010. No sustituye el análisis de laboratorio requerido para el etiquetado comercial.</p>
    </div>` : ''}

    ${d.datos_faltantes.length ? `<div class="sop-sec sop-pend"><b>Pendientes por completar:</b>
      <ul style="padding-left:18px;list-style:disc">${d.datos_faltantes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}

    <div class="sop-firmas"><div>Elaboró</div><div>Revisó</div><div>Aprobó</div></div>
    <div class="sop-pie">${esc(empresa.nombre)} · ${codigoSOP(proceso.id)} v${proceso.version || 1} · Documento generado con ProPyME — Super Intelligence. Revise y valide antes de su uso operativo.</div>`;

  const tituloAnterior = document.title;
  document.title = `${codigoSOP(proceso.id)} ${d.nombre}`; // nombre sugerido del archivo PDF
  setTimeout(() => { window.print(); document.title = tituloAnterior; }, 200);
}

// ================================================================== arranque
// ================================================================== módulo 2: reglamento y estándares
const TIPOS_DOC = {
  reglamento: { nombre: 'Reglamento interior de trabajo', desc: 'Horarios, pagos, permisos, seguridad y medidas disciplinarias, con el contenido que pide el artículo 423 de la LFT.', icono: '⚖️' },
  conducta: { nombre: 'Código de conducta', desc: 'Valores, trato a clientes y compañeros, y conductas que no se toleran.', icono: '🤝' },
  uniforme: { nombre: 'Política de uniforme e imagen', desc: 'Qué usar, cómo cuidarlo y reglas de higiene personal.', icono: '👕' },
  horarios: { nombre: 'Política de horarios y asistencia', desc: 'Turnos, tolerancia, descansos, retardos y faltas.', icono: '🕐' },
  induccion: { nombre: 'Manual de inducción', desc: 'Lo que toda persona nueva debe saber en su primera semana.', icono: '🧭' },
};

const PREGUNTAS = [
  { id: 'horario', tipos: ['reglamento', 'horarios', 'induccion'], tipo: 'texto', pregunta: '¿Cuál es el horario de trabajo?', ayuda: 'Días y horas de entrada y salida. Si hay turnos, descríbelos.', ejemplo: 'Lunes a sábado de 8:00 a 16:00' },
  { id: 'comida', tipos: ['reglamento', 'horarios'], tipo: 'opciones', pregunta: '¿Cuánto tiempo tienen para comer o descansar?', ayuda: 'Durante la jornada.', opciones: ['30 minutos', '45 minutos', '1 hora'] },
  { id: 'descanso', tipos: ['reglamento', 'horarios'], tipo: 'opciones', pregunta: '¿Qué día descansan?', ayuda: 'La ley pide al menos un día de descanso por cada seis de trabajo.', opciones: ['Domingo', 'Lunes', 'Rotativo entre semana'] },
  { id: 'tolerancia', tipos: ['reglamento', 'horarios'], tipo: 'opciones', pregunta: '¿Cuántos minutos de tolerancia hay para llegar?', ayuda: 'Después de ese tiempo cuenta como retardo.', opciones: ['Sin tolerancia', '5 minutos', '10 minutos', '15 minutos'] },
  { id: 'pago', tipos: ['reglamento'], tipo: 'opciones', pregunta: '¿Cada cuándo y cómo pagas?', ayuda: 'Día y forma de pago del salario.', opciones: ['Semanal en efectivo', 'Semanal por transferencia', 'Quincenal por transferencia'] },
  { id: 'uniforme', tipos: ['reglamento', 'uniforme', 'induccion'], tipo: 'texto', pregunta: '¿Qué uniforme o equipo deben usar?', ayuda: 'Ropa, calzado, cofia, guantes, mandil…', ejemplo: 'Playera de la empresa, mandil impermeable, botas antiderrapantes y cofia' },
  { id: 'higiene', tipos: ['reglamento', 'uniforme', 'induccion', 'conducta'], tipo: 'texto', pregunta: '¿Qué reglas de higiene o seguridad son clave en tu negocio?', ayuda: 'Lo que nunca debe fallar.', ejemplo: 'Lavarse las manos al entrar y cada hora, mantener el producto en hielo, no usar joyería' },
  { id: 'prohibido', tipos: ['reglamento', 'conducta'], tipo: 'multi', pregunta: '¿Qué conductas no se toleran?', ayuda: 'Elige todas las que apliquen.', opciones: ['Usar el celular en el área de trabajo', 'Llegar tarde de forma repetida', 'Faltar sin avisar', 'Presentarse bajo efectos de alcohol o drogas', 'Malos tratos a clientes o compañeros', 'Comer en el área de preparación', 'Tomar producto sin autorización'] },
  { id: 'valores', tipos: ['conducta', 'induccion'], tipo: 'multi', pregunta: '¿Qué valores quieres que distingan a tu equipo?', ayuda: 'Elige los más importantes.', opciones: ['Puntualidad', 'Limpieza', 'Respeto', 'Honestidad', 'Trabajo en equipo', 'Atención al cliente', 'Frescura y calidad'] },
  { id: 'primer_dia', tipos: ['induccion'], tipo: 'texto', pregunta: '¿Qué debe aprender alguien nuevo en su primera semana?', ayuda: 'Procesos, productos, sistemas, personas clave.', ejemplo: 'Conocer el producto, limpieza del área, cobrar en caja y atender pedidos de restaurantes' },
  { id: 'extra', tipos: ['reglamento', 'conducta', 'uniforme', 'horarios', 'induccion'], tipo: 'texto', pregunta: '¿Algo más que deba incluir?', ayuda: 'Opcional. Cualquier regla propia de tu negocio.', ejemplo: 'Los pedidos a restaurantes se entregan antes de las 11:00' },
];

const preguntasDe = (tipo) => PREGUNTAS.filter((p) => p.tipos.includes(tipo));
const codigoDoc = (id) => (id ? `DOC-${String(id).padStart(3, '0')}` : 'DOC-NUEVO');

function heroEmpresa(empresa, activa, accion) {
  const puestos = puestosDe(empresa);
  const pestana = (id, texto, hash) => `<a href="${hash}" onclick="ir('${hash}'); return false;" class="px-4 py-2 rounded-xl text-sm font-semibold ${activa === id ? 'bg-white text-marca-900 shadow' : 'text-white/80 hover:text-white hover:bg-white/10'}">${texto}</a>`;
  return `
  <section class="heroe">
    <div class="max-w-6xl mx-auto px-6 pt-10 pb-24 relative">
      <div class="flex items-center justify-between gap-4 flex-wrap">
        <div class="flex items-center gap-5">
          <div class="rounded-2xl bg-white p-1.5 shadow-lg">${logoHTML(empresa, 'w-16 h-16', 'text-2xl')}</div>
          <div>
            <h1 class="font-display text-3xl md:text-4xl font-bold text-white">${esc(empresa.nombre)}</h1>
            <p class="text-marca-100 mt-1">${esc([empresa.giro, empresa.ubicacion].filter(Boolean).join(', ') || 'Completa los datos de tu empresa')}</p>
          </div>
          <button onclick="abrirModalEmpresa(estado.empresa)" class="text-sm text-white/80 hover:text-white font-semibold border border-white/25 hover:border-white/60 rounded-xl px-3 py-1.5">Editar</button>
        </div>
        ${accion}
      </div>
      ${puestos.length ? `
      <div class="mt-5 flex items-center gap-2 flex-wrap">
        <span class="text-sm text-marca-200 mr-1">Equipo</span>
        ${puestos.map((p) => `<span title="${esc(p.descripcion)}" class="text-sm text-white bg-white/10 border border-white/15 rounded-full px-3 py-1">${esc(p.puesto)}</span>`).join('')}
      </div>` : ''}
      <nav class="flex gap-1 mt-6 bg-white/10 border border-white/15 rounded-2xl p-1 w-fit" aria-label="Módulos">
        ${pestana('proc', 'Procedimientos', `#/e/${empresa.id}`)}
        ${pestana('docs', 'Reglamento y estándares', `#/e/${empresa.id}/docs`)}
      </nav>
    </div>
  </section>`;
}

async function vistaDocumentos(eid) {
  estado.cambios = false;
  const [empresa, docs] = await Promise.all([api(`/api/empresas/${eid}`), api(`/api/empresas/${eid}/documentos`)]);
  estado.empresa = empresa;
  const lista = docs.length
    ? docs.map((d, k) => {
        const t = TIPOS_DOC[d.tipo] || {};
        const articulos = (d.contenido.capitulos || []).reduce((s, c) => s + (c.articulos || []).length, 0);
        return `
        <div class="escalon" style="--i:${k}">
          <div class="group tarjeta tarjeta-viva rounded-2xl p-4 flex items-center gap-4">
            <div class="cursor-pointer flex-1 flex items-center gap-4 min-w-0" onclick="ir('#/e/${eid}/docs/${d.id}')" tabindex="0" onkeydown="if(event.key==='Enter') ir('#/e/${eid}/docs/${d.id}')">
              <div class="w-16 h-16 rounded-xl bg-marca-50 flex items-center justify-center text-3xl shrink-0 transition-transform duration-300 group-hover:scale-105">${t.icono || '📄'}</div>
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-xs font-semibold text-marca-400">${codigoDoc(d.id)} v${d.version}</span>
                  <span class="text-xs bg-cempa-100 text-cempa-800 px-2 py-0.5 rounded-full font-semibold">Borrador para revisión legal</span>
                </div>
                <div class="font-display font-bold text-lg mt-1 text-marca-900 truncate">${esc(d.titulo)}</div>
                <div class="text-sm text-slate-500">${esc(t.nombre || d.tipo)}, ${articulos} artículos. Actualizado ${esc(d.actualizado)}</div>
              </div>
            </div>
            <div class="flex gap-2 shrink-0">
              <button onclick="descargarPDFDocumento(${d.id})" class="px-3.5 py-2 rounded-xl border border-marca-200 text-marca-700 hover:bg-marca-50 hover:border-marca-400 text-sm font-semibold">PDF</button>
              <button onclick="eliminarDocumento(${d.id}, ${eid})" class="px-3 py-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 text-sm">Eliminar</button>
            </div>
          </div>
        </div>`;
      }).join('')
    : `<div class="escalon text-center py-16 tarjeta rounded-2xl">
         <div class="text-4xl mb-3">⚖️</div>
         <p class="font-display font-bold text-lg text-marca-900">Aún no hay documentos</p>
         <p class="text-slate-500 text-sm mt-1 mb-5 max-w-md mx-auto">Responde unas preguntas y obtén el borrador de tu reglamento interior, código de conducta o manual de inducción.</p>
         <button onclick="ir('#/e/${eid}/docs/nuevo')" class="px-5 py-2.5 rounded-xl btn-primario font-semibold">Crear documento</button>
       </div>`;

  app.innerHTML = encabezado(`<a href="#/" class="text-sm font-semibold text-slate-500 hover:text-marca-700">← Tus empresas</a>`)
    + heroEmpresa(empresa, 'docs', `<button onclick="ir('#/e/${eid}/docs/nuevo')" class="px-5 py-3 rounded-xl bg-cempa-500 hover:bg-cempa-400 text-marca-900 font-bold shadow-lg shadow-black/20 hover:-translate-y-0.5">+ Nuevo documento</button>`)
    + `<main class="max-w-6xl mx-auto px-6 -mt-14 pb-16 relative"><div class="space-y-3">${lista}</div></main>`;
}

async function eliminarDocumento(did, eid) {
  const ok = await confirmar({ titulo: '¿Eliminar este documento?', mensaje: 'Esta acción no se puede deshacer.', textoOk: 'Eliminar', peligro: true });
  if (!ok) return;
  await api(`/api/documentos/${did}`, { method: 'DELETE' });
  toast('Documento eliminado');
  vistaDocumentos(eid);
}

// ---------- asistente de preguntas
async function vistaAsistente(eid) {
  estado.empresa = await api(`/api/empresas/${eid}`);
  estado.asistente = { tipo: null, paso: 0, respuestas: {}, direccion: 'adelante' };
  estado.documento = null;
  estado.cambios = false;
  pintarAsistente();
}

function pintarAsistente() {
  const a = estado.asistente;
  const empresa = estado.empresa;
  const preguntas = a.tipo ? preguntasDe(a.tipo) : [];
  const total = preguntas.length + 1;
  const avance = Math.round((a.paso / total) * 100);
  let cuerpo;

  if (a.paso === 0) {
    cuerpo = `
      <h2 class="font-display text-3xl font-bold text-marca-900">¿Qué documento necesitas?</h2>
      <p class="text-slate-500 mt-2 mb-6">Te haremos solo las preguntas que aplican a ese documento.</p>
      <div class="grid md:grid-cols-2 gap-3">
        ${Object.entries(TIPOS_DOC).map(([id, t]) => `
        <button onclick="elegirTipoDoc('${id}')" class="text-left p-5 rounded-2xl border-2 transition ${a.tipo === id ? 'border-marca-500 bg-marca-50' : 'border-marca-100 bg-white hover:border-marca-300 hover:-translate-y-0.5'}">
          <div class="text-2xl mb-2">${t.icono}</div>
          <div class="font-display font-bold text-lg text-marca-900">${t.nombre}</div>
          <div class="text-sm text-slate-500 mt-1">${t.desc}</div>
        </button>`).join('')}
      </div>`;
  } else {
    const q = preguntas[a.paso - 1];
    const valor = a.respuestas[q.id] ?? (q.tipo === 'multi' ? [] : '');
    let entrada;
    if (q.tipo === 'texto') {
      entrada = `<textarea id="respuesta" rows="3" class="inp !text-lg !py-3" placeholder="Ej. ${esc(q.ejemplo || '')}"
        oninput="estado.asistente.respuestas['${q.id}'] = this.value"
        onkeydown="if(event.key==='Enter' && !event.shiftKey){ event.preventDefault(); siguientePregunta(); }">${esc(valor)}</textarea>
        <p class="text-xs text-slate-400 mt-2">Enter para continuar, Shift + Enter para un salto de línea.</p>`;
    } else if (q.tipo === 'opciones') {
      const otro = valor && !q.opciones.includes(valor);
      entrada = `<div class="flex flex-wrap gap-2">
        ${q.opciones.map((o) => `<button onclick="responderOpcion('${q.id}', ${JSON.stringify(o).replace(/"/g, '&quot;')})" class="px-4 py-2.5 rounded-xl border-2 font-semibold ${valor === o ? 'border-marca-500 bg-marca-600 text-white' : 'border-marca-100 bg-white text-marca-800 hover:border-marca-300'}">${esc(o)}</button>`).join('')}
        </div>
        <input id="respuesta" class="inp mt-3" placeholder="Otra respuesta…" value="${otro ? esc(valor) : ''}"
          oninput="estado.asistente.respuestas['${q.id}'] = this.value" onkeydown="if(event.key==='Enter'){ siguientePregunta(); }">`;
    } else {
      entrada = `<div class="flex flex-wrap gap-2">
        ${q.opciones.map((o) => {
          const activo = valor.includes(o);
          return `<button onclick="alternarOpcion('${q.id}', ${JSON.stringify(o).replace(/"/g, '&quot;')})" class="px-4 py-2.5 rounded-xl border-2 font-semibold flex items-center gap-2 ${activo ? 'border-marca-500 bg-marca-600 text-white' : 'border-marca-100 bg-white text-marca-800 hover:border-marca-300'}">
            <span class="w-4 h-4 rounded border-2 ${activo ? 'bg-white border-white text-marca-700' : 'border-marca-200'} text-[10px] leading-3 flex items-center justify-center">${activo ? '✓' : ''}</span>${esc(o)}</button>`;
        }).join('')}
      </div>`;
    }
    const ultimo = a.paso === preguntas.length;
    cuerpo = `
      <div class="text-sm font-semibold text-marca-400">${TIPOS_DOC[a.tipo].nombre} · pregunta ${a.paso} de ${preguntas.length}</div>
      <h2 class="font-display text-3xl font-bold text-marca-900 mt-2">${q.pregunta}</h2>
      <p class="text-slate-500 mt-2 mb-6">${q.ayuda}</p>
      ${entrada}
      <div class="flex items-center justify-between mt-8">
        <button onclick="anteriorPregunta()" class="px-4 py-2.5 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold">← Atrás</button>
        <div class="flex gap-2">
          ${!ultimo ? `<button onclick="siguientePregunta(true)" class="px-4 py-2.5 rounded-xl text-slate-500 hover:bg-slate-100 font-semibold">Saltar</button>` : ''}
          ${ultimo
            ? `<button onclick="generarDocumento()" class="px-5 py-3 rounded-xl btn-si font-bold flex items-center gap-2"><span class="chispa">✦</span> Generar borrador con Super Intelligence</button>`
            : `<button onclick="siguientePregunta()" class="px-6 py-2.5 rounded-xl btn-primario font-semibold">Siguiente</button>`}
        </div>
      </div>`;
  }

  app.innerHTML = encabezado(`<button onclick="ir('#/e/${empresa.id}/docs')" class="text-sm font-semibold text-slate-500 hover:text-marca-700">← ${esc(empresa.nombre)}</button>`) + `
  <main class="max-w-3xl mx-auto px-6 py-10">
    <div class="flex items-center gap-3 mb-6">
      <div class="flex-1 h-2 rounded-full bg-marca-100 overflow-hidden"><div class="h-full rounded-full transition-all duration-500" style="width:${avance}%;background:linear-gradient(90deg,#2E3F86,#F2A516)"></div></div>
      <span class="text-xs font-semibold text-marca-400 w-10 text-right">${avance}%</span>
    </div>
    <section class="tarjeta rounded-3xl p-8 ${a.direccion === 'atras' ? 'pregunta-atras' : 'pregunta-in'}">${cuerpo}</section>
    <p class="text-xs text-slate-400 mt-5 text-center">El resultado será un borrador para revisión con abogado o contador, no un documento legal final.</p>
  </main>`;
  setTimeout(() => document.getElementById('respuesta')?.focus(), 80);
}

function elegirTipoDoc(tipo) {
  Object.assign(estado.asistente, { tipo, paso: 1, direccion: 'adelante' });
  pintarAsistente();
}

function siguientePregunta(saltar = false) {
  const a = estado.asistente;
  const q = preguntasDe(a.tipo)[a.paso - 1];
  if (saltar && q) delete a.respuestas[q.id];
  if (a.paso < preguntasDe(a.tipo).length) { a.paso += 1; a.direccion = 'adelante'; pintarAsistente(); }
  else generarDocumento();
}

function anteriorPregunta() {
  const a = estado.asistente;
  a.paso = Math.max(0, a.paso - 1);
  a.direccion = 'atras';
  pintarAsistente();
}

function responderOpcion(id, valor) {
  estado.asistente.respuestas[id] = valor;
  pintarAsistente();
  setTimeout(siguientePregunta, 260); // avanza solo tras elegir
}

function alternarOpcion(id, valor) {
  const lista = estado.asistente.respuestas[id] || [];
  estado.asistente.respuestas[id] = lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
  const y = window.scrollY;
  estado.asistente.direccion = 'quieto';
  pintarAsistente();
  window.scrollTo(0, y);
}

async function generarDocumento() {
  const a = estado.asistente;
  const preguntas = Object.fromEntries(preguntasDe(a.tipo).map((q) => [q.id, q.pregunta]));
  const terminar = mostrarCargando(
    ['Revisando tus respuestas', 'Adaptando al giro de tu negocio', 'Redactando capítulos y artículos', 'Revisando límites de la Ley Federal del Trabajo', 'Marcando puntos para tu abogado o contador'],
    'Redactando tu borrador', 'Super Intelligence está preparando el documento',
  );
  const inicio = Date.now();
  try {
    const r = await api(`/api/empresas/${estado.empresa.id}/documentos/generar`, { method: 'POST', body: { tipo: a.tipo, respuestas: a.respuestas, preguntas } });
    await esperar(Math.max(0, 2600 - (Date.now() - inicio)));
    await terminar(true);
    estado.documento = { id: null, tipo: a.tipo, respuestas: a.respuestas, contenido: r.contenido, version: 0 };
    estado.cambios = true;
    pintarDocumento();
    window.scrollTo(0, 0);
    revelarSecciones();
    if (r.demo) toast('Modo demo: falta OPENAI_API_KEY en .env, se arma un borrador con tus respuestas', 'aviso');
    else toast('Borrador listo. Revísalo y ajústalo');
  } catch (err) {
    await terminar(false);
    toast(err.message, 'error');
  }
}

// ---------- editor del borrador
async function vistaDocumento(eid, did) {
  estado.empresa = await api(`/api/empresas/${eid}`);
  const d = await api(`/api/documentos/${did}`);
  estado.documento = { id: d.id, tipo: d.tipo, respuestas: d.respuestas, contenido: d.contenido, version: d.version };
  estado.cambios = false;
  pintarDocumento();
}

function pintarDocumento() {
  const { empresa, documento: doc } = estado;
  const c = doc.contenido;
  c.capitulos = c.capitulos || [];
  c.puntos_revisar = c.puntos_revisar || [];
  const romano = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'][n] || String(n + 1);
  let numArticulo = 0;
  const filas = (t) => Math.max(2, Math.ceil(String(t || '').length / 85));

  const capitulos = c.capitulos.map((cap, i) => `
    <section class="tarjeta rounded-2xl p-6">
      <div class="flex items-center gap-3 mb-4">
        <span class="text-sm font-bold text-cempa-700 shrink-0">Capítulo ${romano(i)}</span>
        <input data-doc="capitulos.${i}.titulo" class="inp !text-lg font-display font-bold !text-marca-900" value="${esc(cap.titulo)}">
        ${btnIcono('✕', `quitarCapitulo(${i})`, 'Eliminar capítulo', true)}
      </div>
      <div class="space-y-3">
        ${(cap.articulos || []).map((art, j) => {
          numArticulo += 1;
          return `
          <div class="flex gap-3 group">
            <div class="text-sm font-bold text-marca-500 w-24 shrink-0 pt-2.5">Artículo ${numArticulo}</div>
            <div class="flex-1 space-y-1.5 min-w-0">
              <input data-doc="capitulos.${i}.articulos.${j}.titulo" class="inp font-semibold" value="${esc(art.titulo)}" placeholder="Título del artículo">
              <textarea data-doc="capitulos.${i}.articulos.${j}.texto" rows="${filas(art.texto)}" class="inp ${/\[definir/i.test(art.texto) ? 'inp-vacio' : ''}">${esc(art.texto)}</textarea>
            </div>
            ${btnIcono('✕', `quitarArticulo(${i}, ${j})`, 'Eliminar artículo', true)}
          </div>`;
        }).join('')}
      </div>
      <button onclick="agregarArticulo(${i})" class="mt-3 text-sm font-semibold text-marca-600 hover:underline">+ Agregar artículo</button>
    </section>`).join('');

  const pendientes = c.capitulos.reduce((s, cap) => s + (cap.articulos || []).filter((a) => /\[definir/i.test(a.texto)).length, 0);

  app.innerHTML = encabezado(`<button onclick="ir('#/e/${empresa.id}/docs')" class="text-sm font-semibold text-slate-500 hover:text-marca-700">← ${esc(empresa.nombre)}</button>`) + `
  <main class="max-w-4xl mx-auto px-6 py-8 pb-32 space-y-5">
    <div class="flex items-center gap-3">
      ${logoHTML(empresa, 'w-12 h-12', 'text-xl')}
      <div>
        <div class="text-xs font-semibold text-marca-400">${codigoDoc(doc.id)}${doc.version ? ' v' + doc.version : ''} · ${esc(TIPOS_DOC[doc.tipo]?.nombre || '')}</div>
        <h1 id="titulo-doc" class="font-display text-3xl font-bold text-marca-900">${esc(c.titulo)}</h1>
      </div>
    </div>

    <section class="rounded-2xl border-2 border-cempa-300 bg-cempa-50 p-5 flex gap-4">
      <div class="w-10 h-10 rounded-xl bg-cempa-400 text-cempa-950 font-bold flex items-center justify-center shrink-0">!</div>
      <div>
        <div class="font-display font-bold text-lg text-cempa-900">Borrador para revisión con abogado o contador</div>
        <p class="text-sm text-cempa-900/80">Este documento no es un documento legal final. ${doc.tipo === 'reglamento' ? 'El reglamento interior debe formularse por una comisión mixta de representantes de los trabajadores y del patrón, y depositarse ante el Centro Federal de Conciliación y Registro Laboral para tener efectos.' : 'Valídalo antes de entregarlo a tu equipo.'}</p>
        ${pendientes ? `<p class="text-sm font-semibold text-cempa-800 mt-2">${pendientes} artículo${pendientes === 1 ? '' : 's'} con datos por definir (en amarillo).</p>` : ''}
      </div>
    </section>

    <section class="tarjeta rounded-2xl p-6">
      <label class="text-xs font-semibold text-slate-500">Título del documento</label>
      <input data-doc="titulo" class="inp !text-lg font-display font-bold mb-3" value="${esc(c.titulo)}">
      <label class="text-xs font-semibold text-slate-500">Introducción</label>
      <textarea data-doc="introduccion" rows="${filas(c.introduccion)}" class="inp">${esc(c.introduccion)}</textarea>
    </section>

    ${capitulos}
    <button onclick="agregarCapitulo()" class="w-full py-3 rounded-2xl border-2 border-dashed border-marca-200 text-marca-600 font-semibold hover:border-marca-400 hover:bg-white">+ Agregar capítulo</button>

    <section class="tarjeta rounded-2xl p-6">
      <h2 class="font-display font-bold text-xl text-marca-900">Puntos a revisar con tu abogado o contador</h2>
      <p class="text-sm text-slate-500 mb-4">Se incluyen al final del PDF.</p>
      <div class="space-y-2">
        ${c.puntos_revisar.map((p, i) => `
        <div class="flex gap-2 items-center"><span class="text-cempa-600 font-bold">◆</span>
          <input data-doc="puntos_revisar.${i}" class="inp" value="${esc(p)}">${btnIcono('✕', `quitarPunto(${i})`, 'Eliminar', true)}</div>`).join('')}
      </div>
      <button onclick="agregarPunto()" class="mt-3 text-sm font-semibold text-marca-600 hover:underline">+ Agregar punto</button>
    </section>
  </main>
  <div class="fixed bottom-0 inset-x-0 barra-sup border-t border-marca-100 z-30">
    <div class="max-w-4xl mx-auto px-6 py-3 flex items-center justify-between gap-3">
      <span class="text-sm text-slate-500 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-cempa-500"></span>${doc.id ? `Editando ${codigoDoc(doc.id)}, versión ${doc.version}` : 'Borrador sin guardar'}</span>
      <div class="flex gap-3">
        <button onclick="imprimirDocumento(estado.empresa, estado.documento)" class="px-5 py-2.5 rounded-xl border border-marca-200 text-marca-700 hover:bg-marca-50 hover:border-marca-400 font-semibold">Descargar PDF</button>
        <button onclick="guardarDocumento()" class="px-6 py-2.5 rounded-xl btn-primario font-semibold">Guardar borrador</button>
      </div>
    </div>
  </div>`;

  app.querySelectorAll('[data-doc]').forEach((el) => el.addEventListener('input', () => {
    asignarRuta(estado.documento.contenido, el.dataset.doc, el.value);
    estado.cambios = true;
    if (el.tagName === 'TEXTAREA') el.classList.toggle('inp-vacio', /\[definir/i.test(el.value));
    if (el.dataset.doc === 'titulo') document.getElementById('titulo-doc').textContent = el.value;
  }));
}

function repintarDocumento() { const y = window.scrollY; estado.cambios = true; pintarDocumento(); window.scrollTo(0, y); }
function agregarArticulo(i) { estado.documento.contenido.capitulos[i].articulos.push({ titulo: '', texto: '' }); repintarDocumento(); }
function quitarArticulo(i, j) { estado.documento.contenido.capitulos[i].articulos.splice(j, 1); repintarDocumento(); }
function agregarCapitulo() { estado.documento.contenido.capitulos.push({ titulo: 'Nuevo capítulo', articulos: [{ titulo: '', texto: '' }] }); repintarDocumento(); }
async function quitarCapitulo(i) {
  const ok = await confirmar({ titulo: '¿Eliminar este capítulo?', mensaje: 'Se eliminarán también sus artículos.', textoOk: 'Eliminar', peligro: true });
  if (ok) { estado.documento.contenido.capitulos.splice(i, 1); repintarDocumento(); }
}
function agregarPunto() { estado.documento.contenido.puntos_revisar.push(''); repintarDocumento(); }
function quitarPunto(i) { estado.documento.contenido.puntos_revisar.splice(i, 1); repintarDocumento(); }

async function guardarDocumento() {
  const doc = estado.documento;
  const cuerpo = { tipo: doc.tipo, titulo: (doc.contenido.titulo || '').trim() || TIPOS_DOC[doc.tipo].nombre, respuestas: doc.respuestas || {}, contenido: doc.contenido };
  try {
    let id = doc.id;
    if (doc.id) await api(`/api/documentos/${doc.id}`, { method: 'PUT', body: cuerpo });
    else id = (await api(`/api/empresas/${estado.empresa.id}/documentos`, { method: 'POST', body: cuerpo })).id;
    estado.cambios = false;
    await estampar(codigoDoc(id), doc.id ? doc.version + 1 : 1, 'BORRADOR');
    location.hash = `#/e/${estado.empresa.id}/docs`;
    toast(`${cuerpo.titulo} guardado como borrador`);
  } catch (err) { toast(err.message, 'error'); }
}

async function descargarPDFDocumento(did) {
  const d = await api(`/api/documentos/${did}`);
  imprimirDocumento(estado.empresa, d);
}

function imprimirDocumento(empresa, doc) {
  const c = doc.contenido;
  const fecha = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });
  const romano = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'][n] || String(n + 1);
  const marcar = (t) => esc(t).replace(/\[definir[^\]]*\]/gi, (m) => `<span style="background:#FDEFC8;color:#7E5005;font-weight:700">${m}</span>`);
  let n = 0;
  document.getElementById('print-area').innerHTML = `
    <div class="marca-agua">BORRADOR</div>
    <div class="sop-head">
      <div class="logo">${empresa.logo ? `<img src="${empresa.logo}">` : `<b style="font-size:22pt;color:#2E3F86">${esc(empresa.nombre.charAt(0))}</b>`}</div>
      <div class="tit">
        <div class="emp">${esc(empresa.nombre)}</div>
        <div class="doc">${esc(TIPOS_DOC[doc.tipo]?.nombre || '')} · Borrador</div>
        <div class="nom">${esc(c.titulo)}</div>
      </div>
      <div class="meta"><b>Código:</b> ${codigoDoc(doc.id)}<br><b>Versión:</b> ${doc.version || 1}<br><b>Fecha:</b> ${fecha}<br><b>Estado:</b> borrador</div>
    </div>
    <div class="aviso-borrador">BORRADOR PARA REVISIÓN CON ABOGADO O CONTADOR. No es un documento legal final${doc.tipo === 'reglamento' ? ' ni ha sido depositado ante el Centro Federal de Conciliación y Registro Laboral' : ''}.</div>
    ${c.introduccion ? `<p style="margin-top:12px">${marcar(c.introduccion)}</p>` : ''}
    ${(c.capitulos || []).map((cap, i) => `
      <div class="sop-sec" style="page-break-inside:auto"><h3>Capítulo ${romano(i)}. ${esc(cap.titulo)}</h3>
        ${(cap.articulos || []).map((a) => `<p class="doc-art"><b>Artículo ${++n}.${a.titulo ? ' ' + esc(a.titulo) + '.' : ''}</b> ${marcar(a.texto)}</p>`).join('')}
      </div>`).join('')}
    ${(c.puntos_revisar || []).length ? `<div class="sop-sec sop-pend"><b>Puntos a revisar con abogado o contador:</b>
      <ul style="padding-left:18px;list-style:disc">${c.puntos_revisar.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
    <div class="sop-firmas"><div>Elaboró</div><div>Revisó (abogado o contador)</div><div>Aprobó</div></div>
    <div class="sop-pie">${esc(empresa.nombre)} · ${codigoDoc(doc.id)} v${doc.version || 1} · Borrador generado con ProPyME — Super Intelligence. No sustituye la asesoría legal.</div>`;
  const anterior = document.title;
  document.title = `${codigoDoc(doc.id)} ${c.titulo} (borrador)`;
  setTimeout(() => { window.print(); document.title = anterior; }, 200);
}


router();
