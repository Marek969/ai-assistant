# Review Q&A

**1. The README file contains a clear project overview, setup instructions, and usage guide. Documentation includes an overview of prompt engineering strategy, AI model selection rationale, data model decisions, and error handling methods used in the project.**
- The README covers project overview, setup instructions, usage guide, core endpoints, Docker startup flow, prompt strategy, model rationale, data model, and error handling.
- See [README.md](README.md).

**2. Nutritional planning functionality supports at least 15 different dietary preferences and 10 food allergies or intolerances.**
- Dietary preferences and restrictions are stored in the user preference model and used in planning and recipe search.
- See [backend/src/user/user-preference.entity.ts](backend/src/user/user-preference.entity.ts), [backend/src/user/dto/update-user-preferences.dto.ts](backend/src/user/dto/update-user-preferences.dto.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**3. The platform collects and utilizes user preferences: dietary preferences, allergies and intolerances, disliked ingredients, cuisine preferences, calorie and macronutrient targets, meal frequency and timing.**
- These values are collected in the UI and consumed by the meal planner and recipe search flow.
- See [frontend/src/App.tsx](frontend/src/App.tsx), [backend/src/user/user-preference.entity.ts](backend/src/user/user-preference.entity.ts), and [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts).

**4. System reuses information from Project 1 without requiring duplicate input. Input fields are pre-filled for information that has already been provided. Only confirmation should be asked.**
- Project 1 health data is reused in the meal-planning flow, and the health/profile data is prefilled so the user only confirms it before saving.
- See [frontend/src/App.tsx](frontend/src/App.tsx).

**5. All dates and times follow the ISO 8601 standard format.**
- Dates and meal times are normalized to ISO 8601 before plan generation and storage.
- See [frontend/src/App.tsx](frontend/src/App.tsx) and [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts).

**6. System generates complete daily and weekly meal plans based on user preferences. Both daily and weekly meal plan durations are supported.**
- The meal planner supports both daily and weekly plan generation.
- The meal plan entity stores the duration as daily or weekly.
- See [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), [backend/src/meal/mealplan.entity.ts](backend/src/meal/mealplan.entity.ts), and [README.md](README.md).

**7. System allows customizing meal structures, e.g. number of meals and snacks per day.**
- Meal counts and preferred meal times are configurable in the planning flow.
- See [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts) and [frontend/src/App.tsx](frontend/src/App.tsx).

**8. Each meal has basic information. Name, meal type, nutritional value.**
- The meal schema includes name, meal type, scheduled time, and nutrition.
- See [backend/src/meal/meal.entity.ts](backend/src/meal/meal.entity.ts) and [frontend/src/types.ts](frontend/src/types.ts).

**9. System provides alternative meal options and allows users to select replacements.**
- Each meal stores alternative recipe IDs, and the UI lets the user replace the current meal with one of them.
- See [backend/src/meal/meal.entity.ts](backend/src/meal/meal.entity.ts), [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**10. System allows reordering meals within a day or swapping meals between different days. It is possible to change dinner to lunch and Mondays dinner for Tuesdays dinner.**
- Swap logic is implemented for same-day and cross-day meal changes.
- The swap UI exposes specific meals by day and meal type.
- See [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts) and [frontend/src/App.tsx](frontend/src/App.tsx).

**11. System allows users to manually add custom meals.**
- Manual meal creation is supported in the planner UI and backend endpoint.
- See [backend/src/meal/meal-planner.controller.ts](backend/src/meal/meal-planner.controller.ts) and [frontend/src/App.tsx](frontend/src/App.tsx).

**12. System allows regenerating individual meals or entire meal plans while preserving preferences.**
- The app supports both single-meal regeneration and full-plan regeneration while continuing to use the saved preferences.
- See [backend/src/meal/meal-planner.controller.ts](backend/src/meal/meal-planner.controller.ts), [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**13. Shopping list can be generated from a specific meal or meal plan. Shopping list items are automatically categorized by food group to at least 5 meaningful categories. Shopping list allows both quantity adjustments and item exclusions. Users can modify amounts and completely remove ingredients from generated shopping lists.**
- There are endpoints and UI actions for full-plan and single-meal shopping lists.
- The list is grouped into produce, protein, grains, dairy, pantry, and other.
- The UI supports editing quantities and removing items.
- See [backend/src/meal/meal-planner.controller.ts](backend/src/meal/meal-planner.controller.ts), [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**14. Sequential prompting with at least 3 distinct steps is used for meal plan generation. At least 3 distinct prompts are used in sequence and each next prompt uses results from the previous step.**
- Meal planning is split into Strategy, Structure, and Recipe Assignment.
- Each step uses the result of the previous one, which makes the output more consistent than a single prompt.
- See [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts) and [README.md](README.md).

**15. Retrieval-Augmented Generation is used to generate recipes and nutritional values. The student can explain the function of all the components in their RAG implementation and how RAG improves recipe quality.**
- Recipe generation and recipe ranking use recipe data, ingredient data, embeddings, retrieval, augmentation, and generation.
- This grounds the output in real data instead of starting from scratch.
- See [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts) and [backend/src/recipe/seed-recipes.ts](backend/src/recipe/seed-recipes.ts).

**16. Recipe and ingredient databases have at least 500 entries each.**
- The seeded dataset contains 500+ recipes and 500+ ingredients.
- See [backend/src/recipe/seed-recipes.ts](backend/src/recipe/seed-recipes.ts).

**17. RAG implementation includes vector embeddings and relevance-based search. Recipe and ingredient databases utilize vector similarity for retrieval. Response to the user is generated from an augmented prompt.**
- The recipe service computes lightweight embeddings, ranks recipes by similarity and relevance signals, and builds custom recipe prompts from retrieved recipes, ingredient context, and user preferences.
- See [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts).

**18. System uses clearly defined functions to provide accurate nutritional calculations. All nutritional calculations are done by function calling. Function calling implementation includes proper error handling. Error handling covers parsing errors, missing parameters, invalid values, execution errors, timeout errors, rate limits and connectivity issues.**
- Nutritional calculation is routed through a dedicated function-calling flow.
- The implementation validates inputs, parses tool output, and maps Groq failures to user-facing errors.
- See [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts) and [backend/src/ai/ai.service.ts](backend/src/ai/ai.service.ts).

**19. Recipes can be searched by name, ingredients, or cuisine. Recipes can be filtered. Filters include dietary restrictions, allergies, ingredients, calorie and macronutrient amounts, and preparation time.**
- The recipe search endpoint supports name, ingredient, and cuisine filters, plus the wider set of dietary, allergy, nutrition, and time filters.
- See [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts) and [backend/src/recipe/recipe.controller.ts](backend/src/recipe/recipe.controller.ts).

**20. Recipes display ingredients, step-by-step instructions and nutritional information summarized from used ingredients. Nutritional information is also visualized.**
- The recipe entity stores ingredients, preparation steps, and nutrition summary, and the UI displays them with charts and progress bars.
- See [backend/src/recipe/recipe.entity.ts](backend/src/recipe/recipe.entity.ts) and [frontend/src/App.tsx](frontend/src/App.tsx).

**21. Variety of custom recipes can be generated with AI based on user preferences. Generated recipes are varied, include instructions and nutritional information.**
- The custom recipe endpoint uses user preference context and the recipe database to generate varied outputs with structured preparation steps and nutrition summaries.
- See [backend/src/recipe/recipe.controller.ts](backend/src/recipe/recipe.controller.ts), [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**22. Ingredients in a recipe can be substituted with AI. Option to base alternatives on food item availability and user preferences.**
- The app supports ingredient alternatives and substitution-oriented recipe flows, driven by available ingredient data and the current user preference set.
- See [frontend/src/App.tsx](frontend/src/App.tsx) and [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts).

**23. Portions can be adjusted by modifying serving size. Ingredient quantity is automatically recalculated. Function calling is used for meal nutritional value recalculation.**
- Servings are stored on the recipe and used to scale quantities, and nutrition recalculation runs through the function-calling flow.
- See [backend/src/recipe/recipe.entity.ts](backend/src/recipe/recipe.entity.ts), [backend/src/meal/meal-planner.controller.ts](backend/src/meal/meal-planner.controller.ts), and [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts).

**24. All measurements are standardized to common units in data structures. Solids are in grams, liquids are in milliliters, energy is in kilocalories and time is in minutes.**
- The data model standardizes units across ingredients and recipes.
- See [backend/src/recipe/ingredient.entity.ts](backend/src/recipe/ingredient.entity.ts), [backend/src/recipe/recipe.entity.ts](backend/src/recipe/recipe.entity.ts), and [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts).

**25. Recipe data structure has all required fields.**
- The recipe entity includes id, title, cuisine, meal, servings, ingredients, summary, time, difficulty_level, dietary_tags, source, img, and preparation, plus additional nutrition and analytics fields.
- See [backend/src/recipe/recipe.entity.ts](backend/src/recipe/recipe.entity.ts).

**26. Ingredient data structure has all required fields.**
- The ingredient entity includes id, label, unit, quantity, and nutrition with calories, carbs, protein, and fats.
- See [backend/src/recipe/ingredient.entity.ts](backend/src/recipe/ingredient.entity.ts).

**27. Nutritional analysis includes calorie (kcal) and macronutrient (grams and % of daily target) tracking per meal/day. Macronutrient breakdown is meaningfully visualized.**
- Meal and plan nutrition objects track calories, carbs, protein, and fats, and the UI renders them with chart-based and progress-bar-based visuals.
- See [backend/src/meal/meal.entity.ts](backend/src/meal/meal.entity.ts), [backend/src/meal/mealplan.entity.ts](backend/src/meal/mealplan.entity.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**28. Nutritional analysis tracks users nutritional intake and compares it to nutritional intake goals. Comparisons are available on daily and weekly basis with accurate deficit and surplus calculations.**
- The planner compares intake against targets and computes daily, weekly, and monthly deficit or surplus values.
- See [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts) and [frontend/src/App.tsx](frontend/src/App.tsx).

**29. Nutritional intake tracking is visualized informatively and intuitively. Progress towards calorie targets is visualized with a progress bar and is color-coded to indicate caloric surplus or deficit. Nutritional intake tracking includes visualized trend lines. Trend line visualizes daily caloric deficit or surplus on a weekly and monthly basis.**
- The dashboard and analytics views present the data with charts, summaries, progress indicators, a color-coded calorie progress bar, and longer-range trend charts.
- See [frontend/src/App.tsx](frontend/src/App.tsx) and [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts).

**30. AI-driven nutritional analysis offers regular summaries. Summaries include key achievements in terms of users goals, potential concerns and macronutrient balance analysis. AI-driven nutritional analysis provides users improvement suggestions. Improvement suggestions include food recommendations, meal timing adjustments, portion size modifications, alternative ingredients and possible meal plan optimizations.**
- The app produces AI-driven health and nutrition insight summaries, and the prompt is structured to return current state, progress, next actions, and a practical nutrition tip.
- See [backend/src/ai/ai.service.ts](backend/src/ai/ai.service.ts) and [frontend/src/App.tsx](frontend/src/App.tsx).

**31. Nutritional analysis features are seamlessly integrated. Daily tracking is available on dashboard. Historical analysis is available in the Progress Charts section. AI-driven nutritional insights are grouped together with other insights.**
- Daily tracking appears on the dashboard, historical analysis is in the Analytics area, and AI insights are grouped in the Insights tab.
- See [frontend/src/App.tsx](frontend/src/App.tsx).

**32. Meal planner uses relevant user data to improve performance and personalization. BMI and weight goals are used to calculate calorie targets. Activity level is used to adjust portions and macros. Wellness score is updated based on nutrition.**
- The planner uses health profile, fitness goals, assessment data, and saved preferences, and the health service uses BMI, weight goals, activity level, and nutrition data to guide calorie targeting and wellness scoring.
- See [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), [backend/src/health/health.service.ts](backend/src/health/health.service.ts), and [backend/src/user/user.service.ts](backend/src/user/user.service.ts).

**33. Student can explain and justify their AI model choices for recipe generation vs. nutritional analysis.**
- Recipe generation uses Groq with llama-3.3-70b-versatile for creative, preference-aware text generation, while nutritional analysis uses a more deterministic function-calling path with retries and validation because accuracy matters more than creativity.
- See [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts), [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), and [backend/src/ai/ai.service.ts](backend/src/ai/ai.service.ts).

**34. Few-shot examples are used in prompts. Student can explain their example selection strategy. Parameter adjustments are used for AI-generated outputs. Student can explain temperature and top-p usage decisions.**
- Few-shot examples are included in the AI prompts, they are short and goal-oriented, and the AI calls use explicit temperature and top-p settings to keep outputs stable.
- See [backend/src/ai/ai.service.ts](backend/src/ai/ai.service.ts), [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), and [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts).

**35. System handles API errors gracefully with clear user-friendly error messages. Rate limits, timeouts, and malformed responses are handled with meaningful user feedback. System implements recovery mechanisms for failed AI requests. At least one fallback strategy should be present (caching, retry logic, alternative models, etc.).**
- The implementation maps AI failures to user-friendly messages, handles rate limits, timeouts, and malformed responses, and uses retry plus fallback logic for recovery.
- See [backend/src/ai/ai.service.ts](backend/src/ai/ai.service.ts) and [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts).

**36. Content versioning allows restoring previous meal plans. User can access and restore earlier meal plan versions.**
- Meal plans are versioned and the UI exposes version history and restore actions.
- See [backend/src/meal/mealplan.entity.ts](backend/src/meal/mealplan.entity.ts), [backend/src/meal/meal-planner.controller.ts](backend/src/meal/meal-planner.controller.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**37. Project runs entirely through Docker with a single command. The project includes a Dockerfile or script that builds and runs the app with one command. Docker is the only requirement, no manual setup or dependency installation is required.**
- Docker Compose starts the full app stack without manual setup, and the README shows the one-command startup flow.
- See [README.md](README.md), [docker-compose.yml](docker-compose.yml), and [start.sh](start.sh).

**38. System maintains user preference history to inform future recommendations. Tracks user decisions and feedback to improve personalization over time.**
- Preference snapshots are stored and reused when current preferences are incomplete, which improves personalization over time.
- See [backend/src/user/user-preference-history.entity.ts](backend/src/user/user-preference-history.entity.ts), [backend/src/user/user.service.ts](backend/src/user/user.service.ts), and [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts).

**39. Nutritional analysis includes micronutrients. One point should be given for each implemented improvement in project "Micronutrients" section.**
- Micronutrients are part of the recipe, ingredient, and meal plan nutrition data, and they are used in summaries and filtering.
- See [backend/src/recipe/recipe.entity.ts](backend/src/recipe/recipe.entity.ts), [backend/src/recipe/ingredient.entity.ts](backend/src/recipe/ingredient.entity.ts), [backend/src/meal/mealplan.entity.ts](backend/src/meal/mealplan.entity.ts), and [frontend/src/App.tsx](frontend/src/App.tsx).

**40. System includes a mechanism for user feedback to improve RAG database quality and size. One point should be given for each implemented improvement mechanism outlined in project "Community-driven RAG" section.**
- Community recipe reviews, moderation, and rating signals feed back into the RAG ranking layer.
- See [backend/src/recipe/recipe-review.entity.ts](backend/src/recipe/recipe-review.entity.ts), [backend/src/recipe/recipe.controller.ts](backend/src/recipe/recipe.controller.ts), [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts), and [backend/src/recipe/recipe.entity.ts](backend/src/recipe/recipe.entity.ts).

**41. Nutritional data has been extended with additional fields (in addition to micronutrients). Up to two points can be given for an enhanced data schema (recipe/meal plan). Award two points if the schemas are significantly improved.**
- The schema includes ingredient_details, nutrition_summary, glycemic_index, antioxidant_profile, nutrient_density_score, processing_level, environmental_impact, satiety_index, average rating, review count, community verification, and meal-plan analytics fields.
- See [backend/src/recipe/recipe.entity.ts](backend/src/recipe/recipe.entity.ts) and [backend/src/meal/mealplan.entity.ts](backend/src/meal/mealplan.entity.ts).

**42. Student has implemented additional technologies, security enhancements and/or features beyond the core requirements.**
- The project includes Docker, JWT auth, role guards, email verification, 2FA, password reset, rate-limit-aware AI handling, community reviews, micronutrients, and preference history.
- See [backend/src/auth](backend/src/auth), [backend/src/recipe](backend/src/recipe), [backend/src/user](backend/src/user), and [README.md](README.md).

**43. Overall implementation quality demonstrates exceptional attention to detail and thoroughness beyond minimum requirements.**
- The code is modular, the documentation is clear, the AI flows have retries and fallbacks, the data model is extended, and the UI covers planning, analytics, shopping lists, and custom recipes.
- See [README.md](README.md), [frontend/src/App.tsx](frontend/src/App.tsx), [backend/src/meal/meal-planner.service.ts](backend/src/meal/meal-planner.service.ts), and [backend/src/recipe/recipe.service.ts](backend/src/recipe/recipe.service.ts).
