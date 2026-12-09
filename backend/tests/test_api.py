from conftest import CONTRASENA_XIMENA, CORREO_XIMENA
from app.seguridad import hashear, verificar_contrasena

LIBRO_VALIDO = {"nombre": "Pedro Páramo", "autor_id": 1, "editorial_id": 1}


def test_la_contrasena_correcta_verifica_contra_su_hash_y_la_incorrecta_no():
    hash_guardado = hashear("una-contrasena-cualquiera")
    assert verificar_contrasena("una-contrasena-cualquiera", hash_guardado) is True
    assert verificar_contrasena("contrasena-equivocada", hash_guardado) is False


def test_login_con_correo_y_contrasena_correctos_responde_200_con_access_token(cliente):
    respuesta = cliente.post("/login", data={"username": CORREO_XIMENA, "password": CONTRASENA_XIMENA})
    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo["access_token"]
    assert cuerpo["token_type"] == "bearer"


def test_login_con_contrasena_incorrecta_responde_401(cliente):
    respuesta = cliente.post("/login", data={"username": CORREO_XIMENA, "password": "contrasena-equivocada"})
    assert respuesta.status_code == 401


def test_crear_libro_con_token_valido_responde_201_con_el_libro_creado(cliente, con_token):
    respuesta = cliente.post("/libros", json=LIBRO_VALIDO, headers=con_token)
    assert respuesta.status_code == 201
    assert respuesta.json()["nombre"] == "Pedro Páramo"


def test_crear_libro_sin_token_responde_401(cliente):
    respuesta = cliente.post("/libros", json=LIBRO_VALIDO)
    assert respuesta.status_code == 401


def test_ver_el_libro_999999_que_no_existe_responde_404(cliente):
    respuesta = cliente.get("/libros/999999")
    assert respuesta.status_code == 404


def test_crear_libro_con_nombre_vacio_aunque_haya_token_responde_422(cliente, con_token):
    respuesta = cliente.post("/libros", json={**LIBRO_VALIDO, "nombre": ""}, headers=con_token)
    assert respuesta.status_code == 422


def test_listar_libros_con_skip_0_y_limit_2_trae_exactamente_2_libros(cliente):
    respuesta = cliente.get("/libros?skip=0&limit=2")
    assert respuesta.status_code == 200
    assert len(respuesta.json()) == 2


def test_listar_libros_con_skip_50_mas_alla_del_final_responde_200_con_lista_vacia(cliente):
    respuesta = cliente.get("/libros?skip=50")
    assert respuesta.status_code == 200
    assert respuesta.json() == []


def test_listar_autores_sin_token_responde_200_con_el_autor_sembrado_y_su_nombre(cliente):
    respuesta = cliente.get("/autores")
    assert respuesta.status_code == 200
    assert respuesta.json() == [{"id": 1, "nombre": "Juan Rulfo"}]


def test_listar_editoriales_sin_token_responde_200_con_la_editorial_sembrada_y_su_nombre(cliente):
    respuesta = cliente.get("/editoriales")
    assert respuesta.status_code == 200
    assert respuesta.json() == [{"id": 1, "nombre": "Fondo de Cultura Económica"}]
