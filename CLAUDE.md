# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

"Biblioteca Inadaptados": a small library-management backend (a learning project). It uses SQLAlchemy 2 ORM on PostgreSQL, a FastAPI REST layer, Alembic for migrations, pydantic-settings for configuration, and bcrypt + python-jose for JWT auth. All identifiers, messages and comments are in **Spanish**; keep new code in Spanish to match (e.g. `sesion`, `libro`, `bibliotecario`, `obtener_sesion`). `README.md` is the human-facing guide (install, run, test, `.env` table, endpoint table); keep it in step when commands, variables or routes change.

Layout: `iniciar.py` at the root; everything else runnable lives in `backend/`. The API is the package `backend/app/`, whose modules import each other absolutely (`from app.modelos import ...`), so `backend/` must be on `sys.path`. `pytest.ini`, `alembic.ini` (`prepend_sys_path = %(here)s`) and `iniciar.py` take care of that. `docs/` is empty for now. `.venv/` stays at the repo root.

## Configuration and secrets

- `backend/app/config.py`: `Configuracion(BaseSettings)` reads `backend/.env` by absolute path, so the working directory doesn't matter. Real environment variables override the file. Field names are lowercase (`configuracion.url_base_de_datos`); the env names are uppercase (`URL_BASE_DE_DATOS`). Variables: `URL_BASE_DE_DATOS`, `URL_BASE_DE_PRUEBAS`, `CLAVE_SECRETA` (at least 32 characters, and the `.env.example` placeholder is rejected), `MINUTOS_VIGENCIA` (default 30), `CORREO_BIBLIOTECARIA`, `CONTRASENA_BIBLIOTECARIA`.
- The module-level instance `configuracion` is created on import, so importing almost anything in `app` fails with a `ValidationError` if `.env` is missing or invalid.
- No secrets in code, tests, docs or `alembic/env.py`: always read them from `configuracion`. `backend/.env` is gitignored; `backend/.env.example` holds placeholders. The repository is public on GitHub: its history was restarted on `main` without the first local commit, which held an old Postgres password. Never push the local `master` branch.

## Environment and commands

- Virtualenv: `.venv` at the repo root (Windows layout here, Python 3.15; README targets 3.14+). From `backend/` the interpreter is `../.venv/Scripts/python.exe`.
- `backend/requirements.txt` pins the exact versions installed in `.venv` (a full `pip freeze`, split into direct dependencies and their dependencies). When adding or upgrading a package, re-pin from `pip freeze`.
- Windows Application Control (Smart App Control) on this machine blocks SQLAlchemy's compiled `*_cy.pyd` modules and launcher `.exe`s in `.venv\Scripts` (e.g. `alembic.exe`). Workarounds in use:
  - SQLAlchemy is installed as pure Python, with no `.pyd` files, so it falls back to its `*_cy.py` modules. `pip install -r requirements.txt` brings back the compiled wheel, so after any install that touches SQLAlchemy, repeat this (in bash): `DISABLE_SQLALCHEMY_CEXT=1 .venv/Scripts/python.exe -m pip install --force-reinstall --no-deps --no-binary sqlalchemy "sqlalchemy==<version>"`.
  - Run tools as modules: `python -m alembic ...`, `python -m pytest`, `python -m uvicorn ...`.
- Database: PostgreSQL 18 at `localhost:5432`. Development database `biblioteca`, test database `biblioteca_pruebas`. Class data is disposable.

Commands:

- `python iniciar.py` (repo root): creates `backend/.env` from the example if missing (with a random `CLAVE_SECRETA`), creates the dev database if missing, runs `alembic upgrade head`, seeds only if there are no books, then serves the API on http://127.0.0.1:8000 (Ctrl+C stops it). `--desde-cero` drops and recreates the dev database after a `[s/N]` confirmation read from stdin. If the running Python lacks dependencies and `.venv` exists, it relaunches itself with the `.venv` interpreter.
- From `backend/`:
  - Migrations: `python -m alembic upgrade head`. The chain is a single migration, `0001` (all tables, no data). Keep one linear chain; new migrations: `python -m alembic revision --autogenerate -m "..."`, then `python -m alembic check` should report no differences. `alembic/env.py` uses `configuracion.url_base_de_datos` unless the caller already set `sqlalchemy.url` on the Alembic config (`app.mantenimiento.migrar` does that for the test database).
  - Seed only: `python semilla.py` (`sembrar(sesion)` is also called by `iniciar.py`). It adds demo authors, publishers and books plus the librarian from `CORREO_BIBLIOTECARIA` / `CONTRASENA_BIBLIOTECARIA`, and does nothing if there are books already.
  - API only: `python -m uvicorn app.api:app --reload`.
  - Tests: `python -m pytest` (all), `python -m pytest tests/test_api.py::<nombre>` (one). From the repo root: `python -m pytest backend`. Test names are long, descriptive Spanish sentences.

