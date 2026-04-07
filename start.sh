#!/usr/bin/env bash
set -e

if [ ! -f .env ] && [ -f .env.example ]; then
	cp .env.example .env
fi

docker compose up --build -d

recipes_count=$(docker compose exec -T db psql -U postgres -d wellness_db -t -A -c "select count(*) from recipes;" 2>/dev/null | tr -d '[:space:]' || echo "0")

if [ -z "$recipes_count" ] || [ "$recipes_count" = "0" ]; then
	echo "Seeding recipes dataset..."
	docker compose exec -T backend npm run seed:recipes
fi

echo "Frontend: http://localhost:3000"
echo "Backend:  http://localhost:3001"
