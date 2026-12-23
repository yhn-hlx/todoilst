import json

import pytest
from sqlalchemy import select

from app.api.routes import chat as chat_routes
from app.core.config import settings
from app.models import Conversation, Message
from tests.conftest import auth_headers, register_user


def parse_sse(body: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in body.split("\n\n"):
        block = block.strip()
        if not block:
            continue
        event_name = ""
        data = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[6:].strip()
            elif line.startswith("data:"):
                data = line[5:].strip()
        if event_name:
            events.append((event_name, json.loads(data)))
    return events


class FakeStream:
    def __init__(self, chunks: list[dict]):
        self.chunks = chunks
        self.calls: list[dict] = []

    def set_chunks(self, chunks: list[dict]) -> None:
        self.chunks = chunks

    async def __call__(self, api_key, payload):
        self.calls.append({"api_key": api_key, "payload": payload})
        for chunk in self.chunks:
            yield chunk


DEFAULT_CHUNKS = [
    {"choices": [{"delta": {"reasoning_content": "先想一想"}}]},
    {"choices": [{"delta": {"content": "你好"}}]},
    {"choices": [{"delta": {"content": "，世界"}}]},
    {"choices": [{"delta": {"title": "问候"}}]},
    {
        "choices": [
            {
                "delta": {
                    "annotations": [
                        {
                            "type": "url_citation",
                            "url_citation": {
                                "url": "https://example.com",
                                "title": "Example",
                                "start_index": 0,
                                "end_index": 2,
                            },
                        }
                    ],
                    "server_tool_calls": [{"index": 0, "calls": [{"type": "deepseek_web_search"}]}],
                }
            }
        ]
    },
]


@pytest.fixture
def fake_stream(monkeypatch):
    stream = FakeStream(list(DEFAULT_CHUNKS))
    monkeypatch.setattr(chat_routes, "stream_chat", stream)
    monkeypatch.setattr(settings, "deepseek_api_key", "")
    return stream


@pytest.fixture
def chat_user(client, fake_stream):
    data = register_user(client, "chatter")
    headers = auth_headers(data["access_token"])
    key_response = client.put(
        "/api/user/api-key", json={"api_key": "sk-test-123456"}, headers=headers
    )
    assert key_response.status_code == 200
    conversation = client.post("/api/conversations", json={}, headers=headers).json()
    return {
        "headers": headers,
        "conversation_id": conversation["id"],
        "user_id": data["user"]["id"],
    }


def send_chat(client, headers, conversation_id, **overrides):
    body = {
        "content": "你好",
        "model": "deepseek-flash",
        "thinking": True,
        "web_search": True,
    }
    body.update(overrides)
    return client.post(
        f"/api/conversations/{conversation_id}/messages", json=body, headers=headers
    )


def test_stream_chat_events_and_persistence(client, chat_user, db, fake_stream):
    response = send_chat(client, chat_user["headers"], chat_user["conversation_id"])
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = parse_sse(response.text)
    names = [name for name, _ in events]
    assert "reasoning" in names
    assert "content" in names
    assert "title" in names
    assert "search" in names
    assert names[-1] == "done"

    done = events[-1][1]
    assert done["title"] == "问候"
    assert done["annotations"][0]["url_citation"]["url"] == "https://example.com"

    payload = fake_stream.calls[0]["payload"]
    assert fake_stream.calls[0]["api_key"] == "sk-test-123456"
    assert payload["model"] == "deepseek-flash"
    assert payload["thinking"] == {"type": "enabled"}
    assert payload["tools"] == [{"type": "deepseek_web_search"}]
    assert payload["title"] == {"enabled": True}
    assert payload["messages"] == [{"role": "user", "content": "你好"}]

    db.expire_all()
    conversation = db.get(Conversation, chat_user["conversation_id"])
    assert conversation.title == "问候"
    messages = list(
        db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation.id)
            .order_by(Message.id)
        ).all()
    )
    assert [m.role for m in messages] == ["user", "assistant"]
    assistant = messages[1]
    assert assistant.content == "你好，世界"
    assert assistant.reasoning_content == "先想一想"
    assert assistant.annotations[0]["type"] == "url_citation"
    assert assistant.server_tool_calls[0]["index"] == 0
    assert assistant.model == "deepseek-flash"


