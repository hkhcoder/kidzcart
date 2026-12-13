FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY app ./app

# Run as a non-root user.
RUN useradd --system --no-create-home assistant
USER assistant

EXPOSE 4008

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "4008"]
