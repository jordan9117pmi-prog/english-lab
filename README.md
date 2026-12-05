# English Lab

App de inglés para obra marítima: Workplace English, Pronunciation Lab con Azure (voz en-AU Natasha) y repaso espaciado. Sitio estático en GitHub Pages; funciona en PC, iPad y iPhone.

Dirección final: `https://jordan9117pmi-prog.github.io/english-lab/`

## Puesta en marcha (una sola vez)

1. **Crear el repo.** En github.com: **+** (arriba a la derecha) > **New repository**. Nombre `english-lab`, **Public**, sin README. **Create repository**.
2. **Subir los archivos.** En el repo vacío, haz clic en el link **uploading an existing file**. Arrastra **todo el contenido** de la carpeta `english-lab` (incluida la carpeta `.github`). Abajo, **Commit changes**.
   - Si la carpeta `.github` no se sube: **Add file > Create new file**, escribe el nombre `.github/workflows/deploy.yml`, pega el contenido de ese archivo y **Commit changes**.
3. **Guardar la key de Azure como secret.** En el repo: **Settings > Secrets and variables > Actions > New repository secret**.
   - Name: `AZURE_SPEECH_KEY`
   - Secret: la **KEY 1** de tu recurso `jordan-english-speech` (en Azure: **Keys and Endpoint**).
   - La región por defecto es `australiaeast`. Si tu recurso está en otra, crea también `AZURE_SPEECH_REGION`.
4. **Activar Pages.** **Settings > Pages > Build and deployment > Source: GitHub Actions**.
5. **Publicar.** Pestaña **Actions** > **Build audio and deploy** > **Run workflow** > **Run workflow**. Tarda unos 3 minutos. Genera los MP3 con Natasha (unos 25 mil caracteres, dentro de lo gratis), los guarda en el repo y publica el sitio.

## En cada dispositivo

1. Abre la dirección del sitio.
2. **Me > Azure Speech**: pega la key y la región, y toca **Save and test**. Tienes que escuchar a Natasha.
3. **Me > Sync**: pega el mismo token de GitHub en cada dispositivo y toca **Save and sync now** (ver abajo cómo se crea).
4. **iPhone y iPad**: en Safari, **Compartir > Agregar a inicio**. La primera vez que grabes, acepta el permiso del micrófono.

La key y el token quedan guardados solo en ese dispositivo. Nunca van al repo.

## Token para sincronizar (GitHub Gist)

github.com > tu foto > **Settings > Developer settings > Personal access tokens > Tokens (classic) > Generate new token (classic)**.
- Note: `english-lab sync`
- Expiration: la que prefieras (por ejemplo 1 año)
- Scopes: marca **solo `gist`**
- **Generate token** y cópialo. GitHub lo muestra una sola vez.

El progreso se guarda en un Gist secreto llamado *English Lab progress (private)*.

## Agregar o cambiar contenido

- Los cursos están en `courses/*.json` y el Lab en `courses/lab.json`.
- Edita el archivo en GitHub (ícono del lápiz) y haz **Commit**. La Action genera solo el audio que falta y vuelve a publicar.
- Si cambias algo de `js/` o `css/`, sube la versión en `sw.js` (`elab-v1` a `elab-v2`) para que los dispositivos tomen la nueva versión.

## Costos

- El audio de las lecciones se genera una sola vez. Las reproducciones no gastan.
- La evaluación de pronunciación y la voz en vivo (frases propias, palabras sueltas) cobran por uso en tu recurso S0. Tienes un presupuesto con alertas de 10 en `rg-jordan-english`.
