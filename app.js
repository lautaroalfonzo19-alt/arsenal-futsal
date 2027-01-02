import { firebaseConfig } from './firebase-config.js';

// ───────────────────────── Conexión ─────────────────────────
const modoDemo = location.search.includes('demo') || String(firebaseConfig.apiKey).startsWith('PEGAR');
const backend = modoDemo
  ? (await import('./backend-demo.js')).createDemo()
  : await (await import('./backend-firebase.js')).createFirebase(firebaseConfig);

// ───────────────────────── Utilidades ─────────────────────────
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const isoDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoy = () => isoDe(new Date());
const haceDias = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return isoDe(d); };
const fechaLinda = (f) => new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });
const CATS = ['1ra', '3ra', '4ta', '5ta', '6ta', '7ma', '8va'];
const ROLES = { admin: 'Administrador', profe: 'Profe', padre: 'Padre / madre', jugador: 'Jugador' };
const SENS = [['muy_bien', 'Muy bien'], ['bien', 'Bien'], ['cansado', 'Cansado'], ['muy_cansado', 'Muy cansado']];
const DUR = [['liviano', 'Liviano'], ['normal', 'Normal'], ['duro', 'Duro'], ['muy_duro', 'Muy duro']];
const ESTF = [['bien', 'Bien'], ['molestia', 'Molestia'], ['lesion', 'Lesión']];
const lbl = (lista, v) => (lista.find((x) => x[0] === v) || [, v])[1];
const nombreDe = (p) => `${p.nombre || ''} ${p.apellido || ''}`.trim();
const ordenar = (a, b) => (a.apellido || '').localeCompare(b.apellido || '', 'es') || (a.nombre || '').localeCompare(b.nombre || '', 'es');
const iniciales = (p) => (((p.nombre || '?')[0] || '') + ((p.apellido || '')[0] || '')).toUpperCase();
const avatar = (p, grande) =>
  `<span class="av${grande ? ' big' : ''}">${p.foto ? `<img src="${esc(p.foto)}" alt="">` : esc(iniciales(p))}</span>`;
const optionsCat = (sel) => CATS.map((c) => `<option ${c === sel ? 'selected' : ''}>${c}</option>`).join('');

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
const fallo = (e) => {
  console.error(e);
  toast(e && e.code === 'permission-denied' ? 'No tenés permiso para hacer eso.' : 'No se pudo guardar. Revisá la conexión.');
};

// ───────────────────────── Estado ─────────────────────────
const S = {
  user: null, perfil: undefined, listo: false, error: '',
  jugadores: [], partidos: [], users: [], invitaciones: [], planillas: [],
  asis: {}, fisico: {}, encHoy: undefined,
  tab: null, cat: '1ra', fecha: hoy(), q: '', pasados: false, hijoSel: null,
  encDesde: haceDias(7), encHasta: hoy(), encData: [], fisData: [],
  regRol: 'padre', regHijos: [{ nombre: '', categoria: '4ta' }],
};
let subs = [];
let subsFecha = [];
let rolIniciado = null;
let pendiente = false;

const TABS = {
  admin: [['inicio', 'Inicio'], ['plantel', 'Plantel'], ['lista', 'Lista'], ['deuda', 'Deuda'], ['partidos', 'Partidos'], ['accesos', 'Accesos']],
  profe: [['plantel', 'Plantel'], ['lista', 'Lista'], ['partidos', 'Partidos'], ['primera', 'Primera'], ['encuestas', 'Encuestas']],
  jugador: [], padre: [],
};

// ───────────────────────── Arranque y sesión ─────────────────────────
function limpiarSubs() {
  subs.forEach((f) => f());
  subsFecha.forEach((f) => f());
  subs = []; subsFecha = []; rolIniciado = null;
  S.jugadores = []; S.partidos = []; S.users = []; S.invitaciones = []; S.planillas = [];
  S.asis = {}; S.fisico = {}; S.encHoy = undefined;
}

function suscribir(col, cons, destino, post) {
  subs.push(backend.sub(col, cons, (rows) => { S[destino] = rows; post && post(); render(); }, (e) => { console.error(e); S.error = 'No se pudieron leer los datos (' + col + ').'; render(); }));
}

function iniciarRol(rol) {
  const clave = rol + ':' + S.perfil.uid;
  if (rolIniciado === clave) return;
  limpiarSubs();
  rolIniciado = clave;
  const uid = S.perfil.uid;
  S.tab = (TABS[rol][0] || [])[0] || null;
  if (rol === 'admin' || rol === 'profe') {
    suscribir('jugadores', [], 'jugadores');
    suscribir('partidos', [], 'partidos');
    suscribir('planillas', [], 'planillas');
    suscribirFecha();
    if (rol === 'admin') {
      suscribir('users', [], 'users');
      suscribir('invitaciones', [], 'invitaciones');
    }
    if (rol === 'profe') cargarEncuestas();
  } else if (rol === 'padre') {
    suscribir('jugadores', [['tutores', 'array-contains', uid]], 'jugadores', () => {
      if (!S.jugadores.some((j) => j.id === S.hijoSel)) S.hijoSel = (S.jugadores.slice().sort(ordenar)[0] || {}).id || null;
    });
    suscribir('partidos', [['convocadosTutores', 'array-contains', uid]], 'partidos');
  } else if (rol === 'jugador') {
    suscribir('jugadores', [['jugadorUid', '==', uid]], 'jugadores', cargarEncuestaHoy);
  }
}

function suscribirFecha() {
  subsFecha.forEach((f) => f());
  subsFecha = [];
  const f = S.fecha;
  subsFecha.push(backend.sub('asistencia', [['fecha', '==', f]], (rows) => {
    S.asis = Object.fromEntries(rows.map((r) => [r.jugadorId, r.presente]));
    render();
  }));
  subsFecha.push(backend.sub('estadoFisico', [['fecha', '==', f]], (rows) => {
    S.fisico = Object.fromEntries(rows.map((r) => [`${r.jugadorId}_${r.momento}`, r]));
    render();
  }));
}

async function cargarEncuestaHoy() {
  const j = S.jugadores[0];
  if (!j || !S.perfil) { S.encHoy = null; render(); return; }
  try { S.encHoy = await backend.get('encuestas', `${hoy()}_${j.id}`); } catch (e) { S.encHoy = null; }
  render();
}

async function cargarEncuestas() {
  try {
    const cons = [['fecha', '>=', S.encDesde], ['fecha', '<=', S.encHasta]];
    const [e, f] = await Promise.all([backend.query('encuestas', cons), backend.query('estadoFisico', cons)]);
    S.encData = e.sort((a, b) => b.fecha.localeCompare(a.fecha) || (a.jugadorNombre || '').localeCompare(b.jugadorNombre || ''));
    S.fisData = f;
  } catch (e) { fallo(e); }
  render();
}

// ───────────────────────── Dibujo ─────────────────────────
function render() {
  const a = document.activeElement;
  if (a && $('#app').contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && (a.type === 'text' || a.type === 'email')))) { pendiente = true; return; }
  pendiente = false;
  const app = $('#app');
  if (!S.listo) return;
  if (!S.user) { app.innerHTML = vistaLogin(); return; }
  if (S.perfil === undefined) { app.innerHTML = '<p class="cargando">Cargando…</p>'; return; }
  if (S.perfil === null) { app.innerHTML = vistaRegistro(); return; }
  if (S.perfil.estado === 'pendiente') { app.innerHTML = vistaEspera(); return; }
  if (S.perfil.estado !== 'aprobado') { app.innerHTML = vistaRechazado(); return; }
  app.innerHTML = vistaApp();
}
document.addEventListener('focusout', () => { if (pendiente) setTimeout(() => { if (pendiente) render(); }, 50); });

const marca = (c) => `<div class="marca">Arsenal Futsal<small>Argenliga</small></div>`;

