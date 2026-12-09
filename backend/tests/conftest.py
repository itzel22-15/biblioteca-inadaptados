"""Las pruebas usan su propia base de PostgreSQL: URL_BASE_DE_PRUEBAS en backend/.env.

Antes de la primera prueba, la base se crea si no existe, se migra con Alembic
(upgrade head) y se siembra si está vacía. Cada prueba corre dentro de una
transacción que se deshace al terminar, así que lo que una prueba crea o borra
no le llega a la siguiente ni a la próxima vez que corras pytest.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app import modelos
from app.api import app
from app.basedatos import obtener_sesion
from app.config import configuracion
from app.mantenimiento import crear_base_si_no_existe, migrar
from app.seguridad import hashear

URL_PRUEBAS = configuracion.url_base_de_pruebas
CORREO_XIMENA = configuracion.correo_bibliotecaria
CONTRASENA_XIMENA = configuracion.contrasena_bibliotecaria

# Datos fijos de las pruebas, independientes de los de ejemplo de semilla.py:
# un autor, una editorial y 15 libros.
LIBROS_SEMBRADOS = 15


def _misma_base(url_a: str, url_b: str) -> bool:
    a, b = make_url(url_a), make_url(url_b)
    return (a.host, a.port, a.database) == (b.host, b.port, b.database)


if _misma_base(URL_PRUEBAS, configuracion.url_base_de_datos):
    raise pytest.UsageError(
        "URL_BASE_DE_PRUEBAS apunta a la misma base que URL_BASE_DE_DATOS. "
        "Usa otra base para las pruebas (por ejemplo biblioteca_pruebas) en backend/.env."
    )


def sembrar_datos_de_prueba(sesion: Session) -> None:
    if sesion.query(modelos.Libro).count() > 0:
        return
    rulfo = modelos.Autor(nombre="Juan Rulfo")
    fce = modelos.Editorial(nombre="Fondo de Cultura Económica")
    sesion.add_all([rulfo, fce])
    sesion.flush()
    for i in range(LIBROS_SEMBRADOS):
        sesion.add(modelos.Libro(nombre=f"Libro {i + 1}", autor_id=rulfo.id, editorial_id=fce.id))
    sesion.add(
        modelos.Bibliotecario(
            nombre="Ximena Ruvalcaba",
            turno="matutino",
            correo=CORREO_XIMENA,
            contrasena_hash=hashear(CONTRASENA_XIMENA),
        )
    )
    sesion.commit()


@pytest.fixture(scope="session")
def motor_de_pruebas():
    crear_base_si_no_existe(URL_PRUEBAS)
    migrar(URL_PRUEBAS)
    motor = create_engine(URL_PRUEBAS)
    with Session(motor) as sesion:
        sembrar_datos_de_prueba(sesion)
    yield motor
    motor.dispose()


@pytest.fixture
def cliente(motor_de_pruebas):
    conexion = motor_de_pruebas.connect()
    transaccion = conexion.begin()
    # Los commit() de la API solo cierran un savepoint; la transacción de
    # afuera se deshace al final de la prueba.
    sesion = Session(bind=conexion, join_transaction_mode="create_savepoint")

    def obtener_sesion_de_prueba():
        yield sesion

    app.dependency_overrides[obtener_sesion] = obtener_sesion_de_prueba
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.clear()
        sesion.close()
        transaccion.rollback()
        conexion.close()


@pytest.fixture
def con_token(cliente):
    respuesta = cliente.post("/login", data={"username": CORREO_XIMENA, "password": CONTRASENA_XIMENA})
    assert respuesta.status_code == 200
    return {"Authorization": f"Bearer {respuesta.json()['access_token']}"}
