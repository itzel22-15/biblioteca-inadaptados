# Contrato de la API — Biblioteca Inadaptados

Base: `http://127.0.0.1:8000`. JSON en UTF-8. Los ids son enteros. Las rutas con token piden la cabecera
`Authorization: Bearer <access_token>`. El token vence a los 30 minutos (valor por omisión de `MINUTOS_VIGENCIA`).
Todos los errores traen `{"detail": ...}`: un texto en 400, 401, 404 y 409, y una lista en 422.

## Objetos

- **Libro**: `{"id": 1, "nombre": "Libro 1", "autor_id": 1, "editorial_id": 1}`
- **Autor** y **Editorial**: `{"id": 1, "nombre": "Juan Rulfo"}`
- **LibroEntrada** (cuerpo de POST y PUT, los tres campos son obligatorios): `nombre` texto de 1 a 200
  caracteres, no solo espacios; `autor_id` y `editorial_id` enteros ≥ 1 que existan.

## Endpoints

| Método y ruta | Token | Recibe | Devuelve |
|---|---|---|---|
| `GET /salud` | no | nada | 200 `{"mensaje": "Biblioteca Inadaptados, en línea"}` |
| `POST /login` | no | formulario `application/x-www-form-urlencoded`: `username` (correo), `password` | 200 `{"access_token": "eyJhbGciOi...", "token_type": "bearer"}` |
| `GET /autores` | no | nada | 200 lista de Autor ordenada por id: `[{"id": 1, "nombre": "Juan Rulfo"}]` |
| `GET /editoriales` | no | nada | 200 lista de Editorial ordenada por id: `[{"id": 1, "nombre": "Fondo de Cultura Económica"}]` |
| `GET /libros` | no | query opcional: `autor_id` (entero), `skip` (≥ 0, por omisión 0), `limit` (1 a 100, por omisión 10) | 200 lista de Libro ordenada por id; el filtro `autor_id` se aplica antes de `skip`/`limit`. Fuera de rango da `[]` |
| `GET /libros/{id}` | no | nada | 200 Libro |
| `POST /libros` | sí | JSON LibroEntrada, p. ej. `{"nombre": "Pedro Páramo", "autor_id": 1, "editorial_id": 1}` | 201 Libro creado (el id lo asigna la base): `{"id": 16, "nombre": "Pedro Páramo", "autor_id": 1, "editorial_id": 1}` |
| `PUT /libros/{id}` | sí | JSON LibroEntrada (reemplaza el libro completo) | 200 Libro actualizado |
| `DELETE /libros/{id}` | sí | nada | 204 sin cuerpo |

`GET /libros` no dice cuántos libros hay en total: para saber si hay más página, pide otra y mira si llega vacía.

## Errores

| Código | Dónde | `detail` exacto |
|---|---|---|
| 400 | POST, PUT `/libros` | `"No existe un autor con este id: 99"` · `"No existe una editorial con ese id: 99"` |
| 401 | `POST /login` | `"Correo o contraseña incorrectos"` |
| 401 | POST, PUT, DELETE `/libros` sin cabecera | `"Not authenticated"` |
| 401 | ídem con token mal formado, vencido o de un correo que ya no existe | `"Token inválido o vencido"` |
| 404 | GET, PUT, DELETE `/libros/{id}` | `"No existe un libro con id 999999"` |
| 409 | `DELETE /libros/{id}` | `"El libro 2 tiene 1 préstamos"` |
| 422 | cualquier ruta con datos inválidos | lista de errores de validación (ver abajo) |

Las rutas con token revisan el token primero (401, aun si el cuerpo es inválido), luego los datos (422), el libro (404)
y las referencias (400).
Las 401 traen la cabecera `WWW-Authenticate: Bearer`.

Formato de 422 (mensajes de Pydantic, en inglés), un elemento por campo con error; `loc` dice dónde:

```json
{"detail": [{"type": "string_too_short", "loc": ["body", "nombre"],
  "msg": "String should have at least 1 character", "input": "", "ctx": {"min_length": 1}}]}
```

| Caso | `loc` | `msg` |
|---|---|---|
| `nombre` vacío | `body, nombre` | `String should have at least 1 character` |
| `nombre` solo espacios | `body, nombre` | `Value error, El nombre no puede ser solo espacios` |
| `nombre` de más de 200 | `body, nombre` | `String should have at most 200 characters` |
| `autor_id` o `editorial_id` < 1 | `body, autor_id` | `Input should be greater than or equal to 1` |
| falta un campo del cuerpo o del login | `body, autor_id` / `body, username` | `Field required` |
| `limit` fuera de 1–100 | `query, limit` | `Input should be greater than or equal to 1` / `... less than or equal to 100` |
| `skip` < 0 | `query, skip` | `Input should be greater than or equal to 0` |
| id o `autor_id` no numérico | `path, libro_id` / `query, autor_id` | `Input should be a valid integer, unable to parse string as an integer` |

La API no configura CORS: un front servido desde otro origen (otro puerto) no podrá llamarla desde el navegador.
