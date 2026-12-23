from sqlalchemy.exc import OperationalError

from fastapi.testclient import TestClient

from app.db.session import get_db
from app.main import app


class FakeSession:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error

    def execute(self, statement) -> None:
        if self.error is not None:
            raise self.error


def make_client(session: FakeSession) -> TestClient:
    def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def teardown_function() -> None:
    app.dependency_overrides.clear()


def test_health_ok() -> None:
    client = make_client(FakeSession())
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_database_unavailable() -> None:
    error = OperationalError("SELECT 1", {}, Exception("connected refused"))
    client = make_client(FakeSession(error))
    response = client.get("/api/health")
    assert response.status_code == 503
    assert response.json() == {"detail": "database unavailable"}
