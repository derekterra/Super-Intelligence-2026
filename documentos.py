"""
Módulo 2: borradores de reglamento interior y estándares para empleados.
Todo documento es un BORRADOR para revisión con abogado o contador, nunca un documento legal final.
"""
import copy
import json
import os

from prompts import _limpiar, _modo_estricto, _obj, puestos_de

MODELO = os.getenv("MODELO", "gpt-4.1-mini")

TIPOS = {
    "reglamento": "Reglamento interior de trabajo",
    "conducta": "Código de conducta",
    "uniforme": "Política de uniforme e imagen personal",
    "horarios": "Política de horarios y asistencia",
    "induccion": "Manual de inducción",
}

SISTEMA_DOC = """Eres un consultor en recursos humanos y derecho laboral mexicano que ayuda a PyMEs
a redactar BORRADORES de documentos internos para sus empleados. Tus borradores serán revisados
por un abogado o contador antes de usarse; nunca los presentes como documentos legales finales.

REGLAS OBLIGATORIAS
1. Usa las respuestas del dueño y el giro del negocio. Si falta un dato necesario, NO lo inventes:
   escribe un marcador visible como "[definir: hora de entrada]" y agrega el tema a "puntos_revisar".
2. Respeta la Ley Federal del Trabajo (LFT). En particular:
   - No incluyas multas a los trabajadores (están prohibidas, art. 107 LFT).
   - Las suspensiones disciplinarias no pueden exceder de 8 días y la persona trabajadora debe
     ser oída antes de aplicarse (art. 423, fr. X).
   - Jornada diurna máxima de 8 horas; al menos un día de descanso por cada seis de trabajo.
   - Si una respuesta del dueño contradice la ley, NO la incluyas tal cual: redacta la versión
     que sí cumple y explica la diferencia en "puntos_revisar".
3. Si el tipo es "Reglamento interior de trabajo", cubre el contenido del art. 423 LFT: horas de
   entrada y salida, tiempo de comida y reposo; lugar y momento de inicio y término de la jornada;
   días y horas de limpieza de equipo e instalaciones; días y lugares de pago; uso de asientos;
   prevención de riesgos y primeros auxilios; protección de menores y de trabajadoras embarazadas;
   exámenes médicos; permisos y licencias; disposiciones disciplinarias y su procedimiento.
   Incluye un capítulo sobre prevención de la discriminación, la violencia y el acoso u
   hostigamiento sexual. En "puntos_revisar" incluye siempre: que debe formularse por una
   comisión mixta de representantes de los trabajadores y del patrón, y depositarse ante el
   Centro Federal de Conciliación y Registro Laboral.
4. Los demás documentos (código de conducta, uniforme, horarios, inducción) son políticas
   internas: redáctalos claros, prácticos y adaptados al giro, sin exceder lo que permite la LFT.
5. Organiza en capítulos con artículos cortos (1 a 4 oraciones cada uno). Usa "persona
   trabajadora" y lenguaje respetuoso. Cita artículos de la LFT solo cuando estés seguro.
6. "puntos_revisar": de 3 a 8 temas concretos que el abogado o contador debe validar.
7. Español de México, claro, sin tecnicismos innecesarios.
8. NUNCA escribas las palabras "IA", "inteligencia artificial", "AI" ni menciones que eres un modelo.
"""

_TXT = {"type": "string"}
ESQUEMA_DOC = {
    "name": "documento_borrador",
    "strict": True,
    "schema": _obj({
        "titulo": _TXT,
        "introduccion": _TXT,
        "capitulos": {"type": "array", "items": _obj({
            "titulo": _TXT,
            "articulos": {"type": "array", "items": _obj({"titulo": _TXT, "texto": _TXT})},
        })},
        "puntos_revisar": {"type": "array", "items": _TXT},
    }),
}
_modo_estricto(ESQUEMA_DOC["schema"])


def _r(respuestas, clave, por_defecto):
    valor = respuestas.get(clave)
    if isinstance(valor, list):
        valor = ", ".join(v for v in valor if v)
    return (valor or "").strip() or por_defecto


