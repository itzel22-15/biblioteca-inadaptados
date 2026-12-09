from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/.env, sin importar desde qué carpeta se corra el programa.
ARCHIVO_ENV = Path(__file__).resolve().parents[1] / ".env"


class Configuracion(BaseSettings):
    """Lee la configuración de backend/.env (o de variables de entorno, que tienen prioridad).

    Los nombres no distinguen mayúsculas: URL_BASE_DE_DATOS en el .env llena url_base_de_datos.
    """

    model_config = SettingsConfigDict(env_file=ARCHIVO_ENV, env_file_encoding="utf-8", extra="ignore")

    url_base_de_datos: str
    url_base_de_pruebas: str
    clave_secreta: str = Field(min_length=32)
    minutos_vigencia: int = Field(default=30, ge=1)
    correo_bibliotecaria: str
    contrasena_bibliotecaria: str

    @field_validator("clave_secreta")
    @classmethod
    def no_es_la_de_ejemplo(cls, valor: str) -> str:
        if valor.startswith("cambia-esto"):
            raise ValueError("todavía es el valor de .env.example; pon una clave aleatoria")
        return valor


configuracion = Configuracion()
