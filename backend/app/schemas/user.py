from pydantic import BaseModel, Field, field_validator


class ApiKeyUpdate(BaseModel):
    api_key: str = Field(min_length=8, max_length=512)

    @field_validator("api_key")
    @classmethod
    def clean_api_key(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("API Key 不能为空")
        return value


class ApiKeyStatus(BaseModel):
    has_api_key: bool


class BalanceInfo(BaseModel):
    currency: str
    total_balance: str
    granted_balance: str | None = None
    topped_up_balance: str | None = None


class BalanceResponse(BaseModel):
    is_available: bool
    balance_infos: list[BalanceInfo]
