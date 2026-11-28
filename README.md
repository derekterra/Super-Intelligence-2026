# ProPyME — Estandariza tu negocio con Super Intelligence

## Correr en Ubuntu

```bash
cd ~/pyme-pro
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # y pega tu OPENAI_API_KEY
uvicorn main:app --reload
```

Abre http://localhost:8000

Sin API key la app funciona en **modo demo** (devuelve un ejemplo de malteada).

## Archivos

- `main.py` — API y base de datos SQLite (`pyme.db` se crea sola)
- `prompts.py` — instrucciones del modelo y estructura del procedimiento
- `static/index.html` — estilos y vista de impresión del PDF
- `static/app.js` — pantallas: empresas, editor, PDF

## PDF

El botón "Descargar PDF" abre el diálogo de impresión: elige **Guardar como PDF**.
En Chrome, en "Más opciones", desactiva "Encabezados y pies de página".

## Publicar en DigitalOcean App Platform

1. Exporta tus datos de demo: `python exportar_semilla.py` (crea `semilla.json`).
2. Sube el proyecto a GitHub (el `.gitignore` ya excluye `.env` y `pyme.db`).
3. En DigitalOcean: Create → App → GitHub → tu repositorio, rama `main`.
4. Run command: `uvicorn main:app --host 0.0.0.0 --port $PORT --proxy-headers --forwarded-allow-ips="*"`
   (también está en el `Procfile`). HTTP port: 8080. Tamaño: Basic, 512 MB ($5/mes).
5. Variables de entorno: `OPENAI_API_KEY` (marcada como Encrypt). Opcionales: `MODELO`, `LIMITE_POR_HORA`.
6. Deploy. La URL pública termina en `.ondigitalocean.app`.

Importante: el disco de App Platform se borra en cada despliegue o reinicio. Los cambios
hechos en la nube se pierden; al arrancar vacío, el servidor vuelve a cargar `semilla.json`.
