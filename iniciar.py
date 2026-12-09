"""Deja lista la Biblioteca Inadaptados y levanta la API.

    python iniciar.py                # prepara lo que falte y levanta la API
    python iniciar.py --desde-cero   # además borra y recrea la base de desarrollo

Funciona igual en Windows, macOS y Linux. Si lo corres con un Python que no
tiene las dependencias y existe .venv, se vuelve a lanzar con el Python de .venv.
"""
import argparse
import re
import secrets
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
BACKEND = RAIZ / "backend"
ARCHIVO_ENV = BACKEND / ".env"
EJEMPLO_ENV = BACKEND / ".env.example"
VENV = RAIZ / ".venv"
HOST = "127.0.0.1"
PUERTO = 8000


def leer_argumentos() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Prepara la base de datos y levanta la API de la biblioteca.")
    parser.add_argument(
        "--desde-cero",
        action="store_true",
        help="borra y vuelve a crear la base de desarrollo (pide confirmación)",
    )
    return parser.parse_args()


def python_de_venv() -> Path | None:
    for candidato in (VENV / "Scripts" / "python.exe", VENV / "bin" / "python"):
        if candidato.exists():
            return candidato
    return None


def asegurar_dependencias() -> None:
    """Si a este Python le faltan paquetes, se relanza con el de .venv o explica qué hacer."""
    try:
        import alembic, fastapi, psycopg, pydantic_settings, sqlalchemy, uvicorn  # noqa: F401, E401
        return
    except ImportError as error:
        falta = error.name or str(error)

    python_venv = python_de_venv()
    ya_en_venv = Path(sys.prefix).resolve() == VENV.resolve()
    if python_venv and not ya_en_venv:
        print(f"Este Python no tiene las dependencias; uso el de .venv ({python_venv}).")
        proceso = subprocess.Popen([str(python_venv), str(Path(__file__).resolve()), *sys.argv[1:]])
        while True:
            try:
                sys.exit(proceso.wait())
            except KeyboardInterrupt:
                pass  # el Ctrl+C también le llega a la API; esperamos a que termine de apagarse

    sys.exit(
        f"Falta instalar dependencias (no encuentro {falta}).\n"
        "Sigue los pasos de instalación de README.md."
    )


def asegurar_env() -> None:
    """Si no existe backend/.env, lo copia de .env.example con una CLAVE_SECRETA aleatoria."""
    if ARCHIVO_ENV.exists():
        return
    texto = EJEMPLO_ENV.read_text(encoding="utf-8")
    texto = re.sub(r"^CLAVE_SECRETA=.*$", f"CLAVE_SECRETA={secrets.token_hex(32)}", texto, flags=re.MULTILINE)
    ARCHIVO_ENV.write_text(texto, encoding="utf-8")
    print(
        "\n*** No existía backend/.env: lo creé a partir de backend/.env.example,\n"
        "*** con una CLAVE_SECRETA aleatoria nueva.\n"
        "*** Revísalo: pon tu usuario y contraseña de PostgreSQL en las dos URL\n"
        "*** y la contraseña que quieras para la bibliotecaria.\n"
    )


def confirmar(pregunta: str) -> bool:
    try:
        return input(f"{pregunta} [s/N] ").strip().lower() in ("s", "si", "sí")
    except EOFError:
        return False


def main() -> None:
    argumentos = leer_argumentos()
    asegurar_dependencias()
    asegurar_env()

    sys.path.insert(0, str(BACKEND))
    from pydantic import ValidationError

    try:
        from app.config import configuracion
    except ValidationError as error:
        sys.exit(f"Hay un problema en backend/.env:\n{error}")

    import uvicorn
    from sqlalchemy.engine import make_url
    from sqlalchemy.exc import OperationalError

    from app import mantenimiento
    from app.basedatos import Sesion
    from semilla import sembrar

    url = configuracion.url_base_de_datos
    nombre = make_url(url).database

    try:
        if argumentos.desde_cero:
            if not confirmar(f"Esto BORRA la base '{nombre}' con todos sus datos. ¿Seguro?"):
                sys.exit("Cancelado; no borré nada.")
            mantenimiento.borrar_base(url)
            print(f"Base '{nombre}' borrada.")

        if mantenimiento.crear_base_si_no_existe(url):
            print(f"Base '{nombre}' creada.")
        else:
            print(f"Base '{nombre}' ya existía.")

        mantenimiento.migrar(url)
        print("Migraciones aplicadas (alembic upgrade head).")

        with Sesion() as sesion:
            if sembrar(sesion):
                print(f"Base sembrada: libros de ejemplo y {configuracion.correo_bibliotecaria}.")
            else:
                print("La base ya tenía datos; no sembré.")
    except OperationalError as error:
        sys.exit(
            f"No pude conectarme a PostgreSQL:\n  {error.orig}\n"
            "¿Está corriendo PostgreSQL? ¿El usuario y la contraseña de URL_BASE_DE_DATOS en backend/.env son correctos?"
        )

    direccion = f"http://{HOST}:{PUERTO}"
    print(
        f"\nBiblioteca Inadaptados en línea:\n"
        f"  Página web     {direccion}/\n"
        f"  Documentación  {direccion}/docs\n"
        f"  Salud          {direccion}/salud\n"
        f"Ctrl+C para apagar.\n",
        flush=True,
    )
    uvicorn.run("app.api:app", host=HOST, port=PUERTO, app_dir=str(BACKEND))
    print("API apagada.")


if __name__ == "__main__":
    main()
