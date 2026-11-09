from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / '.env',
        env_file_encoding='utf-8', extra='ignore',
    )
    DATABASE_URL: str = 'sqlite:///./desmoche.db'
    JWT_SECRET: str = Field(min_length=32)
    ACCESS_TTL_MIN: int = Field(default=30, gt=0)
    REFRESH_TTL_DAYS: int = Field(default=30, gt=0)
    ADMIN_TOKEN: str = Field(min_length=32)
    CORS_ORIGINS: list[str] = Field(default_factory=list)

    # Login con Google. Vacío = proveedor desactivado.
    GOOGLE_CLIENT_ID: str = ''
    GOOGLE_CLIENT_SECRET: str = ''
    # URL pública del API: de aquí salen los redirect URIs que se registran en Google
    PUBLIC_API_URL: str = 'http://localhost:8000'
    # A dónde puede volver la app tras el login (coincidencia exacta)
    APP_REDIRECTS: list[str] = Field(default_factory=lambda: ['http://localhost:8081/', 'desmoche://auth'])

    # Registro abierto a cualquiera (True) o solo correos de la lista de amigos en el login con Google (False).
    OPEN_REGISTRATION: bool = True
    # Detrás de Cloudflare/proxy: usar CF-Connecting-IP / X-Forwarded-For para los límites por IP.
    TRUST_PROXY_HEADERS: bool = False
