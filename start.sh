#!/usr/bin/env bash
set -e

docker compose up --build -d

echo "Frontend: http://localhost:3000"
echo "Backend:  http://localhost:3001"
