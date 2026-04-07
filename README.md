# Wellness App

**A smart AI-powered health companion that helps you plan meals, track nutrition, and reach your health goals.**

Wellness App combines:
- 📊 **Health Tracking** — Log weight, health metrics, and goals
- 🍽️ **Smart Meal Planning** — AI generates personalized daily and weekly plans
- 🥗 **Recipe Search** — Browse recipes or regenerate meals instantly
- 📈 **Nutrition Analytics** — Charts and trends for calories, macros, and progress
- 🤖 **Chat Assistant** — Ask questions about your health, meals, and progress (context-aware)

## Technology

Built with modern, production-ready tech:
- **Backend:** NestJS, TypeORM, PostgreSQL  
- **Frontend:** React, TypeScript  
- **AI:** Groq's `llama-3.3-70b-versatile` language model with smart fallbacks
- **Deployment:** Docker Compose (runs completely in containers)

## Quick Start

### Prerequisites
- Docker Engine or Docker Desktop
- Docker Compose

### Option 1: One-Command Startup (Recommended)

```bash
./start.sh
```

This script:
- Creates `.env` from `.env.example` if missing
- Starts PostgreSQL (db), backend, and frontend services
- Seeds recipes into the database if empty

**App URLs:**
- Frontend: http://localhost:3000
- Backend: http://localhost:3001

### Option 2: Manual Docker Commands

```bash
# Start all services
docker compose up -d

# Check service status
docker compose ps

# View logs (optional)
docker compose logs -f

# Stop all services
docker compose down

# Rebuild images (after code changes)
docker compose up -d --build
```

### Useful Commands

```bash
# Check if services are running
docker compose ps

# View service logs
docker compose logs backend        # Backend logs
docker compose logs frontend       # Frontend logs
docker compose logs db             # Database logs

# Execute commands inside container
docker compose exec backend npm run seed:recipes    # Reseed recipes
docker compose exec backend npm test                # Run tests

# Clean up (remove containers, volumes)
docker compose down -v             # Warning: deletes database!
```

## What You Can Do

### Meal Planning
- Generate daily or weekly meal plans based on your health profile and goals
- Regenerate entire plans or individual meals
- Replace specific meals, swap meals, or delete ones you don't like
- Add manual meals to your plan

### Shopping & Recipes
- Generate shopping lists for the entire meal plan or specific meals
- Search recipes by ingredients, cuisine, cooking time, calories, and macros
- View detailed recipe instructions and nutrition info
- Get AI-powered recipe recommendations

### Nutrition Tracking
- View nutrition summaries (calories, protein, carbs, fats)
- See how you're tracking against your daily/weekly targets
- View trend charts for weight, calories, and macro intake
- Get AI insights on your nutrition habits

### AI Assistant
- Ask questions about your health and meal plans
- Get personalized recommendations
- View your progress over time
- Switch between concise and detailed response modes

## API Overview

You can interact with the app through:

**Web UI** (http://localhost:3000) — Recommended for most users  
**REST API** (http://localhost:3001) — For programmatic access

### Main API Endpoints

**Meal Planning:**
- `POST /meal-planner/generate` — Create a new meal plan
- `POST /meal-planner/:id/regenerate` — Regenerate entire plan
- `POST /meal-planner/:id/regenerate-meal` — Regenerate one meal
- `POST /meal-planner/:id/replace-meal` — Replace a meal
- `PUT /meal-planner/:id/swap` — Swap meals between days
- `DELETE /meal-planner/:id/meals/:mealId` — Remove a meal
- `POST /meal-planner/:id/manual-meal` — Add a manual meal
- `POST /meal-planner/:id/shopping-list` — Generate shopping list
- `GET /meal-planner/:id/nutrition-summary` — Get nutrition totals
- `GET /meal-planner/nutrition/trends` — View trends

**Chat Assistant:**
- `POST /assistant/chat` — Send a message to the assistant
- `GET /assistant/session/:sessionId` — Get conversation history
- `DELETE /assistant/session/:sessionId` — Clear conversation

**Recipes:**
- `GET /recipes` — Browse recipes
- `GET /recipes/rag/search?q=...` — Search recipes by name/ingredients
- `POST /recipes/generate-custom` — Generate a custom recipe

## How the AI Assistant Works

### Smart Conversation
- The assistant understands context from previous messages
- It remembers what you've asked about and what charts you've viewed
- If you ask a follow-up question, it stays on topic without you having to repeat yourself
- Long conversations are automatically summarized to keep responses fast

### Language Model
- Uses Groq's `llama-3.3-70b-versatile` model for natural understanding
- System prompt defines the assistant's personality and knowledge boundaries
- Responses are deterministic (same question = consistent answer)
- Can switch between **concise** (quick facts) and **detailed** (full explanations) modes

### What It Can Do
- Answer questions about your health metrics (BMI, weight, goals)
- Interpret your progress over time
- Explain meal plans and recipes
- Provide nutrition insights
- Generate and describe charts
- Stay safe: blocks dangerous medical advice and privacy-sensitive requests

### How It Handles Errors
- If data is missing, it tells you clearly instead of guessing
- If the AI model is unavailable, it falls back to deterministic calculations
- All responses are validated before being shown

## Security

Your data is protected with:

- **Authentication**: Email verification and JWT tokens (only you can access your data)
- **Validation**: All input is validated and cleaned before processing
- **Rate Limiting**: Prevents abuse of authentication, AI, and API endpoints
- **Encryption**: Sensitive fields are encrypted when stored in the database

The assistant also:
- Won't give medical diagnoses or urgent medical advice
- Blocks requests asking for other users' data or sensitive information
- Never shares your personal information outside the app

## Try These Prompts

The assistant understands both simple and specific questions:

**Health Questions:**
- "What is my current BMI and weight?"
- "Show me my weight trend for the last month"
- "Have I been getting enough protein?"

**Meal Plan Questions:**
- "What is my meal plan for this week?"
- "What's on my plate today?"
- "How do I prepare tonight's dinner?"

**Nutrition Questions:**
- "Am I meeting my calorie targets?"
- "What should I eat for breakfast tomorrow?"
- "Show me my macro breakdown"

**Tips:**
- Say "show me a chart" to visualize trends
- Switch between "concise" and "detailed" modes for different levels of detail
- Ask follow-up questions — the assistant remembers context

## Testing

### Run the Full Test Suite

```bash
cd backend
npm test -- assistant.service.spec.ts --runInBand
```

This verifies that the assistant correctly:
- ✓ Validates input and rejects malformed messages
- ✓ Handles multi-metric health questions
- ✓ Interprets progress over different time periods
- ✓ Maintains context across multiple back-and-forth messages
- ✓ Explains charts and recommends visualizations
- ✓ Blocks unsafe or privacy-sensitive requests
- ✓ Handles missing data gracefully
- ✓ Compresses long conversations while keeping important context
- ✓ Switches topics when needed

**Expected result:** 16 tests PASS in ~4 seconds

### Quick Verification

1. Open http://localhost:3000
2. Try a health question: "What is my current BMI?"
3. Ask a follow-up: "Show me a chart"
4. Try a meal plan question: "What's on my menu today?"