function vistaLogin() {
  const demo = backend.demo
    ? `<div class="dem">Modo demostración: datos de ejemplo que no se guardan. Elegí con qué rol querés probar.</div>
       <div class="stack">${backend.demoUsers.map((u) => `<button class="btn full" data-act="demoEntrar" data-id="${u.uid}">${esc(u.label)}</button>`).join('')}</div>`
    : `<button class="btn p full" data-act="entrar">Ingresar con Gmail</button>
       <p class="nota" style="text-align:center">Usá el Gmail con el que te registraste en el club.</p>`;
  return `<div class="centro">
    <div class="hero"><img src="icono.svg" alt="">${marca()}<p class="nota">Plantel, citaciones, asistencia y cuotas</p></div>
    ${S.error ? `<div class="err">${esc(S.error)}</div>` : ''}${demo}</div>`;
}

function vistaRegistro() {
  const esPadre = S.regRol === 'padre';
  const hijos = S.regHijos.map((h, i) => `
    <div class="card stack">
      <label class="f">Nombre y apellido del hijo/a<input type="text" id="h-n-${i}" data-inp="regHijo" data-i="${i}" data-c="nombre" value="${esc(h.nombre)}" autocomplete="off"></label>
      <label class="f">Categoría<select id="h-c-${i}" data-chg="regHijo" data-i="${i}" data-c="categoria">${optionsCat(h.categoria)}</select></label>
      ${S.regHijos.length > 1 ? `<button class="btn g s" data-act="quitarHijo" data-i="${i}">Quitar</button>` : ''}
    </div>`).join('');
  return `<div class="centro">
    <div class="hero">${marca()}<h2>Crear mi cuenta</h2></div>
    ${S.error ? `<div class="err">${esc(S.error)}</div>` : ''}
    <label class="f">Gmail<input type="text" id="r-email" value="${esc(S.user.email)}" disabled></label>
    <div class="dos">
      <label class="f">Nombre<input type="text" id="r-nombre" value="${esc((S.user.nombre || '').split(' ')[0])}" autocomplete="given-name"></label>
      <label class="f">Apellido<input type="text" id="r-apellido" value="${esc((S.user.nombre || '').split(' ').slice(1).join(' '))}" autocomplete="family-name"></label>
    </div>
    <div class="seg full"><button class="${esPadre ? 'si' : ''}" data-act="regRol" data-id="padre">Soy padre / madre</button><button class="${!esPadre ? 'si' : ''}" data-act="regRol" data-id="jugador">Soy jugador</button></div>
    ${esPadre ? `<h3>Mis hijos</h3>${hijos}<button class="btn g" data-act="otroHijo">+ Agregar otro hijo</button>
      <p class="nota">Vas a ver solo la información de tus hijos. Un administrador del club revisa tu pedido antes de darte acceso.</p>`
      : `<p class="nota">Solo para jugadores de Primera. Un administrador del club revisa tu pedido y te vincula con tu ficha.</p>`}
    <button class="btn p full" data-act="registrar">Crear cuenta</button>
    <button class="btn g full" data-act="salir">Salir</button></div>`;
}

const vistaEspera = () => `<div class="centro"><div class="hero">${marca()}</div>
  <div class="card stack"><h2>Cuenta en revisión</h2>
  <p>Hola ${esc(S.perfil.nombre)}. Un administrador del club tiene que aprobar tu acceso. Cuando lo haga, vas a ver tu información al volver a entrar a esta página.</p></div>
  <button class="btn g full" data-act="salir">Salir</button></div>`;

const vistaRechazado = () => `<div class="centro"><div class="hero">${marca()}</div>
  <div class="card stack"><h2>Sin acceso</h2><p>Tu cuenta no tiene acceso activo. Hablá con el club si creés que es un error.</p></div>
  <button class="btn g full" data-act="salir">Salir</button></div>`;

function vistaApp() {
  const rol = S.perfil.rol;
  const tabs = TABS[rol];
  const pend = S.users.filter((u) => u.estado === 'pendiente').length;
  let cuerpo = '';
  if (rol === 'admin' || rol === 'profe') {
    const v = { inicio: vInicio, plantel: vPlantel, lista: vLista, deuda: vDeuda, partidos: vPartidos, accesos: vAccesos, primera: vPrimera, encuestas: vEncuestas }[S.tab];
    cuerpo = v ? v() : '';
  } else if (rol === 'padre') cuerpo = vPadre();
  else cuerpo = vJugador();
  const nav = tabs.length
    ? `<nav class="nav"><div class="nav-in">${tabs.map(([id, t]) => `<button class="${S.tab === id ? 'on' : ''}" data-act="tab" data-id="${id}">${t}${id === 'accesos' && pend ? `<span class="pt">${pend}</span>` : ''}</button>`).join('')}</div></nav>` : '';
  return `<div class="shell">
    <header class="top">${marca()}<div class="yo"><span>${esc(nombreDe(S.perfil))}<br>${ROLES[rol]}</span><button class="btn s g" data-act="salir">Salir</button></div></header>
    <main class="${tabs.length ? '' : 'sin-nav'}">${backend.demo ? '<div class="dem">Modo demostración: los cambios no se guardan.</div>' : ''}${S.error ? `<div class="err">${esc(S.error)}</div>` : ''}${cuerpo}</main>${nav}</div>`;
}

// ───────── Piezas comunes ─────────
const chipsCat = (todas) => `<div class="chips">${(todas ? ['Todas', ...CATS] : CATS).map((c) => `<button class="chip ${S.cat === c ? 'on' : ''}" data-act="cat" data-id="${c}">${c}</button>`).join('')}</div>`;
const delCat = (todas) => S.jugadores.filter((j) => (todas && S.cat === 'Todas') || j.categoria === S.cat).sort(ordenar);
const switchHtml = (on, act, id, cy) => `<label class="sw ${cy ? 'cy' : ''}"><input type="checkbox" ${on ? 'checked' : ''} data-chg="${act}" data-id="${id}"><i></i></label>`;
const insignias = (j) => `<div class="badges">${j.deuda ? '<span class="b red">Con deuda</span>' : ''}${j.lesionado ? '<span class="b red">Lesión</span>' : ''}</div>`;
const proximos = () => S.partidos.filter((p) => p.fecha >= hoy()).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
const selFecha = () => `<label class="f">Fecha<input type="date" id="fecha" value="${S.fecha}" data-chg="fecha"></label>`;

function resultadoBadge(p) {
  const pl = S.planillas.find((x) => x.id === p.id);
  if (!pl) return '';
  const c = pl.golesFavor > pl.golesContra ? 'ok' : pl.golesFavor < pl.golesContra ? 'red' : '';
  return `<span class="b ${c}">${pl.golesFavor} - ${pl.golesContra}</span>`;
}
function cardPartido(p, editable) {
  return `<${editable ? `button class="card partido row tap" style="border:1px solid var(--line);border-radius:12px;display:flex;flex-direction:column;align-items:stretch" data-act="editarPartido" data-id="${p.id}"` : 'div class="card partido"'}>
    <div class="cab"><span class="rival">${p.categoria} vs ${esc(p.rival)}</span>${editable ? `<span class="badges">${resultadoBadge(p)}<span class="b cyan">${(p.convocados || []).length} citados</span></span>` : ''}</div>
    <div class="sub">${fechaLinda(p.fecha)} · ${esc(p.hora)} · ${esc(p.cancha || 'Cancha a confirmar')}</div>
    ${p.comentario ? `<div class="coment">${esc(p.comentario)}</div>` : ''}
  </${editable ? 'button' : 'div'}>`;
}

