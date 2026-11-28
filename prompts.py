"""
Generación del Procedimiento Estándar de Operación (SOP) con la API de OpenAI
(Structured Outputs: la respuesta siempre cumple el esquema JSON).
Si no hay OPENAI_API_KEY en .env, responde con un ejemplo (modo demo)
para que la app nunca se caiga durante el pitch.
"""
import copy
import json
import os
import re

MODELO = os.getenv("MODELO", "gpt-4.1-mini")

SISTEMA = """Eres un consultor experto en estandarización de procesos, recetas y productos para
pequeñas y medianas empresas (PyMEs) de México. Tu trabajo es convertir la explicación
informal del dueño en un Procedimiento Estándar de Operación (SOP) claro, que cualquier
empleado nuevo pueda seguir y obtener siempre el mismo resultado.

REGLAS OBLIGATORIAS
1. Usa ÚNICAMENTE los datos que da el usuario. NUNCA inventes cantidades, temperaturas,
   tiempos, marcas ni proveedores. Si un dato importante no se menciona, deja ese campo
   como cadena vacía "" y agrega una pregunta concreta en "datos_faltantes"
   (ej. "¿Cuántos ml de leche lleva la malteada?").
2. Respeta las unidades del usuario (bola, cucharada, pieza, g, ml, °C...). Si dice
   "cuchara número 3", eso es equipo con su especificación.
3. Separa bien: insumos (lo que se consume), equipo/utensilios (lo que se reutiliza)
   y condiciones de operación (temperatura ambiente, humedad, tiempos de reposo, etc.).
4. Cada paso debe ser UNA acción, redactada en imperativo ("Agrega", "Mezcla", "Verifica").
5. En "control" de cada paso escribe cómo se verifica que quedó bien (textura, color,
   temperatura, peso). Si es un alimento puedes proponer controles de inocuidad de buenas
   prácticas de higiene (NOM-251-SSA1-2009), como lavado de manos o temperatura de
   conservación, pero sin inventar valores numéricos que el usuario no dio.
6. PUESTOS: en "puestos_involucrados" elige SOLO de la lista de puestos de la empresa los
   que participan en este proceso. Si la empresa no tiene puestos registrados, propone
   uno o dos nombres de puesto genéricos. El "responsable" de cada paso debe ser uno de
   los puestos_involucrados.
7. NUTRICIÓN (única excepción a la regla 1): si el producto es un alimento o bebida,
   pon nutricion.es_alimento = true y ESTIMA los valores por 100 g (sólido) o 100 ml
   (líquido) del producto terminado usando tablas de composición de alimentos estándar y
   las cantidades de la receta. Marca azucar_anadida, grasa_anadida y sodio_anadido según
   si la receta agrega azúcar/jarabes/miel, aceite/mantequilla/crema, o sal/salsas/
   sazonadores. Marca cafeina y edulcorantes solo si algún ingrediente los contiene.
   Si NO es alimento, pon es_alimento = false y todos los números en 0.
8. PASOS CONDICIONALES: si la descripción dice que algo cambia según una condición
   ("si...", "cuando...", "después de las 8 pm...", "dependiendo de...", "en temporada
   de lluvias..."), crea un paso con tipo = "decision":
   - "descripcion" del paso de decisión = qué se revisa, en imperativo
     (ej. "Revisa la humedad del ambiente").
   - Una rama por cada caso, con "condicion" corta y medible (ej. "Humedad ≥ 20%").
     Las ramas deben cubrir todos los casos: si el usuario solo menciona uno, agrega
     la rama "En cualquier otro caso" con lo que se hace normalmente.
   - Los pasos que solo aplican en un caso van en "pasos" de esa rama.
   - Los insumos que solo se usan en un caso van en "insumos" de esa rama y NO en la
     lista general de insumos.
   - Después de las ramas, el flujo continúa con el siguiente paso principal.
   - Si falta el valor límite de la condición, agrégalo a "datos_faltantes".
   Los pasos normales llevan tipo = "accion" y "ramas" = [].
9. Escribe en español de México, claro y profesional. Conserva el nombre del
   procedimiento que da el usuario.
10. NUNCA escribas las palabras "IA", "inteligencia artificial", "AI" ni menciones que
   eres un modelo o asistente. Solo entrega el procedimiento.
"""


def _obj(propiedades: dict) -> dict:
    return {"type": "object", "properties": propiedades, "required": list(propiedades)}


_TXT = {"type": "string"}
_NUM = {"type": "number"}
_BOOL = {"type": "boolean"}
_INSUMO = _obj({"nombre": _TXT, "cantidad": _TXT, "unidad": _TXT, "especificacion": _TXT})
_SUBPASO = _obj({"descripcion": _TXT, "tiempo": _TXT, "responsable": _TXT, "control": _TXT})
_RAMA = _obj({"condicion": _TXT, "insumos": {"type": "array", "items": _INSUMO}, "pasos": {"type": "array", "items": _SUBPASO}})
_PASO = _obj({
    "tipo": {"type": "string", "enum": ["accion", "decision"]},
    "descripcion": _TXT, "tiempo": _TXT, "responsable": _TXT, "control": _TXT,
    "ramas": {"type": "array", "items": _RAMA},
})

