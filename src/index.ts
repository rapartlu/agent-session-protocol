/**
 * @nexus-fleet/agent-session-protocol — main entry point
 *
 * Canonical types and utilities for resumable agent sessions across
 * fleet boundaries.
 *
 * @example
 * ```typescript
 * import { buildForkSpec, parseForkFrom } from '@nexus-fleet/agent-session-protocol';
 *
 * // Build a fork spec for dispatch
 * const fork = buildForkSpec('01KXYZ0000000000000000000', 'immune-seed');
 *
 * // Parse from stored JSON
 * const parsed = parseForkFrom(storedJson);
 * ```
 */

export type {
  DispatchForkSpec,
  DispatchOptionsWithFork,
  ForkDispatchOutcome,
  TaskForkFrom,
  KnownForkLabel,
} from "./protocol.js";

export {
  KNOWN_FORK_LABELS,
  buildForkSpec,
  isExploratoryFork,
  isValidForkConversationId,
  parseForkFrom,
  serialiseForkFrom,
} from "./protocol.js";
