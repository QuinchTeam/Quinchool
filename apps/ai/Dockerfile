# syntax=docker/dockerfile:1.7

FROM python:3.12-slim
ENV PORT=8080 HOME=/home/ai
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
WORKDIR /app
RUN groupadd --system --gid 1001 app \
  && useradd --system --create-home --uid 1001 --gid app ai
COPY apps/ai/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --requirement requirements.txt
COPY --chown=ai:app packages/observability/contract.json ./contract.json
COPY --chown=ai:app packages/job-technologies/catalog.json ./job-technologies.json
COPY --chown=ai:app apps/ai/app ./app
# Modal may ignore USER. Drop privileges before importing any application code.
COPY apps/ai/start.py ./start.py
USER ai
CMD ["python", "start.py"]

