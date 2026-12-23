import json
from typing import Any, AsyncIterator

import httpx

from app.core.config import settings


class DeepSeekError(Exception):
    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


def _extract_error(status_code: int, body: bytes) -> DeepSeekError:
    detail = ""
    try:
        data = json.loads(body) if body else None
        if isinstance(data, dict):
            error = data.get("error")
            if isinstance(error, dict):
                detail = error.get("message") or ""
            elif isinstance(error, str):
                detail = error
            detail = detail or data.get("message") or ""
    except (ValueError, TypeError):
        detail = body.decode("utf-8", errors="ignore")[:300]
    message = f"DeepSeek API 错误（{status_code}）"
    if detail:
        message = f"{message}: {detail}"
    return DeepSeekError(message, status_code)


async def stream_chat(
    api_key: str, payload: dict[str, Any]
) -> AsyncIterator[dict[str, Any]]:
    url = f"{settings.deepseek_api_base.rstrip('/')}/chat/completions"
    timeout = httpx.Timeout(connect=10.0, read=300.0, write=30.0, pool=10.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        async with client.stream(
            "POST", url, headers=_headers(api_key), json=payload
        ) as response:
            if response.status_code >= 400:
                body = await response.aread()
                raise _extract_error(response.status_code, body)
            async for line in response.aiter_lines():
                line = line.strip()
                if not line or line.startswith(":"):
                    continue
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                except ValueError:
                    continue
                if isinstance(chunk, dict):
                    yield chunk


async def fetch_balance(api_key: str) -> dict[str, Any]:
    url = f"{settings.deepseek_api_base.rstrip('/')}/user/balance"
    timeout = httpx.Timeout(connect=10.0, read=30.0, write=10.0, pool=10.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.get(url, headers=_headers(api_key))
    except httpx.HTTPError as exc:
        raise DeepSeekError(f"无法连接 DeepSeek API: {exc}") from exc
    if response.status_code >= 400:
        raise _extract_error(response.status_code, response.content)
    try:
        data = response.json()
    except ValueError as exc:
        raise DeepSeekError("DeepSeek API 返回了无效的响应") from exc
    if not isinstance(data, dict):
        raise DeepSeekError("DeepSeek API 返回了无效的响应")
    return data
