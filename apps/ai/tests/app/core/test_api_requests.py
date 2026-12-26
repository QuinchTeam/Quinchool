import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.api_requests import ApiRequests
from app.main import app


@pytest.mark.parametrize(
    ("headers", "status"),
    [
        ({"origin": "https://example.org"}, 403),
        ({"sec-fetch-site": "same-site"}, 403),
        ({"content-type": "text/plain"}, 415),
        ({"content-type": "application/json; charset=utf-8"}, 200),
    ],
)
def test_only_server_json_reaches_handler(headers, status):
    service = FastAPI()
    service.add_middleware(ApiRequests)

    @service.post("/run")
    async def run(body: dict):
        return body

    with TestClient(service) as client:
        assert client.post("/run", headers=headers, json={}).status_code == status


def test_validation_never_echoes_private_input():
    response = TestClient(app).post("/chatbot/respond", json={"messages": "private"})
    assert response.status_code == 422
    assert response.json() == {"error": "Invalid AI request."}
