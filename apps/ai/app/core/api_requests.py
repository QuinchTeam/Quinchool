from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send


class ApiRequests:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] == "POST":
            headers = Headers(scope=scope)
            if "origin" in headers or "sec-fetch-site" in headers:
                response = JSONResponse(
                    {"error": "API requests only."}, status_code=403
                )
                await response(scope, receive, send)
                return
            media_type = headers.get("content-type", "").partition(";")[0].strip()
            if media_type.lower() != "application/json":
                response = JSONResponse({"error": "Expected JSON."}, status_code=415)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)
