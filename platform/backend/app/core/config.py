from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Land Royale"
    debug: bool = False

    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5433/landroyale"
    redis_url: str = "redis://localhost:6379/0"

    secret_key: str = "change-me-in-production"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # 1 week

    clerk_publishable_key: str = ""
    clerk_secret_key: str = ""

    max_players_per_game: int = 4
    turn_timer_blitz_sec: int = 900
    turn_timer_rapid_sec: int = 1800
    turn_timer_classical_sec: int = 3600
    reconnect_window_sec: int = 120


settings = Settings()
