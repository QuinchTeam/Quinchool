from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.api_requests import ApiRequests
from app.core.request_telemetry import RequestTelemetry
from app.core.telemetry import instrument_app, shutdown_telemetry
from app.modules.chatbot.router import router as chatbot_router
from app.modules.jobs_scraper.router import router as jobs_scraper_router
from app.modules.resume.router import router as resume_router
from app.modules.text_generation.router import router as text_generation_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    instrument_app()
    try:
        yield
    finally:
        shutdown_telemetry()


# Grading carries both the original scan inputs and the prepared documents.
app = FastAPI(title="Quinchool AI", lifespan=lifespan, max_body_size=12_582_912)
app.add_middleware(ApiRequests)
app.add_middleware(RequestTelemetry)
app.include_router(chatbot_router)
app.include_router(jobs_scraper_router)
app.include_router(resume_router)
app.include_router(text_generation_router)


@app.exception_handler(RequestValidationError)
async def invalid_input(_request, _error):
    return JSONResponse({"error": "Invalid AI request."}, status_code=422)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
