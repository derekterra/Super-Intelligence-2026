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
  pasos: () => ({ descripcion: '', tiempo: '', responsable: '', control: '', imagen: '' }),
  puntos_criticos: () => '',
};

const EJEMPLO_DESCRIPCION =
  'La malteada de vainilla se prepara con el local a unos 20 grados. Se usan dos bolas de nieve de vainilla de la marca premium, ' +
  'servidas con la cuchara número 3. Se ponen en la licuadora con leche entera fría y se licúa hasta que no queden grumos. ' +
  'Se sirve en vaso de 16 oz con popote y se entrega de inmediato.';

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

function toast(texto, tipo = 'ok') {
  const t = document.getElementById('toast');
  const color = tipo === 'error' ? 'bg-red-600' : tipo === 'aviso' ? 'bg-amber-500' : 'bg-marca-700';
  t.innerHTML = `<div class="${color} text-white px-5 py-3 rounded-xl shadow-lg text-sm font-medium fade">${esc(texto)}</div>`;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 3500);
}

// Diálogo de confirmación con la estética de la app (reemplaza confirm() del navegador)
function confirmar({ titulo, mensaje = '', textoOk = 'Confirmar', peligro = false }) {
  return new Promise((resolve) => {
    const cont = document.getElementById('dialogo');
    cont.innerHTML = `
    <div id="dlg-fondo" class="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-[60] flex items-center justify-center p-4 fade">
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 pop" role="dialog" aria-modal="true">
        <div class="flex gap-4">
          <div class="w-11 h-11 rounded-full ${peligro ? 'bg-red-100 text-red-600' : 'bg-amber-100 text-amber-600'} flex items-center justify-center text-xl shrink-0">${peligro ? '🗑' : '!'}</div>
          <div>
            <h3 class="font-extrabold text-lg leading-tight">${esc(titulo)}</h3>
            ${mensaje ? `<p class="text-sm text-slate-500 mt-1">${esc(mensaje)}</p>` : ''}
          </div>
        </div>
        <div class="flex justify-end gap-3 mt-6">
          <button id="dlg-no" class="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold">Cancelar</button>
          <button id="dlg-si" class="px-5 py-2 rounded-lg ${peligro ? 'bg-red-600 hover:bg-red-700' : 'bg-marca-600 hover:bg-marca-700'} text-white font-semibold">${esc(textoOk)}</button>
        </div>
      </div>
    </div>`;
    const cerrar = (valor) => { cont.innerHTML = ''; document.removeEventListener('keydown', teclas); resolve(valor); };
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
  d.pasos.forEach((p) => { p.imagen = p.imagen || ''; });
  return d;
}

function encabezado(extra = '') {
  return `
  <header class="bg-white border-b border-slate-200 sticky top-0 z-30">
    <div class="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
      <a href="#/" onclick="ir('#/'); return false;" class="flex items-center gap-2">
        <div class="w-9 h-9 rounded-lg bg-marca-600 text-white font-extrabold flex items-center justify-center">P</div>
        <div>
          <div class="font-extrabold text-lg leading-none">ProPyME</div>
          <div class="text-[11px] text-slate-500 leading-none mt-1">Profesionaliza tu negocio · Super Intelligence</div>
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
    return `<p style="font-size:13px;font-weight:700;color:#0b6a54">${msg}</p>${leyendas}`;
  }
  return `<div class="sellos">${r.sellos.map((s) => `<div class="octa"><div class="octa-in"><span>EXCESO<br>${s}</span></div></div>`).join('')}</div>${leyendas}`;
}

// ================================================================== router
async function router() {
  document.getElementById('pendientes').innerHTML = '';
  cerrarModal();
  const partes = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try {
    if (partes[0] === 'e' && partes[1]) {
      const eid = Number(partes[1]);
      if (partes[2] === 'nuevo') return await vistaEditor(eid, null);
      if (partes[2] === 'p' && partes[3]) return await vistaEditor(eid, Number(partes[3]));
      return await vistaEmpresa(eid);
    }
    return await vistaInicio();
  } catch (err) {
    app.innerHTML = encabezado() + `<div class="max-w-xl mx-auto mt-20 text-center"><p class="text-red-600 font-semibold">${esc(err.message)}</p><a href="#/" class="text-marca-600 underline mt-4 inline-block">Volver al inicio</a></div>`;
  }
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
async function vistaInicio() {
  estado.cambios = false;
  const empresas = await api('/api/empresas');
  estado.empresas = empresas;
  const tarjetas = empresas.map((e) => `
    <div class="group relative bg-white rounded-2xl border border-slate-200 p-6 hover:border-marca-500 hover:shadow-md transition cursor-pointer" onclick="ir('#/e/${e.id}')">
      <button title="Eliminar" onclick="event.stopPropagation(); eliminarEmpresa(${e.id})"
        class="absolute top-3 right-3 w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition">✕</button>
      <div class="flex flex-col items-center text-center gap-3">
        ${logoHTML(e, 'w-20 h-20', 'text-3xl')}
        <div>
          <div class="font-bold text-lg">${esc(e.nombre)}</div>
          <div class="text-sm text-slate-500">${esc(e.giro || 'Sin giro')}</div>
        </div>
        <div class="flex gap-2 flex-wrap justify-center">
          <span class="text-xs bg-marca-50 text-marca-700 px-3 py-1 rounded-full font-semibold">${e.total_procesos} procedimiento${e.total_procesos === 1 ? '' : 's'}</span>
          <span class="text-xs bg-slate-100 text-slate-600 px-3 py-1 rounded-full font-semibold">${puestosDe(e).length} puesto${puestosDe(e).length === 1 ? '' : 's'}</span>
        </div>
      </div>
    </div>`).join('');

  app.innerHTML = encabezado() + `
  <main class="max-w-6xl mx-auto px-6 py-10">
    <h1 class="text-3xl font-extrabold">Mis empresas</h1>
    <p class="text-slate-500 mt-1">Elige una empresa para estandarizar sus productos, recetas y procesos.</p>
    <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-8">
      <button onclick="abrirModalEmpresa()" class="rounded-2xl border-2 border-dashed border-slate-300 hover:border-marca-500 hover:bg-marca-50 transition p-6 flex flex-col items-center justify-center gap-2 min-h-[230px] text-slate-500 hover:text-marca-700">
        <span class="text-5xl font-light">+</span><span class="font-semibold">Nueva empresa</span>
      </button>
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
  <div class="fixed inset-0 bg-slate-900/50 z-40 flex items-center justify-center p-4 fade" onclick="if(event.target===this) cerrarModal()">
    <form id="form-empresa" class="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-7 pop">
      <h2 class="text-xl font-extrabold">${empresa ? 'Editar empresa' : 'Nueva empresa'}</h2>
      <p class="text-sm text-slate-500 mb-5">Esta información se usa para adaptar los procedimientos a tu negocio.</p>

      <div class="flex items-center gap-4 mb-4">
        <div id="logo-preview">${logoHTML(e, 'w-20 h-20', 'text-3xl')}</div>
        <label class="text-sm font-semibold text-marca-700 cursor-pointer hover:underline">
          Subir logo<input type="file" accept="image/*" class="hidden" id="logo-input">
        </label>
        <input type="hidden" name="logo" value="${esc(e.logo)}">
      </div>

      <label class="block text-sm font-semibold mb-1">Nombre de la empresa *</label>
      <input name="nombre" class="inp mb-4" required value="${esc(e.nombre)}" placeholder="Ej. Que Ricura Que Sabor">

      <div class="grid grid-cols-2 gap-4 mb-4">
        <div>
          <label class="block text-sm font-semibold mb-1">Giro</label>
          <select name="giro" class="inp">
            <option value="">Selecciona…</option>
            ${GIROS.map((g) => `<option ${g === e.giro ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block text-sm font-semibold mb-1">Ubicación</label>
          <input name="ubicacion" class="inp" value="${esc(e.ubicacion)}" placeholder="Ciudad, Estado">
        </div>
      </div>

      <label class="block text-sm font-semibold mb-1">¿Qué hace tu negocio?</label>
      <textarea name="descripcion" rows="2" class="inp mb-5" placeholder="Ej. Pescadería que vende mariscos frescos a menudeo y a restaurantes">${esc(e.descripcion)}</textarea>

      <div class="border-t border-slate-100 pt-4">
        <label class="block text-sm font-semibold">Puestos de tu equipo</label>
        <p class="text-xs text-slate-500 mb-3">Define los puestos con los que opera tu negocio. Se asignan como responsables en cada procedimiento.</p>
        <div class="grid grid-cols-[1fr_1.4fr_2.5rem] gap-2 text-xs font-semibold text-slate-500 mb-1 px-1">
          <span>Puesto</span><span>Descripción (opcional)</span><span></span>
        </div>
        <div id="filas-puestos" class="space-y-2"></div>
      </div>

      <div class="flex justify-end gap-3 mt-7">
        <button type="button" onclick="cerrarModal()" class="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold">Cancelar</button>
        <button class="px-5 py-2 rounded-lg bg-marca-600 hover:bg-marca-700 text-white font-semibold">${empresa ? 'Guardar cambios' : 'Crear empresa'}</button>
      </div>
    </form>
  </div>`;
  pintarFilasPuestos();

  document.getElementById('logo-input').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    try {
      const dataUrl = await leerImagen(archivo, 256, 'image/png');
      document.querySelector('#form-empresa [name=logo]').value = dataUrl;
      document.getElementById('logo-preview').innerHTML = `<img src="${dataUrl}" class="w-20 h-20 object-contain rounded-xl bg-white border">`;
    } catch (_) { toast('No se pudo leer la imagen', 'error'); }
  });

  document.getElementById('form-empresa').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const datos = Object.fromEntries(new FormData(ev.target).entries());
    const puestos = estado.puestosModal
      .map((p) => ({ puesto: p.puesto.trim(), descripcion: p.descripcion.trim() }))
      .filter((p) => p.puesto);
    datos.puestos = JSON.stringify(puestos);
    try {
      if (empresa) {
        await api(`/api/empresas/${empresa.id}`, { method: 'PUT', body: datos });
        toast('Empresa actualizada');
        cerrarModal();
        vistaEmpresa(empresa.id);
      } else {
        const r = await api('/api/empresas', { method: 'POST', body: datos });
        toast('Empresa creada');
        cerrarModal();
        location.hash = `#/e/${r.id}`;
      }
    } catch (err) { toast(err.message, 'error'); }
  });
}

