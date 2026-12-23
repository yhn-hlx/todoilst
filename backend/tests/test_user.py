from app.api.routes import user as user_routes
from app.models import User
from tests.conftest import auth_headers


def test_api_key_is_encrypted_at_rest_and_clearable(client, user, db):
    headers = auth_headers(user["access_token"])
    response = client.put(
        "/api/user/api-key", json={"api_key": "sk-secret-123456"}, headers=headers
    )
    assert response.status_code == 200
    assert response.json() == {"has_api_key": True}

    db.expire_all()
    stored = db.get(User, user["user"]["id"])
    assert stored.api_key_encrypted is not None
    assert "sk-secret-123456" not in stored.api_key_encrypted

    me = client.get("/api/auth/me", headers=headers)
    assert me.json()["has_api_key"] is True

    cleared = client.delete("/api/user/api-key", headers=headers)
    assert cleared.json() == {"has_api_key": False}
    db.expire_all()
    assert db.get(User, user["user"]["id"]).api_key_encrypted is None


def test_balance_requires_api_key(client, user, monkeypatch):
    monkeypatch.setattr(user_routes.settings, "deepseek_api_key", "")
    response = client.get(
        "/api/user/balance", headers=auth_headers(user["access_token"])
    )
    assert response.status_code == 400


def test_balance_returns_deepseek_balance(client, user, monkeypatch):
    headers = auth_headers(user["access_token"])
    client.put("/api/user/api-key", json={"api_key": "sk-secret-123456"}, headers=headers)
    seen = {}

    async def fake_fetch_balance(api_key):
        seen["api_key"] = api_key
        return {
            "is_available": True,
            "balance_infos": [
                {
                    "currency": "CNY",
                    "total_balance": "11.87",
                    "granted_balance": "0.00",
                    "topped_up_balance": "11.87",
                }
            ],
        }

    monkeypatch.setattr(user_routes, "fetch_balance", fake_fetch_balance)
    response = client.get("/api/user/balance", headers=headers)
    assert response.status_code == 200
    assert seen["api_key"] == "sk-secret-123456"
    assert response.json()["balance_infos"][0]["total_balance"] == "11.87"
