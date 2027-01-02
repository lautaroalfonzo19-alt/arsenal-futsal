// Conexión real con Firebase (ingreso con Gmail + base de datos Firestore).
const V = '11.0.2';
const base = `https://www.gstatic.com/firebasejs/${V}/`;

export async function createFirebase(config) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(base + 'firebase-app.js'),
    import(base + 'firebase-auth.js'),
    import(base + 'firebase-firestore.js'),
  ]);
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);

  const wrap = (d) => ({ id: d.id, ...d.data() });
  const toQ = (col, cons = []) =>
    F.query(F.collection(db, col), ...cons.map(([f, o, v]) => F.where(f, o, v)));
  const prep = (p) => {
    const o = {};
    for (const k in p) {
      const v = p[k];
      if (v && v.__op === 'union') o[k] = F.arrayUnion(...v.v);
      else if (v && v.__op === 'remove') o[k] = F.arrayRemove(...v.v);
      else o[k] = v;
    }
    return o;
  };

  return {
    demo: false,
    union: (...v) => ({ __op: 'union', v }),
    remove: (...v) => ({ __op: 'remove', v }),
    onAuth(cb) {
      return A.onAuthStateChanged(auth, (u) =>
        cb(u ? { uid: u.uid, email: (u.email || '').toLowerCase(), nombre: u.displayName || '' } : null),
      );
    },
    async signIn() {
      const p = new A.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      try {
        await A.signInWithPopup(auth, p);
      } catch (e) {
        if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;
        if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
          await A.signInWithRedirect(auth, p);
          return;
        }
        throw e;
      }
    },
    signOut: () => A.signOut(auth),
    sub(col, cons, cb, err) {
      return F.onSnapshot(toQ(col, cons), (s) => cb(s.docs.map(wrap)), (e) => err && err(e));
    },
    subDoc(col, id, cb, err) {
      return F.onSnapshot(F.doc(db, col, id), (s) => cb(s.exists() ? wrap(s) : null), (e) => err && err(e));
    },
    async query(col, cons) {
      return (await F.getDocs(toQ(col, cons))).docs.map(wrap);
    },
    async get(col, id) {
      const s = await F.getDoc(F.doc(db, col, id));
      return s.exists() ? wrap(s) : null;
    },
    set: (col, id, data) => F.setDoc(F.doc(db, col, id), data),
    update: (col, id, patch) => F.updateDoc(F.doc(db, col, id), prep(patch)),
    async add(col, data) {
      return (await F.addDoc(F.collection(db, col), data)).id;
    },
    del: (col, id) => F.deleteDoc(F.doc(db, col, id)),
  };
}