def _demo(tipo, respuestas, empresa):
    """Borrador de ejemplo armado con las respuestas (sin API key)."""
    nombre = empresa.get("nombre", "la empresa")
    horario = _r(respuestas, "horario", "[definir: horario de entrada y salida]")
    comida = _r(respuestas, "comida", "[definir: tiempo para comer y descansar]")
    descanso = _r(respuestas, "descanso", "[definir: día de descanso semanal]")
    tolerancia = _r(respuestas, "tolerancia", "[definir: minutos de tolerancia]")
    pago = _r(respuestas, "pago", "[definir: periodicidad y forma de pago]")
    uniforme = _r(respuestas, "uniforme", "[definir: uniforme y equipo]")
    higiene = _r(respuestas, "higiene", "[definir: reglas de higiene y seguridad]")
    prohibido = _r(respuestas, "prohibido", "[definir: conductas no permitidas]")
    valores = _r(respuestas, "valores", "respeto, puntualidad y limpieza")
    primer = _r(respuestas, "primer_dia", "[definir: temas de la primera semana]")
    a = lambda t, x: {"titulo": t, "texto": x}  # noqa: E731

    disciplina = {"titulo": "Medidas disciplinarias", "articulos": [
        a("Conductas no permitidas", f"En {nombre} no se permite: {prohibido}."),
        a("Medidas aplicables", "Según la gravedad, se aplicará amonestación verbal, amonestación por escrito o suspensión sin goce de sueldo de hasta 8 días. No se aplicarán multas."),
        a("Derecho a ser oído", "Antes de aplicar cualquier medida, la persona trabajadora será escuchada y podrá presentar las pruebas que considere."),
    ]}
    acoso = {"titulo": "Prevención de la discriminación, la violencia y el acoso", "articulos": [
        a("Cero tolerancia", "Queda prohibida toda forma de discriminación, violencia, acoso u hostigamiento sexual entre cualquier persona de la empresa."),
        a("Denuncia", "Cualquier persona puede reportar estas conductas con [definir: responsable o canal de denuncia], quien atenderá el caso con confidencialidad y sin represalias."),
    ]}

    if tipo == "reglamento":
        capitulos = [
            {"titulo": "Disposiciones generales", "articulos": [
                a("Objeto", f"Este reglamento establece las disposiciones obligatorias para las personas trabajadoras y para {nombre} en el desarrollo de los trabajos."),
                a("Aplicación", "Aplica a todas las personas trabajadoras desde su ingreso y se dará a conocer a cada una."),
            ]},
            {"titulo": "Jornada, comidas y descansos", "articulos": [
                a("Horario", f"El horario de trabajo es: {horario}. La jornada diurna no excederá de 8 horas."),
                a("Tiempo para comer y reposo", f"Las personas trabajadoras cuentan con {comida}."),
                a("Descanso semanal", f"El día de descanso es: {descanso}. Por cada seis días de trabajo se disfruta al menos uno de descanso con goce de salario."),
                a("Puntualidad", f"Se cuenta con una tolerancia de {tolerancia} para el registro de entrada."),
                a("Inicio y término de la jornada", "La jornada inicia y termina en [definir: lugar de registro], con [definir: reloj checador o lista]."),
            ]},
            {"titulo": "Pago del salario", "articulos": [
                a("Días y lugar de pago", f"El salario se paga {pago}, en día laborable y durante la jornada."),
            ]},
            {"titulo": "Limpieza, higiene y seguridad", "articulos": [
                a("Uniforme y equipo", f"Es obligatorio usar: {uniforme}."),
                a("Reglas de higiene", f"{higiene}."),
                a("Limpieza de equipo e instalaciones", "La limpieza de equipo y áreas de trabajo se realiza [definir: días y horarios de limpieza]."),
                a("Prevención de riesgos y primeros auxilios", "Se contará con botiquín y se capacitará al personal en prevención de riesgos y primeros auxilios."),
                a("Uso de asientos", "Se proporcionarán asientos o sillas con respaldo para que las personas trabajadoras puedan descansar durante la jornada cuando la naturaleza del trabajo lo permita."),
            ]},
            {"titulo": "Exámenes médicos, permisos y protección especial", "articulos": [
                a("Exámenes médicos", "Las personas trabajadoras se someterán a los exámenes médicos que se determinen, en [definir: periodicidad]."),
                a("Permisos", "Los permisos se solicitan con [definir: anticipación] a [definir: responsable]."),
                a("Trabajadoras embarazadas y menores", "Se protegerá a las trabajadoras embarazadas y no se asignarán labores peligrosas o insalubres a menores de edad, conforme a la ley."),
            ]},
            disciplina, acoso,
        ]
        puntos = [
            "Formular el reglamento por una comisión mixta de representantes de los trabajadores y del patrón.",
            "Depositar el reglamento ante el Centro Federal de Conciliación y Registro Laboral.",
            "Validar horarios, tiempo extra y descansos frente a la LFT.",
            "Definir los marcadores [definir: …] que quedaron pendientes.",
        ]
    elif tipo == "conducta":
        capitulos = [
            {"titulo": "Nuestros valores", "articulos": [a("Lo que nos distingue", f"En {nombre} trabajamos con {valores}.")]},
            {"titulo": "Trato con clientes y compañeros", "articulos": [
                a("Atención al cliente", "Saludamos, escuchamos y resolvemos con amabilidad y honestidad."),
                a("Trabajo en equipo", "Nos apoyamos, compartimos información y respetamos las funciones de cada puesto."),
            ]},
            disciplina, acoso,
        ]
        puntos = ["Validar las medidas disciplinarias con la LFT.", "Definir el canal de denuncia y su responsable."]
    elif tipo == "uniforme":
        capitulos = [
            {"titulo": "Uniforme y equipo", "articulos": [
                a("Uso obligatorio", f"Durante la jornada se usa: {uniforme}."),
                a("Cuidado y reposición", "El uniforme se mantiene limpio y en buen estado; la reposición se hará [definir: periodicidad y quién la cubre]."),
            ]},
            {"titulo": "Higiene personal", "articulos": [a("Reglas", f"{higiene}.")]},
        ]
        puntos = ["Confirmar quién cubre el costo del uniforme.", "Validar requisitos sanitarios aplicables al giro."]
    elif tipo == "horarios":
        capitulos = [
            {"titulo": "Jornada y turnos", "articulos": [
                a("Horario", f"El horario es: {horario}."),
                a("Comida y descanso", f"Se cuenta con {comida}."),
                a("Descanso semanal", f"El descanso es: {descanso}."),
            ]},
            {"titulo": "Asistencia y puntualidad", "articulos": [
                a("Tolerancia", f"La tolerancia de entrada es de {tolerancia}."),
                a("Faltas", "Toda falta se avisa con anticipación a [definir: responsable] y se justifica con comprobante cuando aplique."),
            ]},
        ]
        puntos = ["Validar horas extra y su pago conforme a la LFT.", "Revisar que ninguna jornada exceda los límites legales."]
    else:  # induccion
        capitulos = [
            {"titulo": "Bienvenida", "articulos": [a("Quiénes somos", f"Bienvenida a {nombre}. Nos distinguimos por {valores}.")]},
            {"titulo": "Tu primera semana", "articulos": [
                a("Lo que aprenderás", f"{primer}."),
                a("Uniforme e higiene", f"Usa {uniforme}. {higiene}."),
                a("Horario", f"Tu horario es: {horario}."),
            ]},
        ]
        puntos = ["Revisar que el manual sea coherente con el contrato individual de trabajo."]
    return {
        "titulo": f"{TIPOS[tipo]} de {nombre}",
        "introduccion": f"Este documento reúne las reglas y estándares de {nombre}. Es un borrador para revisión con abogado o contador.",
        "capitulos": capitulos,
        "puntos_revisar": puntos,
    }


