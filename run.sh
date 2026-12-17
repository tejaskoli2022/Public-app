#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

if [ ! -f "ml/artifacts/grievance_router_pipeline.joblib" ]; then
  echo "Training ML pipeline and generating evaluation artifacts..."
  .venv/bin/python -m ml.build_dataset
  .venv/bin/python -m ml.train_evaluate
fi

if [ ! -d "frontend/dist" ]; then
  echo "Building React frontend..."
  (cd frontend && npm run build)
fi

echo "Starting Public Grievance Auto-Routing System at http://127.0.0.1:8000"
exec .venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000