// ───────── Inicio (admin) ─────────
function vInicio() {
  const pend = S.users.filter((u) => u.estado === 'pendiente').length;
  const deuda = S.jugadores.filter((j) => j.deuda).length;
  const les = S.jugadores.filter((j) => j.lesionado).length;
  const prox = proximos().slice(0, 4);
  return `<div class="tiles">
    <button class="tile ${pend ? 'alerta' : ''}" data-act="tab" data-id="accesos"><b>${pend}</b><span>Accesos por aprobar</span></button>
    <button class="tile ${deuda ? 'alerta' : ''}" data-act="tab" data-id="deuda"><b>${deuda}</b><span>Con deuda</span></button>
    <button class="tile cy" data-act="tab" data-id="plantel"><b>${les}</b><span>Lesionados</span></button></div>
    <h3>Próximos partidos</h3>
    ${prox.length ? prox.map((p) => cardPartido(p, true)).join('') : '<div class="card vacio">No hay partidos cargados.</div>'}
    <button class="btn p" data-act="nuevoPartido">+ Nuevo partido</button>
    <p class="nota">${S.jugadores.length} jugadores en el plantel.</p>`;
}

// ───────── Plantel (admin) ─────────
function listaPlantel() {
  const q = S.q.trim().toLowerCase();
  const js = delCat(true).filter((j) => !q || nombreDe(j).toLowerCase().includes(q));
  if (!js.length) return '<div class="card vacio">No hay jugadores en esta categoría.</div>';
  return `<div class="card pad0">${js.map((j) => `<button class="row tap" data-act="verJugador" data-id="${j.id}">${avatar(j)}
    <div class="grow"><div class="nom">${esc(nombreDe(j))}</div><div class="sub">${j.categoria}${j.camiseta ? ' · N° ' + esc(j.camiseta) : ''}</div></div>${insignias(j)}</button>`).join('')}</div>`;
}
function vPlantel() {
  return `${chipsCat(true)}
    <input type="text" id="q" placeholder="Buscar jugador" data-inp="buscar" value="${esc(S.q)}" autocomplete="off">
    <div id="lista-pl">${listaPlantel()}</div>
    <button class="btn p" data-act="nuevoJugador">+ Agregar jugador</button>`;
}

// ───────── Lista de asistencia (admin y profe) ─────────
function vLista() {
  const js = delCat(false);
  const pres = js.filter((j) => S.asis[j.id] === true).length;
  const aus = js.filter((j) => S.asis[j.id] === false).length;
  return `${selFecha()}${chipsCat(false)}
    <div class="cuenta-row"><span class="nota">${pres} presentes · ${aus} ausentes · ${js.length - pres - aus} sin marcar</span></div>
    ${js.length ? `<div class="card pad0">${js.map((j) => {
      const v = S.asis[j.id];
      return `<div class="row">${avatar(j)}<div class="grow"><div class="nom">${esc(nombreDe(j))}</div>${insignias(j) || ''}</div>
        <div class="seg"><button class="${v === true ? 'si' : ''}" data-act="asis" data-id="${j.id}" data-v="1">Presente</button><button class="${v === false ? 'no' : ''}" data-act="asis" data-id="${j.id}" data-v="0">Ausente</button></div></div>`;
    }).join('')}</div>` : '<div class="card vacio">No hay jugadores en esta categoría.</div>'}`;
}

// ───────── Deuda (admin) ─────────
function vDeuda() {
  const js = delCat(true);
  const n = js.filter((j) => j.deuda).length;
  return `${chipsCat(true)}
    <div class="cuenta-row"><span class="nota">${n} con deuda · ${js.length - n} sin deuda</span></div>
    ${js.length ? `<div class="card pad0">${js.map((j) => `<div class="row">${avatar(j)}<div class="grow"><div class="nom">${esc(nombreDe(j))}</div><div class="sub">${j.categoria}</div></div>
      <span class="${j.deuda ? 'b red' : 'b ok'}">${j.deuda ? 'Con deuda' : 'Sin deuda'}</span>${switchHtml(j.deuda, 'deuda', j.id)}</div>`).join('')}</div>` : '<div class="card vacio">No hay jugadores.</div>'}
    <div class="card stack"><h3>Inicio de mes</h3><p class="nota">Pone a todos “Con deuda” (${S.cat === 'Todas' ? 'todo el club' : 'categoría ' + S.cat}). Después del 10 vas destildando a quienes pagaron.</p>
    <button class="btn d" data-act="todosDeuda" data-confirm="1">Marcar a todos con deuda</button></div>`;
}

// ───────── Partidos (admin y profe) ─────────
function vPartidos() {
  const prox = proximos();
  const pas = S.partidos.filter((p) => p.fecha < hoy()).sort((a, b) => b.fecha.localeCompare(a.fecha));
  return `<button class="btn p" data-act="nuevoPartido">+ Nuevo partido / citación</button>
    <button class="btn" data-act="stats">Estadísticas de la temporada</button>
    <h3>Próximos</h3>${prox.length ? prox.map((p) => cardPartido(p, true)).join('') : '<div class="card vacio">No hay partidos próximos.</div>'}
    <details><summary>Partidos anteriores (${pas.length})</summary><div class="stack">${pas.map((p) => cardPartido(p, true)).join('')}</div></details>`;
}

// ───────── Accesos (admin) ─────────
function vAccesos() {
  const pend = S.users.filter((u) => u.estado === 'pendiente');
  const act = S.users.filter((u) => u.estado === 'aprobado').sort(ordenar);
  const rech = S.users.filter((u) => u.estado === 'rechazado');
  const fila = (u) => `<button class="row tap" data-act="verAcceso" data-id="${u.id}"><div class="grow"><div class="nom">${esc(nombreDe(u))}</div><div class="sub">${esc(u.email)}</div></div><span class="b ${u.estado === 'pendiente' ? 'red' : 'cyan'}">${ROLES[u.rol] || u.rol}</span></button>`;
  const inv = S.invitaciones;
  return `<h3>Por aprobar (${pend.length})</h3>
    ${pend.length ? `<div class="card pad0">${pend.map(fila).join('')}</div>` : '<div class="card vacio">No hay pedidos pendientes.</div>'}
    <h3>Invitar administrador o profe</h3>
    <div class="card stack">
      <label class="f">Gmail de la persona<input type="email" id="inv-email" placeholder="nombre@gmail.com" autocomplete="off"></label>
      <div class="seg full"><button class="${S.invRol !== 'admin' ? 'si' : ''}" data-act="invRol" data-id="profe">Profe</button><button class="${S.invRol === 'admin' ? 'si' : ''}" data-act="invRol" data-id="admin">Administrador</button></div>
      <button class="btn p" data-act="invitar">Invitar</button>
      <p class="nota">La persona entra con ese Gmail, completa su nombre y queda con acceso directo.</p>
      ${inv.length ? `<div class="card pad0">${inv.map((i) => `<div class="row"><div class="grow"><div class="nom">${esc(i.email)}</div></div><span class="b cyan">${ROLES[i.rol]}</span><button class="btn s g" data-act="borrarInv" data-id="${esc(i.id)}">Quitar</button></div>`).join('')}</div>` : ''}
    </div>
    <h3>Con acceso (${act.length})</h3>${act.length ? `<div class="card pad0">${act.map(fila).join('')}</div>` : '<div class="card vacio">Todavía no hay cuentas.</div>'}
    ${rech.length ? `<h3>Sin acceso (${rech.length})</h3><div class="card pad0">${rech.map(fila).join('')}</div>` : ''}`;
}

