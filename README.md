# Biblioteca Inadaptados

API para administrar el catálogo de una biblioteca: libros, autores, editoriales, usuarios y préstamos. Cualquiera puede consultar el catálogo; para crear, editar o borrar libros, una bibliotecaria tiene que iniciar sesión y mandar su token (JWT).

Hecha con FastAPI, SQLAlchemy 2, Alembic y PostgreSQL.

## Requisitos

- **Python 3.14** o más nuevo.
- **PostgreSQL** corriendo en tu computadora (cualquier versión 13 o más nueva), con un usuario que pueda crear bases de datos. El usuario `postgres` que se crea al instalarlo sirve.

## Instalación

Desde la carpeta del proyecto:

1. **Crea el entorno virtual:**
   ```
   python -m venv .venv
   ```
2. **Instala las dependencias** con el Python del entorno:
   - Windows: `.venv\Scripts\python -m pip install -r backend\requirements.txt`
   - macOS y Linux: `.venv/bin/python -m pip install -r backend/requirements.txt`
3. **Configura `backend/.env`.** La primera vez que corras `iniciar.py` lo crea a partir de `backend/.env.example`, con una `CLAVE_SECRETA` aleatoria. Ábrelo y pon tu usuario y contraseña de PostgreSQL en las dos URL (ver [Variables del .env](#variables-del-env)).
4. **Arranca:**
   ```
   python iniciar.py
   ```

## Cómo correrlo

```
python iniciar.py
```

Crea la base si no existe, aplica las migraciones (`alembic upgrade head`), siembra los datos de ejemplo si la base está vacía y levanta la API:

| | |
|---|---|
| Página web (catálogo y panel) | http://127.0.0.1:8000/ |
| Documentación interactiva | http://127.0.0.1:8000/docs |

Se apaga con **Ctrl+C**. Puedes correrlo con el Python del sistema: si le faltan paquetes, se vuelve a lanzar solo con el de `.venv`.

Para empezar de cero, borrando la base de desarrollo y todos sus datos (te pide confirmación):

```
python iniciar.py --desde-cero
```

La bibliotecaria sembrada es Ximena Ruvalcaba; su correo y su contraseña son los de `CORREO_BIBLIOTECARIA` y `CONTRASENA_BIBLIOTECARIA` en tu `backend/.env`. En la página web, **Iniciar sesión** con ellos abre el panel para dar de alta, editar y dar de baja libros. Para probar la API a mano, entra a `/docs`, usa el botón **Authorize** con ese correo como `username`, y luego prueba las rutas protegidas.

## Cómo probarlo

Desde `backend/`, con el Python del entorno:

```
python -m pytest
```

Las pruebas usan su propia base (`URL_BASE_DE_PRUEBAS`): la crean si no existe, le aplican las migraciones y la siembran con sus propios datos. No dependen de que hayas corrido `iniciar.py`, ni tocan tu base de desarrollo. Cada prueba se deshace al terminar, así que puedes correrlas las veces que quieras, también con la API levantada.

Una sola prueba: `python -m pytest tests/test_api.py::<nombre_de_la_prueba>`.

## Variables del .env

Viven en `backend/.env`, que no se sube a git. La plantilla es `backend/.env.example`.

| Variable | Para qué sirve | Ejemplo |
|---|---|---|
| `URL_BASE_DE_DATOS` | Base de desarrollo, la que usa la API | `postgresql+psycopg://postgres:TU_CONTRASEÑA@localhost:5432/biblioteca` |
| `URL_BASE_DE_PRUEBAS` | Base de las pruebas; tiene que ser distinta de la de desarrollo | `postgresql+psycopg://postgres:TU_CONTRASEÑA@localhost:5432/biblioteca_pruebas` |
| `CLAVE_SECRETA` | Firma los tokens. Aleatoria y de al menos 32 caracteres | `python -c "import secrets; print(secrets.token_hex(32))"` |
| `MINUTOS_VIGENCIA` | Minutos que dura un token (por omisión, 30) | `30` |
| `CORREO_BIBLIOTECARIA` | Correo de la bibliotecaria que se siembra | `ximena@inadaptados.mx` |
| `CONTRASENA_BIBLIOTECARIA` | Su contraseña; se guarda hasheada con bcrypt | `una-contraseña-larga` |

## Estructura

```
├── iniciar.py            # prepara todo y levanta la API
├── README.md · CLAUDE.md
├── docs/
└── backend/
    ├── app/              # la API: rutas, modelos, esquemas, seguridad, configuración
    │   └── web/          # la página: index.html, app.js, estilos.css (sin build)
    ├── alembic/ · alembic.ini   # migraciones
    ├── semilla.py        # datos de ejemplo y la bibliotecaria
    ├── tests/
    ├── requirements.txt
    └── .env.example
```

## API

| Método y ruta | Token | Qué hace |
|---|---|---|
| `GET /salud` | no | Comprueba que la API responde |
| `POST /login` | no | Formulario con `username` (correo) y `password`; devuelve `access_token` |
| `GET /libros` | no | Lista ordenada por id. Filtro `autor_id`; tandas con `skip` (≥ 0) y `limit` (1–100, por omisión 10) |
| `GET /libros/{id}` | no | Un libro, o 404 |
| `GET /autores` | no | Todos los autores, ordenados por id |
| `GET /editoriales` | no | Todas las editoriales, ordenadas por id |
| `POST /libros` | sí | Crea un libro (201) |
| `PUT /libros/{id}` | sí | Reemplaza un libro |
| `DELETE /libros/{id}` | sí | Borra un libro (204); 409 si tiene préstamos |

Cualquier otra ruta la sirve la página web (`backend/app/web/`), montada en `/` después de las rutas de la API.

## Si algo falla

- **"No pude conectarme a PostgreSQL"**: revisa que PostgreSQL esté corriendo y que el usuario y la contraseña de las URL en `backend/.env` sean los tuyos.
- **"Hay un problema en backend/.env"**: falta una variable o tiene un valor inválido; el mensaje dice cuál.
- **Windows con Control de aplicaciones inteligente**: si al importar SQLAlchemy aparece "Una directiva de Control de aplicaciones bloqueó este archivo", reinstálalo sin sus partes compiladas (en Git Bash):
  ```
  DISABLE_SQLALCHEMY_CEXT=1 .venv/Scripts/python.exe -m pip install --force-reinstall --no-deps --no-binary sqlalchemy "sqlalchemy==2.1.9"
  ```
  y corre las herramientas como `python -m alembic`, `python -m pytest`, porque sus `.exe` también quedan bloqueados.