ESQUEMA = {
    "name": "procedimiento_estandar",
    "strict": True,
    "schema": _obj({
        "nombre": _TXT,
        "tipo": {"type": "string", "enum": ["receta", "producto", "proceso", "servicio"]},
        "objetivo": _TXT,
        "rendimiento": _TXT,
        "tiempo_total": _TXT,
        "puestos_involucrados": {"type": "array", "items": _TXT},
        "insumos": {"type": "array", "items": _INSUMO},
        "equipo": {"type": "array", "items": _obj({"nombre": _TXT, "especificacion": _TXT})},
        "condiciones": {"type": "array", "items": _obj({"parametro": _TXT, "valor": _TXT})},
        "pasos": {"type": "array", "items": _PASO},
        "puntos_criticos": {"type": "array", "items": _TXT},
        "datos_faltantes": {"type": "array", "items": _TXT},
        "nutricion": _obj({
            "es_alimento": _BOOL,
            "estado": {"type": "string", "enum": ["solido", "liquido"]},
            "energia_kcal": _NUM,
            "azucares_libres_g": _NUM,
            "grasas_saturadas_g": _NUM,
            "grasas_trans_g": _NUM,
            "sodio_mg": _NUM,
            "azucar_anadida": _BOOL,
            "grasa_anadida": _BOOL,
            "sodio_anadido": _BOOL,
            "cafeina": _BOOL,
            "edulcorantes": _BOOL,
        }),
    }),
}


def _modo_estricto(nodo):
    """El modo strict de OpenAI exige additionalProperties: false en cada objeto."""
    if isinstance(nodo, dict):
        if nodo.get("type") == "object":
            nodo["additionalProperties"] = False
        for v in nodo.values():
            _modo_estricto(v)
    elif isinstance(nodo, list):
        for v in nodo:
            _modo_estricto(v)
    return nodo


_modo_estricto(ESQUEMA["schema"])

# Ejemplo que se usa si no hay API key (modo demo)
def _accion(descripcion, tiempo="", control=""):
    return {"tipo": "accion", "descripcion": descripcion, "tiempo": tiempo, "responsable": "", "control": control, "ramas": []}


def _sub(descripcion, tiempo="", control=""):
    return {"descripcion": descripcion, "tiempo": tiempo, "responsable": "", "control": control}


EJEMPLO = {
    "nombre": "Malteada de vainilla",
    "tipo": "receta",
    "objetivo": "Preparar una malteada de vainilla con sabor, textura y porción idénticos en cada servicio, sin importar la hora o el clima.",
    "rendimiento": "1 vaso de 16 oz",
    "tiempo_total": "",
    "puestos_involucrados": [],
    "insumos": [
        {"nombre": "Leche entera", "cantidad": "", "unidad": "ml", "especificacion": "Fría"},
    ],
    "equipo": [
        {"nombre": "Cuchara para nieve", "especificacion": "Número 3"},
        {"nombre": "Licuadora", "especificacion": ""},
        {"nombre": "Vaso", "especificacion": "16 oz, con popote"},
        {"nombre": "Congelador", "especificacion": ""},
    ],
    "condiciones": [{"parametro": "Temperatura del local", "valor": "Define si se enfría el vaso (límite 25 °C)"}],
    "pasos": [
        _accion("Lávate las manos y desinfecta la licuadora y la cuchara.", control="Utensilios limpios y secos"),
        {
            "tipo": "decision", "descripcion": "Revisa la temperatura del local en el termómetro.", "tiempo": "", "responsable": "", "control": "", "ramas": [
                {"condicion": "Más de 25 °C", "insumos": [], "pasos": [_sub("Enfría el vaso de 16 oz en el congelador.", "5 min", "Vaso escarchado al tacto")]},
                {"condicion": "25 °C o menos", "insumos": [], "pasos": [_sub("Usa el vaso de 16 oz a temperatura ambiente.", "", "Vaso limpio y seco")]},
            ],
        },
        {
            "tipo": "decision", "descripcion": "Revisa la hora del pedido.", "tiempo": "", "responsable": "", "control": "", "ramas": [
                {"condicion": "Antes de las 8:00 pm", "insumos": [{"nombre": "Nieve de vainilla premium", "cantidad": "2", "unidad": "bolas", "especificacion": ""}],
                 "pasos": [_sub("Sirve 2 bolas de nieve premium con la cuchara número 3 en el vaso de la licuadora.", "", "Bolas al ras de la cuchara")]},
                {"condicion": "A partir de las 8:00 pm", "insumos": [{"nombre": "Nieve de vainilla estándar", "cantidad": "3", "unidad": "bolas", "especificacion": "Sustituye a la premium"}],
                 "pasos": [_sub("Sirve 3 bolas de nieve estándar con la cuchara número 3 en el vaso de la licuadora.", "", "Bolas al ras de la cuchara")]},
            ],
        },
        _accion("Agrega la leche entera fría.", control="Cantidad medida, no al ojo"),
        _accion("Licúa hasta obtener una mezcla sin grumos.", control="Sin grumos de nieve"),
        _accion("Sirve en el vaso con popote y entrega de inmediato.", control="Textura espesa al servir"),
    ],
    "puntos_criticos": [
        "Mantener la nieve en congelación hasta el momento de servir.",
        "Usar siempre la misma cuchara para que la porción sea constante.",
    ],
    "datos_faltantes": [
        "¿Cuántos ml de leche lleva cada malteada?",
        "¿Cuánto tiempo se licúa y a qué velocidad?",
    ],
    "nutricion": {
        "es_alimento": True, "estado": "liquido", "energia_kcal": 112, "azucares_libres_g": 11,
        "grasas_saturadas_g": 3.2, "grasas_trans_g": 0.1, "sodio_mg": 55,
        "azucar_anadida": True, "grasa_anadida": True, "sodio_anadido": False,
        "cafeina": False, "edulcorantes": False,
    },
}