// ───────── Primera (profe) ─────────
function vPrimera() {
  const js = S.jugadores.filter((j) => j.categoria === '1ra').sort(ordenar);
  const bloque = (j, m, t) => {
    const r = S.fisico[`${j.id}_${m}`];
    const e = r ? r.estado : '';
    return `<div class="stack"><span class="nota">${t}</span>
      <div class="seg full">${ESTF.map(([v, l]) => `<button class="${e === v ? (v === 'bien' ? 'si' : v === 'molestia' ? 'mo' : 'no') : ''}" data-act="fisico" data-id="${j.id}" data-m="${m}" data-v="${v}">${l}</button>`).join('')}</div>
      ${e && e !== 'bien' ? `<input type="text" placeholder="Zona (ej. isquio derecho)" value="${esc(r.zona || '')}" id="z-${j.id}-${m}" data-chg="zona" data-id="${j.id}" data-m="${m}">` : ''}</div>`;
  };
  return `${selFecha()}<p class="nota">Estado físico de Primera antes y después del entrenamiento.</p>
    ${js.length ? js.map((j) => `<div class="card stack"><div class="row" style="padding:0;border:0">${avatar(j)}<div class="grow"><div class="nom">${esc(nombreDe(j))}</div></div>
      <span class="nota">Lesionado</span>${switchHtml(j.lesionado, 'lesion', j.id)}</div>${bloque(j, 'antes', 'Antes del entrenamiento')}${bloque(j, 'despues', 'Después del entrenamiento')}</div>`).join('') : '<div class="card vacio">No hay jugadores en Primera.</div>'}`;
}

// ───────── Encuestas (profe) ─────────
function vEncuestas() {
  const e = S.encData;
  return `<div class="dos"><label class="f">Desde<input type="date" id="e-desde" value="${S.encDesde}" data-chg="encRango"></label>
    <label class="f">Hasta<input type="date" id="e-hasta" value="${S.encHasta}" data-chg="encRango"></label></div>
    <div class="acciones"><button class="btn" data-act="xlsx">Descargar Excel</button><button class="btn" data-act="pdf">Descargar PDF</button></div>
    <p class="nota">${e.length} encuestas y ${S.fisData.length} registros de estado físico en el período. El archivo incluye ambos.</p>
    ${e.length ? `<div class="card pad0 scrollx"><table class="tabla"><thead><tr><th>Fecha</th><th>Jugador</th><th>Cómo está</th><th>Fatiga</th><th>Entreno</th><th>Cargado</th><th>Zona</th></tr></thead><tbody>
      ${e.map((r) => `<tr><td>${fechaLinda(r.fecha)}</td><td>${esc(r.jugadorNombre)}</td><td>${lbl(SENS, r.sensacion)}</td><td>${r.fatiga}/5</td><td>${lbl(DUR, r.dureza)}</td><td>${r.cargado ? 'Sí' : 'No'}</td><td>${esc(r.zona || '-')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card vacio">No hay encuestas en estas fechas.</div>'}`;
}

// ───────── Padre ─────────
function vPadre() {
  const hijos = S.jugadores.slice().sort(ordenar);
  if (!hijos.length) return `<div class="card stack"><h2>Sin hijos vinculados</h2><p>Todavía no tenés hijos vinculados a tu cuenta. El club los va a vincular y los vas a ver acá.</p></div>`;
  const h = hijos.find((x) => x.id === S.hijoSel) || hijos[0];
  const cit = S.partidos.filter((p) => (p.convocados || []).includes(h.id));
  const prox = cit.filter((p) => p.fecha >= hoy()).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  const pas = cit.filter((p) => p.fecha < hoy()).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8);
  return `${hijos.length > 1 ? `<div class="chips">${hijos.map((x) => `<button class="chip ${x.id === h.id ? 'on' : ''}" data-act="hijo" data-id="${x.id}">${esc(x.nombre)}</button>`).join('')}</div>` : ''}
    <div class="card stack"><div class="row" style="padding:0;border:0">${avatar(h, true)}<div class="grow"><h2>${esc(nombreDe(h))}</h2><div class="sub">${h.categoria}${h.camiseta ? ' · N° ' + esc(h.camiseta) : ''}</div></div></div>
      <div class="dos"><div class="card"><span class="nota">Cuota</span><br><span class="b ${h.deuda ? 'red' : 'ok'}">${h.deuda ? 'Con deuda' : 'Sin deuda'}</span></div>
      <div class="card"><span class="nota">Estado físico</span><br><span class="b ${h.lesionado ? 'red' : 'ok'}">${h.lesionado ? 'Con lesión' : 'Sin lesión'}</span></div></div></div>
    <h3>Próximas citaciones</h3>
    ${prox.length ? prox.map((p) => cardPartido(p, false)).join('') : '<div class="card vacio">No hay citaciones próximas.</div>'}
    ${pas.length ? `<details><summary>Citaciones anteriores</summary><div class="stack">${pas.map((p) => cardPartido(p, false)).join('')}</div></details>` : ''}`;
}

// ───────── Jugador (encuesta de Primera) ─────────
function vJugador() {
  const j = S.jugadores[0];
  if (!j) return `<div class="card stack"><h2>Cuenta sin vincular</h2><p>Un administrador todavía tiene que vincular tu cuenta con tu ficha de jugador.</p></div>`;
  if (S.encHoy === undefined) return '<p class="cargando">Cargando…</p>';
  if (S.encHoy) {
    const e = S.encHoy;
    return `<div class="card stack"><h2>¡Gracias, ${esc(j.nombre)}!</h2><p>Ya completaste la encuesta de hoy.</p>
      <p class="nota">Cómo te sentís: ${lbl(SENS, e.sensacion)} · Fatiga ${e.fatiga}/5 · Entrenamiento ${lbl(DUR, e.dureza).toLowerCase()} · ${e.cargado ? 'Cargado' : 'Sin carga'}${e.zona ? ' · ' + esc(e.zona) : ''}</p></div>`;
  }
  const f = S.form || (S.form = { sensacion: 'bien', fatiga: 3, dureza: 'normal', cargado: false });
  const seg = (lista, key) => `<div class="seg full">${lista.map(([v, l]) => `<button class="${f[key] === v ? 'si' : ''}" data-act="form" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
  return `<div class="stack"><h2>Encuesta de hoy</h2><p class="nota">${fechaLinda(hoy())} · ${esc(nombreDe(j))}</p>
    <div class="card stack"><b>¿Cómo te sentís?</b>${seg(SENS, 'sensacion')}</div>
    <div class="card stack"><b>Fatiga (1 = nada, 5 = muchísima)</b><div class="seg full">${[1, 2, 3, 4, 5].map((n) => `<button class="${f.fatiga === n ? 'si' : ''}" data-act="form" data-k="fatiga" data-v="${n}">${n}</button>`).join('')}</div></div>
    <div class="card stack"><b>¿Qué tan duro fue el entrenamiento?</b>${seg(DUR, 'dureza')}</div>
    <div class="card stack"><b>¿Te sentís cargado?</b><div class="seg full"><button class="${f.cargado ? 'no' : ''}" data-act="form" data-k="cargado" data-v="1">Sí</button><button class="${!f.cargado ? 'si' : ''}" data-act="form" data-k="cargado" data-v="0">No</button></div></div>
    <label class="f">¿Alguna zona con molestia? (opcional)<input type="text" id="enc-zona" placeholder="Ej. rodilla izquierda" autocomplete="off"></label>
    <button class="btn p full" data-act="enviarEncuesta">Enviar encuesta</button></div>`;
}

// ───────────────────────── Hoja (ventana desde abajo) ─────────────────────────
function abrirHoja(html) { const s = $('#sheet'); s.innerHTML = `<div class="hoja" role="dialog" aria-modal="true">${html}</div>`; s.hidden = false; }
function cerrarHoja() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; S.fotoTmp = undefined; if (pendiente) render(); }
const topHoja = (t) => `<div class="hoja-top"><h2>${t}</h2><button class="btn s g" data-act="cerrar">Cerrar</button></div>`;

