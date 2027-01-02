# Arsenal Futsal Argenliga · página web

No se instala nada. Se publica una vez y después todos entran con un link y su Gmail.
Todo se hace desde el navegador del celular o de cualquier computadora, sin contraseña de administrador.

**Probala antes:** abrí `index.html?demo=1` (o la página sin configurar) y vas a ver el modo demostración con datos de ejemplo.

## 1. Publicar la página (GitHub Pages, gratis)
1. Creá una cuenta en github.com (si no tenés).
2. Tocá **New repository**. Nombre: `arsenal-futsal`. Dejalo **Public**. Create.
3. En el repositorio: **Add file > Upload files** y subí todos los archivos de esta carpeta (menos este LEEME, si querés). Tocá **Commit changes**.
4. **Settings > Pages**. En *Branch* elegí `main` y la carpeta `/ (root)`. Save.
5. En un minuto aparece tu dirección: `https://TU-USUARIO.github.io/arsenal-futsal/`. Ese es el link para todos.

## 2. Crear el proyecto en Firebase (gratis)
1. Entrá a console.firebase.google.com con tu Gmail. **Crear un proyecto** (nombre: Arsenal Futsal). Sin Google Analytics.
2. **Compilación > Authentication > Comenzar > Google > Habilitar**. Elegí tu Gmail como correo de asistencia. Guardar.
3. **Authentication > Configuración > Dominios autorizados > Agregar dominio:** `TU-USUARIO.github.io`.
4. **Compilación > Firestore Database > Crear base de datos.** Modo producción. Ubicación: `southamerica-east1` (São Paulo).
5. En Firestore, pestaña **Reglas**: borrá todo, pegá el contenido de `firestore.rules` y tocá **Publicar**.
6. **Configuración del proyecto (la ruedita) > Tus apps > </> (Web).** Poné un apodo, Registrar. Te muestra un bloque `firebaseConfig`.

## 3. Conectar la página con Firebase
En GitHub abrí el archivo `firebase-config.js`, tocá el lápiz y reemplazá cada `PEGAR_AQUI` por el valor correspondiente del bloque de Firebase. **Commit changes**. En un minuto la página ya usa tus datos reales.
(Esos valores no son secretos. La seguridad la dan las reglas del paso 2.5.)

## 4. Crear el primer administrador
1. En Firebase > Firestore > **Iniciar colección**. ID de colección: `invitaciones`.
2. ID del documento: tu Gmail **en minúsculas** (ej. `nombre@gmail.com`).
3. Campos: `email` (string, tu Gmail), `rol` (string, `admin`), `creadoPor` (string, `manual`), `creado` (number, `0`).
4. Entrá a la página, tocá **Ingresar con Gmail**, completá nombre y apellido. Quedás como administrador.

## 5. Uso diario
- **Administradores y profes:** desde la pestaña Accesos > *Invitar* escribís el Gmail y el rol. Esa persona entra, completa su nombre y ya tiene acceso.
- **Padres y jugadores:** entran al link, ingresan con Gmail y completan nombre, apellido y sus hijos. Quedan *pendientes* hasta que un administrador los apruebe y los vincule con las fichas del plantel (Accesos).
- **Cuotas:** al inicio de mes, Deuda > *Marcar a todos con deuda*. Después del 10 vas apagando el interruptor de quienes pagaron.
- Si vinculás a un padre después de crear una citación, igual la ve (se actualiza solo).
- En el celular se puede agregar a la pantalla de inicio desde el menú del navegador, y se abre como una app.

## Límites a tener en cuenta
- No se probó todavía contra un Firebase real. El modo demostración sí se probó pantalla por pantalla.
- Las fotos se guardan reducidas dentro de la ficha (no hace falta Storage).
- El plan gratis de Firebase alcanza de sobra para unas 80 familias.
- Si alguien usa el Gmail equivocado, un administrador puede quitarle el acceso desde Accesos.
