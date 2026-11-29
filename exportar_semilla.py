"""
Exporta tus empresas y procedimientos de pyme.db a semilla.json.

El servidor en la nube carga semilla.json cada vez que arranca con la base vacía,
así los jueces siempre ven tus datos de demo aunque el servidor se reinicie.

Uso (desde la carpeta del proyecto, con tu .venv activado):
    python exportar_semilla.py
    git add semilla.json && git commit -m "Actualiza datos de demo" && git push
"""
import json
import sqlite3
import sys
from pathlib import Path

BASE = Path(__file__).parent
ORIGEN = BASE / "pyme.db"
DESTINO = BASE / "semilla.json"

if not ORIGEN.exists():
    sys.exit("No encontré pyme.db. Corre la app localmente y crea tus empresas primero.")

con = sqlite3.connect(ORIGEN)
con.row_factory = sqlite3.Row
empresas = []
for e in con.execute("SELECT * FROM empresas ORDER BY id"):
    empresa = {k: e[k] for k in e.keys() if k != "id"}
    empresa["procesos"] = []
    for p in con.execute("SELECT * FROM procesos WHERE empresa_id = ? ORDER BY id", (e["id"],)):
        proceso = {k: p[k] for k in p.keys() if k not in ("id", "empresa_id")}
        proceso["datos"] = json.loads(proceso["datos"])
        empresa["procesos"].append(proceso)
    empresa["documentos"] = []
    for d in con.execute("SELECT * FROM documentos WHERE empresa_id = ? ORDER BY id", (e["id"],)):
        doc = {k: d[k] for k in d.keys() if k not in ("id", "empresa_id")}
        doc["respuestas"] = json.loads(doc["respuestas"] or "{}")
        doc["contenido"] = json.loads(doc["contenido"])
        empresa["documentos"].append(doc)
    empresas.append(empresa)

DESTINO.write_text(json.dumps({"empresas": empresas}, ensure_ascii=False), encoding="utf-8")
total = sum(len(e["procesos"]) for e in empresas)
docs = sum(len(e["documentos"]) for e in empresas)
print(f"Listo: {len(empresas)} empresa(s), {total} procedimiento(s) y {docs} documento(s) en {DESTINO.name} ({DESTINO.stat().st_size // 1024} KB)")
