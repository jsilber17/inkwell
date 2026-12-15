# Build from the repo root: docker build -f api/Dockerfile .
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY api/requirements.txt api/requirements.txt
RUN pip install -r api/requirements.txt

COPY api ./api

CMD exec uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8080}
