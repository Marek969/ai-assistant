# Counting Calories

Counting Calories is a wellness and nutrition platform that combines health tracking, AI meal planning, recipe search, shopping list generation, and nutrition analytics.

## Tech Stack

- Backend: NestJS, TypeORM, PostgreSQL
- Frontend: React + TypeScript
- Charts: Chart.js
- AI: Groq (`llama-3.3-70b-versatile`)
- Infrastructure: Docker Compose

## Run With Docker

### What You Need First

- Docker Desktop or Docker Engine
- Docker Compose
- Git

### Start From Scratch

1. Clone the repository and open the project folder.
2. Create the environment file:

```bash
cp .env.example .env
```

3. Start the project:

```bash
docker compose up --build -d
```

4. Wait until the containers are running.
5. Open the app:

- Frontend: http://localhost:3000
- Backend: http://localhost:3001

### Check The Project

Run:

```bash
docker compose ps
```

You should see `backend`, `frontend`, and `db` running.

### Stop The Project

```bash
docker compose down
```

### Optional Seed Command

If you want to refresh the recipe data manually:

```bash
docker compose exec backend npm run seed:recipes
```

## What The App Does

- Reuses Project 1 health data with prefilled inputs and confirmation before save.
- Generates daily and weekly meal plans from dietary preferences, allergies, disliked ingredients, cuisine preferences, calorie target, macros, meal count, and meal times.
- Supports meal swap, manual meal addition, plan regeneration, and version restore.
- Generates shopping lists from a full meal plan or a single meal.
- Searches and filters recipes by name, ingredient, cuisine, dietary tags, allergies, calories, macros, time, and micronutrients.
- Shows calorie, macro, and micronutrient analysis with charts and trend lines.
- Provides AI insights with retries, fallback responses, and user-friendly errors.

## Core Endpoints

### Meal Planner

- `POST /meal-planner/generate` - generate daily or weekly meal plan
- `POST /meal-planner/:id/regenerate` - regenerate an existing plan
- `POST /meal-planner/:id/regenerate-meal` - regenerate a single meal
- `PUT /meal-planner/:id/swap` - swap meals inside a plan
- `POST /meal-planner/:id/manual-meal` - add a manual meal
- `POST /meal-planner/:id/shopping-list` - generate shopping list for a full plan
- `POST /meal-planner/:id/meals/:mealId/shopping-list` - generate shopping list for one meal
- `PUT /meal-planner/:id/shopping-list` - update or remove a shopping list item
- `POST /meal-planner/:id/replace-meal` - replace a meal with an alternative
- `GET /meal-planner/:id/versions` - list plan versions
- `POST /meal-planner/:id/restore` - restore a previous version
- `GET /meal-planner/nutrition/trends` - daily, weekly, and monthly nutrition trends
- `GET /meal-planner/:id/nutrition-summary` - nutrition summary for a meal plan

### Recipes

- `GET /recipes` - search and filter recipes
- `GET /recipes/rag/search?q=...` - relevance-based RAG retrieval
- `POST /recipes/generate-custom` - AI custom recipe generation
- `GET /recipes/:id/reviews` - list approved community reviews
- `POST /recipes/:id/reviews` - submit a review
- `PUT /recipes/reviews/:reviewId/moderate` - moderate a review

## Prompt Strategy

Meal planning uses a 3-step sequence:

1. Strategy: derive calorie and macro direction from profile, goals, and preferences.
2. Structure: build a meal schedule in ISO 8601 date-time format.
3. Recipe assignment: select recipes and produce meal alternatives.

Few-shot examples are included to keep outputs consistent and structured.

## AI and Reliability

- Groq is used for structured planning and summaries.
- Low temperature and top-p settings keep JSON outputs stable.
- Nutrition calculations use function calling with validation.
- Rate limits, timeouts, malformed responses, and connectivity issues are handled with retries, fallbacks, and clear messages.

## Data Model

### Ingredient

- `id`, `label`, `unit`, `quantity`, `nutrition`
- nutrition fields: `calories`, `carbs`, `protein`, `fats`
- optional micronutrients: `vitamin_d`, `vitamin_b12`, `iron`, `magnesium`, `potassium`

### Recipe

- `id`, `title`, `cuisine`, `meal`, `servings`, `ingredients`
- `summary`, `time`, `difficulty_level`, `dietary_tags`, `source`, `img`, `preparation`
- nutrition summary, embeddings, micronutrients, and community rating fields

### Meal Plan

- `daily` and `weekly` durations
- version metadata
- shopping list snapshots
- nutrition summary, micronutrient coverage, and trend fields

## Extra Features

- Preference history is stored and reused for personalization.
- Community reviews affect RAG ranking.
- Micronutrient filtering and nutrition coverage are included in the app.
