import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type AssistantResponseMode = 'concise' | 'detailed';
export type AssistantRole = 'user' | 'assistant';

export interface AssistantChartSpec {
  type: 'line' | 'bar' | 'pie';
  title: string;
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    borderColor?: string;
    backgroundColor?: string | string[];
    fill?: boolean;
  }>;
  description?: string;
}

export interface AssistantMessageEntry {
  role: AssistantRole;
  content: string;
  created_at: string;
  topic?: string;
  chart?: AssistantChartSpec | null;
}

export interface AssistantContextState {
  active_topic?: string | null;
  last_metric_keys?: string[];
  last_meal_plan_id?: number | null;
  last_recipe_id?: number | null;
  last_meal_type?: string | null;
  last_chart_type?: AssistantChartSpec['type'] | null;
  response_mode?: AssistantResponseMode;
  summary?: string | null;
}

@Entity('assistant_sessions')
@Index(['user_id', 'session_key'], { unique: true })
export class AssistantSession {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  user_id: number;

  @Column({ type: 'varchar' })
  session_key: string;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'varchar', nullable: true })
  active_topic: string | null;

  @Column({ type: 'varchar', default: 'concise' })
  response_mode: AssistantResponseMode;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  messages: AssistantMessageEntry[];

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  context_state: AssistantContextState;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}