def test_chat_without_api_key_returns_400(client, user, fake_stream):
    headers = auth_headers(user["access_token"])
    conversation = client.post("/api/conversations", json={}, headers=headers).json()
    response = send_chat(client, headers, conversation["id"])
    assert response.status_code == 400
    assert "API Key" in response.json()["detail"]
    assert fake_stream.calls == []


def test_chat_falls_back_to_server_api_key(client, user, fake_stream, monkeypatch):
    monkeypatch.setattr(settings, "deepseek_api_key", "sk-server-key")
    headers = auth_headers(user["access_token"])
    conversation = client.post("/api/conversations", json={}, headers=headers).json()
    response = send_chat(client, headers, conversation["id"])
    assert response.status_code == 200
    assert fake_stream.calls[0]["api_key"] == "sk-server-key"


def test_followup_echoes_reasoning_and_tool_calls(client, chat_user, fake_stream):
    headers = chat_user["headers"]
    conversation_id = chat_user["conversation_id"]
    send_chat(client, headers, conversation_id)

    fake_stream.set_chunks([{"choices": [{"delta": {"content": "第二轮"}}]}])
    response = send_chat(client, headers, conversation_id, content="继续", web_search=True)
    assert response.status_code == 200

    payload = fake_stream.calls[1]["payload"]
    assert [m["role"] for m in payload["messages"]] == ["user", "assistant", "user"]
    assistant_history = payload["messages"][1]
    assert assistant_history["content"] == "你好，世界"
    assert assistant_history["reasoning_content"] == "先想一想"
    assert assistant_history["server_tool_calls"][0]["index"] == 0
    assert "title" not in payload


def test_fallback_title_from_first_message(client, chat_user, fake_stream, db):
    fake_stream.set_chunks([{"choices": [{"delta": {"content": "好的"}}]}])
    response = send_chat(
        client, chat_user["headers"], chat_user["conversation_id"], content="帮我规划昆明三天旅游"
    )
    assert response.status_code == 200
    events = parse_sse(response.text)
    done = events[-1][1]
    assert done["title"] == "帮我规划昆明三天旅游"
    db.expire_all()
    assert db.get(Conversation, chat_user["conversation_id"]).title == "帮我规划昆明三天旅游"


def test_deepseek_error_emits_error_event(client, chat_user, fake_stream, monkeypatch):
    async def broken_stream(api_key, payload):
        from app.services.deepseek import DeepSeekError

        raise DeepSeekError("DeepSeek API 错误（401）: invalid key", 401)
        yield {}

    monkeypatch.setattr(chat_routes, "stream_chat", broken_stream)
    response = send_chat(client, chat_user["headers"], chat_user["conversation_id"])
    assert response.status_code == 200
    events = parse_sse(response.text)
    assert events[-1][0] == "error"
    assert "401" in events[-1][1]["message"]


def test_regenerate_replaces_last_assistant_message(client, chat_user, fake_stream, db):
    headers = chat_user["headers"]
    conversation_id = chat_user["conversation_id"]
    send_chat(client, headers, conversation_id)

    fake_stream.set_chunks([{"choices": [{"delta": {"content": "全新回答"}}]}])
    response = client.post(
        f"/api/conversations/{conversation_id}/regenerate",
        json={"model": "deepseek-v4-pro", "thinking": False, "web_search": False},
        headers=headers,
    )
    assert response.status_code == 200
    events = parse_sse(response.text)
    assert events[-1][0] == "done"

    payload = fake_stream.calls[1]["payload"]
    assert payload["model"] == "deepseek-v4-pro"
    assert payload["thinking"] == {"type": "disabled"}
    assert "tools" not in payload
    assert [m["role"] for m in payload["messages"]] == ["user"]
    assert payload["messages"][0] == {"role": "user", "content": "你好"}

    db.expire_all()
    messages = list(
        db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.id)
        ).all()
    )
    assert [m.role for m in messages] == ["user", "assistant"]
    assert messages[1].content == "全新回答"
    assert messages[1].model == "deepseek-v4-pro"


def test_chat_isolated_between_users(client, chat_user, fake_stream):
    other = register_user(client, "intruder")
    response = send_chat(
        client, auth_headers(other["access_token"]), chat_user["conversation_id"]
    )
    assert response.status_code == 404