def generar_documento(tipo: str, respuestas: dict, preguntas: dict, empresa: dict):
    """Regresa (contenido, es_demo)."""
    if tipo not in TIPOS:
        raise ValueError("Tipo de documento no válido")
    if not os.getenv("OPENAI_API_KEY", "").startswith("sk-"):
        return copy.deepcopy(_demo(tipo, respuestas, empresa)), True

    from openai import OpenAI

    lineas = []
    for clave, valor in respuestas.items():
        if isinstance(valor, list):
            valor = ", ".join(valor)
        if str(valor).strip():
            lineas.append(f"- {preguntas.get(clave, clave)}: {valor}")
    puestos = ", ".join(p["puesto"] for p in puestos_de(empresa)) or "no registrados"
    contexto = (
        f"Empresa: {empresa.get('nombre', '')}\nGiro: {empresa.get('giro', '')}\n"
        f"Descripción: {empresa.get('descripcion', '')}\nUbicación: {empresa.get('ubicacion', '')}\nPuestos: {puestos}\n\n"
        f"Documento a redactar: {TIPOS[tipo]}\n\nRespuestas del dueño:\n" + ("\n".join(lineas) or "- (sin respuestas)")
    )
    resp = OpenAI(timeout=120).chat.completions.create(
        model=MODELO,
        max_completion_tokens=8000,
        response_format={"type": "json_schema", "json_schema": ESQUEMA_DOC},
        messages=[{"role": "system", "content": SISTEMA_DOC}, {"role": "user", "content": contexto}],
    )
    msg = resp.choices[0].message
    if getattr(msg, "refusal", None):
        raise RuntimeError(f"El modelo rechazó la solicitud: {msg.refusal}")
    if not msg.content:
        raise RuntimeError("La respuesta llegó vacía. Intenta de nuevo.")
    return _limpiar(json.loads(msg.content)), False
