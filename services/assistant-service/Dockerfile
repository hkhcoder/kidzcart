# syntax=docker/dockerfile:1
# Multi-platform: docker buildx build --platform linux/amd64,linux/arm64 ...
# Locally (Ollama) the default requirements are enough. For Amazon Bedrock build with
#   --build-arg REQUIREMENTS=requirements-bedrock.txt   (adds boto3)
FROM python:3.12-slim

ARG REQUIREMENTS=requirements.txt

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt requirements-bedrock.txt ./
RUN pip install -r ${REQUIREMENTS}

COPY app ./app

# Run as a non-root user.
RUN useradd --system --no-create-home assistant
USER assistant

EXPOSE 4008

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "4008"]
