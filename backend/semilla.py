"""Siembra datos de ejemplo y la bibliotecaria en la base de desarrollo.

Las tablas las crea Alembic; aquí solo se insertan datos. Se puede correr las
veces que sea: si ya hay libros, no vuelve a sembrar. El correo y la contraseña
de la bibliotecaria vienen de backend/.env.
"""
from sqlalchemy.orm import Session

from app.basedatos import Sesion
from app.catalogo import Catalogo
from app.config import configuracion
from app.modelos import Autor, Bibliotecario, Editorial
from app.seguridad import hashear


def sembrar(sesion: Session) -> bool:
    """Siembra si la base no tiene libros. Devuelve True si sembró."""
    catalogo = Catalogo(sesion)
    if catalogo.total_libros() > 0:
        return False

    rulfo = Autor(nombre="Juan Rulfo")
    garro = Autor(nombre="Elena Garro")
    fce = Editorial(nombre="Fondo de Cultura Económica")
    mortiz = Editorial(nombre="Joaquín Mortiz")
    bibliotecaria = Bibliotecario(
        nombre="Ximena Ruvalcaba",
        turno="matutino",
        correo=configuracion.correo_bibliotecaria,
        contrasena_hash=hashear(configuracion.contrasena_bibliotecaria),
    )
    sesion.add_all([rulfo, garro, fce, mortiz, bibliotecaria])
    sesion.commit()

    catalogo.agregar_libro("Pedro Páramo", rulfo.id, fce.id)
    catalogo.agregar_libro("El llano en llamas", rulfo.id, fce.id)
    catalogo.agregar_libro("Los recuerdos del porvenir", garro.id, mortiz.id)
    return True


def main() -> None:
    with Sesion() as sesion:
        catalogo = Catalogo(sesion)
        if not sembrar(sesion):
            print(f"La base ya tiene {catalogo.total_libros()} libros; no siembro de nuevo.")
            return
        print("Bibliotecaria sembrada:", configuracion.correo_bibliotecaria)
        for libro in catalogo.listar_libros():
            print(libro)
        print("Libros en el catálogo:", catalogo.total_libros())


if __name__ == "__main__":
    main()