// ── Jugador ──
let edJ = null;
function hojaJugador(j) {
  edJ = j;
  const nuevo = !j.id;
  S.fotoTmp = j.foto || null;
  abrirHoja(`${topHoja(nuevo ? 'Nuevo jugador' : esc(nombreDe(j)))}
    <div class="row" style="padding:0;border:0"><span id="foto-prev">${avatar({ ...j, foto: S.fotoTmp }, true)}</span>
      <label class="btn s" style="cursor:pointer">Elegir foto<input type="file" id="j-foto" accept="image/*" hidden data-chg="foto"></label></div>
    <div class="dos"><label class="f">Nombre<input type="text" id="j-nombre" value="${esc(j.nombre || '')}"></label>
      <label class="f">Apellido<input type="text" id="j-apellido" value="${esc(j.apellido || '')}"></label></div>
    <div class="dos"><label class="f">Categoría<select id="j-cat">${optionsCat(j.categoria || (S.cat !== 'Todas' ? S.cat : '1ra'))}</select></label>
      <label class="f">Camiseta N°<input type="text" id="j-camiseta" value="${esc(j.camiseta || '')}" inputmode="numeric"></label></div>
    ${nuevo ? '' : `<div class="card stack">
      ${S.perfil.rol === 'admin' ? `<div class="row" style="padding:0;border:0"><div class="grow"><b>Cuota</b><div class="sub">Con deuda / sin deuda</div></div>${switchHtml(j.deuda, 'deuda', j.id)}</div>` : ''}
      <div class="row" style="padding:${S.perfil.rol === 'admin' ? '10px 0 0' : '0'};border:${S.perfil.rol === 'admin' ? '' : '0'}"><div class="grow"><b>Lesión</b><div class="sub">Con lesión / sin lesión</div></div>${switchHtml(j.lesionado, 'lesion', j.id)}</div></div>
      <div class="card stack" id="perfil-extra"><span class="nota">Calculando asistencia…</span></div>`}
    <button class="btn p full" data-act="guardarJugador">${nuevo ? 'Agregar' : 'Guardar cambios'}</button>
    ${nuevo ? '' : '<button class="btn d full" data-act="borrarJugador" data-confirm="1">Eliminar jugador</button>'}`);
  if (!nuevo) cargarPerfilExtra(j);
}
async function cargarPerfilExtra(j) {
  let txt = '';
  try {
    const a = await backend.query('asistencia', [['jugadorId', '==', j.id]]);
    const pres = a.filter((x) => x.presente).length;
    txt = a.length ? `<b>Asistencia</b><span>${pres} de ${a.length} entrenamientos (${Math.round((pres / a.length) * 100)}%)</span>` : '<b>Asistencia</b><span class="nota">Todavía sin registros.</span>';
  } catch (e) { txt = '<span class="nota">No se pudo calcular la asistencia.</span>'; }
  const cit = proximos().filter((p) => (p.convocados || []).includes(j.id))[0];
  txt += `<b>Próxima citación</b><span>${cit ? `${fechaLinda(cit.fecha)} ${esc(cit.hora)} vs ${esc(cit.rival)}` : 'Sin citación'}</span>`;
  const el = $('#perfil-extra'); if (el) el.innerHTML = txt;
}
function redimensionarFoto(file) {
  return new Promise((ok, no) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const m = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 256, 256);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.65));
    };
    img.onerror = no; img.src = url;
  });
}

// ── Partido ──
let edP = null;
function hojaPartido(p) {
  edP = p;
  S.convSel = new Set(p.convocados || []);
  abrirHoja(`${topHoja(p.id ? 'Editar partido' : 'Nuevo partido')}
    <div class="dos"><label class="f">Categoría<select id="p-cat" data-chg="pCat">${optionsCat(p.categoria || (CATS.includes(S.cat) ? S.cat : '1ra'))}</select></label>
      <label class="f">Rival<input type="text" id="p-rival" value="${esc(p.rival || '')}"></label></div>
    <div class="dos"><label class="f">Fecha<input type="date" id="p-fecha" value="${p.fecha || hoy()}"></label>
      <label class="f">Hora<input type="time" id="p-hora" value="${p.hora || '18:00'}"></label></div>
    <label class="f">Cancha<input type="text" id="p-cancha" value="${esc(p.cancha || '')}"></label>
    <div class="stack"><div class="cuenta-row"><b>Citados</b><span class="acciones"><button class="btn s g" data-act="convTodos">Todos</button><button class="btn s g" data-act="convNinguno">Ninguno</button></span></div><div id="p-conv"></div></div>
    <label class="f">Comentario para los padres<textarea id="p-coment" placeholder="Horario de encuentro, qué llevar…">${esc(p.comentario || '')}</textarea></label>
    <button class="btn p full" data-act="guardarPartido">Guardar y enviar citación</button>
    ${p.id ? '<button class="btn full" data-act="planilla">Planilla del partido (goles, tarjetas)</button>' : ''}
    ${p.id ? '<button class="btn d full" data-act="borrarPartido" data-confirm="1">Eliminar partido</button>' : ''}`);
  if (!p.id) { S.convSel = new Set(S.jugadores.filter((j) => j.categoria === $('#p-cat').value).map((j) => j.id)); }
  listaConv();
}
function listaConv() {
  const cat = $('#p-cat').value;
  const js = S.jugadores.filter((j) => j.categoria === cat).sort(ordenar);
  $('#p-conv').innerHTML = js.length
    ? `<div class="lista-chk">${js.map((j) => `<label><input type="checkbox" data-chg="conv" data-id="${j.id}" ${S.convSel.has(j.id) ? 'checked' : ''}>${esc(nombreDe(j))}</label>`).join('')}</div>`
    : '<div class="card vacio">No hay jugadores en esta categoría.</div>';
}

// ── Planilla del partido ──
const CONTADORES = [['g', 'Goles'], ['a', 'Asist.'], ['am', 'Amarillas'], ['r', 'Rojas']];
let edPl = null;
function hojaPlanilla(p) {
  edPl = p;
  const ex = S.planillas.find((x) => x.id === p.id);
  S.pl = {}; S.plFotoNueva = false;
  (p.convocados || []).forEach((id) => { S.pl[id] = { g: 0, a: 0, am: 0, r: 0, ...((ex && ex.jugadores && ex.jugadores[id]) || {}) }; });
  abrirHoja(`${topHoja('Planilla')}
    <div class="sub">${p.categoria} vs ${esc(p.rival)} · ${fechaLinda(p.fecha)}</div>
    <div class="card stack"><b>Foto de la planilla</b>
      <div id="pl-foto" class="nota">Cargando foto…</div>
      <label class="btn" style="cursor:pointer">Sacar o elegir foto<input type="file" id="pl-file" accept="image/*" hidden data-chg="plFoto"></label></div>
    <div class="dos"><label class="f">Goles de Arsenal<input type="number" inputmode="numeric" min="0" id="pl-gf" value="${ex ? ex.golesFavor : 0}"></label>
      <label class="f">Goles de ${esc(p.rival)}<input type="number" inputmode="numeric" min="0" id="pl-gc" value="${ex ? ex.golesContra : 0}"></label></div>
    <p class="nota">Mirá la foto y marcá los goles y las tarjetas de cada jugador.</p>
    <div id="pl-list"></div>
    <button class="btn p full" data-act="guardarPlanilla">Guardar planilla</button>`);
  listaPlanilla();
  S.plFoto = undefined;
  backend.get('planillaFotos', p.id).then((d) => { if (S.plFoto === undefined && edPl === p) { S.plFoto = d ? d.foto : null; pintarFotoPl(); } }).catch(() => { if ($('#pl-foto')) $('#pl-foto').textContent = 'No se pudo cargar la foto.'; });
}
function pintarFotoPl() {
  const el = $('#pl-foto'); if (!el) return;
  el.innerHTML = S.plFoto ? `<img src="${esc(S.plFoto)}" alt="Planilla del partido" style="width:100%;border-radius:8px;border:1px solid var(--line)">` : 'Todavía no hay foto.';
}
function redimensionarPlanilla(file) {
  return new Promise((ok, no) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.62));
    };
    img.onerror = no; img.src = url;
  });
}
function listaPlanilla() {
  const js = Object.keys(S.pl).map((id) => S.jugadores.find((j) => j.id === id)).filter(Boolean).sort(ordenar);
  $('#pl-list').innerHTML = js.length ? `<div class="card pad0">${js.map((j) => `<div class="stack" style="padding:10px 14px;border-top:1px solid var(--line)"><div class="nom">${esc(nombreDe(j))}</div>
    <div class="dos" style="grid-template-columns:repeat(2,1fr)">${CONTADORES.map(([k, t]) => `<div class="stack" style="align-items:center;gap:4px"><span class="nota">${t}</span>
      <div class="seg"><button data-act="cnt" data-id="${j.id}" data-k="${k}" data-d="-1">−</button><button disabled style="min-width:34px;color:var(--text)">${S.pl[j.id][k]}</button><button data-act="cnt" data-id="${j.id}" data-k="${k}" data-d="1">+</button></div></div>`).join('')}</div></div>`).join('')}</div>`
    : '<div class="card vacio">Este partido no tiene citados. Agregalos en la citación.</div>';
}

