from pydantic import BaseModel, Field, field_validator


def _validate_username(value: str) -> str:
    value = value.strip()
    if len(value) < 3 or len(value) > 32:
        raise ValueError("用户名长度需为 3-32 个字符")
    if any(ch.isspace() for ch in value):
        raise ValueError("用户名不能包含空白字符")
    return value


def _validate_password(value: str) -> str:
    if len(value) < 6 or len(value) > 64:
        raise ValueError("密码长度需为 6-64 个字符")
    if len(value.encode("utf-8")) > 72:
        raise ValueError("密码过长，UTF-8 编码后不能超过 72 字节")
    return value


class RegisterRequest(BaseModel):
    username: str
    password: str

    _check_username = field_validator("username")(_validate_username)
    _check_password = field_validator("password")(_validate_password)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=32)
    password: str = Field(min_length=1, max_length=72)

    @field_validator("username")
    @classmethod
    def strip_username(cls, value: str) -> str:
        return value.strip()


class UserOut(BaseModel):
    id: int
    username: str
    has_api_key: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
