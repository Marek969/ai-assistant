import { AssistantChartSpec, AssistantMessageEntry, AssistantResponseMode } from './assistant-session.entity';

export interface AssistantResponse {
  sessionId: string;
  reply: string;
  topic: string;
  responseMode: AssistantResponseMode;
  summary: string | null;
  suggestions: string[];
  chart: AssistantChartSpec | null;
  messages: AssistantMessageEntry[];
  notice?: {
    code: string;
    message: string;
  } | null;
}
