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
