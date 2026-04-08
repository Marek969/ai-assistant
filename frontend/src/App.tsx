import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut, Line, Pie } from 'react-chartjs-2';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import './App.css';
import { api, getErrorMessage, setAuthToken } from './api';
import {
  AssistantChartSpec,
  AssistantMessageEntry,
  AssistantSessionResponse,
  AIInsight,
  AuthTokens,
  DietaryPreference,
  FitnessAssessment,
  FitnessGoal,
  HealthProfile,
  LoginResponse,
  NutritionSummaryResponse,
  NutritionTrendsResponse,
  ProgressChartResponse,
  RecipeSearchResult,
  RecipeDetail,
  RecipeReview,
  IngredientCatalogItem,
  PlannerMealPlan,
  ShoppingListResponse,
  SummaryResponse,
  UserPreferences,
} from './types';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Filler,
  Tooltip,
  Legend,
);

const STORAGE_ACCESS = 'ndl_access_token';
const STORAGE_REFRESH = 'ndl_refresh_token';
const OAUTH_BACKEND = process.env.REACT_APP_BACKEND_URL || 'http://localhost:3001';

type Nullable<T> = T | null;
type TabKey = 'dashboard' | 'health' | 'analytics' | 'insights' | 'nutrition' | 'assistant';

const navItems: Array<{ key: TabKey; label: string; icon: string }> = [
  { key: 'dashboard', label: 'Dashboard', icon: '📊' },
  { key: 'health', label: 'Health Data', icon: '❤️' },
  { key: 'analytics', label: 'Analytics', icon: '📈' },
  { key: 'insights', label: 'AI Insights', icon: '🤖' },
  { key: 'nutrition', label: 'Nutrition Planner', icon: '🍽️' },
  { key: 'assistant', label: 'Assistant', icon: '💬' },
];

const defaultProfile: HealthProfile = {
  age: 30,
  gender: 'male',
  height_cm: 172,
  weight_kg: 75,
  occupation_type: 'office',
  activity_level: 'moderate',
};

const defaultGoal: FitnessGoal = {
  goal_type: 'muscle_gain',
  target_weight_kg: 70,
  target_activity_level: 'active',
};

const defaultAssessment: FitnessAssessment = {
  weekly_activity_days: 2,
  exercise_types: ['strength training'],
  session_duration: '15-30min',
  fitness_level: 'beginner',
  preferred_environment: 'gym',
  preferred_time: 'evening',
  endurance_minutes: undefined,
  pushups_count: undefined,
  squats_count: undefined,
};

const defaultDietary: DietaryPreference = {
  preferences: ['vegetarian'],
  restrictions: ['vegetarian'],
};

const dietOptions = [
  'vegetarian', 'vegan', 'pescatarian', 'keto', 'low_carb',
  'mediterranean', 'paleo', 'dash', 'low_fodmap', 'high_protein',
  'high_fiber', 'gluten_free', 'dairy_free', 'halal', 'kosher',
  'whole30', 'plant_forward',
];

const allergyOptions = [
  'peanuts', 'tree_nuts', 'milk', 'eggs', 'soy',
  'wheat', 'gluten', 'fish', 'shellfish', 'sesame',
  'lactose',
];

const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const toDateTimeLocalValue = (value: string) => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

const assistantQuickPrompts = [
  'What is my current BMI?',
  'How has my weight changed this month?',
  'What is on my meal plan today?',
  'Tell me about my dinner recipe',
  'How many calories have I consumed today?',
  'How can I improve my sleep?',
];

