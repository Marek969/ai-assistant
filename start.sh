#!/usr/bin/env bash
set -e

if [ ! -f .env ] && [ -f .env.example ]; then
	cp .env.example .env
fi

docker compose up --build -d

echo "Frontend: http://localhost:3000"
echo "Backend:  http://localhost:3001"
