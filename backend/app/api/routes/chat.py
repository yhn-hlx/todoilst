import asyncio
import json
from typing import Any, AsyncIterator

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.routes.conversations import get_owned_conversation
from app.api.routes.user import resolve_api_key
from app.db.session import get_db
from app.models import Conversation, Message, User, utcnow
from app.schemas.chat import ChatRequest, RegenerateRequest
from app.services.deepseek import DeepSeekError, stream_chat

router = APIRouter(prefix="/conversations", tags=["chat"])

DEFAULT_TITLE = "新对话"
SSE_HEADERS = {
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no",
}


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _fallback_title(content: str) -> str:
    text = " ".join(content.split())
    if not text:
        return DEFAULT_TITLE
    return text[:20] + ("…" if len(text) > 20 else "")


def _build_payload(
    history: list[Message],
    model: str,
    thinking: bool,
    web_search: bool,
    enable_title: bool,
) -> dict[str, Any]:
    tools = [{"type": "deepseek_web_search"}] if web_search else None
    messages: list[dict[str, Any]] = []
    for message in history:
        if message.role == "user":
            messages.append({"role": "user", "content": message.content})
            continue
        item: dict[str, Any] = {"role": "assistant", "content": message.content}
        if tools:
            item["reasoning_content"] = message.reasoning_content or ""
            if message.server_tool_calls:
                item["server_tool_calls"] = message.server_tool_calls
        messages.append(item)

    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "stream": True,
        "thinking": {"type": "enabled" if thinking else "disabled"},
    }
    if tools:
        payload["tools"] = tools
    if enable_title:
        payload["title"] = {"enabled": True}
    return payload


def _load_history(db: Session, conversation_id: int) -> list[Message]:
    return list(
        db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.id.asc())
        ).all()
    )


async def _stream_events(
    db: Session,
    conversation: Conversation,
    api_key: str,
    payload: dict[str, Any],
    enable_title: bool,
    user_content: str,
) -> AsyncIterator[str]:
    content_parts: list[str] = []
    reasoning_parts: list[str] = []
    annotations: list[Any] | None = None
    server_tool_calls: list[Any] | None = None
    generated_title: str | None = None
    saved = False

    def persist() -> Message | None:
        nonlocal saved
        if saved:
            return None
        saved = True
        text = "".join(content_parts)
        reasoning = "".join(reasoning_parts) or None
        if not text and not reasoning and not server_tool_calls:
            return None
        message = Message(
            conversation_id=conversation.id,
            role="assistant",
            content=text,
            reasoning_content=reasoning,
            server_tool_calls=server_tool_calls,
            annotations=annotations,
            model=payload["model"],
        )
        db.add(message)
        if enable_title and conversation.title == DEFAULT_TITLE:
            conversation.title = generated_title or _fallback_title(user_content)
        conversation.updated_at = utcnow()
        db.commit()
        db.refresh(message)
        db.refresh(conversation)
        return message

    try:
        async for chunk in stream_chat(api_key, payload):
            choices = chunk.get("choices") or []
            if not choices:
                continue
            delta = choices[0].get("delta") or {}

            reasoning = delta.get("reasoning_content")
            if reasoning:
                reasoning_parts.append(reasoning)
                yield _sse("reasoning", {"delta": reasoning})

            content = delta.get("content")
            if content:
                content_parts.append(content)
                yield _sse("content", {"delta": content})

            title = delta.get("title")
            if title:
                generated_title = title
                yield _sse("title", {"title": title})

            if delta.get("annotations"):
                annotations = delta["annotations"]
            if delta.get("server_tool_calls"):
                server_tool_calls = delta["server_tool_calls"]
                yield _sse("search", {"calls": server_tool_calls})
    except (asyncio.CancelledError, GeneratorExit):
        persist()
        raise
    except DeepSeekError as exc:
        persist()
        yield _sse("error", {"message": exc.message})
        return
    except Exception as exc:  # noqa: BLE001
        persist()
        yield _sse("error", {"message": f"请求 DeepSeek 失败：{exc}"})
        return

    message = persist()
    yield _sse(
        "done",
        {
            "conversation_id": conversation.id,
            "message_id": message.id if message else None,
            "title": conversation.title,
            "annotations": annotations or [],
        },
    )


def _stream_response(
    db: Session,
    conversation: Conversation,
    api_key: str,
    payload: dict[str, Any],
    enable_title: bool,
    user_content: str,
) -> StreamingResponse:
    return StreamingResponse(
        _stream_events(db, conversation, api_key, payload, enable_title, user_content),
        media_type="text/event-stream",
        headers=SSE_HEADERS,
    )


@router.post("/{conversation_id}/messages")
async def send_message(
    conversation_id: int,
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    conversation = get_owned_conversation(db, conversation_id, current_user)
    api_key = resolve_api_key(current_user)
    if not api_key:
        raise HTTPException(
            status_code=400, detail="未配置 API Key，请在左下角「更换 API Key」中设置"
        )

    history = _load_history(db, conversation.id)
    enable_title = conversation.title == DEFAULT_TITLE and not any(
        message.role == "assistant" for message in history
    )

    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=payload.content,
    )
    db.add(user_message)
    conversation.updated_at = utcnow()
    db.commit()
    db.refresh(user_message)
    db.refresh(conversation)
    history.append(user_message)

    request_payload = _build_payload(
        history=history,
        model=payload.model,
        thinking=payload.thinking,
        web_search=payload.web_search,
        enable_title=enable_title,
    )
    return _stream_response(
        db, conversation, api_key, request_payload, enable_title, payload.content
    )


@router.post("/{conversation_id}/regenerate")
async def regenerate(
    conversation_id: int,
    payload: RegenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    conversation = get_owned_conversation(db, conversation_id, current_user)
    api_key = resolve_api_key(current_user)
    if not api_key:
        raise HTTPException(
            status_code=400, detail="未配置 API Key，请在左下角「更换 API Key」中设置"
        )

    history = _load_history(db, conversation.id)
    last_user_index: int | None = None
    for index, message in enumerate(history):
        if message.role == "user":
            last_user_index = index
    if last_user_index is None:
        raise HTTPException(status_code=400, detail="没有可重新生成的消息")

    last_user = history[last_user_index]
    db.execute(
        delete(Message).where(
            Message.conversation_id == conversation.id,
            Message.id > last_user.id,
            Message.role == "assistant",
        )
    )
    conversation.updated_at = utcnow()
    db.commit()
    db.refresh(conversation)

    history = history[: last_user_index + 1]
    enable_title = conversation.title == DEFAULT_TITLE and not any(
        message.role == "assistant" for message in history
    )
    request_payload = _build_payload(
        history=history,
        model=payload.model,
        thinking=payload.thinking,
        web_search=payload.web_search,
        enable_title=enable_title,
    )
    return _stream_response(
        db, conversation, api_key, request_payload, enable_title, last_user.content
    )
