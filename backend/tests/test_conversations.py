from tests.conftest import auth_headers, register_user


def test_conversation_crud(client, user):
    headers = auth_headers(user["access_token"])

    created = client.post("/api/conversations", json={}, headers=headers)
    assert created.status_code == 201
    conversation = created.json()
    assert conversation["title"] == "新对话"

    listed = client.get("/api/conversations", headers=headers)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [conversation["id"]]

    renamed = client.patch(
        f"/api/conversations/{conversation['id']}",
        json={"title": "昆明三天旅游规划"},
        headers=headers,
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "昆明三天旅游规划"

    detail = client.get(f"/api/conversations/{conversation['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["title"] == "昆明三天旅游规划"
    assert detail.json()["messages"] == []

    deleted = client.delete(f"/api/conversations/{conversation['id']}", headers=headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/conversations/{conversation['id']}", headers=headers).status_code == 404
    assert client.get("/api/conversations", headers=headers).json() == []


def test_conversation_rename_rejects_empty_title(client, user):
    headers = auth_headers(user["access_token"])
    conversation = client.post("/api/conversations", json={}, headers=headers).json()
    response = client.patch(
        f"/api/conversations/{conversation['id']}",
        json={"title": "   "},
        headers=headers,
    )
    assert response.status_code == 422


def test_conversations_are_isolated_between_users(client, user):
    headers_a = auth_headers(user["access_token"])
    other = register_user(client, "bob")
    headers_b = auth_headers(other["access_token"])

    conversation = client.post("/api/conversations", json={}, headers=headers_a).json()

    assert client.get("/api/conversations", headers=headers_b).json() == []
    assert client.get(f"/api/conversations/{conversation['id']}", headers=headers_b).status_code == 404
    assert (
        client.patch(
            f"/api/conversations/{conversation['id']}",
            json={"title": "hacked"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert client.delete(f"/api/conversations/{conversation['id']}", headers=headers_b).status_code == 404
    assert client.get(f"/api/conversations/{conversation['id']}", headers=headers_a).status_code == 200


def test_conversation_endpoints_require_auth(client):
    assert client.get("/api/conversations").status_code == 401
    assert client.post("/api/conversations", json={}).status_code == 401