// ── Estadísticas ──
function calcStats(cat) {
  const pls = S.planillas.filter((x) => x.categoria === cat);
  const eq = { pj: pls.length, g: 0, e: 0, p: 0, gf: 0, gc: 0 };
  const por = {};
  pls.forEach((pl) => {
    eq.gf += pl.golesFavor; eq.gc += pl.golesContra;
    if (pl.golesFavor > pl.golesContra) eq.g++; else if (pl.golesFavor < pl.golesContra) eq.p++; else eq.e++;
    const par = S.partidos.find((p) => p.id === pl.id);
    ((par && par.convocados) || []).forEach((id) => {
      const x = (por[id] ||= { pj: 0, g: 0, a: 0, am: 0, r: 0 });
      x.pj++;
      const d = (pl.jugadores || {})[id];
      if (d) { x.g += d.g || 0; x.a += d.a || 0; x.am += d.am || 0; x.r += d.r || 0; }
    });
  });
  const filas = Object.entries(por).map(([id, x]) => ({ j: S.jugadores.find((q) => q.id === id), ...x })).filter((f) => f.j)
    .sort((a, b) => b.g - a.g || b.a - a.a || ordenar(a.j, b.j));
  return { eq, filas };
}
function hojaStats(cat) {
  S.statCat = cat;
  const { eq, filas } = calcStats(cat);
  abrirHoja(`${topHoja('Estadísticas')}
    <label class="f">Categoría<select id="st-cat" data-chg="statCat">${optionsCat(cat)}</select></label>
    <div class="card"><b>Equipo</b><br><span class="nota">${eq.pj} partidos · ${eq.g} ganados · ${eq.e} empatados · ${eq.p} perdidos · ${eq.gf} goles a favor · ${eq.gc} en contra</span></div>
    ${filas.length ? `<div class="card pad0 scrollx"><table class="tabla"><thead><tr><th>Jugador</th><th>PJ</th><th>G</th><th>A</th><th>Am</th><th>R</th></tr></thead><tbody>
      ${filas.map((f) => `<tr><td>${esc(nombreDe(f.j))}</td><td>${f.pj}</td><td>${f.g}</td><td>${f.a}</td><td>${f.am}</td><td>${f.r}</td></tr>`).join('')}</tbody></table></div>
      <p class="nota">PJ partidos citados con planilla · G goles · A asistencias · Am amarillas · R rojas</p>
      <button class="btn" data-act="xlsxStats">Descargar Excel</button>` : '<div class="card vacio">Todavía no hay planillas cargadas en esta categoría.</div>'}`);
}
function exportarStats() {
  if (!window.XLSX) return toast('Todavía está cargando la herramienta de Excel. Probá de nuevo.');
  const { filas } = calcStats(S.statCat);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas.map((f) => ({ Jugador: nombreDe(f.j), PJ: f.pj, Goles: f.g, Asistencias: f.a, Amarillas: f.am, Rojas: f.r }))), 'Estadísticas');
  XLSX.writeFile(wb, `Estadisticas_${S.statCat}.xlsx`);
}

// ── Acceso (aprobar / vincular) ──
let edU = null;
function hojaAcceso(u) {
  edU = u;
  S.vinc = new Set(u.rol === 'padre' ? S.jugadores.filter((j) => (j.tutores || []).includes(u.id)).map((j) => j.id)
    : S.jugadores.filter((j) => j.jugadorUid === u.id).map((j) => j.id));
  S.vincQ = '';
  const hijosPed = (u.hijos || []).map((h) => `${esc(h.nombre)} (${esc(h.categoria)})`).join(', ');
  abrirHoja(`${topHoja(esc(nombreDe(u)))}
    <div class="sub">${esc(u.email)}</div>
    ${hijosPed ? `<div class="card"><span class="nota">Pidió acceso para:</span><br>${hijosPed}</div>` : ''}
    <label class="f">Rol<select id="u-rol" data-chg="uRol">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${u.rol === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div id="vinc"></div>
    <button class="btn p full" data-act="guardarAcceso">${u.estado === 'aprobado' ? 'Guardar cambios' : 'Aprobar acceso'}</button>
    ${u.estado === 'pendiente' ? '<button class="btn d full" data-act="rechazarAcceso" data-confirm="1">Rechazar</button>' : ''}
    ${u.estado === 'aprobado' && u.id !== S.perfil.uid ? '<button class="btn d full" data-act="rechazarAcceso" data-confirm="1">Quitar acceso</button>' : ''}`);
  bloqueVinculo();
}
function bloqueVinculo() {
  const rol = $('#u-rol').value;
  const el = $('#vinc');
  if (rol !== 'padre' && rol !== 'jugador') { el.innerHTML = '<p class="nota">Este rol no necesita vincular jugadores.</p>'; return; }
  const q = (S.vincQ || '').toLowerCase();
  const base = rol === 'jugador' ? S.jugadores.filter((j) => j.categoria === '1ra') : S.jugadores;
  const js = base.filter((j) => S.vinc.has(j.id) || !q || nombreDe(j).toLowerCase().includes(q)).sort(ordenar).slice(0, 80);
  el.innerHTML = `<b>${rol === 'padre' ? 'Hijos vinculados' : 'Ficha de jugador'}</b>
    <input type="text" id="v-q" placeholder="Buscar en el plantel" value="${esc(S.vincQ || '')}" data-inp="vincQ" autocomplete="off" style="margin:6px 0">
    <div class="lista-chk" id="v-list">${vincLista(js, rol)}</div>`;
}
function vincLista(js, rol) {
  return js.map((j) => `<label><input type="${rol === 'jugador' ? 'radio' : 'checkbox'}" name="vinc" data-chg="vinc" data-id="${j.id}" ${S.vinc.has(j.id) ? 'checked' : ''}>${esc(nombreDe(j))} <span class="nota">${j.categoria}</span></label>`).join('') || '<div class="vacio">Sin resultados.</div>';
}