function pintarFilasPuestos(enfocar = -1) {
  const filas = estado.puestosModal;
  document.getElementById('filas-puestos').innerHTML = filas.map((p, i) => `
    <div class="grid grid-cols-[1fr_1.4fr_2.5rem] gap-2 items-center">
      <input class="inp" data-fila="${i}" placeholder="Ej. Cocinero" value="${esc(p.puesto)}" oninput="estado.puestosModal[${i}].puesto = this.value">
      <input class="inp" placeholder="Ej. Prepara cocteles y ceviches" value="${esc(p.descripcion)}" oninput="estado.puestosModal[${i}].descripcion = this.value">
      ${i === filas.length - 1
        ? `<button type="button" onclick="agregarFilaPuesto()" title="Agregar puesto" class="w-10 h-10 rounded-lg bg-marca-600 hover:bg-marca-700 text-white font-bold text-xl">+</button>`
        : `<button type="button" onclick="quitarFilaPuesto(${i})" title="Quitar puesto" class="w-10 h-10 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50">✕</button>`}
    </div>`).join('');
  if (enfocar >= 0) document.querySelector(`[data-fila="${enfocar}"]`)?.focus();
}

function agregarFilaPuesto() {
  estado.puestosModal.push({ puesto: '', descripcion: '' });
  pintarFilasPuestos(estado.puestosModal.length - 1);
}

