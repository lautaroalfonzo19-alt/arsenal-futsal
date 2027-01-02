// Modo demostración: datos de ejemplo en memoria, sin Firebase. No guarda nada.
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

export function createDemo() {
  const cols = {};
  const listeners = [];
  const col = (c) => (cols[c] ||= new Map());
  let authCb = null;
  let cur = null;
  let seq = 1;

  const ok = (d, cons) =>
    cons.every(([f, o, v]) => {
      const x = d[f];
      if (o === '==') return x === v;
      if (o === 'array-contains') return (x || []).includes(v);
      if (o === '>=') return x >= v;
      if (o === '<=') return x <= v;
      return true;
    });
  const rows = (c, cons = []) => [...col(c).entries()].map(([id, d]) => ({ id, ...d })).filter((d) => ok(d, cons));
  const ping = (c) => listeners.filter((l) => l.col === c).forEach((l) => l.run());
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // ---------- datos de ejemplo ----------
  const nombres = ['Mateo', 'Lucas', 'Tomás', 'Santiago', 'Joaquín', 'Bautista', 'Facundo', 'Nicolás', 'Franco', 'Agustín'];
  const apellidos = ['Gómez', 'Pérez', 'Rodríguez', 'Fernández', 'López', 'Díaz', 'Martínez', 'Romero', 'Sosa', 'Álvarez', 'Torres', 'Ruiz'];
  const cats = ['Primera', '3ra', '4ta', '5ta', '6ta', '7ma', '8va'];
  let k = 0;
  cats.forEach((c) => {
    for (let i = 0; i < 7; i++) {
      const id = `j${++k}`;
      col('jugadores').set(id, {
        nombre: nombres[(k * 3) % nombres.length],
        apellido: apellidos[(k * 5) % apellidos.length],
        categoria: c,
        camiseta: String((i + 1) * 2),
        foto: null,
        deuda: k % 4 === 0,
        lesionado: k % 11 === 0,
        tutores: [],
        jugadorUid: null,
        activo: true,
      });
    }
  });
  const hijoA = [...col('jugadores').entries()].find(([, d]) => d.categoria === '4ta')[0];
  const hijoB = [...col('jugadores').entries()].find(([, d]) => d.categoria === '7ma')[0];
  const jug1 = [...col('jugadores').entries()].find(([, d]) => d.categoria === 'Primera')[0];
  col('jugadores').get(hijoA).tutores = ['padre1'];
  col('jugadores').get(hijoB).tutores = ['padre1'];
  col('jugadores').get(hijoB).deuda = true;
  col('jugadores').get(jug1).jugadorUid = 'jugador1';

  const pr = [...col('jugadores').entries()].filter(([, d]) => d.categoria === 'Primera').map(([id]) => id);
  const c4 = [...col('jugadores').entries()].filter(([, d]) => d.categoria === '4ta').map(([id]) => id);
  col('partidos').set('p1', { categoria: 'Primera', rival: 'Pinocho', fecha: dias(3), hora: '21:00', cancha: 'Polideportivo Municipal', convocados: pr.slice(0, 6), convocadosTutores: [], comentario: 'Llegar 45 minutos antes. Traer camiseta alternativa.', creadoPor: 'profe1', creado: Date.now() });
  col('partidos').set('p2', { categoria: '4ta', rival: 'Ferro', fecha: dias(4), hora: '16:30', cancha: 'Club Ferro', convocados: c4, convocadosTutores: ['padre1'], comentario: 'Concentración en el club a las 15:30.', creadoPor: 'profe1', creado: Date.now() });
  col('partidos').set('p3', { categoria: '4ta', rival: 'Banfield', fecha: dias(-6), hora: '17:00', cancha: 'Gimnasio Central', convocados: c4.slice(0, 5), convocadosTutores: ['padre1'], comentario: 'Ganamos 5 a 3.', creadoPor: 'profe1', creado: Date.now() });

  const u = (uid, nombre, apellido, rol, estado, extra = {}) =>
    col('users').set(uid, { uid, nombre, apellido, email: `${nombre.toLowerCase()}.${apellido.toLowerCase()}@gmail.com`, rol, estado, creado: Date.now(), ...extra });
  u('admin1', 'Laura', 'Benítez', 'admin', 'aprobado');
  u('profe1', 'Carlos', 'Mansilla', 'profe', 'aprobado');
  u('padre1', 'Silvia', 'Ortega', 'padre', 'aprobado');
  u('jugador1', 'Diego', 'Acosta', 'jugador', 'aprobado');
  u('padre2', 'Marcelo', 'Vera', 'padre', 'pendiente', { hijos: [{ nombre: 'Ramiro Vera', categoria: '6ta' }] });
  col('invitaciones').set('otro.profe@gmail.com', { email: 'otro.profe@gmail.com', rol: 'profe', creadoPor: 'admin1', creado: Date.now() });

  const hoyS = iso(new Date());
  pr.slice(0, 4).forEach((id, i) => {
    col('encuestas').set(`${hoyS}_${id}`, { uid: 'x', jugadorId: id, jugadorNombre: `${col('jugadores').get(id).nombre} ${col('jugadores').get(id).apellido}`, fecha: hoyS, sensacion: ['bien', 'cansado', 'muy_bien', 'muy_cansado'][i], fatiga: [2, 4, 1, 5][i], dureza: ['normal', 'duro', 'liviano', 'muy_duro'][i], cargado: i % 2 === 1, zona: i === 1 ? 'Isquios' : '', creado: Date.now() });
  });

  return {
    demo: true,
    demoUsers: [
      { uid: 'admin1', label: 'Administrador' },
      { uid: 'profe1', label: 'Profe' },
      { uid: 'padre1', label: 'Padre / madre (con 2 hijos)' },
      { uid: 'jugador1', label: 'Jugador de Primera' },
      { uid: 'nuevo1', label: 'Persona nueva (registrarse)' },
    ],
    union: (...v) => ({ __op: 'union', v }),
    remove: (...v) => ({ __op: 'remove', v }),
    onAuth(cb) { authCb = cb; cb(cur); return () => {}; },
    signInAs(uid) {
      const x = col('users').get(uid);
      cur = { uid, email: x ? x.email : 'persona.nueva@gmail.com', nombre: x ? x.nombre : 'Persona Nueva' };
      authCb && authCb(cur);
    },
    async signIn() { this.signInAs('nuevo1'); },
    async signOut() { cur = null; authCb && authCb(null); },
    sub(c, cons, cb) {
      const l = { col: c, run: () => cb(clone(rows(c, cons))) };
      listeners.push(l); setTimeout(l.run, 0);
      return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
    },
    subDoc(c, id, cb) {
      const l = { col: c, run: () => cb(col(c).has(id) ? clone({ id, ...col(c).get(id) }) : null) };
      listeners.push(l); setTimeout(l.run, 0);
      return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
    },
    async query(c, cons) { return clone(rows(c, cons)); },
    async get(c, id) { return col(c).has(id) ? clone({ id, ...col(c).get(id) }) : null; },
    async set(c, id, data) { col(c).set(id, clone(data)); ping(c); },
    async update(c, id, patch) {
      const d = col(c).get(id); if (!d) throw new Error('no existe');
      for (const key in patch) {
        const v = patch[key];
        if (v && v.__op === 'union') d[key] = [...new Set([...(d[key] || []), ...v.v])];
        else if (v && v.__op === 'remove') d[key] = (d[key] || []).filter((x) => !v.v.includes(x));
        else d[key] = v;
      }
      ping(c);
    },
    async add(c, data) { const id = `n${seq++}`; col(c).set(id, clone(data)); ping(c); return id; },
    async del(c, id) { col(c).delete(id); ping(c); },
  };
}