// ───────────────────────── Exportar ─────────────────────────
function filasExport() {
  const enc = S.encData.map((r) => ({ Fecha: r.fecha, Jugador: r.jugadorNombre, 'Cómo está': lbl(SENS, r.sensacion), 'Fatiga (1-5)': r.fatiga, Entrenamiento: lbl(DUR, r.dureza), Cargado: r.cargado ? 'Sí' : 'No', Zona: r.zona || '' }));
  const nom = Object.fromEntries(S.jugadores.map((j) => [j.id, nombreDe(j)]));
  const fis = S.fisData.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map((r) => ({ Fecha: r.fecha, Jugador: nom[r.jugadorId] || r.jugadorId, Momento: r.momento === 'antes' ? 'Antes' : 'Después', Estado: lbl(ESTF, r.estado), Zona: r.zona || '' }));
  return { enc, fis };
}
function exportarExcel() {
  if (!window.XLSX) return toast('Todavía está cargando la herramienta de Excel. Probá de nuevo.');
  const { enc, fis } = filasExport();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(enc.length ? enc : [{ Aviso: 'Sin encuestas' }]), 'Encuestas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(fis.length ? fis : [{ Aviso: 'Sin registros' }]), 'Estado físico');
  XLSX.writeFile(wb, `Primera_${S.encDesde}_a_${S.encHasta}.xlsx`);
}
function exportarPdf() {
  if (!window.jspdf) return toast('Todavía está cargando la herramienta de PDF. Probá de nuevo.');
  const { enc, fis } = filasExport();
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
  doc.setFontSize(16); doc.text('Arsenal Futsal Argenliga · Primera', 14, 16);
  doc.setFontSize(10); doc.text(`Período: ${S.encDesde} a ${S.encHasta}`, 14, 23);
  doc.autoTable({ startY: 28, head: [['Fecha', 'Jugador', 'Cómo está', 'Fatiga', 'Entrenamiento', 'Cargado', 'Zona']], body: enc.map((r) => Object.values(r)), headStyles: { fillColor: [18, 48, 61] }, styles: { fontSize: 9 } });
  if (fis.length) doc.autoTable({ startY: doc.lastAutoTable.finalY + 10, head: [['Fecha', 'Jugador', 'Momento', 'Estado', 'Zona']], body: fis.map((r) => Object.values(r)), headStyles: { fillColor: [18, 48, 61] }, styles: { fontSize: 9 } });
  doc.save(`Primera_${S.encDesde}_a_${S.encHasta}.pdf`);
}

// ───────────────────────── Acciones ─────────────────────────
const val = (id) => ($('#' + id) ? $('#' + id).value.trim() : '');
async function vincularPartidos(jid, uid, agregar) {
  const ps = S.partidos.filter((p) => (p.convocados || []).includes(jid));
  await Promise.all(ps.map((p) => backend.update('partidos', p.id, { convocadosTutores: agregar ? backend.union(uid) : backend.remove(uid) })));
}

const A = {
  async entrar() { S.error = ''; try { await backend.signIn(); } catch (e) { console.error(e); S.error = 'No se pudo ingresar con Gmail. Revisá la conexión y que este sitio esté autorizado en Firebase.'; render(); } },
  demoEntrar(el) { S.error = ''; backend.signInAs(el.dataset.id); },
  async salir() { cerrarHoja(); await backend.signOut(); },
  tab(el) { S.tab = el.dataset.id; if (S.tab === 'encuestas') cargarEncuestas(); render(); window.scrollTo(0, 0); },
  cat(el) { S.cat = el.dataset.id; render(); },
  cerrar() { cerrarHoja(); },
  regRol(el) { sincronizarRegistro(); S.regRol = el.dataset.id; render(); },
  otroHijo() { sincronizarRegistro(); S.regHijos.push({ nombre: '', categoria: '4ta' }); render(); },
  quitarHijo(el) { sincronizarRegistro(); S.regHijos.splice(+el.dataset.i, 1); render(); },
  async registrar() {
    sincronizarRegistro();
    const nombre = val('r-nombre'), apellido = val('r-apellido');
    if (!nombre || !apellido) { S.error = 'Completá tu nombre y apellido.'; render(); return; }
    if (S.regRol === 'padre' && !S.regHijos.some((h) => h.nombre.trim())) { S.error = 'Escribí el nombre de al menos un hijo.'; render(); return; }
    S.error = '';
    try {
      const email = S.user.email.toLowerCase();
      const inv = await backend.get('invitaciones', email);
      const perfil = { uid: S.user.uid, nombre, apellido, email, rol: inv ? inv.rol : S.regRol, estado: inv ? 'aprobado' : 'pendiente', creado: Date.now() };
      if (!inv && S.regRol === 'padre') perfil.hijos = S.regHijos.filter((h) => h.nombre.trim()).map((h) => ({ nombre: h.nombre.trim(), categoria: h.categoria }));
      await backend.set('users', S.user.uid, perfil);
    } catch (e) { console.error(e); S.error = 'No se pudo crear la cuenta. Probá de nuevo.'; render(); }
  },
  // asistencia
  async asis(el) {
    const j = S.jugadores.find((x) => x.id === el.dataset.id); const v = el.dataset.v === '1';
    const id = `${S.fecha}_${j.id}`;
    try { if (S.asis[j.id] === v) await backend.del('asistencia', id); else await backend.set('asistencia', id, { fecha: S.fecha, categoria: j.categoria, jugadorId: j.id, presente: v }); } catch (e) { fallo(e); }
  },
  async fisico(el) {
    const { id, m, v } = el.dataset; const prev = S.fisico[`${id}_${m}`];
    try {
      await backend.set('estadoFisico', `${S.fecha}_${id}_${m}`, { fecha: S.fecha, jugadorId: id, momento: m, estado: v, zona: v === 'bien' ? '' : (prev ? prev.zona || '' : ''), profeUid: S.perfil.uid });
      if (v === 'lesion') await backend.update('jugadores', id, { lesionado: true });
    } catch (e) { fallo(e); }
  },
  // jugadores
  nuevoJugador() { hojaJugador({}); },
  verJugador(el) { hojaJugador(S.jugadores.find((j) => j.id === el.dataset.id)); },
  async guardarJugador() {
    const nombre = val('j-nombre'), apellido = val('j-apellido');
    if (!nombre || !apellido) return toast('Completá nombre y apellido.');
    const datos = { nombre, apellido, categoria: val('j-cat'), camiseta: val('j-camiseta'), foto: S.fotoTmp || null };
    try {
      if (edJ.id) await backend.update('jugadores', edJ.id, datos);
      else await backend.add('jugadores', { ...datos, deuda: false, lesionado: false, tutores: [], jugadorUid: null, activo: true });
      cerrarHoja(); toast('Guardado');
    } catch (e) { fallo(e); }
  },
  async borrarJugador() { try { await backend.del('jugadores', edJ.id); cerrarHoja(); toast('Jugador eliminado'); } catch (e) { fallo(e); } },
  async todosDeuda() {
    const js = delCat(true);
    try { await Promise.all(js.map((j) => backend.update('jugadores', j.id, { deuda: true }))); toast('Listo'); } catch (e) { fallo(e); }
  },
  // partidos
  nuevoPartido() { hojaPartido({}); },
  editarPartido(el) { hojaPartido(S.partidos.find((p) => p.id === el.dataset.id)); },
  convTodos() { S.convSel = new Set(S.jugadores.filter((j) => j.categoria === val('p-cat')).map((j) => j.id)); listaConv(); },
  convNinguno() { S.convSel = new Set(); listaConv(); },
  async guardarPartido() {
    const rival = val('p-rival'), fecha = val('p-fecha');
    if (!rival || !fecha) return toast('Completá rival y fecha.');
    const conv = [...S.convSel];
    const tutores = [...new Set(S.jugadores.filter((j) => S.convSel.has(j.id)).flatMap((j) => j.tutores || []))];
    const datos = { categoria: val('p-cat'), rival, fecha, hora: val('p-hora'), cancha: val('p-cancha'), convocados: conv, convocadosTutores: tutores, comentario: val('p-coment') };
    try {
      if (edP.id) await backend.update('partidos', edP.id, datos);
      else await backend.add('partidos', { ...datos, creadoPor: S.perfil.uid, creado: Date.now() });
      cerrarHoja(); toast('Citación guardada');
    } catch (e) { fallo(e); }
  },
  async borrarPartido() { try { await backend.del('partidos', edP.id); await backend.del('planillas', edP.id).catch(() => {}); await backend.del('planillaFotos', edP.id).catch(() => {}); cerrarHoja(); toast('Partido eliminado'); } catch (e) { fallo(e); } },
  // planilla y estadísticas
  planilla() { const p = edP; hojaPlanilla(p); },
  cnt(el) { const x = S.pl[el.dataset.id]; const k = el.dataset.k; x[k] = Math.max(0, x[k] + +el.dataset.d); listaPlanilla(); },
  async guardarPlanilla() {
    const p = edPl; const jug = {};
    Object.entries(S.pl).forEach(([id, x]) => { if (x.g || x.a || x.am || x.r) jug[id] = x; });
    try {
      await backend.set('planillas', p.id, { partidoId: p.id, categoria: p.categoria, fecha: p.fecha, rival: p.rival, golesFavor: Math.max(0, parseInt($('#pl-gf').value, 10) || 0), golesContra: Math.max(0, parseInt($('#pl-gc').value, 10) || 0), jugadores: jug, actualizado: Date.now() });
      if (S.plFoto && S.plFotoNueva) await backend.set('planillaFotos', p.id, { partidoId: p.id, foto: S.plFoto, actualizado: Date.now() });
      S.plFotoNueva = false;
      cerrarHoja(); toast('Planilla guardada');
    } catch (e) { fallo(e); }
  },
  stats() { hojaStats(CATS.includes(S.cat) ? S.cat : '1ra'); },
  xlsxStats: exportarStats,
  // accesos
  verAcceso(el) { hojaAcceso(S.users.find((u) => u.id === el.dataset.id)); },
  invRol(el) { S.invRol = el.dataset.id; const m = val('inv-email'); render(); if (m) $('#inv-email').value = m; },
  async invitar() {
    const email = val('inv-email').toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Escribí un Gmail válido.');
    try { await backend.set('invitaciones', email, { email, rol: S.invRol === 'admin' ? 'admin' : 'profe', creadoPor: S.perfil.uid, creado: Date.now() }); toast('Invitación creada'); $('#inv-email').value = ''; } catch (e) { fallo(e); }
  },
  async borrarInv(el) { try { await backend.del('invitaciones', el.dataset.id); } catch (e) { fallo(e); } },
  async guardarAcceso() {
    const u = edU; const rol = val('u-rol');
    try {
      if (rol === 'padre') {
        const antes = new Set(S.jugadores.filter((j) => (j.tutores || []).includes(u.id)).map((j) => j.id));
        for (const id of S.vinc) if (!antes.has(id)) { await backend.update('jugadores', id, { tutores: backend.union(u.id) }); await vincularPartidos(id, u.id, true); }
        for (const id of antes) if (!S.vinc.has(id)) { await backend.update('jugadores', id, { tutores: backend.remove(u.id) }); await vincularPartidos(id, u.id, false); }
      } else if (rol === 'jugador') {
        const nuevo = [...S.vinc][0] || null;
        for (const j of S.jugadores.filter((x) => x.jugadorUid === u.id && x.id !== nuevo)) await backend.update('jugadores', j.id, { jugadorUid: null });
        if (nuevo) await backend.update('jugadores', nuevo, { jugadorUid: u.id });
      }
      await backend.update('users', u.id, { rol, estado: 'aprobado' });
      cerrarHoja(); toast('Acceso guardado');
    } catch (e) { fallo(e); }
  },
  async rechazarAcceso() { try { await backend.update('users', edU.id, { estado: 'rechazado' }); cerrarHoja(); toast('Acceso quitado'); } catch (e) { fallo(e); } },
  // padre / jugador
  hijo(el) { S.hijoSel = el.dataset.id; render(); },
  form(el) { const k = el.dataset.k, v = el.dataset.v; S.form[k] = k === 'fatiga' ? +v : k === 'cargado' ? v === '1' : v; const z = val('enc-zona'); render(); if (z && $('#enc-zona')) $('#enc-zona').value = z; },
  async enviarEncuesta() {
    const j = S.jugadores[0]; const f = S.form;
    try {
      await backend.set('encuestas', `${hoy()}_${j.id}`, { uid: S.perfil.uid, jugadorId: j.id, jugadorNombre: nombreDe(j), fecha: hoy(), sensacion: f.sensacion, fatiga: f.fatiga, dureza: f.dureza, cargado: f.cargado, zona: val('enc-zona'), creado: Date.now() });
      await cargarEncuestaHoy(); toast('Encuesta enviada');
    } catch (e) { fallo(e); }
  },
  xlsx: exportarExcel,
  pdf: exportarPdf,
};

