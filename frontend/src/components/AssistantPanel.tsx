import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { Bar, Line, Pie } from 'react-chartjs-2';
import { api, getErrorMessage } from '../api.ts';
import { AssistantChartSpec, AssistantMessageEntry, AssistantSessionResponse } from '../types.ts';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Filler, Tooltip, Legend);

const STORAGE_SESSION = 'assistant_session_id';
const STORAGE_MODE = 'assistant_response_mode';

const quickPrompts = [
  'What is my current BMI?',
  'How has my weight changed this month?',
  'What is on my meal plan today?',
  'Tell me about my dinner recipe',
  'How many calories have I consumed today?',
  'How can I improve my sleep?',
];

function createSessionId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `assistant-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function buildChartData(chart: AssistantChartSpec) {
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

function renderChart(chart: AssistantChartSpec) {
  const chartData = buildChartData(chart);

  if (chart.type === 'line') {
    return <Line data={chartData} options={{ responsive: true, maintainAspectRatio: false }} />;
  }

  if (chart.type === 'bar') {
    return <Bar data={chartData} options={{ responsive: true, maintainAspectRatio: false }} />;
  }

  return <Pie data={chartData} options={{ responsive: true, maintainAspectRatio: false }} />;
}

export function AssistantPanel() {
  const [sessionId, setSessionId] = useState(() => localStorage.getItem(STORAGE_SESSION) || createSessionId());
  const [responseMode, setResponseMode] = useState<'concise' | 'detailed'>(() => (localStorage.getItem(STORAGE_MODE) as 'concise' | 'detailed') || 'concise');
  const [messages, setMessages] = useState<AssistantMessageEntry[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_SESSION, sessionId);
  }, [sessionId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_MODE, responseMode);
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
      const nextSession = createSessionId();
      setSessionId(nextSession);
      setMessages([]);
      setSummary(null);
      setSuggestions([]);
      setInput('');
      localStorage.setItem(STORAGE_SESSION, nextSession);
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
                        {renderChart(entry.chart)}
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
                {quickPrompts.slice(0, 3).map((prompt) => (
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
              {quickPrompts.map((prompt) => (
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
              <div className="assistant-chart-wrap compact">{renderChart(latestChart)}</div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}