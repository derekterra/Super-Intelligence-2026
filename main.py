"""
ProPyME - Estandarización de procesos con Super Intelligence
Backend: FastAPI + SQLite

Ejecutar:  uvicorn main:app --reload
Abrir:     http://localhost:8000

Variables de entorno (opcionales salvo la llave):
  OPENAI_API_KEY        llave de OpenAI (sin ella: modo demo)
  MODELO                modelo de OpenAI (por defecto gpt-4.1-mini)
  DB_PATH               ruta del archivo SQLite (por defecto ./pyme.db)
  LIMITE_POR_HORA       generaciones por visitante por hora (por defecto 15)
  LIMITE_GLOBAL_HORA    generaciones totales por hora (por defecto 120)
  ZONA_HORARIA          por defecto America/Mexico_City
"""
import hashlib
import json
import os
import sqlite3
import time
from collections import defaultdict, deque
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

load_dotenv()  # carga .env ANTES de importar prompts (que lee la API key)

from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from fastapi.responses import FileResponse, HTMLResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from prompts import generar_sop  # noqa: E402
from documentos import TIPOS, generar_documento  # noqa: E402

BASE = Path(__file__).parent
DB_PATH = Path(os.getenv("DB_PATH", BASE / "pyme.db"))
SEMILLA = BASE / "semilla.json"
ZONA = ZoneInfo(os.getenv("ZONA_HORARIA", "America/Mexico_City"))

app = FastAPI(title="ProPyME")


# ---------------------------------------------------------------- base de datos
def db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def init_db():
    with db() as con:
        con.executescript(
            """
            CREATE TABLE IF NOT EXISTS empresas (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                logo TEXT DEFAULT '',
                giro TEXT DEFAULT '',
                descripcion TEXT DEFAULT '',
                ubicacion TEXT DEFAULT '',
                empleados TEXT DEFAULT '',
                puestos TEXT DEFAULT '',
                creado TEXT
            );
            CREATE TABLE IF NOT EXISTS procesos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
                nombre TEXT NOT NULL,
                descripcion_original TEXT DEFAULT '',
                datos TEXT NOT NULL,
                version INTEGER DEFAULT 1,
                creado TEXT,
                actualizado TEXT
            );
            CREATE TABLE IF NOT EXISTS documentos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
                tipo TEXT NOT NULL,
                titulo TEXT NOT NULL,
                respuestas TEXT DEFAULT '{}',
                contenido TEXT NOT NULL,
                version INTEGER DEFAULT 1,
                creado TEXT,
                actualizado TEXT
            );
            """
        )