function sincronizarRegistro() {
  S.regHijos.forEach((h, i) => { const n = $('#h-n-' + i), c = $('#h-c-' + i); if (n) h.nombre = n.value; if (c) h.categoria = c.value; });
}

// ───────────────────────── Eventos ─────────────────────────
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (el) {
    if (el.dataset.confirm && !el.dataset.armed) {
      el.dataset.armed = '1'; el.dataset.txt = el.textContent; el.textContent = 'Tocá de nuevo para confirmar';
      setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = el.dataset.txt; } }, 4000);
      return;
    }
    const f = A[el.dataset.act]; if (f) f(el);
    return;
  }
  if (ev.target.id === 'sheet') cerrarHoja();
});

document.addEventListener('change', async (ev) => {
  const el = ev.target; const k = el.dataset.chg; if (!k) return;
  const id = el.dataset.id;
  try {
    if (k === 'deuda') await backend.update('jugadores', id, { deuda: el.checked });
    else if (k === 'lesion') await backend.update('jugadores', id, { lesionado: el.checked });
    else if (k === 'fecha') { S.fecha = el.value || hoy(); suscribirFecha(); render(); }
    else if (k === 'zona') await backend.update('estadoFisico', `${S.fecha}_${id}_${el.dataset.m}`, { zona: el.value.trim() });
    else if (k === 'encRango') { S.encDesde = $('#e-desde').value; S.encHasta = $('#e-hasta').value; cargarEncuestas(); }
    else if (k === 'pCat') { S.convSel = new Set(S.jugadores.filter((j) => j.categoria === el.value).map((j) => j.id)); listaConv(); }
    else if (k === 'conv') { el.checked ? S.convSel.add(id) : S.convSel.delete(id); }
    else if (k === 'uRol') { bloqueVinculo(); }
    else if (k === 'statCat') { hojaStats(el.value); }
    else if (k === 'plFoto' && el.files[0]) { S.plFoto = await redimensionarPlanilla(el.files[0]); S.plFotoNueva = true; pintarFotoPl(); }
    else if (k === 'vinc') { if (el.type === 'radio') S.vinc = new Set([id]); else el.checked ? S.vinc.add(id) : S.vinc.delete(id); }
    else if (k === 'regHijo') { S.regHijos[+el.dataset.i][el.dataset.c] = el.value; }
    else if (k === 'foto' && el.files[0]) {
      S.fotoTmp = await redimensionarFoto(el.files[0]);
      $('#foto-prev').innerHTML = avatar({ ...edJ, foto: S.fotoTmp }, true);
    }
  } catch (e) { fallo(e); if (el.type === 'checkbox') el.checked = !el.checked; }
});

document.addEventListener('input', (ev) => {
  const el = ev.target; const k = el.dataset.inp; if (!k) return;
  if (k === 'buscar') { S.q = el.value; $('#lista-pl').innerHTML = listaPlantel(); }
  else if (k === 'vincQ') { S.vincQ = el.value; const rol = $('#u-rol').value; const q = el.value.toLowerCase(); const base = rol === 'jugador' ? S.jugadores.filter((j) => j.categoria === '1ra') : S.jugadores; $('#v-list').innerHTML = vincLista(base.filter((j) => S.vinc.has(j.id) || !q || nombreDe(j).toLowerCase().includes(q)).sort(ordenar).slice(0, 80), rol); }
  else if (k === 'regHijo') { S.regHijos[+el.dataset.i][el.dataset.c] = el.value; }
});

let unsubPerfil = null;
backend.onAuth((u) => {
  S.user = u;
  S.listo = true;
  if (unsubPerfil) { unsubPerfil(); unsubPerfil = null; }
  limpiarSubs();
  S.perfil = u ? undefined : null;
  if (u) {
    unsubPerfil = backend.subDoc('users', u.uid, (p) => {
      S.perfil = p;
      if (p && p.estado === 'aprobado') iniciarRol(p.rol);
      else limpiarSubs();
      render();
    }, () => { S.perfil = null; render(); });
  }
  render();
});


render();