function createAssistantSessionId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `assistant-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function buildAssistantChartData(chart: AssistantChartSpec) {
  return {
    labels: chart.labels,
    datasets: chart.datasets.map((dataset) => ({
      label: dataset.label,
      data: dataset.data,
      borderColor: dataset.borderColor || '#2563eb',
      backgroundColor: dataset.backgroundColor || 'rgba(37, 99, 235, 0.15)',
      fill: dataset.fill ?? false,
      tension: 0.28,
    })),
  };
}

function renderAssistantChart(chart: AssistantChartSpec) {
  const chartData = buildAssistantChartData(chart);

  if (chart.type === 'line') {
    return <Line data={chartData} options={{ responsive: true, maintainAspectRatio: false }} />;
  }

  if (chart.type === 'bar') {
    return <Bar data={chartData} options={{ responsive: true, maintainAspectRatio: false }} />;
  }

  return <Pie data={chartData} options={{ responsive: true, maintainAspectRatio: false }} />;
}

function AssistantPanelInline() {
  const [sessionId, setSessionId] = useState(() => localStorage.getItem('assistant_session_id') || createAssistantSessionId());
  const [responseMode, setResponseMode] = useState<'concise' | 'detailed'>(() => (localStorage.getItem('assistant_response_mode') as 'concise' | 'detailed') || 'concise');
  const [messages, setMessages] = useState<AssistantMessageEntry[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    localStorage.setItem('assistant_session_id', sessionId);
  }, [sessionId]);

  useEffect(() => {
    localStorage.setItem('assistant_response_mode', responseMode);
  }, [responseMode]);

  useEffect(() => {
    const loadSession = async () => {
      setLoading(true);
      try {
        const { data } = await api.get<AssistantSessionResponse>(`/assistant/session/${sessionId}`);
        setMessages(data.messages || []);
        setSummary(data.summary || null);
        setSuggestions(data.suggestions || []);
        if (data.responseMode) {
          setResponseMode(data.responseMode);
        }
      } catch (requestError) {
        setError(getErrorMessage(requestError));
      } finally {
        setLoading(false);
      }
    };

    loadSession();
  }, [sessionId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const latestChart = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const chart = messages[index]?.chart;
      if (chart) {
        return chart;
      }
    }
    return null;
  }, [messages]);

  const submitMessage = async (messageText: string) => {
    const normalized = messageText.trim();
    if (!normalized) {
      setError('Type a question before sending it to the assistant.');
      return;
    }

    setSending(true);
    setError('');

    try {
      const { data } = await api.post<AssistantSessionResponse>('/assistant/chat', {
        message: normalized,
        sessionId,
        responseMode,
      });

      setMessages(data.messages || []);
      setSummary(data.summary || null);
      setSuggestions(data.suggestions || []);
      setSessionId(data.sessionId || sessionId);
      setInput('');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  const resetConversation = async () => {
    setSending(true);
    setError('');

    try {
      await api.delete(`/assistant/session/${sessionId}`);
      const nextSession = createAssistantSessionId();
      setSessionId(nextSession);
      setMessages([]);
      setSummary(null);
      setSuggestions([]);
      setInput('');
      localStorage.setItem('assistant_session_id', nextSession);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  const formSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    await submitMessage(input);
  };

  return (
    <div className="assistant-panel">
      <div className="assistant-hero">
        <div>
          <p className="assistant-eyebrow">Conversational AI</p>
          <h2>Wellness assistant</h2>
          <p className="assistant-copy">
            Ask about your health metrics, meal plan, recipes, nutrition, or general wellness. The chat keeps context across turns and can surface charts on request.
          </p>
        </div>
        <div className="assistant-toolbar">
          <div className="mode-switch">
            <button type="button" className={`mode-chip ${responseMode === 'concise' ? 'active' : ''}`} onClick={() => setResponseMode('concise')}>
              Concise
            </button>
            <button type="button" className={`mode-chip ${responseMode === 'detailed' ? 'active' : ''}`} onClick={() => setResponseMode('detailed')}>
              Detailed
            </button>
          </div>
          <button type="button" className="btn-ghost" onClick={resetConversation} disabled={sending}>
            Reset chat
          </button>
        </div>
      </div>

      {summary && (
        <div className="assistant-summary">
          <span className="assistant-summary-label">Conversation memory</span>
          <p>{summary}</p>
        </div>
      )}

      {error && <div className="assistant-alert error">{error}</div>}

      <div className="assistant-layout">
        <section className="assistant-thread">
          {loading ? (
            <div className="assistant-empty">Loading your conversation...</div>
          ) : messages.length === 0 ? (
            <div className="assistant-empty">
              <h3>Start with a question</h3>
              <p>Try BMI, weight change, meal plan, recipe preparation, protein target, or a general wellness question.</p>
            </div>
          ) : (
            <div className="assistant-message-list">
              {messages.map((entry, index) => (
                <div key={`${entry.created_at}-${index}`} className={`assistant-message ${entry.role}`}>
                  <div className="assistant-message-meta">
                    <strong>{entry.role === 'user' ? 'You' : 'Assistant'}</strong>
                    {entry.topic && <span>{entry.topic.replace(/_/g, ' ')}</span>}
                  </div>
                  <p className="assistant-message-copy">{entry.content}</p>
                  {entry.chart && (
                    <div className="assistant-chart-card">
                      <div className="assistant-chart-head">
                        <h3>{entry.chart.title}</h3>
                        <span>{entry.chart.type.toUpperCase()}</span>
                      </div>
                      <div className="assistant-chart-wrap">
                        {renderAssistantChart(entry.chart)}
                      </div>
                      {entry.chart.description && <p className="assistant-chart-description">{entry.chart.description}</p>}
                    </div>
                  )}
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
          )}

          <form className="assistant-form" onSubmit={formSubmit}>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              rows={3}
              placeholder="Ask about your health, meal plan, recipes, or wellness..."
              maxLength={3000}
            />
            <div className="assistant-actions">
              <div className="assistant-quick-prompts">
                {assistantQuickPrompts.slice(0, 3).map((prompt) => (
                  <button key={prompt} type="button" className="assistant-chip" onClick={() => setInput(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
              <button type="submit" className="btn-primary" disabled={sending}>
                {sending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </form>
        </section>

        <aside className="assistant-aside">
          <div className="assistant-card">
            <h3>Suggested questions</h3>
            <div className="assistant-chip-grid">
              {assistantQuickPrompts.map((prompt) => (
                <button key={prompt} type="button" className="assistant-chip secondary" onClick={() => setInput(prompt)}>
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <div className="assistant-card">
            <h3>Follow-up ideas</h3>
            {suggestions.length === 0 ? (
              <p className="assistant-muted">The assistant will suggest follow-ups after you ask a question.</p>
            ) : (
              <ul className="assistant-suggestions">
                {suggestions.map((item) => (
                  <li key={item}>
                    <button type="button" className="assistant-link" onClick={() => setInput(item)}>
                      {item}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {latestChart && (
            <div className="assistant-card">
              <h3>Latest chart</h3>
              <div className="assistant-chart-wrap compact">{renderAssistantChart(latestChart)}</div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<MainApp />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/auth/callback" element={<OAuthCallbackPage />} />
      </Routes>
    </BrowserRouter>
  );
}

function MainApp() {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [accessToken, setAccessTokenState] = useState<string | null>(localStorage.getItem(STORAGE_ACCESS));
  const [refreshToken, setRefreshTokenState] = useState<string | null>(localStorage.getItem(STORAGE_REFRESH));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loginNeedsTwoFactor, setLoginNeedsTwoFactor] = useState(false);

  const [profile, setProfile] = useState<HealthProfile>(defaultProfile);
  const [goal, setGoal] = useState<FitnessGoal>(defaultGoal);
  const [assessment, setAssessment] = useState<FitnessAssessment>(defaultAssessment);
  const [dietary, setDietary] = useState<DietaryPreference>(defaultDietary);
  const [preferences, setPreferences] = useState<UserPreferences>({
    data_consent_given: false,
    use_for_ai_insights: true,
    use_for_analytics: true,
    share_anonymized_data: false,
    public_profile_visible: false,
    email_notifications_enabled: true,
    notify_milestones: true,
    notify_weekly_summary: true,
    notify_reminders: false,
    notification_frequency: 'weekly',
    dietary_restrictions: ['vegetarian'],
    allergies: [],
    cuisine_preferences: [],
    meals_per_day: 3,
    timezone: browserTimeZone,
    calorie_target: 2000,
    macronutrient_targets: { protein: 110, carbs: 220, fats: 65 },
  });

  const [bmiData, setBmiData] = useState<Nullable<{ bmi: number; classification: string }>>(null);
  const [wellnessScore, setWellnessScore] = useState<number>(0);
  const [weekly, setWeekly] = useState<Nullable<SummaryResponse>>(null);
  const [monthly, setMonthly] = useState<Nullable<SummaryResponse>>(null);
  const [chartData, setChartData] = useState<Nullable<ProgressChartResponse>>(null);
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [mealPlan, setMealPlan] = useState<PlannerMealPlan | null>(null);
  const [shoppingList, setShoppingList] = useState<ShoppingListResponse | null>(null);
  const [versions, setVersions] = useState<Array<{ id: number; created_at: string; version: string }>>([]);
  const [nutritionTrends, setNutritionTrends] = useState<NutritionTrendsResponse | null>(null);
  const [nutritionSummary, setNutritionSummary] = useState<NutritionSummaryResponse | null>(null);
  const [plannerDate, setPlannerDate] = useState(new Date().toISOString().slice(0, 10));
  const [plannerDuration, setPlannerDuration] = useState<'daily' | 'weekly'>('daily');
  const [swapFromMealId, setSwapFromMealId] = useState<number | null>(null);
  const [swapToMealId, setSwapToMealId] = useState<number | null>(null);
  const [manualMealName, setManualMealName] = useState('');
  const [manualMealType, setManualMealType] = useState('snack');
  const [manualMealTime, setManualMealTime] = useState(new Date().toISOString());
  const [manualCalories, setManualCalories] = useState<number>(250);
  const [mealTimeDrafts, setMealTimeDrafts] = useState<Record<number, string>>({});
  const [mealTimeSavingId, setMealTimeSavingId] = useState<number | null>(null);
  const [exportPayload, setExportPayload] = useState<string>('');
  const [expandedInsightId, setExpandedInsightId] = useState<number | null>(null);
  const [twofaQr, setTwofaQr] = useState('');
  const [twofaToken, setTwofaToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [healthDataReady, setHealthDataReady] = useState(false);
  const [healthPrefillConfirmed, setHealthPrefillConfirmed] = useState(false);
  const [recipeQuery, setRecipeQuery] = useState('');
  const [recipeIngredientFilter, setRecipeIngredientFilter] = useState('');
  const [recipeCuisineFilter, setRecipeCuisineFilter] = useState('');
  const [recipeMaxTime, setRecipeMaxTime] = useState<number | ''>('');
  const [recipeMinCalories, setRecipeMinCalories] = useState<number | ''>('');
  const [recipeMaxCalories, setRecipeMaxCalories] = useState<number | ''>('');
  const [recipeMinProtein, setRecipeMinProtein] = useState<number | ''>('');
  const [recipeMaxProtein, setRecipeMaxProtein] = useState<number | ''>('');
  const [recipeMinCarbs, setRecipeMinCarbs] = useState<number | ''>('');
  const [recipeMaxCarbs, setRecipeMaxCarbs] = useState<number | ''>('');
  const [recipeMinFats, setRecipeMinFats] = useState<number | ''>('');
  const [recipeMaxFats, setRecipeMaxFats] = useState<number | ''>('');
  const [recipeMinVitaminD, setRecipeMinVitaminD] = useState<number | ''>('');
  const [recipeMinVitaminB12, setRecipeMinVitaminB12] = useState<number | ''>('');
  const [recipeMinIron, setRecipeMinIron] = useState<number | ''>('');
  const [recipeMinMagnesium, setRecipeMinMagnesium] = useState<number | ''>('');
  const [recipeMinPotassium, setRecipeMinPotassium] = useState<number | ''>('');
  const [recipeDietaryTags, setRecipeDietaryTags] = useState<string[]>([]);
  const [recipeAllergies, setRecipeAllergies] = useState<string[]>([]);
  const [recipeResults, setRecipeResults] = useState<RecipeSearchResult[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeDetail | null>(null);
  const [selectedRecipeReviews, setSelectedRecipeReviews] = useState<RecipeReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [preferenceHistoryCount, setPreferenceHistoryCount] = useState(0);
  const [recipeDetailLoading, setRecipeDetailLoading] = useState(false);
  const [recipeServings, setRecipeServings] = useState<number>(1);
  const [recipeCalculatedNutrition, setRecipeCalculatedNutrition] = useState<{ calories: number; protein: number; carbs: number; fats: number } | null>(null);
  const [shoppingEdits, setShoppingEdits] = useState<Record<string, string>>({});
  const [ingredientCatalog, setIngredientCatalog] = useState<IngredientCatalogItem[]>([]);
  const [substitutionIngredient, setSubstitutionIngredient] = useState('');
  const [ingredientSubstitutions, setIngredientSubstitutions] = useState<IngredientCatalogItem[]>([]);
  const [recipeVariations, setRecipeVariations] = useState<RecipeSearchResult[]>([]);
  const healthSnapshotRef = useRef('');
  const healthSnapshotInitializedRef = useRef(false);

  useEffect(() => {
    setAuthToken(accessToken);
  }, [accessToken]);

  const setTokens = (tokens: AuthTokens) => {
    localStorage.setItem(STORAGE_ACCESS, tokens.access_token);
    localStorage.setItem(STORAGE_REFRESH, tokens.refresh_token);
    setAccessTokenState(tokens.access_token);
    setRefreshTokenState(tokens.refresh_token);
  };

  const clearMessages = () => {
    setMessage('');
    setError('');
  };

  const clearTokens = () => {
    localStorage.removeItem(STORAGE_ACCESS);
    localStorage.removeItem(STORAGE_REFRESH);
    setAccessTokenState(null);
    setRefreshTokenState(null);
    setAuthToken(null);
    setLoginNeedsTwoFactor(false);
  };

  const authRequest = useCallback(
    async <T,>(method: 'get' | 'post' | 'put' | 'delete', url: string, body?: unknown): Promise<T> => {
      try {
        const response = method === 'get'
          ? await api.get<T>(url)
          : method === 'post'
            ? await api.post<T>(url, body)
            : method === 'put'
              ? await api.put<T>(url, body)
              : await api.delete<T>(url);
        return response.data;
      } catch (requestError) {
        const msg = getErrorMessage(requestError).toLowerCase();
        if (msg.includes('unauthorized') && refreshToken) {
          const refreshed = await api.post<{ access_token: string }>('/auth/refresh', { refresh_token: refreshToken });
          localStorage.setItem(STORAGE_ACCESS, refreshed.data.access_token);
          setAccessTokenState(refreshed.data.access_token);
          setAuthToken(refreshed.data.access_token);

          const retry = method === 'get'
            ? await api.get<T>(url)
            : method === 'post'
              ? await api.post<T>(url, body)
              : method === 'put'
                ? await api.put<T>(url, body)
                : await api.delete<T>(url);
          return retry.data;
        }
        throw requestError;
      }
    },
    [refreshToken],
  );

  const hydrateUserData = useCallback(async () => {
    if (!accessToken) {
      return;
    }

    setLoading(true);
    setError('');

    const [
      bmiResult,
      wellnessResult,
      weeklyResult,
      monthlyResult,
      chartResult,
      preferencesResult,
      insightsResult,
      profileResult,
      goalsResult,
      assessmentResult,
      dietaryResult,
      preferenceHistoryResult,
    ] = await Promise.allSettled([
      authRequest<{ bmi: number; classification: string }>('get', '/health/bmi'),
      authRequest<{ wellness_score: number }>('get', '/health/wellness-score'),
      authRequest<SummaryResponse>('get', '/analytics/weekly-summary'),
      authRequest<SummaryResponse>('get', '/analytics/monthly-summary'),
      authRequest<ProgressChartResponse>('get', '/analytics/progress-chart?days=60'),
      authRequest<UserPreferences>('get', '/user/preferences'),
      authRequest<AIInsight[]>('get', '/ai/insights'),
      authRequest<HealthProfile>('get', '/health/profile'),
      authRequest<FitnessGoal[]>('get', '/health/goals'),
      authRequest<FitnessAssessment | null>('get', '/health/assessment'),
      authRequest<DietaryPreference[]>('get', '/health/dietary'),
      authRequest<Array<{ id: number }>>('get', '/user/preference-history'),
    ]);

    const rejection = [
      bmiResult,
      wellnessResult,
      weeklyResult,
      monthlyResult,
      chartResult,
      preferencesResult,
      insightsResult,
      profileResult,
      goalsResult,
      assessmentResult,
      dietaryResult,
      preferenceHistoryResult,
    ].find((entry) => {
      if (entry.status !== 'rejected') return false;
      const msg = getErrorMessage(entry.reason).toLowerCase();
      return !msg.includes('not found') && !msg.includes('404');
    }) as PromiseRejectedResult | undefined;

    if (bmiResult.status === 'fulfilled' && !(bmiResult.value as { error?: string }).error) {
      setBmiData(bmiResult.value);
    }
    if (wellnessResult.status === 'fulfilled') {
      setWellnessScore(wellnessResult.value.wellness_score || 0);
    }
    if (weeklyResult.status === 'fulfilled') {
      setWeekly(weeklyResult.value);
    }
    if (monthlyResult.status === 'fulfilled') {
      setMonthly(monthlyResult.value);
    }
    if (chartResult.status === 'fulfilled') {
      setChartData(chartResult.value);
    }
    if (preferencesResult.status === 'fulfilled') {
      const serverPreferences = preferencesResult.value;
      setPreferences({
        ...serverPreferences,
        timezone: (!serverPreferences.timezone || serverPreferences.timezone === 'UTC')
          ? browserTimeZone
          : serverPreferences.timezone,
      });
    }
    if (insightsResult.status === 'fulfilled') {
      setInsights(insightsResult.value || []);
    }
    if (profileResult.status === 'fulfilled' && profileResult.value) {
      setProfile((previous) => ({ ...previous, ...profileResult.value }));
    }
    if (goalsResult.status === 'fulfilled' && goalsResult.value.length > 0) {
      setGoal((previous) => ({ ...previous, ...goalsResult.value[0] }));
    }
    if (assessmentResult.status === 'fulfilled' && assessmentResult.value) {
      setAssessment((previous) => ({ ...previous, ...assessmentResult.value }));
    }
    if (dietaryResult.status === 'fulfilled' && dietaryResult.value.length > 0) {
      setDietary((previous) => ({ ...previous, ...dietaryResult.value[0] }));
    }
    if (preferenceHistoryResult.status === 'fulfilled') {
      setPreferenceHistoryCount((preferenceHistoryResult.value || []).length);
    }

    const isHealthReady =
      profileResult.status === 'fulfilled' && Boolean(profileResult.value) &&
      goalsResult.status === 'fulfilled' && goalsResult.value.length > 0 &&
      assessmentResult.status === 'fulfilled' && Boolean(assessmentResult.value) &&
      dietaryResult.status === 'fulfilled' && dietaryResult.value.length > 0;
    setHealthDataReady(isHealthReady);

    if (rejection) {
      setError(getErrorMessage(rejection.reason));
    }

    setLoading(false);
  }, [accessToken, authRequest]);

  useEffect(() => {
    hydrateUserData();
  }, [hydrateUserData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verification = params.get('verification');
    if (!verification) {
      return;
    }

    if (verification === 'success') {
      setMessage('Email verified. You can now sign in.');
      setError('');
    } else if (verification === 'missing') {
      setError('Verification token is missing.');
      setMessage('');
    } else {
      setError('Verification link is invalid or expired.');
      setMessage('');
    }

    window.history.replaceState({}, document.title, window.location.pathname);
  }, []);

  useEffect(() => {
    if (!accessToken) return;

    setPreferences((previous) => {
      const next = { ...previous };

      if ((!next.calorie_target || next.calorie_target <= 0) && profile.weight_kg && profile.height_cm && profile.age) {
        const gender = String(profile.gender || '').toLowerCase();
        const base = gender === 'female'
          ? 10 * Number(profile.weight_kg) + 6.25 * Number(profile.height_cm) - 5 * Number(profile.age) - 161
          : 10 * Number(profile.weight_kg) + 6.25 * Number(profile.height_cm) - 5 * Number(profile.age) + 5;

        const activityMultiplier: Record<string, number> = {
          sedentary: 1.2,
          light: 1.375,
          moderate: 1.55,
          active: 1.725,
          very_active: 1.9,
        };

        const tdee = base * (activityMultiplier[String(profile.activity_level || '')] || 1.35);
        const adjusted = goal.goal_type === 'weight_loss' ? tdee - 300 : goal.goal_type === 'muscle_gain' ? tdee + 250 : tdee;
        next.calorie_target = Math.max(1200, Math.round(adjusted));
      }

      if ((!next.dietary_restrictions || next.dietary_restrictions.length === 0) && dietary.restrictions?.length) {
        next.dietary_restrictions = dietary.restrictions;
      }

      if ((!next.meals_per_day || next.meals_per_day < 1) && assessment.weekly_activity_days) {
        next.meals_per_day = assessment.weekly_activity_days >= 5 ? 4 : 3;
      }

      return next;
    });

  }, [accessToken, profile.weight_kg, profile.height_cm, profile.age, profile.gender, profile.activity_level, goal.goal_type, dietary.restrictions, assessment.weekly_activity_days]);

  useEffect(() => {
    if (!accessToken) {
      setHealthPrefillConfirmed(false);
      healthSnapshotRef.current = '';
      healthSnapshotInitializedRef.current = false;
      return;
    }

    const snapshot = JSON.stringify({ profile, goal, assessment, dietary, preferences });
    if (!healthSnapshotInitializedRef.current) {
      healthSnapshotRef.current = snapshot;
      healthSnapshotInitializedRef.current = true;
      return;
    }

    if (snapshot !== healthSnapshotRef.current) {
      setHealthPrefillConfirmed(false);
      healthSnapshotRef.current = snapshot;
    }
  }, [accessToken, profile, goal, assessment, dietary, preferences]);

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault();
    clearMessages();

    try {
      const { data } = await api.post<{ message: string }>('/auth/register', { email, password });
      setMessage(data.message);
      setPassword('');
      setAuthView('login');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    clearMessages();
    try {
      const { data } = await api.post<LoginResponse>('/auth/login', { email, password, token: twofaToken || undefined });
      if ('requires_2fa' in data && data.requires_2fa) {
        setLoginNeedsTwoFactor(true);
        setMessage(data.message);
        return;
      }
      setLoginNeedsTwoFactor(false);
      setTwofaToken('');
      setTokens(data as AuthTokens);
      setMessage('Logged in successfully.');
      setActiveTab('dashboard');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const handleForgotPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    clearMessages();
    try {
      const { data } = await api.post<{ message: string; dev_reset_url?: string }>('/auth/forgot-password', { email: resetEmail });
      setMessage(data.message);
      if (data.dev_reset_url) {
        setDevResetUrl(data.dev_reset_url);
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const handleRefreshToken = async () => {
    if (!refreshToken) {
      return;
    }
    clearMessages();
    try {
      const { data } = await api.post<{ access_token: string }>('/auth/refresh', { refresh_token: refreshToken });
      localStorage.setItem(STORAGE_ACCESS, data.access_token);
      setAccessTokenState(data.access_token);
      setMessage('New access token issued from refresh token.');
    } catch (requestError) {
      clearTokens();
      setError(getErrorMessage(requestError));
    }
  };

  const validateBMIInput = () => {
    if (!profile.height_cm || !profile.weight_kg) {
      return 'Height and weight are required.';
    }
    const bmi = Number(profile.weight_kg) / Math.pow(Number(profile.height_cm) / 100, 2);
    if (bmi <= 0 || bmi > 100) {
      return 'Invalid BMI value. Update height/weight and try again.';
    }
    return '';
  };

  const saveHealthData = async () => {
    if (!preferences.data_consent_given) {
      setError('Explicit consent is required before collecting health data.');
      setActiveTab('dashboard');
      return;
    }

    if (!healthPrefillConfirmed) {
      setError('Please confirm pre-filled Health Data inputs before saving.');
      return;
    }

    const validationMessage = validateBMIInput();
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    setSaving(true);
    clearMessages();

    const plannerDietary = preferences.dietary_restrictions || [];
    const dietaryPayload: DietaryPreference = {
      preferences: dietary.preferences.length > 0 ? dietary.preferences : plannerDietary,
      restrictions: dietary.restrictions.length > 0 ? dietary.restrictions : plannerDietary,
    };

    try {
      await authRequest('post', '/health/profile', profile);
      await authRequest('post', '/health/goal', goal);
      await authRequest('post', '/health/assessment', assessment);
      await authRequest('post', '/health/dietary', dietaryPayload);
      await authRequest('put', '/user/preferences', preferences);
      await authRequest('post', '/analytics/snapshot');
      setMessage('Health data saved and historical snapshot recorded.');
      setActiveTab('analytics');
      await hydrateUserData();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const resetHealthToSuggestedDefaults = () => {
    clearMessages();

    setProfile({ ...defaultProfile });
    setGoal({ ...defaultGoal });
    setAssessment({ ...defaultAssessment });
    setDietary({ ...defaultDietary });
    setPreferences((previous) => ({
      ...previous,
      dietary_restrictions: ['vegetarian'],
      allergies: [],
      cuisine_preferences: [],
      meals_per_day: 3,
      timezone: browserTimeZone,
      calorie_target: 2000,
      macronutrient_targets: { protein: 110, carbs: 220, fats: 65 },
    }));

    setHealthPrefillConfirmed(false);
    setMessage('Suggested default values restored. Review and confirm before saving.');
  };

  const updateSharingPreferences = async (updates: Partial<UserPreferences>) => {
    clearMessages();
    try {
      const next = { ...preferences, ...updates };
      await authRequest('put', '/user/preferences', next);
      setPreferences(next);
      setMessage('Privacy and sharing preferences updated.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const generateInsight = async () => {
    if (!healthDataReady) {
      setError('Complete and save Health Data (Profile, Goal, Assessment, Dietary) before generating AI insights.');
      setActiveTab('health');
      return;
    }

    clearMessages();
    try {
      await authRequest('post', '/ai/generate-insight');
      const refreshedInsights = await authRequest<AIInsight[]>('get', '/ai/insights');
      setInsights(refreshedInsights || []);
      setMessage('AI insight generated. If the AI service is unavailable, the app will show the most recent cached recommendation.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const exportData = async () => {
    clearMessages();
    try {
      const data = await authRequest<Record<string, unknown>>('get', '/user/export-data');
      const serialized = JSON.stringify(data, null, 2);
      setExportPayload(serialized);

      const blob = new Blob([serialized], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'wellness-app-export.json';
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage('Health data export downloaded with timestamps and historical metrics.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const generateMealPlan = async () => {
    if (!healthDataReady) {
      setError('Complete and save Health Data (Profile, Goal, Assessment, Dietary) before generating a meal plan.');
      setActiveTab('health');
      return;
    }

    clearMessages();
    try {
      const normalizedPreferences: UserPreferences = {
        ...preferences,
        timezone: (!preferences.timezone || preferences.timezone === 'UTC') ? browserTimeZone : preferences.timezone,
      };

      await authRequest('put', '/user/preferences', normalizedPreferences);
      setPreferences(normalizedPreferences);

      const result = await authRequest<{ plan: PlannerMealPlan }>('post', '/meal-planner/generate', {
        duration: plannerDuration,
        date: plannerDate,
        mealsPerDay: normalizedPreferences.meals_per_day || 3,
      });
      setMealPlan(result.plan);
      setSwapFromMealId(null);
      setSwapToMealId(null);
      const [trends, summary] = await Promise.all([
        authRequest<NutritionTrendsResponse>('get', '/meal-planner/nutrition/trends'),
        authRequest<NutritionSummaryResponse>('get', `/meal-planner/${result.plan.id}/nutrition-summary`),
      ]);
      setNutritionTrends(trends);
      setNutritionSummary(summary);
      setShoppingList(null);
      setMessage('Meal plan generated successfully.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const searchRecipes = async () => {
    clearMessages();

    const params = new URLSearchParams();
    if (recipeQuery.trim()) params.set('q', recipeQuery.trim());
    if (recipeIngredientFilter.trim()) params.set('ingredient', recipeIngredientFilter.trim());
    if (recipeCuisineFilter.trim()) params.set('cuisine', recipeCuisineFilter.trim());
    if (recipeDietaryTags.length > 0) params.set('dietaryTags', recipeDietaryTags.join(','));
    if (recipeAllergies.length > 0) params.set('allergies', recipeAllergies.join(','));
    if (recipeMaxTime !== '') params.set('maxTime', String(recipeMaxTime));
    if (recipeMinCalories !== '') params.set('minCalories', String(recipeMinCalories));
    if (recipeMaxCalories !== '') params.set('maxCalories', String(recipeMaxCalories));
    if (recipeMinProtein !== '') params.set('minProtein', String(recipeMinProtein));
    if (recipeMaxProtein !== '') params.set('maxProtein', String(recipeMaxProtein));
    if (recipeMinCarbs !== '') params.set('minCarbs', String(recipeMinCarbs));
    if (recipeMaxCarbs !== '') params.set('maxCarbs', String(recipeMaxCarbs));
    if (recipeMinFats !== '') params.set('minFats', String(recipeMinFats));
    if (recipeMaxFats !== '') params.set('maxFats', String(recipeMaxFats));
    if (recipeMinVitaminD !== '') params.set('minVitaminD', String(recipeMinVitaminD));
    if (recipeMinVitaminB12 !== '') params.set('minVitaminB12', String(recipeMinVitaminB12));
    if (recipeMinIron !== '') params.set('minIron', String(recipeMinIron));
    if (recipeMinMagnesium !== '') params.set('minMagnesium', String(recipeMinMagnesium));
    if (recipeMinPotassium !== '') params.set('minPotassium', String(recipeMinPotassium));

    try {
      const results = await authRequest<RecipeSearchResult[]>('get', `/recipes${params.toString() ? `?${params.toString()}` : ''}`);
      setRecipeResults(results);
      setMessage(`Found ${results.length} recipes.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const generateCustomRecipe = async () => {
    clearMessages();
    try {
      const created = await authRequest<RecipeSearchResult>('post', '/recipes/generate-custom', {
        query: recipeQuery.trim() || 'personalized balanced meal',
        cuisine: recipeCuisineFilter.trim() || preferences.cuisine_preferences?.[0] || undefined,
        dietaryTags: (recipeDietaryTags.length > 0 ? recipeDietaryTags : (preferences.dietary_restrictions || [])),
        allergies: recipeAllergies.length > 0 ? recipeAllergies : (preferences.allergies || []),
        maxTime: recipeMaxTime === '' ? undefined : Number(recipeMaxTime),
      });
      setRecipeResults((prev) => [created, ...prev]);
      setMessage(`Custom recipe generated: ${created.title}`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const openRecipeDetails = async (recipeId: number) => {
    clearMessages();
    setRecipeDetailLoading(true);
    try {
      const recipe = await authRequest<RecipeDetail>('get', `/recipes/${recipeId}`);
      setSelectedRecipe(recipe);
      setRecipeServings(recipe.servings || 1);
      setSubstitutionIngredient(recipe.ingredient_details?.[0]?.label || recipe.ingredients?.[0]?.label || '');
      setIngredientSubstitutions([]);
      const variationQuery = `${recipe.title} ${recipe.cuisine} ${(recipe.dietary_tags || []).join(' ')}`.trim();
      const variations = await authRequest<RecipeSearchResult[]>('get', `/recipes/rag/search?q=${encodeURIComponent(variationQuery)}&limit=4`);
      setRecipeVariations(variations.filter((item) => item.id !== recipe.id));
      const reviews = await authRequest<RecipeReview[]>('get', `/recipes/${recipe.id}/reviews`);
      setSelectedRecipeReviews(reviews || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setRecipeDetailLoading(false);
    }
  };

  const submitRecipeReview = async () => {
    if (!selectedRecipe) return;
    clearMessages();
    try {
      await authRequest('post', `/recipes/${selectedRecipe.id}/reviews`, {
        rating: reviewRating,
        comment: reviewComment,
      });
      setReviewComment('');
      setMessage('Review submitted. It will appear after moderation.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const loadIngredientCatalog = async () => {
    if (ingredientCatalog.length > 0) return ingredientCatalog;
    const catalog = await authRequest<IngredientCatalogItem[]>('get', '/ingredients');
    setIngredientCatalog(catalog);
    return catalog;
  };

  const suggestIngredientSubstitutions = async () => {
    if (!selectedRecipe || !substitutionIngredient.trim()) return;
    const catalog = await loadIngredientCatalog();
    const current = substitutionIngredient.toLowerCase();
    const currentItem = catalog.find((item) => item.label.toLowerCase().includes(current));
    const baseCategory = currentItem?.category || 'other';
    const substitutions = catalog
      .filter((item) => item.id !== currentItem?.id)
      .filter((item) => item.category === baseCategory || item.label.toLowerCase().includes(current.split(' ')[0] || current))
      .slice(0, 6);
    setIngredientSubstitutions(substitutions);
  };

  const scaledRecipeNutrition = (recipe: RecipeDetail, servings: number) => {
    const baseServings = recipe.servings || 1;
    const factor = servings / baseServings;
    return {
      calories: Number(((recipe.nutrition_summary?.calories || 0) * factor).toFixed(1)),
      protein: Number(((recipe.nutrition_summary?.protein || 0) * factor).toFixed(1)),
      carbs: Number(((recipe.nutrition_summary?.carbs || 0) * factor).toFixed(1)),
      fats: Number(((recipe.nutrition_summary?.fats || 0) * factor).toFixed(1)),
    };
  };

  const scaledRecipeIngredients = (recipe: RecipeDetail, servings: number) => {
    const baseServings = recipe.servings || 1;
    const factor = servings / baseServings;
    const sourceIngredients = recipe.ingredient_details || recipe.ingredients || [];
    return sourceIngredients.map((ingredient) => ({
      ...ingredient,
      quantity: Number((ingredient.quantity * factor).toFixed(1)),
    }));
  };

  useEffect(() => {
    const run = async () => {
      if (!selectedRecipe) {
        setRecipeCalculatedNutrition(null);
        return;
      }

      const ingredients = scaledRecipeIngredients(selectedRecipe, recipeServings).map((ingredient) => ({
        name: ingredient.label,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
      }));

      try {
        const recalculated = await authRequest<{ calories: number; protein: number; carbs: number; fats: number }>(
          'post',
          '/meal-planner/nutrition/calculate',
          { ingredients, servings: recipeServings },
        );
        setRecipeCalculatedNutrition(recalculated);
      } catch {
        setRecipeCalculatedNutrition(null);
      }
    };

    run();
  }, [selectedRecipe, recipeServings, authRequest]);

  const loadShoppingList = async () => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      const data = await authRequest<ShoppingListResponse>('post', `/meal-planner/${mealPlan.id}/shopping-list`);
      setShoppingList(data);
      setMessage('Shopping list generated.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const loadMealShoppingList = async (mealId: number) => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      const data = await authRequest<ShoppingListResponse>('post', `/meal-planner/${mealPlan.id}/meals/${mealId}/shopping-list`);
      setShoppingList(data);
      setMessage('Shopping list generated for selected meal.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const regeneratePlan = async () => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      await authRequest('post', `/meal-planner/${mealPlan.id}/regenerate`);
      await generateMealPlan();
      setMessage('Meal plan regenerated.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const regenerateSingleMeal = async (mealId: number) => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      const result = await authRequest<{ plan: PlannerMealPlan }>('post', `/meal-planner/${mealPlan.id}/regenerate-meal`, { mealId });
      setMealPlan(result.plan);
      const [trends, summary] = await Promise.all([
        authRequest<NutritionTrendsResponse>('get', '/meal-planner/nutrition/trends'),
        authRequest<NutritionSummaryResponse>('get', `/meal-planner/${mealPlan.id}/nutrition-summary`),
      ]);
      setNutritionTrends(trends);
      setNutritionSummary(summary);
      setShoppingList(null);
      setMessage('Meal regenerated successfully.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const replaceMealWithAlternative = async (mealId: number, recipeId: number) => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      const result = await authRequest<{ plan: PlannerMealPlan }>('post', `/meal-planner/${mealPlan.id}/replace-meal`, {
        mealId,
        recipeId,
      });
      setMealPlan(result.plan);
      const [trends, summary] = await Promise.all([
        authRequest<NutritionTrendsResponse>('get', '/meal-planner/nutrition/trends'),
        authRequest<NutritionSummaryResponse>('get', `/meal-planner/${mealPlan.id}/nutrition-summary`),
      ]);
      setNutritionTrends(trends);
      setNutritionSummary(summary);
      setShoppingList(null);
      setMessage('Meal replaced with selected alternative.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const deleteMeal = async (mealId: number) => {
    if (!mealPlan?.id) return;
    if (!window.confirm('Delete this meal from the plan?')) return;

    clearMessages();
    try {
      const result = await authRequest<{ plan: PlannerMealPlan }>('delete', `/meal-planner/${mealPlan.id}/meals/${mealId}`);
      setMealPlan(result.plan);
      setShoppingList(null);
      const [trends, summary] = await Promise.all([
        authRequest<NutritionTrendsResponse>('get', '/meal-planner/nutrition/trends'),
        authRequest<NutritionSummaryResponse>('get', `/meal-planner/${mealPlan.id}/nutrition-summary`),
      ]);
      setNutritionTrends(trends);
      setNutritionSummary(summary);
      setMessage('Meal deleted successfully.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const addManualMeal = async () => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      if (!manualMealName.trim()) {
        setError('Enter a meal name before adding a manual meal.');
        return;
      }

      const result = await authRequest<{ meal: any }>('post', `/meal-planner/${mealPlan.id}/manual-meal`, {
        name: manualMealName,
        meal_type: manualMealType,
        scheduled_time: manualMealTime,
        calories: manualCalories,
      });

      setMealPlan((previous) => {
        if (!previous) return previous;
        return {
          ...previous,
          meals: [...(previous.meals || []), result.meal],
        };
      });

      setManualMealName('');
      setMessage('Manual meal added.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const updateMealTimeDraft = (mealId: number, value: string) => {
    setMealTimeDrafts((previous) => ({
      ...previous,
      [mealId]: value,
    }));
  };

  const updateMealScheduledTime = async (mealId: number) => {
    if (!mealPlan?.id) return;

    clearMessages();
    const draftValue = mealTimeDrafts[mealId];
    if (!draftValue) {
      setError('Select date and time before saving.');
      return;
    }

    const parsed = new Date(draftValue);
    if (Number.isNaN(parsed.getTime())) {
      setError('Invalid meal time format.');
      return;
    }

    try {
      setMealTimeSavingId(mealId);
      const result = await authRequest<{ plan: PlannerMealPlan }>(
        'put',
        `/meal-planner/${mealPlan.id}/meals/${mealId}/time`,
        { scheduled_time: parsed.toISOString() },
      );
      setMealPlan(result.plan);

      const [trends, summary] = await Promise.all([
        authRequest<NutritionTrendsResponse>('get', '/meal-planner/nutrition/trends'),
        authRequest<NutritionSummaryResponse>('get', `/meal-planner/${mealPlan.id}/nutrition-summary`),
      ]);
      setNutritionTrends(trends);
      setNutritionSummary(summary);
      setMessage('Meal time updated.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setMealTimeSavingId(null);
    }
  };

  const swapMealsInPlan = async (fromMealId: number, toMealId: number) => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      await authRequest('put', `/meal-planner/${mealPlan.id}/swap`, { fromMealId, toMealId });
      await generateMealPlan();
      setMessage('Meals swapped.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const updateShoppingItem = async (category: string, item: string, quantity?: number, remove?: boolean) => {
    if (!mealPlan?.id) return;
    try {
      const data = await authRequest<ShoppingListResponse>('put', `/meal-planner/${mealPlan.id}/shopping-list`, {
        category,
        item,
        quantity,
        remove,
      });
      setShoppingList(data);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const loadVersions = async () => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      const data = await authRequest<{ versions: Array<{ id: number; created_at: string; version: string }> }>('get', `/meal-planner/${mealPlan.id}/versions`);
      setVersions(data.versions || []);
      setMessage('Plan versions loaded.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const restoreVersion = async (versionId: number) => {
    if (!mealPlan?.id) return;
    clearMessages();
    try {
      await authRequest('post', `/meal-planner/${mealPlan.id}/restore`, { versionId });
      await generateMealPlan();
      setMessage(`Version ${versionId} restored.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const handleEnable2FA = async () => {
    clearMessages();
    try {
      const result = await authRequest<{ qrCodeUrl: string }>('post', '/auth/2fa/enable');
      setTwofaQr(result.qrCodeUrl);
      setMessage('2FA secret generated. Scan the QR code and confirm the token below.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const handleConfirm2FA = async () => {
    clearMessages();
    try {
      await authRequest('post', '/auth/2fa/confirm', { token: twofaToken });
      setMessage('2FA enabled successfully.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const handleDisable2FA = async () => {
    clearMessages();
    try {
      await authRequest('post', '/auth/2fa/disable');
      setMessage('2FA disabled.');
      setTwofaQr('');
      setTwofaToken('');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const hasAuth = Boolean(accessToken);

  useEffect(() => {
    if (!mealPlan) {
      setMealTimeDrafts({});
      return;
    }

    const drafts: Record<number, string> = {};
    for (const meal of mealPlan.meals || []) {
      drafts[meal.id] = toDateTimeLocalValue(meal.scheduled_time);
    }
    setMealTimeDrafts(drafts);
  }, [mealPlan]);

  const targetWeight = Number(goal.target_weight_kg || 0);

  const weightLineData = useMemo(() => {
    const labels = chartData?.weight_data?.map((point) => new Date(point.date).toLocaleDateString()) || [];
    const weights = chartData?.weight_data?.map((point) => Number(point.weight || 0)) || [];

    return {
      labels,
      datasets: [
        {
          label: 'Weight (kg)',
          data: weights,
          borderColor: '#0f766e',
          backgroundColor: 'rgba(15, 118, 110, 0.18)',
          tension: 0.25,
        },
        {
          label: 'Goal weight reference',
          data: labels.map(() => targetWeight),
          borderColor: '#e11d48',
          borderDash: [6, 4],
          tension: 0,
        },
      ],
    };
  }, [chartData, targetWeight]);

  const scoreLineData = useMemo(() => {
    const labels = chartData?.wellness_score_data?.map((point) => new Date(point.date).toLocaleDateString()) || [];
    const values = chartData?.wellness_score_data?.map((point) => Number(point.score || 0)) || [];

    return {
      labels,
      datasets: [
        {
          label: 'Wellness score',
          data: values,
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37, 99, 235, 0.2)',
          tension: 0.25,
          fill: true,
        },
      ],
    };
  }, [chartData]);

  const activityBarData = useMemo(() => {
    const labels = chartData?.activity_data?.map((point) => new Date(point.date).toLocaleDateString()) || [];
    const values = chartData?.activity_data?.map((point) => Number(point.days || 0)) || [];

    return {
      labels,
      datasets: [
        {
          label: 'Activity days',
          data: values,
          backgroundColor: ['#f59e0b', '#fb7185', '#38bdf8', '#4ade80', '#c084fc'],
        },
      ],
    };
  }, [chartData]);

  const milestoneProgress = useMemo(() => {
    if (goal.goal_type === 'general_fitness') {
      const levels = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
      const currentIndex = levels.indexOf(profile.activity_level || '');
      const targetIndex = levels.indexOf(goal.target_activity_level || '');
      if (currentIndex < 0 || targetIndex < 0) {
        return 0;
      }
      if (currentIndex >= targetIndex) {
        return 100;
      }
      return Math.max(0, Math.min(100, (currentIndex / Math.max(targetIndex, 1)) * 100));
    }

    const firstWeight = Number(chartData?.weight_data?.[0]?.weight ?? profile.weight_kg ?? 0);
    const currentWeight = Number(profile.weight_kg || 0);
    const targetWeight = Number(goal.target_weight_kg || 0);

    if (firstWeight <= 0 || targetWeight <= 0 || currentWeight <= 0) {
      return 0;
    }

    if (goal.goal_type === 'weight_loss') {
      if (currentWeight <= targetWeight) {
        return 100;
      }
      const denominator = firstWeight - targetWeight;
      if (denominator <= 0) {
        return 0;
      }
      return Math.max(0, Math.min(100, ((firstWeight - currentWeight) / denominator) * 100));
    }

    if (goal.goal_type === 'muscle_gain') {
      if (currentWeight >= targetWeight) {
        return 100;
      }
      const denominator = targetWeight - firstWeight;
      if (denominator <= 0) {
        return 0;
      }
      return Math.max(0, Math.min(100, ((currentWeight - firstWeight) / denominator) * 100));
    }

    return 0;
  }, [chartData, goal.goal_type, goal.target_activity_level, goal.target_weight_kg, profile.activity_level, profile.weight_kg]);

  const milestoneTracking = useMemo(() => {
    const firstWeight = Number(chartData?.weight_data?.[0]?.weight || profile.weight_kg || 0);
    const currentWeight = Number(profile.weight_kg || 0);
    const targetWeightValue = Number(goal.target_weight_kg || 0);

    let weightPercent = 0;
    if (goal.goal_type === 'weight_loss' && firstWeight > 0 && targetWeightValue > 0 && firstWeight > targetWeightValue) {
      const denom = firstWeight - targetWeightValue;
      weightPercent = Math.max(0, Math.min(100, ((firstWeight - currentWeight) / denom) * 100));
    } else if (goal.goal_type === 'muscle_gain' && firstWeight > 0 && targetWeightValue > firstWeight) {
      const denom = targetWeightValue - firstWeight;
      weightPercent = Math.max(0, Math.min(100, ((currentWeight - firstWeight) / denom) * 100));
    }

    const weightUnlocked = Math.floor(weightPercent / 5);
    const weightNext = Math.min(100, (weightUnlocked + 1) * 5);

    const firstActivity = Number(chartData?.activity_data?.[0]?.days || 0);
    const currentActivity = Number(assessment.weekly_activity_days || 0);
    const activityGain = Math.max(0, currentActivity - firstActivity);
    const activityUnlocked = activityGain;

    const activitySeries = chartData?.activity_data || [];
    let habitsStreak = 0;
    for (let index = activitySeries.length - 1; index >= 0; index -= 1) {
      const days = Number(activitySeries[index]?.days || 0);
      if (days >= 3) {
        habitsStreak += 1;
      } else {
        break;
      }
    }
    const habitsUnlocked = Math.floor(habitsStreak / 3);

    return {
      weight: {
        progress: weightPercent,
        unlocked: weightUnlocked,
        next: weightNext,
      },
      activity: {
        gain: activityGain,
        unlocked: activityUnlocked,
        next: firstActivity + activityUnlocked + 1,
      },
      habits: {
        streak: habitsStreak,
        unlocked: habitsUnlocked,
        next: (habitsUnlocked + 1) * 3,
      },
    };
  }, [assessment.weekly_activity_days, chartData, goal.goal_type, goal.target_weight_kg, profile.weight_kg]);

  const scoreBreakdown = useMemo(() => {
    const bmiComponent = (() => {
      const bmi = bmiData?.bmi || 0;
      if (bmi >= 18.5 && bmi < 25) return 30;
      if (bmi >= 17 && bmi < 30) return 24;
      if (bmi >= 16 && bmi < 35) return 18;
      return 12;
    })();

    const activityComponent = Math.min(30, ((assessment.weekly_activity_days || 0) / 5) * 30);
    const progressComponent = Math.min(20, milestoneProgress * 0.2);
    const habitsComponent = assessment.fitness_level === 'advanced' ? 20 : assessment.fitness_level === 'intermediate' ? 16 : 10;

    return [
      { label: 'BMI range (30%)', value: bmiComponent.toFixed(1) },
      { label: 'Activity (30%)', value: activityComponent.toFixed(1) },
      { label: 'Goal progress (20%)', value: progressComponent.toFixed(1) },
      { label: 'Habits (20%)', value: habitsComponent.toFixed(1) },
    ];
  }, [assessment.fitness_level, assessment.weekly_activity_days, bmiData?.bmi, milestoneProgress]);

  const latestInsight = insights[0] || null;

  const recommendationHighlights = useMemo(() => {
    if (!latestInsight?.content) {
      return [] as string[];
    }

    return latestInsight.content
      .split(/\n|\.\s+/)
      .map((item) => item.replace(/^[-*\d.)\s]+/, '').trim())
      .filter((item) => item.length > 25)
      .slice(0, 3);
  }, [latestInsight]);

  const progressHighlights = useMemo(() => {
    const items: Array<{ label: string; value: string; tone: 'good' | 'neutral' | 'attention' }> = [];

    items.push({
      label: 'Weekly score movement',
      value: `${(weekly?.wellness_score_change || 0) >= 0 ? '+' : ''}${(weekly?.wellness_score_change || 0).toFixed(2)}`,
      tone: (weekly?.wellness_score_change || 0) > 0 ? 'good' : (weekly?.wellness_score_change || 0) < 0 ? 'attention' : 'neutral',
    });

    items.push({
      label: 'Activity consistency',
      value: `${assessment.weekly_activity_days || 0} days/week`,
      tone: (assessment.weekly_activity_days || 0) >= 4 ? 'good' : (assessment.weekly_activity_days || 0) >= 2 ? 'neutral' : 'attention',
    });

    if (goal.goal_type === 'general_fitness') {
      items.push({
        label: 'Goal progress',
        value: `${milestoneProgress.toFixed(1)}% toward target activity`,
        tone: milestoneProgress >= 70 ? 'good' : milestoneProgress >= 35 ? 'neutral' : 'attention',
      });
    } else {
      items.push({
        label: 'Next weight milestone',
        value: `${milestoneTracking.weight.next}% goal progress`,
        tone: milestoneTracking.weight.progress >= 5 ? 'good' : 'neutral',
      });
    }

    return items;
  }, [assessment.weekly_activity_days, goal.goal_type, milestoneProgress, milestoneTracking.weight.next, milestoneTracking.weight.progress, weekly?.wellness_score_change]);

  const [showSettings, setShowSettings] = useState(false);
  const [authView, setAuthView] = useState<'login' | 'register' | 'forgot'>('login');
  const [devResetUrl, setDevResetUrl] = useState('');

  const gaugeStyle = {
    background: `conic-gradient(#059669 ${Math.min(Math.max(wellnessScore, 0), 100)}%, #e2e8f0 0%)`,
  };

  const renderAuthPage = () => {
    const switchView = (view: typeof authView) => {
      clearMessages();
      setDevResetUrl('');
      setLoginNeedsTwoFactor(false);
      setTwofaToken('');
      setAuthView(view);
    };

    return (
      <div className="auth-page">
        <div className="auth-bg" />
        <div className="auth-container">
          <div className="auth-brand">
            <div className="brand-icon">💪</div>
            <h1>Wellness App</h1>
            <p>Your personal wellness platform. Track health, visualize progress, get AI-powered insights.</p>
          </div>

          {authView === 'login' && (
            <form onSubmit={handleLogin} className="auth-card">
              <h2>Sign in</h2>
              <p className="auth-hint">Welcome back. Pick up right where you left off.</p>
              <div className="field-group">
                <input placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
                <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" minLength={8} required />
                {loginNeedsTwoFactor && (
                  <input
                    placeholder="6-digit authentication code"
                    value={twofaToken}
                    onChange={(e) => setTwofaToken(e.target.value)}
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    minLength={6}
                    maxLength={8}
                    required
                  />
                )}
              </div>
              <button type="submit" className="btn-primary btn-full">Sign in</button>
              {loginNeedsTwoFactor && <p className="auth-hint">Two-factor authentication is enabled for this account. Enter the code from your authenticator app to continue.</p>}
              <div className="auth-row-links">
                <button type="button" className="link-btn" onClick={() => switchView('forgot')}>Forgot password?</button>
              </div>
              <div className="oauth-divider"><span>or continue with</span></div>
              <div className="oauth-buttons">
                <a className="oauth-btn discord" href={`${OAUTH_BACKEND}/auth/discord`}>Discord</a>
                <a className="oauth-btn github" href={`${OAUTH_BACKEND}/auth/github`}>GitHub</a>
              </div>
              <div className="auth-footer">
                No account? <button type="button" className="link-btn" onClick={() => switchView('register')}>Create one</button>
              </div>
            </form>
          )}

          {authView === 'register' && (
            <form onSubmit={handleRegister} className="auth-card">
              <h2>Create account</h2>
              <p className="auth-hint">Create your account first. You can fill health data later in the Health Data tab.</p>
              <div className="field-group">
                <input placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
                <input type="password" placeholder="Password (min 8 characters)" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={8} required />
              </div>
              <button type="submit" className="btn-primary btn-full">Create account</button>
              <div className="oauth-divider"><span>or continue with</span></div>
              <div className="oauth-buttons">
                <a className="oauth-btn discord" href={`${OAUTH_BACKEND}/auth/discord`}>Discord</a>
                <a className="oauth-btn github" href={`${OAUTH_BACKEND}/auth/github`}>GitHub</a>
              </div>
              <div className="auth-footer">
                Already have an account? <button type="button" className="link-btn" onClick={() => switchView('login')}>Sign in</button>
              </div>
            </form>
          )}

          {authView === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="auth-card">
              <button type="button" className="auth-back" onClick={() => switchView('login')}>← Back to sign in</button>
              <h2>Reset password</h2>
              <p className="auth-hint">Enter your email. If SMTP is not configured, the reset link will appear here.</p>
              <div className="field-group">
                <input placeholder="Email address" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} autoComplete="email" required />
              </div>
              <button type="submit" className="btn-primary btn-full">Send reset link</button>
              {devResetUrl && (
                <div className="dev-url-box">
                  <p className="dev-url-label">Dev reset link (SMTP not configured):</p>
                  <a href={devResetUrl} className="dev-url-link" target="_self">{devResetUrl}</a>
                </div>
              )}
              <div className="auth-footer">
                Remembered it? <button type="button" className="link-btn" onClick={() => switchView('login')}>Sign in</button>
              </div>
            </form>
          )}

          {error && <div className="auth-alert error">{error}</div>}
          {message && <div className="auth-alert success">{message}</div>}
        </div>
      </div>
    );
  };

  const renderSettings = () => (
    <div className="settings-overlay" onClick={(e) => { if ((e.target as HTMLElement).classList.contains('settings-overlay')) setShowSettings(false); }}>
      <div className="settings-panel">
        <div className="settings-header">
          <h2>Settings</h2>
          <button type="button" className="close-btn" onClick={() => setShowSettings(false)}>✕</button>
        </div>

        <section className="settings-section">
          <h3>Two-Factor Authentication</h3>
          <div className="settings-row">
            <button type="button" className="btn-secondary" onClick={handleEnable2FA}>Generate QR code</button>
            <input placeholder="6-digit token" value={twofaToken} onChange={(e) => setTwofaToken(e.target.value)} style={{ width: '130px' }} />
            <button type="button" className="btn-primary" onClick={handleConfirm2FA}>Enable 2FA</button>
            <button type="button" className="btn-ghost" onClick={handleDisable2FA}>Disable</button>
          </div>
          {twofaQr && <img src={twofaQr} alt="2FA QR code" className="qr-image" />}
        </section>

        <section className="settings-section">
          <h3>Privacy &amp; Consent</h3>
          <p className="auth-hint" style={{ marginBottom: '0.75rem' }}>
            We collect demographics, physical metrics, lifestyle indicators, dietary preferences/restrictions, goals, and fitness assessments to calculate BMI,
            wellness score, trend analytics, and AI recommendations.
          </p>
          <div className="consent-list">
            <label className="consent-item">
              <input type="checkbox" checked={preferences.data_consent_given} onChange={(e) => updateSharingPreferences({ data_consent_given: e.target.checked })} />
              <span>Approve health data collection and processing</span>
            </label>
            <label className="consent-item">
              <input type="checkbox" checked={preferences.use_for_ai_insights} onChange={(e) => updateSharingPreferences({ use_for_ai_insights: e.target.checked })} />
              <span>Allow AI recommendations based on profile</span>
            </label>
            <label className="consent-item">
              <input type="checkbox" checked={preferences.use_for_analytics} onChange={(e) => updateSharingPreferences({ use_for_analytics: e.target.checked })} />
              <span>Allow analytics and dashboard visualizations</span>
            </label>
            <label className="consent-item">
              <input type="checkbox" checked={preferences.share_anonymized_data} onChange={(e) => updateSharingPreferences({ share_anonymized_data: e.target.checked })} />
              <span>Share anonymized data only</span>
            </label>
            <label className="consent-item">
              <input type="checkbox" checked={preferences.public_profile_visible} onChange={(e) => updateSharingPreferences({ public_profile_visible: e.target.checked })} />
              <span>Allow public visibility of my profile summary</span>
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h3>Email Notifications</h3>
          <div className="consent-list">
            <label className="consent-item">
              <input type="checkbox" checked={preferences.email_notifications_enabled} onChange={(e) => updateSharingPreferences({ email_notifications_enabled: e.target.checked })} />
              <span>Enable email notifications</span>
            </label>
            <label className="consent-item">
              <input
                type="checkbox"
                checked={preferences.notify_milestones}
                disabled={!preferences.email_notifications_enabled}
                onChange={(e) => updateSharingPreferences({ notify_milestones: e.target.checked })}
              />
              <span>Milestone alerts</span>
            </label>
            <label className="consent-item">
              <input
                type="checkbox"
                checked={preferences.notify_weekly_summary}
                disabled={!preferences.email_notifications_enabled}
                onChange={(e) => updateSharingPreferences({ notify_weekly_summary: e.target.checked })}
              />
              <span>Weekly summary</span>
            </label>
            <label className="consent-item">
              <input
                type="checkbox"
                checked={preferences.notify_reminders}
                disabled={!preferences.email_notifications_enabled}
                onChange={(e) => updateSharingPreferences({ notify_reminders: e.target.checked })}
              />
              <span>Reminder emails</span>
            </label>
            <label className="consent-item" style={{ alignItems: 'center' }}>
              <span style={{ minWidth: '150px' }}>Notification frequency</span>
              <select
                value={preferences.notification_frequency}
                disabled={!preferences.email_notifications_enabled}
                onChange={(e) => updateSharingPreferences({ notification_frequency: e.target.value as 'daily' | 'weekly' | 'monthly' })}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </label>
          </div>
        </section>

        <section className="settings-section">
          <h3>Session</h3>
          <div className="settings-row">
            <button type="button" className="btn-secondary" onClick={handleRefreshToken} disabled={!refreshToken}>Refresh access token</button>
            <button type="button" className="btn-ghost danger" onClick={() => { clearTokens(); setShowSettings(false); }}>Log out</button>
          </div>
        </section>

        {error && <div className="auth-alert error">{error}</div>}
        {message && <div className="auth-alert success">{message}</div>}
      </div>
    </div>
  );

  const renderDashboard = () => (
    <div className="tab-content">
      {(() => {
        const latestNutritionPoint = nutritionTrends?.daily?.length
          ? nutritionTrends.daily[nutritionTrends.daily.length - 1]
          : null;
        const latestDelta = latestNutritionPoint?.delta ?? 0;
        const dailyTone = Math.abs(latestDelta) <= 120 ? 'positive' : latestDelta > 0 ? 'warning' : 'neutral';
        const dailyLabel = !latestNutritionPoint
          ? 'No meal-plan nutrition data yet'
          : Math.abs(latestDelta) <= 120
            ? 'On target'
            : latestDelta > 0
              ? 'Above target'
              : 'Below target';

        return (
          <div className="progress-highlight-row" style={{ marginBottom: '0.9rem' }}>
            <div className={`progress-highlight-card ${dailyTone}`}>
              <p className="progress-highlight-label">Daily Nutrition Status</p>
              <p className="progress-highlight-value">{dailyLabel}</p>
              <p className="field-note" style={{ marginTop: 4 }}>
                {latestNutritionPoint
                  ? `${latestNutritionPoint.calories.toFixed(0)} / ${latestNutritionPoint.targetCalories.toFixed(0)} kcal (${latestDelta >= 0 ? '+' : ''}${latestDelta.toFixed(0)} kcal)`
                  : 'Generate a meal plan to start tracking daily intake against target.'}
              </p>
            </div>
          </div>
        );
      })()}

      <div className="page-header">
        <h2>Dashboard</h2>
        <button type="button" className="btn-ghost" onClick={hydrateUserData} disabled={loading}>
          {loading ? 'Loading…' : '↻ Refresh'}
        </button>
      </div>

      {loading ? (
        <div className="skeleton-grid">
          <div className="skeleton" /><div className="skeleton" /><div className="skeleton" /><div className="skeleton" />
        </div>
      ) : (
        <>
          <div className="kpi-row">
            <div className="kpi-card">
              <p className="kpi-label">BMI</p>
              <p className="kpi-value">{bmiData?.bmi?.toFixed(1) || '—'}</p>
              <span className={`badge ${bmiData?.classification || ''}`}>{bmiData?.classification || 'No data'}</span>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Wellness Score</p>
              <div className="gauge" style={gaugeStyle}><span>{wellnessScore.toFixed(0)}</span></div>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Goal Progress</p>
              <p className="kpi-value">{Math.max(0, milestoneProgress).toFixed(1)}%</p>
              <div className="progress-bar"><div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, milestoneProgress))}%` }} /></div>
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Consent</p>
              <p className="kpi-value" style={{ fontSize: '1.1rem' }}>{preferences.data_consent_given ? 'Granted' : 'Pending'}</p>
              {!preferences.data_consent_given && (
                <button type="button" className="btn-secondary" style={{ marginTop: '0.5rem', fontSize: '0.75rem' }} onClick={() => setShowSettings(true)}>
                  Grant consent
                </button>
              )}
            </div>
            <div className="kpi-card">
              <p className="kpi-label">Preference History</p>
              <p className="kpi-value">{preferenceHistoryCount}</p>
              <span className="field-note">tracked updates</span>
            </div>
          </div>

          <div className="summary-row">
            <div className="summary-card">
              <h3>Weekly Summary</h3>
              <div className="summary-stats">
                <div><span className="stat-label">Activity days</span><span className="stat-value">{weekly?.activity_days || 0}</span></div>
                <div><span className="stat-label">Weight change</span><span className="stat-value">{weekly?.weight_change?.toFixed(2) || '0.00'} kg</span></div>
                <div><span className="stat-label">Score change</span><span className="stat-value">{weekly?.wellness_score_change?.toFixed(2) || '0.00'}</span></div>
              </div>
            </div>
            <div className="summary-card">
              <h3>Monthly Summary</h3>
              <div className="summary-stats">
                <div><span className="stat-label">Activity days</span><span className="stat-value">{monthly?.activity_days || 0}</span></div>
                <div><span className="stat-label">Weight change</span><span className="stat-value">{monthly?.weight_change?.toFixed(2) || '0.00'} kg</span></div>
                <div><span className="stat-label">Score change</span><span className="stat-value">{(monthly?.wellness_score_change || 0) >= 0 ? '+' : ''}{monthly?.wellness_score_change?.toFixed(2) || '0.00'}</span></div>
              </div>
            </div>
            <div className="summary-card">
              <h3>Goal</h3>
              <div className="summary-stats">
                <div><span className="stat-label">Type</span><span className="stat-value">{goal.goal_type?.replace('_', ' ') || '—'}</span></div>
                <div><span className="stat-label">Target weight</span><span className="stat-value">{goal.target_weight_kg || '—'} kg</span></div>
                <div><span className="stat-label">Target activity</span><span className="stat-value">{goal.target_activity_level || '—'}</span></div>
              </div>
            </div>
          </div>

          <div className="progress-highlight-row">
            {progressHighlights.map((item) => (
              <div key={item.label} className={`progress-highlight-card ${item.tone}`}>
                <p className="progress-highlight-label">{item.label}</p>
                <p className="progress-highlight-value">{item.value}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const renderHealth = () => (
    <div className="tab-content">
      <div className="page-header">
        <h2>Health Data</h2>
        <div className="header-actions">
          <button type="button" className="btn-ghost" onClick={resetHealthToSuggestedDefaults} disabled={saving || !hasAuth}>
            Reset to suggested defaults
          </button>
          <button type="button" className="btn-primary" onClick={saveHealthData} disabled={saving || !hasAuth || !healthPrefillConfirmed}>
            {saving ? 'Saving…' : 'Save all data'}
          </button>
        </div>
      </div>

      <div className="message warning" role="status">
        Project 1 data is pre-filled. Review and confirm before saving Health Data.
      </div>
      <div className="inline-actions" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            clearMessages();
            setHealthPrefillConfirmed(true);
            healthSnapshotRef.current = JSON.stringify({ profile, goal, assessment, dietary, preferences });
            setMessage('Pre-filled Health Data inputs confirmed. You can save now.');
          }}
        >
          Confirm pre-filled inputs
        </button>
        <span className="field-note">Status: {healthPrefillConfirmed ? 'confirmed' : 'needs confirmation'}</span>
      </div>

      {!preferences.data_consent_given && (
        <div className="info-banner">
          Consent is required before saving health data. <button type="button" className="link-btn" onClick={() => setShowSettings(true)}>Grant consent in Settings.</button>
        </div>
      )}

      <div className="forms-grid">
        <div className="form-card">
          <h3>Basic Profile</h3>
          <div className="field-group">
            <input type="number" placeholder="Age" value={profile.age || ''} onChange={(e) => setProfile({ ...profile, age: Number(e.target.value) })} />
            <select value={profile.gender || ''} onChange={(e) => setProfile({ ...profile, gender: e.target.value })}>
              <option value="">Select gender</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="non_binary">Non-binary</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
            <input type="number" placeholder="Height (cm)" value={profile.height_cm || ''} onChange={(e) => setProfile({ ...profile, height_cm: Number(e.target.value) })} />
            <input type="number" placeholder="Weight (kg)" value={profile.weight_kg || ''} onChange={(e) => setProfile({ ...profile, weight_kg: Number(e.target.value) })} />
            <input placeholder="Occupation type" value={profile.occupation_type || ''} onChange={(e) => setProfile({ ...profile, occupation_type: e.target.value })} />
            <select value={profile.activity_level || ''} onChange={(e) => setProfile({ ...profile, activity_level: e.target.value })}>
              <option value="">Select activity level</option>
              <option value="sedentary">Sedentary</option>
              <option value="light">Light</option>
              <option value="moderate">Moderate</option>
              <option value="active">Active</option>
              <option value="very_active">Very active</option>
            </select>
          </div>
        </div>

        <div className="form-card">
          <h3>Fitness Goal</h3>
          <div className="field-group">
            <select value={goal.goal_type || ''} onChange={(e) => setGoal({ ...goal, goal_type: e.target.value })}>
              <option value="">Select goal type</option>
              <option value="weight_loss">Weight loss</option>
              <option value="muscle_gain">Muscle gain</option>
              <option value="general_fitness">General fitness</option>
            </select>
            <input type="number" placeholder="Target weight (kg)" value={goal.target_weight_kg || ''} onChange={(e) => setGoal({ ...goal, target_weight_kg: Number(e.target.value) })} />
            <select value={goal.target_activity_level || ''} onChange={(e) => setGoal({ ...goal, target_activity_level: e.target.value })}>
              <option value="">Select target activity</option>
              <option value="sedentary">Sedentary</option>
              <option value="light">Light</option>
              <option value="moderate">Moderate</option>
              <option value="active">Active</option>
              <option value="very_active">Very active</option>
            </select>
            <p className="field-note">Changing goal type updates AI recommendations and progress calculations.</p>
          </div>
        </div>

        <div className="form-card">
          <h3>Fitness Assessment</h3>
          <div className="field-group">
            <input type="number" min={0} max={7} placeholder="Weekly activity days (0-7)" value={assessment.weekly_activity_days || ''} onChange={(e) => setAssessment({ ...assessment, weekly_activity_days: Number(e.target.value) })} />
            <input placeholder="Exercise types (comma-separated)" value={(assessment.exercise_types || []).join(', ')} onChange={(e) => setAssessment({ ...assessment, exercise_types: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
            <select value={assessment.session_duration || ''} onChange={(e) => setAssessment({ ...assessment, session_duration: e.target.value })}>
              <option value="">Select session duration</option>
              <option value="15-30min">15–30 min</option>
              <option value="30-60min">30–60 min</option>
              <option value="60+ min">60+ min</option>
            </select>
            <select value={assessment.fitness_level || ''} onChange={(e) => setAssessment({ ...assessment, fitness_level: e.target.value })}>
              <option value="">Select fitness level</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
            <select value={assessment.preferred_environment || ''} onChange={(e) => setAssessment({ ...assessment, preferred_environment: e.target.value })}>
              <option value="">Select preferred environment</option>
              <option value="home">Home</option>
              <option value="gym">Gym</option>
              <option value="outdoors">Outdoors</option>
            </select>
            <select value={assessment.preferred_time || ''} onChange={(e) => setAssessment({ ...assessment, preferred_time: e.target.value })}>
              <option value="">Select preferred time</option>
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="evening">Evening</option>
            </select>
          </div>
        </div>

      </div>
    </div>
  );

  const renderAnalytics = () => (
    <div className="tab-content">
      <div className="page-header">
        <h2>Analytics</h2>
        <button type="button" className="btn-ghost" onClick={hydrateUserData} disabled={loading}>
          {loading ? 'Loading…' : '↻ Refresh'}
        </button>
      </div>

      {loading ? (
        <div className="skeleton-grid">
          <div className="skeleton" /><div className="skeleton" /><div className="skeleton" />
        </div>
      ) : (
        <>
          <div className="charts-grid">
            <div className="chart-card">
              <h3>Weight Tracking</h3>
              <div className="chart-wrap">
                <Line data={weightLineData} options={{ responsive: true, maintainAspectRatio: false }} />
              </div>
            </div>
            <div className="chart-card">
              <h3>Wellness Score Evolution</h3>
              <div className="chart-wrap">
                <Line data={scoreLineData} options={{ responsive: true, maintainAspectRatio: false }} />
              </div>
            </div>
            <div className="chart-card">
              <h3>Activity Level Changes</h3>
              <div className="chart-wrap">
                <Bar data={activityBarData} options={{ responsive: true, maintainAspectRatio: false }} />
              </div>
            </div>
            <div className="chart-card">
              <h3>Score Breakdown</h3>
              <div className="breakdown-list">
                {scoreBreakdown.map((item) => (
                  <div key={item.label} className="breakdown-row">
                    <span className="breakdown-label">{item.label}</span>
                    <div className="breakdown-bar-wrap">
                      <div className="breakdown-bar-fill" style={{ width: `${Math.min(100, (parseFloat(item.value) / 30) * 100)}%` }} />
                    </div>
                    <strong className="breakdown-value">{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="chart-card">
              <h3>Milestone Tracking</h3>
              <div className="milestone-list">
                <div className="milestone-item">
                  <div className="milestone-top">
                    <span className="milestone-label">Weight (5% steps)</span>
                    <strong className="milestone-value">{milestoneTracking.weight.progress.toFixed(1)}%</strong>
                  </div>
                  <div className="progress-bar milestone-bar">
                    <div className="progress-fill" style={{ width: `${Math.min(100, milestoneTracking.weight.progress)}%` }} />
                  </div>
                  <p className="milestone-meta">{milestoneTracking.weight.unlocked} unlocked · next at {milestoneTracking.weight.next}%</p>
                </div>

                <div className="milestone-item">
                  <div className="milestone-top">
                    <span className="milestone-label">Activity (+1 day/week)</span>
                    <strong className="milestone-value">+{milestoneTracking.activity.gain} days</strong>
                  </div>
                  <div className="progress-bar milestone-bar">
                    <div
                      className="progress-fill"
                      style={{ width: `${Math.min(100, (milestoneTracking.activity.gain / Math.max(1, milestoneTracking.activity.gain + 1)) * 100)}%` }}
                    />
                  </div>
                  <p className="milestone-meta">{milestoneTracking.activity.unlocked} unlocked · next at {milestoneTracking.activity.next} days/week</p>
                </div>

                <div className="milestone-item">
                  <div className="milestone-top">
                    <span className="milestone-label">Habits streak (3 entries)</span>
                    <strong className="milestone-value">{milestoneTracking.habits.streak} streak</strong>
                  </div>
                  <div className="progress-bar milestone-bar">
                    <div className="progress-fill" style={{ width: `${Math.min(100, (milestoneTracking.habits.streak / Math.max(1, milestoneTracking.habits.next)) * 100)}%` }} />
                  </div>
                  <p className="milestone-meta">{milestoneTracking.habits.unlocked} unlocked · next at {milestoneTracking.habits.next}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="tables-row">
            <div className="table-card">
              <h3>Current vs Target</h3>
              <div className="table-scroll">
                <table>
                  <tbody>
                    <tr><td>Current weight</td><td>{profile.weight_kg || '—'} kg</td></tr>
                    <tr><td>Target weight</td><td>{goal.target_weight_kg || '—'} kg</td></tr>
                    <tr><td>Current activity</td><td>{profile.activity_level || '—'}</td></tr>
                    <tr><td>Target activity</td><td>{goal.target_activity_level || '—'}</td></tr>
                    <tr><td>Weekly weight Δ</td><td>{weekly?.weight_change?.toFixed(2) || '0.00'} kg</td></tr>
                    <tr><td>Monthly weight Δ</td><td>{monthly?.weight_change?.toFixed(2) || '0.00'} kg</td></tr>
                    <tr><td>Trend</td><td>{(monthly?.wellness_score_change || 0) >= 0 ? 'Improving' : 'Needs attention'}</td></tr>
                    <tr><td>Latest AI recommendation</td><td>{insights[0]?.content?.slice(0, 90) || 'Generate insight to compare against goals'}...</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="table-card">
              <h3>Historical Snapshots</h3>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr><th>Date</th><th>Weight</th><th>BMI</th><th>Wellness</th><th>Activity</th></tr>
                  </thead>
                  <tbody>
                    {(chartData?.weight_data || []).length === 0 ? (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: '#6b7280' }}>No history yet — save health data to record a snapshot.</td></tr>
                    ) : (chartData?.weight_data || []).map((point, index) => (
                      <tr key={`${point.date}-${index}`}>
                        <td>{new Date(point.date).toLocaleDateString()}</td>
                        <td>{point.weight || '—'}</td>
                        <td>{point.bmi || '—'}</td>
                        <td>{chartData?.wellness_score_data[index]?.score || '—'}</td>
                        <td>{chartData?.activity_data[index]?.days || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );

  const renderInsights = () => (
    <div className="tab-content">
      <div className="page-header">
        <h2>AI Insights</h2>
        <div className="header-actions">
          <button type="button" className="btn-primary" onClick={generateInsight} disabled={!hasAuth || !healthDataReady}>Generate insight</button>
          <button type="button" className="btn-ghost" onClick={exportData} disabled={!hasAuth}>Export data</button>
        </div>
      </div>

      {!healthDataReady && (
        <div className="message warning" role="status">
          Complete and save Health Data first to unlock AI Insights.
        </div>
      )}

      {latestInsight && (
        <div className="insight-hero-card">
          <div className="insight-hero-top">
            <div>
              <p className="insight-hero-label">Latest recommendation</p>
              <h3>{goal.goal_type?.replace('_', ' ') || 'general fitness'} focus</h3>
            </div>
            <span className={`priority-badge ${latestInsight.priority}`}>{latestInsight.priority}</span>
          </div>
          <p className="insight-hero-copy">{latestInsight.content.slice(0, 220)}{latestInsight.content.length > 220 ? '…' : ''}</p>
          {recommendationHighlights.length > 0 && (
            <div className="recommendation-chip-row">
              {recommendationHighlights.map((item) => (
                <div key={item} className="recommendation-chip">{item}</div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="insights-layout">
        <div className="insights-feed">
          {insights.length === 0 ? (
            <div className="empty-state">
              <p>No insights yet. Click &quot;Generate insight&quot; to get AI-powered wellness recommendations.</p>
              <p className="empty-hint">If the AI service is unavailable, the system returns cached recommendations automatically.</p>
            </div>
          ) : (
            <div className="insight-list">
              {insights.map((insight) => {
                const expanded = expandedInsightId === insight.id;
                return (
                  <div key={insight.id} className="insight-card">
                    <div className="insight-meta">
                      <span className={`priority-badge ${insight.priority}`}>{insight.priority}</span>
                      <span className="insight-date">{new Date(insight.created_at).toLocaleDateString()}</span>
                      <button type="button" className="link-btn" onClick={() => setExpandedInsightId(expanded ? null : insight.id)}>
                        {expanded ? 'Show less' : 'Read more'}
                      </button>
                    </div>
                    <p className={`insight-content ${expanded ? 'expanded' : ''}`}>{insight.content}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="insights-info">
          <div className="info-card">
            <h3>How AI works</h3>
            <ul>
              <li>Goal-aware prompts reference your active fitness goal.</li>
              <li>PII removed before prompt construction.</li>
              <li>Output sanitized and checked against dietary restrictions.</li>
              <li>Cached recommendations returned if AI service is unavailable.</li>
            </ul>
          </div>
          <div className="info-card">
            <h3>Try it out</h3>
            <p>Change goal type from <em>weight loss</em> to <em>muscle gain</em> in Health Data, save, then generate a new insight — the recommendation will adapt accordingly.</p>
          </div>
        </div>
      </div>

      {exportPayload && (
        <div className="export-preview-card">
          <h3>Export Preview</h3>
          <pre className="export-code">{exportPayload}</pre>
        </div>
      )}
    </div>
  );

  const renderNutrition = () => {
    const totals = (mealPlan?.meals || []).reduce(
      (acc, meal) => {
        acc.calories += Number(meal.nutrition?.calories || 0);
        acc.protein += Number(meal.nutrition?.protein || 0);
        acc.carbs += Number(meal.nutrition?.carbs || 0);
        acc.fats += Number(meal.nutrition?.fats || 0);
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fats: 0 },
    );

    const uniquePlanDays = new Set(
      (mealPlan?.meals || [])
        .map((meal) => String(meal.scheduled_time || '').slice(0, 10))
        .filter(Boolean),
    ).size;
    const planDayMultiplier = mealPlan?.duration === 'weekly' ? Math.max(1, uniquePlanDays || 7) : 1;

    const dailyTargetCalories = preferences.calorie_target || 2000;
    const targetCalories = dailyTargetCalories * planDayMultiplier;
    const progress = Math.min(140, Math.max(0, (totals.calories / Math.max(1, targetCalories)) * 100));
    const macroTargets = preferences.macronutrient_targets || { protein: 110, carbs: 220, fats: 65 };
    const macroTargetsForPeriod = {
      protein: Number(macroTargets.protein || 0) * planDayMultiplier,
      carbs: Number(macroTargets.carbs || 0) * planDayMultiplier,
      fats: Number(macroTargets.fats || 0) * planDayMultiplier,
    };
    const macroProgressRows = [
      { key: 'protein', label: 'Protein', total: totals.protein, target: macroTargetsForPeriod.protein, color: '#22c55e' },
      { key: 'carbs', label: 'Carbs', total: totals.carbs, target: macroTargetsForPeriod.carbs, color: '#3b82f6' },
      { key: 'fats', label: 'Fats', total: totals.fats, target: macroTargetsForPeriod.fats, color: '#f59e0b' },
    ];
    const macroChartData = {
      labels: ['Protein', 'Carbs', 'Fats'],
      datasets: [{
        data: [totals.protein, totals.carbs, totals.fats],
        backgroundColor: ['#22c55e', '#3b82f6', '#f59e0b'],
        borderWidth: 0,
      }],
    };

    const trendSource = plannerDuration === 'weekly' ? nutritionTrends?.weekly || [] : nutritionTrends?.monthly || [];
    const trendLineData = {
      labels: trendSource.map((x) => x.date),
      datasets: [
        {
          label: 'Calorie delta (kcal)',
          data: trendSource.map((x) => x.delta),
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37, 99, 235, 0.15)',
          fill: true,
          tension: 0.25,
        },
      ],
    };

    const togglePreferenceValue = (field: 'dietary_restrictions' | 'allergies', value: string) => {
      setPreferences((previous) => {
        const current = previous[field] || [];
        const exists = current.includes(value);
        return {
          ...previous,
          [field]: exists ? current.filter((x) => x !== value) : [...current, value],
        };
      });
    };

    const mealsByDay = (() => {
      if (!mealPlan) return [] as Array<{ dayKey: string; dayLabel: string; meals: typeof mealPlan.meals }>;

      const grouped = new Map<string, typeof mealPlan.meals>();
      for (const meal of mealPlan.meals) {
        const parsed = new Date(meal.scheduled_time);
        const dayKey = Number.isNaN(parsed.getTime())
          ? String(meal.scheduled_time).slice(0, 10)
          : parsed.toISOString().slice(0, 10);

        if (!grouped.has(dayKey)) {
          grouped.set(dayKey, []);
        }
        grouped.get(dayKey)!.push(meal);
      }

      return Array.from(grouped.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([dayKey, meals]) => {
          const parsed = new Date(dayKey);
          const dayLabel = Number.isNaN(parsed.getTime())
            ? dayKey || 'Unknown day'
            : parsed.toLocaleDateString(undefined, {
              weekday: 'short',
              day: '2-digit',
              month: 'short',
            });

          const sortedMeals = [...meals].sort((left, right) => {
            const leftTs = new Date(left.scheduled_time).getTime();
            const rightTs = new Date(right.scheduled_time).getTime();
            return leftTs - rightTs;
          });

          return { dayKey, dayLabel, meals: sortedMeals };
        });
    })();

    const mealDayLabels = new Map<number, string>();
    for (const day of mealsByDay) {
      for (const meal of day.meals) {
        mealDayLabels.set(meal.id, `${day.dayLabel} • ${new Date(meal.scheduled_time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`);
      }
    }

    return (
      <div className="tab-content nutrition-planner">
        <div className="page-header">
          <h2>Nutrition Planner</h2>
          <div className="header-actions">
            <button type="button" className="btn-primary" onClick={generateMealPlan} disabled={!healthDataReady}>Generate plan</button>
            <button type="button" className="btn-ghost" onClick={regeneratePlan} disabled={!mealPlan}>Regenerate</button>
          </div>
        </div>

        {!healthDataReady && (
          <div className="message warning" role="status">
            Complete and save Health Data first to unlock Nutrition Planner generation.
          </div>
        )}

        <div className="planner-section">
          <h3 className="section-title">Step 1: Plan Preferences</h3>
          <div className="forms-grid">
            <div className="form-card">
              <h4>Plan Request</h4>
              <div className="field-group">
                <select value={plannerDuration} onChange={(e) => { setPlannerDuration(e.target.value as 'daily' | 'weekly'); }}>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
                <input type="date" value={plannerDate} onChange={(e) => { setPlannerDate(e.target.value); }} />
                <input type="number" min={1} max={10} placeholder="Meals/day" value={preferences.meals_per_day || 3} onChange={(e) => { setPreferences({ ...preferences, meals_per_day: Number(e.target.value) }); }} />
                <input placeholder="Timezone" value={preferences.timezone || 'UTC'} onChange={(e) => { setPreferences({ ...preferences, timezone: e.target.value }); }} />
                <input type="number" min={800} max={7000} placeholder="Calorie target" value={preferences.calorie_target || 2000} onChange={(e) => { setPreferences({ ...preferences, calorie_target: Number(e.target.value) }); }} />
                <input placeholder="Cuisine preferences (comma-separated)" value={(preferences.cuisine_preferences || []).join(', ')} onChange={(e) => { setPreferences({ ...preferences, cuisine_preferences: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) }); }} />
                <input placeholder="Disliked ingredients (comma-separated)" value={(preferences.disliked_ingredients || []).join(', ')} onChange={(e) => { setPreferences({ ...preferences, disliked_ingredients: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) }); }} />
              </div>
            </div>

            <div className="form-card">
              <h4>Dietary Restrictions ({(preferences.dietary_restrictions || []).length})</h4>
              <div className="choice-grid">
                {dietOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`choice-chip ${(preferences.dietary_restrictions || []).includes(option) ? 'active' : ''}`}
                    onClick={() => togglePreferenceValue('dietary_restrictions', option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-card">
              <h4>Allergies/Intolerances ({(preferences.allergies || []).length})</h4>
              <div className="choice-grid">
                {allergyOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`choice-chip ${(preferences.allergies || []).includes(option) ? 'active' : ''}`}
                    onClick={() => togglePreferenceValue('allergies', option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {mealPlan && (
          <div className="planner-section meal-plan-main">
            <div className="section-header">
              <h3 className="section-title">Step 2: Your {mealPlan.duration === 'daily' ? 'Daily' : 'Weekly'} Meal Plan</h3>
              <div className="summary-stats inline">
                <div><span className="stat-label">Calories</span><span className="stat-value">{totals.calories.toFixed(0)} kcal</span></div>
                <div><span className="stat-label">Protein</span><span className="stat-value">{totals.protein.toFixed(1)} g</span></div>
                <div><span className="stat-label">Carbs</span><span className="stat-value">{totals.carbs.toFixed(1)} g</span></div>
                <div><span className="stat-label">Fats</span><span className="stat-value">{totals.fats.toFixed(1)} g</span></div>
              </div>
            </div>

            <div className="progress-section">
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${Math.min(progress, 100)}%`, background: progress > 110 ? '#ef4444' : progress > 95 ? '#f59e0b' : '#10b981' }} />
              </div>
              <p className="progress-text">
                {progress.toFixed(1)}% of {planDayMultiplier > 1 ? `${planDayMultiplier}-day ` : ''}calorie target ({targetCalories} kcal)
              </p>
            </div>

            <div className="nutrition-stats-row">
              <div className="chart-mini">
                <h4>Macro Distribution</h4>
                <div className="chart-wrap" style={{ height: '180px' }}>
                  <Doughnut data={macroChartData} options={{ responsive: true, maintainAspectRatio: false }} />
                </div>
                <div style={{ marginTop: 10, display: 'grid', gap: 10 }}>
                  {macroProgressRows.map((macro) => {
                    const pct = macro.target > 0 ? (macro.total / macro.target) * 100 : 0;
                    return (
                      <div key={macro.key}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
                          <strong>{macro.label}</strong>
                          <span>{macro.total.toFixed(1)}g / {macro.target.toFixed(1)}g ({pct.toFixed(0)}%)</span>
                        </div>
                        <div className="progress-bar" style={{ height: 7 }}>
                          <div
                            className="progress-fill"
                            style={{
                              width: `${Math.min(100, Math.max(0, pct))}%`,
                              background: macro.color,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {nutritionSummary && (
                <div className="ai-summary-card">
                  <h4>AI Nutrition Summary</h4>
                  <p className="summary-text">{nutritionSummary.summary}</p>
                  {nutritionSummary.micronutrientCoverage && (
                    <div className="summary-stats" style={{ marginBottom: 10 }}>
                      <div>
                        <span className="stat-label">Micronutrient coverage</span>
                        <span className="stat-value">{nutritionSummary.micronutrientCoverage.percentage}%</span>
                      </div>
                      <div>
                        <span className="stat-label">Deficiencies</span>
                        <span className="stat-value">{nutritionSummary.micronutrientCoverage.deficiencies.length ? nutritionSummary.micronutrientCoverage.deficiencies.join(', ') : 'None detected'}</span>
                      </div>
                    </div>
                  )}
                  <div className="summary-lists">
                    {nutritionSummary.achievements.length > 0 && (
                      <div>
                        <strong>✅ Achievements:</strong>
                        <ul>{nutritionSummary.achievements.map((a, i) => <li key={i}>{a}</li>)}</ul>
                      </div>
                    )}
                    {nutritionSummary.suggestions.length > 0 && (
                      <div>
                        <strong>💡 Suggestions:</strong>
                        <ul>{nutritionSummary.suggestions.map((s, i) => <li key={i}>{s}</li>)}</ul>
                      </div>
                    )}
                    {nutritionSummary.concerns.length > 0 && (
                      <div>
                        <strong>⚠️ Concerns:</strong>
                        <ul>{nutritionSummary.concerns.map((c, i) => <li key={i}>{c}</li>)}</ul>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="meals-cards-section">
              <h4>Meals</h4>
              <div className="days-grid">
                {mealsByDay.map((day) => (
                  <div key={day.dayKey} className="day-card">
                    <div className="day-header">
                      <h5 className="day-title">{day.dayLabel}</h5>
                      <span className="day-meta">{day.meals.length} meals</span>
                    </div>

                    <div className="meals-grid">
                      {day.meals.map((meal) => {
                        const currentTimeValue = toDateTimeLocalValue(meal.scheduled_time);
                        const draftTimeValue = mealTimeDrafts[meal.id] ?? currentTimeValue;
                        const isTimeChanged = draftTimeValue !== currentTimeValue;

                        return (
                        <div key={meal.id} className="meal-card">
                          <div className="meal-header">
                            <div>
                              <h5>{meal.name}</h5>
                              <span className="meal-type-badge">{meal.meal_type}</span>
                            </div>
                            <div className="meal-calories">{meal.nutrition?.calories || 0} kcal</div>
                          </div>
                          <div className="meal-time-edit">
                            <input
                              type="datetime-local"
                              value={draftTimeValue}
                              onChange={(e) => updateMealTimeDraft(meal.id, e.target.value)}
                            />
                            <button
                              type="button"
                              className="btn-tiny"
                              onClick={() => updateMealScheduledTime(meal.id)}
                              disabled={!draftTimeValue || !isTimeChanged || mealTimeSavingId === meal.id}
                            >
                              {mealTimeSavingId === meal.id ? 'Saving...' : 'Save time'}
                            </button>
                          </div>
                          <div className="meal-time">{new Date(meal.scheduled_time).toLocaleString()}</div>
                          {meal.recipes?.[0]?.title && (
                            <div className="meal-time">Base recipe: {meal.recipes[0].title}</div>
                          )}
                          {(meal.alternatives || []).length > 0 && (
                            <div className="meal-alternatives">
                              <small>🔄 Alternatives</small>
                              <ul className="alternatives-list">
                                {(meal.alternatives_expanded || meal.alternatives || []).slice(0, 3).map((alt, idx) => (
                                  <li key={`${meal.id}-alt-${idx}`}>
                                    <span>{typeof alt === 'object' ? alt.title : `Recipe #${alt}`}</span>
                                    {typeof alt === 'object' && (
                                      <button type="button" className="btn-tiny" style={{ marginLeft: 8 }} onClick={() => replaceMealWithAlternative(meal.id, alt.id)}>
                                        Use
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                              {(meal.alternatives || []).length > 3 && (
                                <p className="alternatives-more">+{(meal.alternatives || []).length - 3} more</p>
                              )}
                            </div>
                          )}
                          <div className="meal-actions">
                            <button type="button" className="btn-ghost" onClick={() => { setSwapFromMealId(meal.id); setSwapToMealId(null); }}>🔀 Swap</button>
                            <button type="button" className="btn-ghost" onClick={() => regenerateSingleMeal(meal.id)}>♻ Regenerate meal</button>
                            <button type="button" className="btn-ghost" onClick={() => loadMealShoppingList(meal.id)}>🛒 Meal shopping list</button>
                            <button type="button" className="btn-ghost" onClick={() => deleteMeal(meal.id)}>🗑 Delete meal</button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="meal-controls-row">
              <div className="control-card">
                <h4>Swap Meals</h4>
                <div className="field-group">
                  <select value={swapFromMealId || ''} onChange={(e) => setSwapFromMealId(Number(e.target.value) || null)}>
                    <option value="">From meal</option>
                    {mealPlan.meals.map((meal) => (
                      <option key={`from-${meal.id}`} value={meal.id}>
                        {mealDayLabels.get(meal.id) || meal.name} • {meal.name}
                      </option>
                    ))}
                  </select>
                  <select value={swapToMealId || ''} onChange={(e) => setSwapToMealId(Number(e.target.value) || null)}>
                    <option value="">To meal</option>
                    {mealPlan.meals.map((meal) => (
                      <option key={`to-${meal.id}`} value={meal.id}>
                        {mealDayLabels.get(meal.id) || meal.name} • {meal.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={!swapFromMealId || !swapToMealId || swapFromMealId === swapToMealId}
                    onClick={() => swapFromMealId && swapToMealId && swapMealsInPlan(swapFromMealId, swapToMealId)}
                  >
                    Swap
                  </button>
                </div>
              </div>

              <div className="control-card">
                <h4>Add Manual Meal</h4>
                <div className="field-group">
                  <input placeholder="Meal name" value={manualMealName} onChange={(e) => setManualMealName(e.target.value)} />
                  <select value={manualMealType} onChange={(e) => setManualMealType(e.target.value)}>
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                    <option value="snack">Snack</option>
                  </select>
                  <input type="datetime-local" value={manualMealTime.slice(0, 16)} onChange={(e) => setManualMealTime(new Date(e.target.value).toISOString())} />
                  <input type="number" placeholder="Calories" value={manualCalories} onChange={(e) => setManualCalories(Number(e.target.value))} />
                  <button type="button" className="btn-secondary" onClick={addManualMeal}>Add meal</button>
                </div>
              </div>
            </div>

            {nutritionTrends && (
              <div className="trends-section">
                <h4>Calorie Trends</h4>
                <div className="chart-wrap" style={{ height: '200px' }}>
                  <Line data={trendLineData} options={{ responsive: true, maintainAspectRatio: false }} />
                </div>
                <div className="summary-stats" style={{ marginTop: '0.75rem' }}>
                  <div><span className="stat-label">Weekly avg</span><span className="stat-value">{nutritionTrends.weeklySummary.avgDelta} kcal</span></div>
                  <div><span className="stat-label">Deficit/Surplus</span><span className="stat-value">{nutritionTrends.weeklySummary.deficitDays}/{nutritionTrends.weeklySummary.surplusDays}</span></div>
                </div>
              </div>
            )}
          </div>
        )}

        {mealPlan && (
          <div className="planner-section secondary-section">
            <h3 className="section-title">Step 3: Shopping List &amp; History</h3>
            <div className="secondary-grid">
              <div className="secondary-card">
                <h4>Shopping List</h4>
                <div className="header-actions" style={{ marginBottom: '0.75rem' }}>
                  <button type="button" className="btn-secondary" onClick={loadShoppingList}>Generate</button>
                </div>
                {!shoppingList ? (
                  <p className="field-note">Generate shopping list from meal plan.</p>
                ) : (
                  <div className="shopping-list-compact">
                    {Object.entries(shoppingList.categories).map(([category, items]) => (
                      <div key={category} className="shopping-cat-compact">
                        <h5>{category}</h5>
                        {items.length === 0 ? (
                          <p className="field-note">No items</p>
                        ) : (
                          <div className="shopping-items-compact">
                            {items.map(({ item, quantity, unit }) => {
                              const editKey = `${category}::${item.toLowerCase()}`;
                              const editValue = shoppingEdits[editKey] ?? String(quantity.toFixed(1));
                              return (
                              <div key={editKey} className="shopping-item-compact">
                                <span className="item-name">{item}</span>
                                <span className="item-qty">{quantity.toFixed(1)} {unit}</span>
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0.1"
                                  value={editValue}
                                  onChange={(e) => setShoppingEdits((prev) => ({ ...prev, [editKey]: e.target.value }))}
                                  style={{ width: 84 }}
                                />
                                <button
                                  type="button"
                                  className="btn-tiny"
                                  onClick={() => {
                                    const nextQty = Number(shoppingEdits[editKey] ?? quantity);
                                    if (Number.isFinite(nextQty) && nextQty > 0) {
                                      updateShoppingItem(category, item, nextQty, false);
                                    }
                                  }}
                                >
                                  Apply
                                </button>
                                <button type="button" className="btn-tiny" onClick={() => updateShoppingItem(category, item, undefined, true)}>✕</button>
                              </div>
                            )})}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="secondary-card">
                <h4>Version History</h4>
                <div className="header-actions" style={{ marginBottom: '0.75rem' }}>
                  <button type="button" className="btn-secondary" onClick={loadVersions}>Load</button>
                </div>
                {versions.length === 0 ? (
                  <p className="field-note">Load version history.</p>
                ) : (
                  <div className="versions-compact">
                    {versions.map((v) => (
                      <div key={v.id} className="version-item-compact">
                        <div>
                          <strong>v{v.id}</strong>
                          <small>{new Date(v.created_at).toISOString()}</small>
                        </div>
                        <button type="button" className="btn-tiny" onClick={() => restoreVersion(v.id)}>Restore</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="planner-section secondary-section">
          <h3 className="section-title">Step 4: Recipe Search &amp; Filters</h3>
          <div className="secondary-grid">
            <div className="secondary-card">
              <h4>Search Criteria</h4>
              <div className="field-group">
                <input
                  placeholder="Search by name (q)"
                  value={recipeQuery}
                  onChange={(e) => setRecipeQuery(e.target.value)}
                />
                <input
                  placeholder="Ingredient"
                  value={recipeIngredientFilter}
                  onChange={(e) => setRecipeIngredientFilter(e.target.value)}
                />
                <input
                  placeholder="Cuisine"
                  value={recipeCuisineFilter}
                  onChange={(e) => setRecipeCuisineFilter(e.target.value)}
                />
                <input
                  type="number"
                  placeholder="Max time (min)"
                  value={recipeMaxTime}
                  onChange={(e) => setRecipeMaxTime(e.target.value ? Number(e.target.value) : '')}
                />
              </div>

              <h5 style={{ marginTop: 12 }}>Nutrition Filters</h5>
              <div className="field-group">
                <input type="number" placeholder="Min calories" value={recipeMinCalories} onChange={(e) => setRecipeMinCalories(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Max calories" value={recipeMaxCalories} onChange={(e) => setRecipeMaxCalories(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min protein" value={recipeMinProtein} onChange={(e) => setRecipeMinProtein(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Max protein" value={recipeMaxProtein} onChange={(e) => setRecipeMaxProtein(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min carbs" value={recipeMinCarbs} onChange={(e) => setRecipeMinCarbs(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Max carbs" value={recipeMaxCarbs} onChange={(e) => setRecipeMaxCarbs(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min fats" value={recipeMinFats} onChange={(e) => setRecipeMinFats(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Max fats" value={recipeMaxFats} onChange={(e) => setRecipeMaxFats(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min Vitamin D" value={recipeMinVitaminD} onChange={(e) => setRecipeMinVitaminD(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min Vitamin B12" value={recipeMinVitaminB12} onChange={(e) => setRecipeMinVitaminB12(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min Iron" value={recipeMinIron} onChange={(e) => setRecipeMinIron(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min Magnesium" value={recipeMinMagnesium} onChange={(e) => setRecipeMinMagnesium(e.target.value ? Number(e.target.value) : '')} />
                <input type="number" placeholder="Min Potassium" value={recipeMinPotassium} onChange={(e) => setRecipeMinPotassium(e.target.value ? Number(e.target.value) : '')} />
              </div>

              <h5 style={{ marginTop: 12 }}>Dietary Tags</h5>
              <div className="choice-grid">
                {dietOptions.map((option) => (
                  <button
                    key={`recipe-tag-${option}`}
                    type="button"
                    className={`choice-chip ${recipeDietaryTags.includes(option) ? 'active' : ''}`}
                    onClick={() => setRecipeDietaryTags((prev) => prev.includes(option) ? prev.filter((x) => x !== option) : [...prev, option])}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <h5 style={{ marginTop: 12 }}>Allergy Exclusions</h5>
              <div className="choice-grid">
                {allergyOptions.map((option) => (
                  <button
                    key={`recipe-allergy-${option}`}
                    type="button"
                    className={`choice-chip ${recipeAllergies.includes(option) ? 'active' : ''}`}
                    onClick={() => setRecipeAllergies((prev) => prev.includes(option) ? prev.filter((x) => x !== option) : [...prev, option])}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <div className="header-actions" style={{ marginTop: '0.75rem' }}>
                <button type="button" className="btn-secondary" onClick={searchRecipes}>Search recipes</button>
                <button type="button" className="btn-secondary" onClick={generateCustomRecipe}>Generate custom recipe</button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setRecipeQuery('');
                    setRecipeIngredientFilter('');
                    setRecipeCuisineFilter('');
                    setRecipeMaxTime('');
                    setRecipeMinCalories('');
                    setRecipeMaxCalories('');
                    setRecipeMinProtein('');
                    setRecipeMaxProtein('');
                    setRecipeMinCarbs('');
                    setRecipeMaxCarbs('');
                    setRecipeMinFats('');
                    setRecipeMaxFats('');
                    setRecipeMinVitaminD('');
                    setRecipeMinVitaminB12('');
                    setRecipeMinIron('');
                    setRecipeMinMagnesium('');
                    setRecipeMinPotassium('');
                    setRecipeDietaryTags([]);
                    setRecipeAllergies([]);
                    setRecipeResults([]);
                  }}
                >
                  Reset filters
                </button>
              </div>
            </div>

            <div className="secondary-card">
              <h4>Results ({recipeResults.length})</h4>
              {recipeResults.length === 0 ? (
                <p className="field-note">Run a search to view matching recipes.</p>
              ) : (
                <div className="versions-compact">
                  {recipeResults.slice(0, 30).map((recipe) => (
                    <div key={recipe.id} className="version-item-compact" style={{ alignItems: 'flex-start' }}>
                      <div>
                        <strong>{recipe.title}</strong>
                        <small>
                          {recipe.cuisine} • {recipe.meal} • {recipe.time} min • {recipe.servings} servings
                        </small>
                        <small>
                          kcal: {recipe.nutrition_summary?.calories ?? '-'} • P: {recipe.nutrition_summary?.protein ?? '-'} • C: {recipe.nutrition_summary?.carbs ?? '-'} • F: {recipe.nutrition_summary?.fats ?? '-'}
                        </small>
                        <small>{(recipe.dietary_tags || []).join(', ')}</small>
                        <small>
                          Rating: {(recipe.avg_rating || 0).toFixed(1)} ({recipe.review_count || 0}) {recipe.community_verified ? '• community verified' : ''}
                        </small>
                        <small>
                          Ingredients: {(recipe.ingredients || []).slice(0, 6).map((i) => i.label).join(', ') || 'N/A'}
                        </small>
                        <button type="button" className="btn-tiny" onClick={() => openRecipeDetails(recipe.id)} style={{ marginTop: 8 }}>
                          View recipe
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {(selectedRecipe || recipeDetailLoading) && (
          <div className="planner-section secondary-section">
            <h3 className="section-title">Recipe Details</h3>
            {recipeDetailLoading || !selectedRecipe ? (
              <p className="field-note">Loading recipe details…</p>
            ) : (
              <div className="secondary-grid">
                <div className="secondary-card">
                  <h4>{selectedRecipe.title}</h4>
                  <p className="field-note">{selectedRecipe.cuisine} • {selectedRecipe.meal} • {selectedRecipe.difficulty_level} • {selectedRecipe.time} min</p>
                  <p className="field-note">Rating: {(selectedRecipe.avg_rating || 0).toFixed(1)} ({selectedRecipe.review_count || 0})</p>
                  <p>{selectedRecipe.summary}</p>
                  <div className="summary-stats" style={{ marginTop: 12 }}>
                    <div><span className="stat-label">Calories</span><span className="stat-value">{(recipeCalculatedNutrition || scaledRecipeNutrition(selectedRecipe, recipeServings)).calories} kcal</span></div>
                    <div><span className="stat-label">Protein</span><span className="stat-value">{(recipeCalculatedNutrition || scaledRecipeNutrition(selectedRecipe, recipeServings)).protein} g</span></div>
                    <div><span className="stat-label">Carbs</span><span className="stat-value">{(recipeCalculatedNutrition || scaledRecipeNutrition(selectedRecipe, recipeServings)).carbs} g</span></div>
                    <div><span className="stat-label">Fats</span><span className="stat-value">{(recipeCalculatedNutrition || scaledRecipeNutrition(selectedRecipe, recipeServings)).fats} g</span></div>
                  </div>
                  <div className="field-group" style={{ marginTop: 12 }}>
                    <label className="field-note">Servings</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={recipeServings}
                      onChange={(e) => setRecipeServings(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </div>
                </div>

                <div className="secondary-card">
                  <h4>Micronutrients</h4>
                  <div className="summary-stats">
                    <div><span className="stat-label">Vitamin D</span><span className="stat-value">{selectedRecipe.nutrition_summary?.micronutrients?.vitamin_d ?? '-'}</span></div>
                    <div><span className="stat-label">Vitamin B12</span><span className="stat-value">{selectedRecipe.nutrition_summary?.micronutrients?.vitamin_b12 ?? '-'}</span></div>
                    <div><span className="stat-label">Iron</span><span className="stat-value">{selectedRecipe.nutrition_summary?.micronutrients?.iron ?? '-'}</span></div>
                    <div><span className="stat-label">Magnesium</span><span className="stat-value">{selectedRecipe.nutrition_summary?.micronutrients?.magnesium ?? '-'}</span></div>
                    <div><span className="stat-label">Potassium</span><span className="stat-value">{selectedRecipe.nutrition_summary?.micronutrients?.potassium ?? '-'}</span></div>
                  </div>
                </div>

                <div className="secondary-card">
                  <h4>Ingredients</h4>
                  <div className="shopping-items-compact">
                    {scaledRecipeIngredients(selectedRecipe, recipeServings).map((ingredient) => (
                      <div key={`${ingredient.id}-${ingredient.label}`} className="shopping-item-compact">
                        <span className="item-name">{ingredient.label}</span>
                        <span className="item-qty">{ingredient.quantity.toFixed(1)} {ingredient.unit}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="secondary-card">
                  <h4>Instructions</h4>
                  <div className="versions-compact">
                    {(selectedRecipe.preparation || []).map((step, index) => (
                      <div key={`${selectedRecipe.id}-step-${index}`} className="version-item-compact" style={{ alignItems: 'flex-start' }}>
                        <div>
                          <strong>{step.step}</strong>
                          <small>{step.description}</small>
                          <small>Ingredients: {step.ingredients.join(', ')}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="secondary-card">
                  <h4>Ingredient Substitutions</h4>
                  <div className="field-group">
                    <input
                      placeholder="Ingredient to replace"
                      value={substitutionIngredient}
                      onChange={(e) => setSubstitutionIngredient(e.target.value)}
                    />
                    <button type="button" className="btn-secondary" onClick={suggestIngredientSubstitutions}>Suggest substitutes</button>
                  </div>
                  <p className="field-note">Suggestions are based on the ingredient catalog and recipe preferences, so you can swap items without leaving the recipe view.</p>
                  <div className="shopping-items-compact" style={{ marginTop: 12 }}>
                    {ingredientSubstitutions.length === 0 ? (
                      <p className="field-note">Pick an ingredient and search for similar ingredients from the catalog.</p>
                    ) : (
                      ingredientSubstitutions.map((item) => (
                        <div key={item.id} className="shopping-item-compact">
                          <span className="item-name">{item.label}</span>
                          <span className="item-qty">{item.category}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="secondary-card">
                  <h4>Recipe Variations</h4>
                  <div className="versions-compact">
                    {recipeVariations.length === 0 ? (
                      <p className="field-note">Generate similar recipe ideas from the RAG index.</p>
                    ) : (
                      recipeVariations.map((variation) => (
                        <div key={variation.id} className="version-item-compact">
                          <div>
                            <strong>{variation.title}</strong>
                            <small>{variation.cuisine} • {variation.meal} • {variation.time} min</small>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="secondary-card">
                  <h4>Community Reviews</h4>
                  <div className="field-group">
                    <input type="number" min={1} max={5} value={reviewRating} onChange={(e) => setReviewRating(Math.max(1, Math.min(5, Number(e.target.value) || 1)))} />
                    <input placeholder="Write a short review" value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} />
                    <button type="button" className="btn-secondary" onClick={submitRecipeReview}>Submit review</button>
                  </div>
                  <div className="versions-compact" style={{ marginTop: 10 }}>
                    {selectedRecipeReviews.length === 0 ? (
                      <p className="field-note">No approved reviews yet.</p>
                    ) : selectedRecipeReviews.map((review) => (
                      <div key={review.id} className="version-item-compact" style={{ alignItems: 'flex-start' }}>
                        <div>
                          <strong>{'★'.repeat(Math.max(1, Math.min(5, review.rating)))}</strong>
                          <small>{review.comment || 'No comment'}</small>
                          <small>{new Date(review.created_at).toISOString()}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  if (!hasAuth) {
    return renderAuthPage();
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-icon-small">💪</span>
          <span className="brand-name">Wellness App</span>
        </div>
        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`nav-item ${activeTab === item.key ? 'active' : ''}`}
              onClick={() => setActiveTab(item.key)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="nav-item" onClick={() => setShowSettings(true)}>
            <span className="nav-icon">⚙️</span>
            <span className="nav-label">Settings</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        {error && <div className="top-alert error">{error} <button type="button" className="close-btn" onClick={() => setError('')}>✕</button></div>}
        {message && <div className="top-alert success">{message} <button type="button" className="close-btn" onClick={() => setMessage('')}>✕</button></div>}

        {activeTab === 'assistant' && <AssistantPanelInline />}
        {activeTab === 'dashboard' && renderDashboard()}
        {activeTab === 'health' && renderHealth()}
        {activeTab === 'analytics' && renderAnalytics()}
        {activeTab === 'insights' && renderInsights()}
        {activeTab === 'nutrition' && renderNutrition()}
      </main>

      {showSettings && renderSettings()}
    </div>
  );
}

function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState('Verifying email...');

  useEffect(() => {
    const token = new URLSearchParams(location.search).get('token');
    if (!token) {
      setStatus('Verification token is missing.');
      return;
    }

    api.post('/auth/verify-email', { token })
      .then(() => setStatus('Email verified. You can now return to the dashboard and log in.'))
      .catch((requestError) => setStatus(getErrorMessage(requestError)));
  }, [location.search]);

  return <SimpleStatusPage title="Email Verification" status={status} onBack={() => navigate('/')} />;
}

function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [status, setStatus] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = new URLSearchParams(location.search).get('token');
    if (!token) {
      setStatus('Reset token is missing.');
      return;
    }

    try {
      const { data } = await api.post<{ message: string }>('/auth/reset-password', { token, newPassword });
      setStatus(data.message);
    } catch (requestError) {
      setStatus(getErrorMessage(requestError));
    }
  };

  return (
    <div className="simple-page">
      <div className="panel simple-panel">
        <h1>Reset Password</h1>
        <form onSubmit={handleSubmit}>
          <input type="password" placeholder="New password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} required />
          <button type="submit">Reset password</button>
        </form>
        {status && <p>{status}</p>}
        <button type="button" className="ghost" onClick={() => navigate('/')}>Back to dashboard</button>
      </div>
    </div>
  );
}

function OAuthCallbackPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState('Finalizing OAuth login...');

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const access = params.get('access_token');
    const refresh = params.get('refresh_token');
    const oauthError = params.get('error');

    if (oauthError) {
      setStatus(`OAuth sign-in failed: ${oauthError}`);
      return;
    }

    if (access && refresh) {
      localStorage.setItem(STORAGE_ACCESS, access);
      localStorage.setItem(STORAGE_REFRESH, refresh);
      setStatus('OAuth login complete. Redirecting to your dashboard...');
      navigate('/');
      return;
    }

    setStatus('OAuth sign-in did not return valid tokens. Please try again.');
  }, [location.search, navigate]);

  return <SimpleStatusPage title="OAuth Login" status={status} onBack={() => navigate('/')} />;
}

function SimpleStatusPage({ title, status, onBack }: { title: string; status: string; onBack: () => void }) {
  return (
    <div className="simple-page">
      <div className="panel simple-panel">
        <h1>{title}</h1>
        <p>{status}</p>
        <button type="button" onClick={onBack}>Back to dashboard</button>
      </div>
    </div>
  );
}

export default App;