function quitarFilaPuesto(i) {
  estado.puestosModal.splice(i, 1);
  pintarFilasPuestos();
}

function cerrarModal() { modal.innerHTML = ''; }

// ================================================================== vista: empresa
async function vistaEmpresa(eid) {
  estado.cambios = false;
  const [empresa, procesos] = await Promise.all([api(`/api/empresas/${eid}`), api(`/api/empresas/${eid}/procesos`)]);
  estado.empresa = empresa;
  const puestos = puestosDe(empresa);

  const lista = procesos.length
    ? procesos.map((p) => {
        const d = normalizar(p.datos);
        const pend = d.datos_faltantes.length;
        const s = calcularSellos(d.nutricion);
        const miniatura = d.imagen
          ? `<img src="${d.imagen}" class="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0">`
          : `<div class="w-20 h-20 rounded-xl bg-slate-100 text-slate-300 flex items-center justify-center text-3xl shrink-0">📋</div>`;
        return `
        <div class="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-4 hover:border-marca-500 transition">
          <div class="cursor-pointer flex-1 flex items-center gap-4" onclick="ir('#/e/${eid}/p/${p.id}')">
            ${miniatura}
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-mono text-slate-400">${codigoSOP(p.id)}</span>
                <span class="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full capitalize">${esc(d.tipo || 'proceso')}</span>
                ${pend ? `<span class="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-semibold">${pend} pendiente${pend === 1 ? '' : 's'}</span>` : `<span class="text-xs bg-marca-50 text-marca-700 px-2 py-0.5 rounded-full font-semibold">Completo</span>`}
                ${s.evaluado ? `<span class="text-xs bg-slate-900 text-white px-2 py-0.5 rounded-full font-semibold">${s.sellos.length} sello${s.sellos.length === 1 ? '' : 's'}</span>` : ''}
              </div>
              <div class="font-bold text-lg mt-1">${esc(p.nombre)}</div>
              <div class="text-sm text-slate-500">${d.insumos.length} insumos · ${d.pasos.length} pasos · ${d.puestos_involucrados.length} puestos · v${p.version} · ${esc(p.actualizado)}</div>
            </div>
          </div>
          <div class="flex gap-2">
            <button onclick="descargarPDFGuardado(${p.id})" class="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-semibold">PDF</button>
            <button onclick="eliminarProceso(${p.id}, ${eid})" class="px-3 py-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 text-sm">Eliminar</button>
          </div>
        </div>`;
      }).join('')
    : `<div class="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
         <div class="text-4xl mb-3">📋</div>
         <p class="font-semibold">Aún no hay procedimientos</p>
         <p class="text-slate-500 text-sm">Crea el primero para convertir tu forma de trabajar en un estándar.</p>
       </div>`;

  app.innerHTML = encabezado(`<a href="#/" class="text-sm font-semibold text-slate-500 hover:text-slate-800">← Mis empresas</a>`) + `
  <main class="max-w-6xl mx-auto px-6 py-10">
    <div class="flex items-center justify-between gap-4 flex-wrap">
      <div class="flex items-center gap-4">
        ${logoHTML(empresa)}
        <div>
          <h1 class="text-3xl font-extrabold">${esc(empresa.nombre)}</h1>
          <p class="text-slate-500">${esc([empresa.giro, empresa.ubicacion].filter(Boolean).join(' · '))}</p>
        </div>
        <button onclick="abrirModalEmpresa(estado.empresa)" class="text-sm text-marca-700 font-semibold hover:underline ml-2">Editar</button>
      </div>
      <button onclick="ir('#/e/${eid}/nuevo')" class="px-5 py-3 rounded-xl bg-marca-600 hover:bg-marca-700 text-white font-bold shadow-sm">+ Nuevo procedimiento</button>
    </div>
    ${puestos.length ? `
    <div class="mt-5 flex items-center gap-2 flex-wrap">
      <span class="text-sm font-semibold text-slate-500 mr-1">Equipo:</span>
      ${puestos.map((p) => `<span title="${esc(p.descripcion)}" class="text-sm bg-white border border-slate-200 rounded-full px-3 py-1">${esc(p.puesto)}</span>`).join('')}
    </div>` : ''}
    <h2 class="text-lg font-bold mt-10 mb-4">Procedimientos estándar</h2>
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
        <h1 id="titulo-proceso" class="text-2xl font-extrabold">${esc(d?.nombre || proceso.nombre || 'Nuevo procedimiento')}</h1>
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
    <button type="button" onclick="cambiarModo('${valor}')" class="text-left p-4 rounded-xl border-2 transition ${modo === valor ? 'border-marca-500 bg-marca-50' : 'border-slate-200 hover:border-slate-300'}">
      <div class="font-bold flex items-center gap-2">${titulo}${etiqueta}</div>
      <div class="text-sm text-slate-500 mt-1">${texto}</div>
    </button>`;

  return `
  <section class="bg-white rounded-2xl border border-slate-200 p-6">
    <label class="block font-extrabold text-lg mb-1">Nombre del procedimiento *</label>
    <p class="text-sm text-slate-500 mb-3">Ej. "Coctel de camarón 500 ml", "Limpieza de mostrador", "Recepción de pescado fresco".</p>
    <input id="nombre-nuevo" class="inp !text-lg !py-3" value="${esc(p.nombre)}" placeholder="Escribe el nombre"
      oninput="estado.proceso.nombre = this.value; document.getElementById('titulo-proceso').textContent = this.value || 'Nuevo procedimiento'">

    <div class="font-extrabold text-lg mt-7 mb-3">¿Cómo quieres crearlo?</div>
    <div class="grid md:grid-cols-2 gap-3">
      ${tarjeta('si', '✦ Con Super Intelligence', 'Descríbelo con tus palabras y lo convertimos en un procedimiento estructurado.', '<span class="text-[11px] bg-marca-600 text-white px-2 py-0.5 rounded-full">Recomendado</span>')}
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
      <button onclick="iniciarManual()" class="px-5 py-2.5 rounded-xl bg-marca-600 hover:bg-marca-700 text-white font-bold">Comenzar a llenar →</button>
    </div>`}
  </section>`;
}

function botonGenerar(cargando, regenerar) {
  return `<button id="btn-generar" onclick="generar()" ${cargando ? 'disabled' : ''}
    class="px-5 py-2.5 rounded-xl bg-marca-600 hover:bg-marca-700 disabled:opacity-60 text-white font-bold flex items-center gap-2">
    ${cargando ? '<span class="w-4 h-4 border-2 border-white border-t-transparent rounded-full spin"></span> Estandarizando…' : (regenerar ? '↻ Volver a generar' : '✦ Generar procedimiento con Super Intelligence')}
  </button>`;
}

function bloqueRegenerar(cargando) {
  const p = estado.proceso;
  return `
  <details class="bg-white rounded-2xl border border-slate-200 px-6 py-4" ${cargando ? 'open' : ''}>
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
      else if (el.dataset.ruta.startsWith('nutricion.')) {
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
    <input type="checkbox" data-ruta="${ruta}" ${repintar ? 'data-repintar="1"' : ''} ${valor ? 'checked' : ''} class="w-4 h-4 accent-emerald-600">${etiqueta}</label>`;
}

function btnIcono(icono, accion, titulo, peligro = false) {
  return `<button type="button" title="${titulo}" onclick="${accion}" class="w-8 h-8 rounded-lg ${peligro ? 'text-slate-400 hover:text-red-600 hover:bg-red-50' : 'text-slate-500 hover:bg-slate-100'} flex items-center justify-center shrink-0">${icono}</button>`;
}

function seccion(titulo, subtitulo, contenido, lista = null, textoAgregar = '') {
  return `
  <section class="bg-white rounded-2xl border border-slate-200 p-6">
    <h2 class="font-extrabold text-lg">${titulo}</h2>
    ${subtitulo ? `<p class="text-sm text-slate-500 mb-4">${subtitulo}</p>` : '<div class="mb-4"></div>'}
    ${contenido}
    ${lista ? `<button onclick="agregar('${lista}')" class="mt-3 text-sm font-semibold text-marca-700 hover:underline">+ ${textoAgregar}</button>` : ''}
  </section>`;
}

function pintarEstructura(d) {
  return seccionGeneral(d) + seccionPuestos(d) + seccionInsumos(d) + seccionEquipo(d) + seccionCondiciones(d)
    + seccionPasos(d) + seccionCriticos(d) + seccionNutricion(d);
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
    agregarHTML = '<span class="text-sm text-amber-700">Tu empresa aún no tiene puestos. Agrégalos en "Editar" desde la vista de la empresa.</span>';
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

function selectResponsable(i, valor, opciones) {
  const ops = [...opciones];
  if (valor && !ops.includes(valor)) ops.unshift(valor);
  return `<select data-ruta="pasos.${i}.responsable" class="inp ${valor ? '' : 'inp-vacio'}">
    <option value="">Responsable…</option>${ops.map((o) => `<option ${o === valor ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
}

function seccionPasos(d) {
  const total = d.pasos.length;
  const opciones = d.puestos_involucrados.length ? d.puestos_involucrados : puestosDe(estado.empresa).map((p) => p.puesto);
  return seccion('Pasos del procedimiento', 'Reordena con las flechas. Cada paso debe ser una sola acción. La imagen es opcional.', `
    <ol class="space-y-3">
      ${d.pasos.map((x, i) => `
      <li class="flex gap-3 border border-slate-200 rounded-xl p-3 bg-slate-50/50">
        <div class="w-9 h-9 rounded-full bg-marca-600 text-white font-extrabold flex items-center justify-center shrink-0">${i + 1}</div>
        <div class="flex-1 space-y-2 min-w-0">
          ${area(`pasos.${i}.descripcion`, x.descripcion, 'Describe la acción')}
          <div class="grid md:grid-cols-[1fr_1fr_2fr] gap-2">
            ${campo(`pasos.${i}.tiempo`, x.tiempo, 'Tiempo')}
            ${selectResponsable(i, x.responsable, opciones)}
            ${campo(`pasos.${i}.control`, x.control, '✓ Control de calidad')}
          </div>
          ${x.imagen
            ? `<div class="flex items-end gap-3"><img src="${x.imagen}" class="h-28 max-w-[240px] rounded-lg border border-slate-200 object-cover">
                 <button onclick="quitarImagenPaso(${i})" class="text-xs text-red-600 font-semibold hover:underline">Quitar imagen</button></div>`
            : `<label class="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-marca-700 cursor-pointer">📷 Agregar imagen (opcional)
                 <input type="file" accept="image/*" class="hidden" onchange="subirImagenPaso(${i}, this)"></label>`}
        </div>
        <div class="flex flex-col gap-1">
          ${i > 0 ? btnIcono('↑', `mover(${i}, -1)`, 'Subir') : '<div class="w-8 h-8"></div>'}
          ${i < total - 1 ? btnIcono('↓', `mover(${i}, 1)`, 'Bajar') : '<div class="w-8 h-8"></div>'}
          ${btnIcono('✕', `quitar('pasos', ${i})`, 'Eliminar paso', true)}
        </div>
      </li>`).join('')}
    </ol>`, 'pasos', 'Agregar paso');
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
  <section class="bg-white rounded-2xl border border-slate-200 p-6">
    <div class="flex items-start justify-between flex-wrap gap-3">
      <div>
        <h2 class="font-extrabold text-lg">Etiquetado frontal · sellos NOM-051</h2>
        <p class="text-sm text-slate-500">Los sellos se calculan automáticamente con los valores nutrimentales del producto terminado.</p>
      </div>
      <label class="inline-flex items-center gap-2 font-semibold text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer">
        <input type="checkbox" data-ruta="nutricion.es_alimento" data-repintar="1" ${n.es_alimento ? 'checked' : ''} class="w-4 h-4 accent-emerald-600"> Es alimento o bebida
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
  <div class="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 z-30">
    <div class="max-w-5xl mx-auto px-6 py-3 flex items-center justify-between gap-3">
      <span class="text-sm text-slate-500">${estado.proceso.id ? 'Editando procedimiento guardado' : 'Borrador sin guardar'}</span>
      <div class="flex gap-3">
        <button onclick="descargarPDF()" class="px-5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 font-bold">⬇ Descargar PDF</button>
        <button onclick="guardar()" class="px-6 py-2.5 rounded-xl bg-marca-600 hover:bg-marca-700 text-white font-bold">Guardar procedimiento</button>
      </div>
    </div>
  </div>`;
}

// ---------- popup superior de datos faltantes
function pintarPendientes() {
  const cont = document.getElementById('pendientes');
  const lista = estado.proceso?.datos?.datos_faltantes || [];
  if (!lista.length) { cont.innerHTML = ''; return; }

  if (!estado.pendAbierto) {
    cont.innerHTML = `
    <button onclick="estado.pendAbierto = true; pintarPendientes()" class="fixed top-20 right-6 z-40 bg-amber-400 hover:bg-amber-500 text-amber-950 font-bold text-sm px-4 py-2 rounded-full shadow-lg fade">
      ⚠ ${lista.length} dato${lista.length === 1 ? '' : 's'} pendiente${lista.length === 1 ? '' : 's'}
    </button>`;
    return;
  }
  cont.innerHTML = `
  <div class="fixed top-20 inset-x-0 z-40 flex justify-center px-4 pointer-events-none">
    <div class="pointer-events-auto w-full max-w-2xl bg-amber-50 border border-amber-300 rounded-2xl shadow-2xl p-5 pop">
      <div class="flex justify-between items-start gap-3">
        <div>
          <div class="font-extrabold text-amber-900">⚠ Datos que faltan en tu descripción</div>
          <div class="text-sm text-amber-800">No inventamos cantidades ni tiempos. Complétalos en los campos amarillos y marca cada pendiente como resuelto.</div>
        </div>
        <button onclick="estado.pendAbierto = false; pintarPendientes()" title="Minimizar" class="w-8 h-8 rounded-lg hover:bg-amber-100 text-amber-800 shrink-0">✕</button>
      </div>
      <ul class="mt-3 space-y-2 max-h-56 overflow-y-auto">
        ${lista.map((f, i) => `
        <li class="flex items-center gap-2 bg-white rounded-lg px-3 py-2 border border-amber-200">
          <span class="flex-1 text-sm">${esc(f)}</span>
          <button onclick="resolverPendiente(${i})" class="text-xs font-semibold text-marca-700 hover:bg-marca-50 px-2 py-1 rounded shrink-0">✓ Resuelto</button>
        </li>`).join('')}
      </ul>
    </div>
  </div>`;
}

function resolverPendiente(i) {
  estado.proceso.datos.datos_faltantes.splice(i, 1);
  estado.cambios = true;
  pintarPendientes();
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
  if (el) { el.classList.add('inp-vacio'); el.focus(); }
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
  toast('Llena cada sección a tu ritmo');
}

async function generar() {
  const p = estado.proceso;
  const nombre = (p.datos?.nombre || p.nombre || '').trim();
  if (!nombre) return pedirNombre();
  const texto = (p.descripcion_original || '').trim();
  if (texto.length < 20) return toast('Describe el proceso con más detalle', 'aviso');
  if (p.datos) {
    const ok = await confirmar({ titulo: '¿Volver a generar?', mensaje: 'Se reemplazará lo que editaste (incluidas las imágenes de los pasos). Se conservan el nombre y la imagen del producto.', textoOk: 'Regenerar' });
    if (!ok) return;
  }
  const anterior = p.datos;
  pintarEditor(true);
  try {
    const r = await api(`/api/empresas/${estado.empresa.id}/generar`, { method: 'POST', body: { nombre, descripcion: texto } });
    p.datos = normalizar(r.datos);
    p.datos.nombre = nombre;
    if (anterior?.imagen) p.datos.imagen = anterior.imagen;
    estado.cambios = true;
    estado.pendAbierto = true;
    pintarEditor();
    window.scrollTo(0, 0);
    if (r.demo) toast('Modo demo: falta OPENAI_API_KEY en .env, se muestra un ejemplo', 'aviso');
    else toast('Procedimiento generado. Revísalo y ajústalo.');
  } catch (err) {
    pintarEditor();
    toast(err.message, 'error');
  }
}

function agregar(lista) {
  estado.proceso.datos[lista].push(VACIOS[lista]());
  estado.cambios = true;
  pintarYConservarScroll();
}

function quitar(lista, i) {
  estado.proceso.datos[lista].splice(i, 1);
  estado.cambios = true;
  pintarYConservarScroll();
}

function agregarPuesto(puesto) {
  if (!puesto) return;
  estado.proceso.datos.puestos_involucrados.push(puesto);
  estado.cambios = true;
  pintarYConservarScroll();
}

function mover(i, dir) {
  const pasos = estado.proceso.datos.pasos;
  const j = i + dir;
  if (j < 0 || j >= pasos.length) return;
  [pasos[i], pasos[j]] = [pasos[j], pasos[i]];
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

async function subirImagenPaso(i, input) {
  const archivo = input.files[0];
  if (!archivo) return;
  try {
    estado.proceso.datos.pasos[i].imagen = await leerImagen(archivo, 700, 'image/jpeg', 0.78);
    estado.cambios = true;
    pintarYConservarScroll();
  } catch (_) { toast('No se pudo leer la imagen', 'error'); }
}

function quitarImagenPaso(i) {
  estado.proceso.datos.pasos[i].imagen = '';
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
  if (!p.datos.nombre?.trim()) return toast('Ponle nombre al procedimiento', 'aviso');
  const cuerpo = { nombre: p.datos.nombre.trim(), descripcion_original: p.descripcion_original, datos: p.datos };
  try {
    if (p.id) await api(`/api/procesos/${p.id}`, { method: 'PUT', body: cuerpo });
    else await api(`/api/empresas/${estado.empresa.id}/procesos`, { method: 'POST', body: cuerpo });
    estado.cambios = false;
    location.hash = `#/e/${estado.empresa.id}`; // regresa a la lista de procedimientos
    toast('Procedimiento guardado ✓');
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

  document.getElementById('print-area').innerHTML = `
    <div class="sop-head">
      <div class="logo">${empresa.logo ? `<img src="${empresa.logo}">` : `<b style="font-size:22pt;color:#0b6a54">${esc(empresa.nombre.charAt(0))}</b>`}</div>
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
      ${tabla(['Insumo', 'Cantidad', 'Unidad', 'Especificación'], d.insumos.map((x) => `<tr><td>${v(x.nombre)}</td><td>${v(x.cantidad)}</td><td>${v(x.unidad)}</td><td>${esc(x.especificacion)}</td></tr>`))}</div>

    <div class="sop-sec">${titulo('Equipo y utensilios')}
      ${tabla(['Equipo', 'Especificación'], d.equipo.map((x) => `<tr><td>${v(x.nombre)}</td><td>${esc(x.especificacion)}</td></tr>`))}</div>

    <div class="sop-sec">${titulo('Condiciones de operación')}
      ${tabla(['Parámetro', 'Valor'], d.condiciones.map((x) => `<tr><td>${v(x.parametro)}</td><td>${v(x.valor)}</td></tr>`))}</div>

    <div class="sop-sec" style="page-break-inside:auto">${titulo('Procedimiento')}
      ${tabla(['#', 'Actividad', 'Tiempo', 'Responsable', 'Control de calidad'], d.pasos.map((x, i) => `
        <tr><td class="sop-num">${i + 1}</td>
        <td>${esc(x.descripcion)}${x.imagen ? `<img src="${x.imagen}" class="sop-img-paso">` : ''}</td>
        <td>${esc(x.tiempo)}</td><td>${esc(x.responsable)}</td><td>${esc(x.control)}</td></tr>`))}</div>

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
router();