## Architecture (`backend/app/`)

- `config.py`: settings (see above).
- `basedatos.py`: engine (`motor`, from `configuracion.url_base_de_datos`), session factory (`Sesion`), declarative `Base`, and the FastAPI dependency `obtener_sesion()` (a generator that yields a session and closes it).
- `mantenimiento.py`: `crear_base_si_no_existe(url)`, `borrar_base(url)` (`DROP ... WITH (FORCE)`) and `migrar(url)`. To create or drop a database it connects to the `postgres` maintenance database in AUTOCOMMIT. Used by `iniciar.py` and `tests/conftest.py`.
- `modelos.py`: ORM models `Autor`, `Editorial`, `Libro`, `Usuario`, `Prestamo` and `Bibliotecario`. `Prestamo` is both a full entity and the association table for the `Libro.usuarios` / `Usuario.libros` many-to-many relationships (declared `viewonly=True` via `secondary="prestamos"`), so change loans through `Prestamo` and never through those collections. Importing `app.modelos` is what registers the tables on `Base.metadata`. Any model change needs a new Alembic migration; never create tables with `create_all`.
- `catalogo.py`: the `Catalogo` service class wraps a session and handles book operations (add, list, find, count). `buscar()` raises `LibroNoEncontradoError` (`excepciones.py`), which `api.py` turns into HTTP 404. `agregar_libro` commits.
- `esquemas.py`: Pydantic v2 schemas. `LibroActualizar` inherits from `LibroCrear` (PUT replaces the whole book). `LibroCrear.nombre` has `max_length=200` to match `String(200)` in the model; keep them in step.
- `seguridad.py`: bcrypt hashing, JWT creation and verification (`OAuth2PasswordBearer(tokenUrl="login")`, key and lifetime from `configuracion`), and the `bibliotecario_actual` dependency, which resolves the logged-in `Bibliotecario` from the token's `sub` (email).
- `web/`: the front end, plain `index.html`, `app.js`, `estilos.css` (no build, no Node, no framework). `app.js` calls the API with relative paths and only as `docs/contrato-api.md` describes; it keeps the token in `sessionStorage` and returns to the login on any 401 from a write route.
- `api.py`: FastAPI app. `GET /salud` is the health check. The last line mounts `web/` at `/` with `StaticFiles(html=True)`; it must stay after every API route, because a mount at `/` catches everything declared after it (and also disables the trailing-slash redirect, so `/libros/` is a 404). `POST /login` takes an OAuth2 form (`username` = email) and returns `access_token`. Reads are open: `GET /libros`, `GET /libros/{id}`, `GET /autores`, `GET /editoriales`. Writes (POST, PUT, DELETE on `/libros`) require `Depends(bibliotecario_actual)`. `GET /libros` pages with `skip` (>= 0) and `limit` (1 to 100, default 10), ordered by id, with the `autor_id` filter applied before the cut. Foreign-key existence is checked by hand (`revisar_referencias`, giving 400). Deleting a book that has loans is refused (409).

## Tests (`backend/tests/`)

- The tests run against a real PostgreSQL database, `URL_BASE_DE_PRUEBAS`. `conftest.py` refuses to run if it points at the same database as `URL_BASE_DE_DATOS`.
- The session fixture `motor_de_pruebas` creates the database if missing, runs the migrations, and seeds its own fixed data if there are no books: one author ("Juan Rulfo", id 1), one publisher ("Fondo de Cultura Económica", id 1), 15 books and the librarian from `.env`. This is not `semilla.py`'s demo data; tests rely on these exact values.
- Each test gets a connection inside a transaction that is rolled back at the end. The `Session` uses `join_transaction_mode="create_savepoint"`, so the API's `commit()` calls only release savepoints. `obtener_sesion` is swapped through `app.dependency_overrides`. As a result, tests can run while `iniciar.py` serves the API and leave the test database unchanged.
- Fixtures: `cliente`, `con_token` (headers with a bearer token from `/login`). `conftest.py` exports `CORREO_XIMENA` / `CONTRASENA_XIMENA`, read from `.env`. Inside `conftest.py` the name `app` is the FastAPI instance (`from app.api import app`), not the package.
