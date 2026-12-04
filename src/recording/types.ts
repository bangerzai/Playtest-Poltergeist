import type { PresentationState } from '../render/presentation';

export type { PresentationState };

export const ORIGIN_TAGS = ['human', 'developer', 'scripted-fixture'] as const;
export type OriginTag = (typeof ORIGIN_TAGS)[number];

/** `time_limit_reached` is optional: recordings without it stay valid (Requirement 18). */
export const EVENT_NAMES = ['room_entered', 'key_collected', 'exit_reached', 'run_ended', 'time_limit_reached'] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export interface SemanticEvent {
  name: EventName;
  tick: number;
  /** 0.. within a tick, in the order the events occurred. */
  seq: number;
}

export interface Recording {
  schemaVersion: number;
  roomRevision: string;
  runId: string;
  runLabel: string;
  origin: OriginTag;
  tickRate: number;
  viewport: { width: number; height: number };
  /** Optional on import. The viewer shows "unknown" when absent. */
  buildId?: string;
  /** Optional integer. Missing means version 1 (original art). Supported: 1 and 2. */
  presentationVersion?: number;
  /** index === tick, 0..final. */
  ticks: PresentationState[];
  events: SemanticEvent[];
}

export const SUPPORTED_SCHEMA_VERSIONS: readonly number[] = [1];
export const MAX_EVENTS = 100_000;
