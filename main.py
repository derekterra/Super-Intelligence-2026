"""
ProPyME - Estandarización de procesos con Super Intelligence
Backend: FastAPI + SQLite

Ejecutar:  uvicorn main:app --reload
Abrir:     http://localhost:8000
"""
import json
import sqlite3
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()  # carga .env ANTES de importar prompts (que lee la API key)

from fastapi import FastAPI, HTTPException  # noqa: E402
from fastapi.responses import FileResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from prompts import generar_sop  # noqa: E402

BASE = Path(__file__).parent
DB_PATH = BASE / "pyme.db"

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
            """
        )


init_db()


def ahora():
    return datetime.now().strftime("%Y-%m-%d %H:%M")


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
            """SELECT e.*, (SELECT COUNT(*) FROM procesos p WHERE p.empresa_id = e.id) AS total_procesos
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
def generar(eid: int, g: GenerarIn):
    """Genera el borrador del SOP. NO lo guarda: el usuario lo revisa primero."""
    empresa = obtener_empresa(eid)
    if len(g.descripcion.strip()) < 20:
        raise HTTPException(400, "Describe el proceso con más detalle (mínimo 20 caracteres).")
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


# ---------------------------------------------------------------- frontend
app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.get("/")
def inicio():
    return FileResponse(BASE / "static" / "index.html")