_PALABRAS_PROHIBIDAS = re.compile(r"\b(IA|AI)\b|inteligencia artificial", re.IGNORECASE)


def _limpiar(valor):
    """Red de seguridad: reemplaza la palabra prohibida del hackathon si se llegara a colar."""
    if isinstance(valor, str):
        return _PALABRAS_PROHIBIDAS.sub("super intelligence", valor)
    if isinstance(valor, list):
        return [_limpiar(v) for v in valor]
    if isinstance(valor, dict):
        return {k: _limpiar(v) for k, v in valor.items()}
    return valor


def puestos_de(empresa: dict) -> list:
    """Los puestos se guardan como JSON [{puesto, descripcion}]; acepta el formato viejo con comas."""
    crudo = empresa.get("puestos") or ""
    try:
        lista = json.loads(crudo)
        if isinstance(lista, list):
            return [p for p in lista if isinstance(p, dict) and p.get("puesto")]
    except (ValueError, TypeError):
        pass
    return [{"puesto": p.strip(), "descripcion": ""} for p in crudo.split(",") if p.strip()]


def _contexto_empresa(e: dict) -> str:
    partes = [f"Empresa: {e.get('nombre', '')}"]
    for campo, etiqueta in [("giro", "Giro"), ("descripcion", "Descripción del negocio"), ("ubicacion", "Ubicación")]:
        if e.get(campo):
            partes.append(f"{etiqueta}: {e[campo]}")
    puestos = puestos_de(e)
    if puestos:
        partes.append("Puestos de la empresa (usa SOLO estos):")
        partes += [f"- {p['puesto']}" + (f": {p['descripcion']}" if p.get("descripcion") else "") for p in puestos]
    else:
        partes.append("La empresa no tiene puestos registrados.")
    return "\n".join(partes)


def generar_sop(nombre: str, descripcion: str, empresa: dict):
    """Regresa (datos, es_demo)."""
    if not os.getenv("OPENAI_API_KEY", "").startswith("sk-"):
        datos = copy.deepcopy(EJEMPLO)
        nombres = [p["puesto"] for p in puestos_de(empresa)][:2] or ["Preparador"]
        datos["puestos_involucrados"] = nombres
        for paso in datos["pasos"]:
            paso["responsable"] = nombres[0]
            for rama in paso["ramas"]:
                for sub in rama["pasos"]:
                    sub["responsable"] = nombres[0]
        if nombre:
            datos["nombre"] = nombre
        return datos, True

    from openai import OpenAI

    cliente = OpenAI(timeout=90)
    resp = cliente.chat.completions.create(
        model=MODELO,
        max_completion_tokens=6000,
        response_format={"type": "json_schema", "json_schema": ESQUEMA},
        messages=[
            {"role": "system", "content": SISTEMA},
            {
                "role": "user",
                "content": (
                    f"{_contexto_empresa(empresa)}\n\n"
                    f"Nombre del procedimiento: {nombre}\n\n"
                    f"Descripción del proceso, tal como la explica el dueño:\n\"\"\"\n{descripcion}\n\"\"\""
                ),
            },
        ],
    )
    msg = resp.choices[0].message
    if getattr(msg, "refusal", None):
        raise RuntimeError(f"El modelo rechazó la solicitud: {msg.refusal}")
    if not msg.content:
        raise RuntimeError("La respuesta llegó vacía (intenta de nuevo o sube max_completion_tokens).")
    datos = json.loads(msg.content)
    if nombre:
        datos["nombre"] = nombre
    return _limpiar(datos), False
