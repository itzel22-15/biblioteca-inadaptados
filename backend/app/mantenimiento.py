"""Crear, borrar y migrar bases de datos de PostgreSQL.

Lo usan iniciar.py (base de desarrollo) y tests/conftest.py (base de pruebas).
Para crear o borrar una base hay que conectarse a otra: se usa "postgres",
la base de mantenimiento que trae toda instalación de PostgreSQL.
"""
from collections.abc import Callable
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def _en_mantenimiento(url: str, sql_de: Callable) -> object:
    """Corre sql_de(conexion, nombre_citado, nombre) conectado a la base "postgres"."""
    destino = make_url(url)
    motor = create_engine(destino.set(database="postgres"), isolation_level="AUTOCOMMIT")
    try:
        with motor.connect() as conexion:
            citado = motor.dialect.identifier_preparer.quote(destino.database)
            return sql_de(conexion, citado, destino.database)
    finally:
        motor.dispose()


def crear_base_si_no_existe(url: str) -> bool:
    """Crea la base de la URL si no existe. Devuelve True si la creó."""

    def crear(conexion, citado, nombre):
        existe = conexion.scalar(text("SELECT 1 FROM pg_database WHERE datname = :nombre"), {"nombre": nombre})
        if existe:
            return False
        conexion.execute(text(f"CREATE DATABASE {citado}"))
        return True

    return _en_mantenimiento(url, crear)


def borrar_base(url: str) -> None:
    """Borra la base de la URL con todos sus datos, aunque tenga conexiones abiertas."""
    _en_mantenimiento(url, lambda conexion, citado, _: conexion.execute(text(f"DROP DATABASE IF EXISTS {citado} WITH (FORCE)")))


def migrar(url: str) -> None:
    """alembic upgrade head sobre la base de la URL."""
    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", url.replace("%", "%%"))
    command.upgrade(config, "head")
