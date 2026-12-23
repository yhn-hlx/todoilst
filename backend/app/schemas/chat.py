from typing import Literal

from pydantic import BaseModel, Field, field_validator

ModelName = Literal["deepseek-flash", "deepseek-v4-pro"]


class ChatRequest(BaseModel):
    content: str = Field(min_length=1, max_length=20000)
    model: ModelName = "deepseek-flash"
    thinking: bool = False
    web_search: bool = False

    @field_validator("content")
    @classmethod
    def clean_content(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("消息内容不能为空")
        return value


class RegenerateRequest(BaseModel):
    model: ModelName = "deepseek-flash"
    thinking: bool = False
    web_search: bool = False
