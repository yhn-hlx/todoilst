from tests.conftest import auth_headers, register_user


def test_register_and_me(client):
    data = register_user(client, "alice")
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == "alice"
    assert data["user"]["has_api_key"] is False

    response = client.get("/api/auth/me", headers=auth_headers(data["access_token"]))
    assert response.status_code == 200
    assert response.json() == {"id": data["user"]["id"], "username": "alice", "has_api_key": False}


def test_register_duplicate_username(client):
    register_user(client, "alice")
    response = client.post(
        "/api/auth/register", json={"username": "alice", "password": "secret123"}
    )
    assert response.status_code == 409


def test_register_validation(client):
    short_password = client.post(
        "/api/auth/register", json={"username": "bob", "password": "123"}
    )
    assert short_password.status_code == 422

    short_username = client.post(
        "/api/auth/register", json={"username": "a", "password": "secret123"}
    )
    assert short_username.status_code == 422


def test_login_success_and_failure(client):
    register_user(client, "alice", "password1")

    wrong = client.post(
        "/api/auth/login", json={"username": "alice", "password": "wrong-pass"}
    )
    assert wrong.status_code == 401

    missing = client.post(
        "/api/auth/login", json={"username": "nobody", "password": "password1"}
    )
    assert missing.status_code == 401

    ok = client.post(
        "/api/auth/login", json={"username": "alice", "password": "password1"}
    )
    assert ok.status_code == 200
    assert ok.json()["access_token"]


def test_me_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401
    bad = client.get("/api/auth/me", headers=auth_headers("not-a-token"))
    assert bad.status_code == 401