def cargar_semilla():
    """Si la base está vacía (servidor nuevo o reiniciado), carga los datos de demo de semilla.json."""
    if not SEMILLA.exists():
        return
    with db() as con:
        if con.execute("SELECT COUNT(*) FROM empresas").fetchone()[0]:
            return
        datos = json.loads(SEMILLA.read_text(encoding="utf-8"))
        for e in datos.get("empresas", []):
            cur = con.execute(
                "INSERT INTO empresas (nombre, logo, giro, descripcion, ubicacion, empleados, puestos, creado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (e["nombre"], e.get("logo", ""), e.get("giro", ""), e.get("descripcion", ""), e.get("ubicacion", ""),
                 e.get("empleados", ""), e.get("puestos", ""), e.get("creado", "")),
            )
            for p in e.get("procesos", []):
                con.execute(
                    """INSERT INTO procesos (empresa_id, nombre, descripcion_original, datos, version, creado, actualizado)
                       VALUES (?, ?, ?, ?, ?, ?, ?)""",
                    (cur.lastrowid, p["nombre"], p.get("descripcion_original", ""), json.dumps(p["datos"], ensure_ascii=False),
                     p.get("version", 1), p.get("creado", ""), p.get("actualizado", "")),
                )
            for d in e.get("documentos", []):
                con.execute(
                    """INSERT INTO documentos (empresa_id, tipo, titulo, respuestas, contenido, version, creado, actualizado)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                    (cur.lastrowid, d["tipo"], d["titulo"], json.dumps(d.get("respuestas", {}), ensure_ascii=False),
                     json.dumps(d["contenido"], ensure_ascii=False), d.get("version", 1), d.get("creado", ""), d.get("actualizado", "")),
                )
    print(f"Semilla cargada: {len(datos.get('empresas', []))} empresa(s)")


init_db()
cargar_semilla()


def ahora():
    return datetime.now(ZONA).strftime("%Y-%m-%d %H:%M")


# ---------------------------------------------------------------- límite de generaciones
# La URL es pública y sin login: esto evita que alguien gaste todo el saldo de OpenAI.
LIMITE_POR_HORA = int(os.getenv("LIMITE_POR_HORA", "15"))
LIMITE_GLOBAL_HORA = int(os.getenv("LIMITE_GLOBAL_HORA", "120"))
_historial_ip = defaultdict(deque)
_historial_global = deque()


def revisar_limite(request: Request):
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "?")).split(",")[0].strip()
    t = time.time()
    for cola in (_historial_ip[ip], _historial_global):
        while cola and t - cola[0] > 3600:
            cola.popleft()
    if len(_historial_global) >= LIMITE_GLOBAL_HORA:
        raise HTTPException(429, "Se alcanzó el límite de generaciones de esta hora. Puedes crear el procedimiento en modo manual.")
    if len(_historial_ip[ip]) >= LIMITE_POR_HORA:
        raise HTTPException(429, f"Llegaste al límite de {LIMITE_POR_HORA} generaciones por hora. Puedes crear el procedimiento en modo manual.")
    _historial_ip[ip].append(t)
    _historial_global.append(t)


def fila_proceso(r):
    d = dict(r)
    d["datos"] = json.loads(d["datos"])
    return d


# ---------------------------------------------------------------- modelos
class EmpresaIn(BaseModel):
    nombre: str
    logo: str = ""
    giro: str = ""
    descripcion: str = ""
    ubicacion: str = ""
    empleados: str = ""
    puestos: str = ""


class GenerarIn(BaseModel):
    nombre: str = ""
    descripcion: str


class ProcesoIn(BaseModel):
    nombre: str
    descripcion_original: str = ""
    datos: dict


# ---------------------------------------------------------------- empresas
CAMPOS = ["nombre", "logo", "giro", "descripcion", "ubicacion", "empleados", "puestos"]


@app.get("/api/empresas")
def listar_empresas():
    with db() as con:
        filas = con.execute(
            """SELECT e.*, (SELECT COUNT(*) FROM procesos p WHERE p.empresa_id = e.id) AS total_procesos,
                      (SELECT COUNT(*) FROM documentos d WHERE d.empresa_id = e.id) AS total_documentos
               FROM empresas e ORDER BY e.id DESC"""
        ).fetchall()
    return [dict(f) for f in filas]


@app.post("/api/empresas")
def crear_empresa(e: EmpresaIn):
    if not e.nombre.strip():
        raise HTTPException(400, "El nombre es obligatorio")
    with db() as con:
        cur = con.execute(
            f"INSERT INTO empresas ({','.join(CAMPOS)}, creado) VALUES ({','.join('?' * len(CAMPOS))}, ?)",
            [getattr(e, c) for c in CAMPOS] + [ahora()],
        )
    return {"id": cur.lastrowid}


@app.get("/api/empresas/{eid}")
def obtener_empresa(eid: int):
    with db() as con:
        f = con.execute("SELECT * FROM empresas WHERE id = ?", (eid,)).fetchone()
    if not f:
        raise HTTPException(404, "Empresa no encontrada")
    return dict(f)


@app.put("/api/empresas/{eid}")
def editar_empresa(eid: int, e: EmpresaIn):
    obtener_empresa(eid)
    with db() as con:
        con.execute(
            f"UPDATE empresas SET {', '.join(c + ' = ?' for c in CAMPOS)} WHERE id = ?",
            [getattr(e, c) for c in CAMPOS] + [eid],
        )
    return {"ok": True}


@app.delete("/api/empresas/{eid}")
def eliminar_empresa(eid: int):
    with db() as con:
        con.execute("DELETE FROM empresas WHERE id = ?", (eid,))
    return {"ok": True}


# ---------------------------------------------------------------- procesos
@app.get("/api/empresas/{eid}/procesos")
def listar_procesos(eid: int):
    with db() as con:
        filas = con.execute(
            "SELECT * FROM procesos WHERE empresa_id = ? ORDER BY actualizado DESC, id DESC", (eid,)
        ).fetchall()
    return [fila_proceso(f) for f in filas]


@app.post("/api/empresas/{eid}/generar")
def generar(eid: int, g: GenerarIn, request: Request):
    """Genera el borrador del SOP. NO lo guarda: el usuario lo revisa primero."""
    empresa = obtener_empresa(eid)
    if len(g.descripcion.strip()) < 20:
        raise HTTPException(400, "Describe el proceso con más detalle (mínimo 20 caracteres).")
    if len(g.descripcion) > 6000:
        raise HTTPException(400, "La descripción es muy larga. Resúmela a menos de 6,000 caracteres.")
    revisar_limite(request)
    try:
        datos, demo = generar_sop(g.nombre.strip(), g.descripcion, empresa)
    except Exception as ex:  # error de red, llave inválida, sin saldo, etc.
        raise HTTPException(502, f"No se pudo generar el procedimiento: {ex}")
    return {"datos": datos, "demo": demo}


@app.post("/api/empresas/{eid}/procesos")
def guardar_proceso(eid: int, p: ProcesoIn):
    obtener_empresa(eid)
    t = ahora()
    with db() as con:
        cur = con.execute(
            """INSERT INTO procesos (empresa_id, nombre, descripcion_original, datos, version, creado, actualizado)
               VALUES (?, ?, ?, ?, 1, ?, ?)""",
            (eid, p.nombre or "Sin nombre", p.descripcion_original, json.dumps(p.datos, ensure_ascii=False), t, t),
        )
    return {"id": cur.lastrowid}


@app.get("/api/procesos/{pid}")
def obtener_proceso(pid: int):
    with db() as con:
        f = con.execute("SELECT * FROM procesos WHERE id = ?", (pid,)).fetchone()
    if not f:
        raise HTTPException(404, "Procedimiento no encontrado")
    return fila_proceso(f)


@app.put("/api/procesos/{pid}")
def actualizar_proceso(pid: int, p: ProcesoIn):
    obtener_proceso(pid)
    with db() as con:
        con.execute(
            """UPDATE procesos SET nombre = ?, descripcion_original = ?, datos = ?,
               version = version + 1, actualizado = ? WHERE id = ?""",
            (p.nombre or "Sin nombre", p.descripcion_original, json.dumps(p.datos, ensure_ascii=False), ahora(), pid),
        )
    return {"ok": True}


@app.delete("/api/procesos/{pid}")
def eliminar_proceso(pid: int):
    with db() as con:
        con.execute("DELETE FROM procesos WHERE id = ?", (pid,))
    return {"ok": True}


# ---------------------------------------------------------------- módulo 2: reglamento y estándares
class GenerarDocIn(BaseModel):
    tipo: str
    respuestas: dict = {}
    preguntas: dict = {}


class DocumentoIn(BaseModel):
    tipo: str
    titulo: str
    respuestas: dict = {}
    contenido: dict


def fila_documento(r):
    d = dict(r)
    d["respuestas"] = json.loads(d["respuestas"] or "{}")
    d["contenido"] = json.loads(d["contenido"])
    return d


@app.get("/api/empresas/{eid}/documentos")
def listar_documentos(eid: int):
    with db() as con:
        filas = con.execute("SELECT * FROM documentos WHERE empresa_id = ? ORDER BY actualizado DESC, id DESC", (eid,)).fetchall()
    return [fila_documento(f) for f in filas]


@app.post("/api/empresas/{eid}/documentos/generar")
def generar_doc(eid: int, g: GenerarDocIn, request: Request):
    """Genera el borrador. NO lo guarda: el usuario lo revisa primero."""
    empresa = obtener_empresa(eid)
    if g.tipo not in TIPOS:
        raise HTTPException(400, "Tipo de documento no válido.")
    if len(json.dumps(g.respuestas, ensure_ascii=False)) > 8000:
        raise HTTPException(400, "Las respuestas son muy largas. Resúmelas un poco.")
    revisar_limite(request)
    try:
        contenido, demo = generar_documento(g.tipo, g.respuestas, g.preguntas, empresa)
    except Exception as ex:
        raise HTTPException(502, f"No se pudo generar el borrador: {ex}")
    return {"contenido": contenido, "demo": demo}


@app.post("/api/empresas/{eid}/documentos")
def guardar_documento(eid: int, d: DocumentoIn):
    obtener_empresa(eid)
    t = ahora()
    with db() as con:
        cur = con.execute(
            """INSERT INTO documentos (empresa_id, tipo, titulo, respuestas, contenido, version, creado, actualizado)
               VALUES (?, ?, ?, ?, ?, 1, ?, ?)""",
            (eid, d.tipo, d.titulo or "Borrador", json.dumps(d.respuestas, ensure_ascii=False), json.dumps(d.contenido, ensure_ascii=False), t, t),
        )
    return {"id": cur.lastrowid}


@app.get("/api/documentos/{did}")
def obtener_documento(did: int):
    with db() as con:
        f = con.execute("SELECT * FROM documentos WHERE id = ?", (did,)).fetchone()
    if not f:
        raise HTTPException(404, "Documento no encontrado")
    return fila_documento(f)


@app.put("/api/documentos/{did}")
def actualizar_documento(did: int, d: DocumentoIn):
    obtener_documento(did)
    with db() as con:
        con.execute(
            """UPDATE documentos SET titulo = ?, respuestas = ?, contenido = ?, version = version + 1, actualizado = ? WHERE id = ?""",
            (d.titulo or "Borrador", json.dumps(d.respuestas, ensure_ascii=False), json.dumps(d.contenido, ensure_ascii=False), ahora(), did),
        )
    return {"ok": True}


@app.delete("/api/documentos/{did}")
def eliminar_documento(did: int):
    with db() as con:
        con.execute("DELETE FROM documentos WHERE id = ?", (did,))
    return {"ok": True}


# ---------------------------------------------------------------- frontend
app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.get("/salud")
def salud():
    return {"ok": True}


@app.middleware("http")
async def sin_cache(request, call_next):
    """Que el navegador y la CDN siempre pidan la versión más reciente."""
    resp = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/")
def inicio():
    # app.js?v=<huella>: cada versión nueva del archivo tiene otra URL, así nunca se usa una copia vieja
    html = (BASE / "static" / "index.html").read_text(encoding="utf-8")
    huella = hashlib.md5((BASE / "static" / "app.js").read_bytes()).hexdigest()[:10]
    html = html.replace('/static/app.js"', f'/static/app.js?v={huella}"')
    return HTMLResponse(html, headers={"Cache-Control": "no-cache"})
