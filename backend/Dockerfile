FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    STEMORA_HOST=0.0.0.0 \
    STEMORA_PORT=8000 \
    STEMORA_STORAGE_DIR=/data/storage \
    STEMORA_DATABASE_PATH=/data/storage/stemora.db \
    STEMORA_MODEL_CACHE_DIR=/data/storage/models \
    HF_HUB_DISABLE_SYMLINKS_WARNING=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir torch torchaudio --index-url https://download.pytorch.org/whl/cpu && \
    pip install --no-cache-dir -r /app/requirements.txt

COPY app /app/app

RUN mkdir -p /data/storage && useradd -m -u 1000 stemora && chown -R stemora:stemora /app /data
USER stemora

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/api/health || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
