/**
 * Agent Session Protocol — Resumable sessions across fleet boundaries
 *
 * Canonical specification for `fork_from` dispatch primitive enabling:
 * - Parallel subtask fan-out from a shared warm context
 * - Fleet Immune System vaccination with pre-warmed failure patterns
 * - A/B exploration from mid-session snapshots
 *
 * @see https://github.com/rapartlu/agent-session-protocol
 */

// ── Types ──────────────────────────────────────────────────────────────────

/**
 * The `fork_from` sub-object included in a dispatch payload to request a
 * forked session.  When present, the session coordinator clones the referenced
 * parent session before delivering the task prompt.
 */
export interface DispatchForkSpec {
  /**
   * `conversation_id` of the warm parent session to fork from.
   *
   * The session coordinator uses this ID to look up the parent Claude Code
   * session and clone its state (tool state, file context, model context window)
   * into a new independent child session.
   *
   * The value MUST be a valid `conversation_id` that was previously assigned
   * to a task by the dispatcher.  ULIDs are the canonical format.
   *
   * If the referenced session is not found (expired, not yet warm, or unknown),
   * the coordinator falls back to a fresh session.  This fallback is always
   * safe but loses the context benefit of forking.
   */
  conversation_id: string;

  /**
   * Optional human-readable label for operator visibility and log tracing.
   *
   * Well-known values:
   * - `"immune-seed"` — forked from a session pre-warmed with failure-pattern
   *   context.
   * - `"parallel-subtask"` — forked as part of a parallel fan-out.
   * - `"ab-exploration"` — forked to explore an alternative approach.
   *
   * Free-form strings are accepted; keep them short (≤32 chars) for dashboards.
   */
  fork_label?: string;
}

/**
 * Extended dispatch options that include the optional `fork_from` spec.
 *
 * Consumers (dispatchers, CLI tools) SHOULD extend their existing dispatch
 * option types with this interface rather than re-defining the fields.
 */
export interface DispatchOptionsWithFork {
  /**
   * When set, instructs the session coordinator to fork the referenced parent
   * session into a new independent child session before delivering the task.
   *
   * The new task's `conversation_id` will be a fresh ULID assigned by the
   * coordinator — NOT the parent's `conversation_id`.
   *
   * This field is typically persisted in the task record so operators can
   * trace session lineage.
   */
  fork_from?: DispatchForkSpec;
}

/**
 * Session coordinator response / metadata returned after a forked dispatch.
 *
 * The coordinator includes this in its response (alongside the normal
 * `conversation_id` assignment) so the dispatcher can persist the fork outcome.
 */
export interface ForkDispatchOutcome {
  /**
   * The new `conversation_id` assigned to the forked child session.
   * This is what gets stored as the task's session ID.
   */
  conversation_id: string;

  /**
   * Indicates whether the fork succeeded or fell back to a fresh session.
   *
   * - `"forked"` — parent session was found and cloned successfully.
   * - `"cold-fallback"` — parent session was not found; a fresh session
   *   was started.  The `fork_from` label is still persisted for audit.
   */
  fork_status: "forked" | "cold-fallback";

  /**
   * ISO-8601 timestamp when the fork occurred (or fresh session started).
   */
  forked_at: string;
}

/**
 * The `fork_from` field stored on a task/dispatch record.
 *
 * Null when the task used a fresh session or resumed its own prior session.
 * Non-null when the task was dispatched with a `fork_from` spec.
 *
 * Typically stored as a JSON string to preserve the full `DispatchForkSpec`
 * including the optional `fork_label`.
 */
export type TaskForkFrom = DispatchForkSpec | null;

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Parse the `fork_from` JSON string from a stored record.
 * Returns null if the value is absent, empty, or unparseable.
 */
export function parseForkFrom(raw: string | null | undefined): TaskForkFrom {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed !== null &&
      typeof parsed === "object" &&
      "conversation_id" in parsed &&
      typeof (parsed as { conversation_id: unknown }).conversation_id === "string"
    ) {
      return parsed as DispatchForkSpec;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Serialise a `DispatchForkSpec` to a JSON string for storage.
 * Returns null when the spec is undefined/null.
 */
export function serialiseForkFrom(spec: DispatchForkSpec | null | undefined): string | null {
  if (!spec) return null;
  return JSON.stringify(spec);
}

/**
 * Validate that a `fork_from` conversation_id is a syntactically valid ULID.
 *
 * Does NOT verify that the referenced session exists — that check belongs to
 * the session coordinator.  This is a lightweight pre-dispatch guard to catch
 * obvious typos.
 */
export function isValidForkConversationId(id: string): boolean {
  // ULIDs are 26 chars from Crockford base32 alphabet [0-9A-HJKMNP-TV-Z]
  return /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(id);
}

/**
 * Build a `DispatchForkSpec` from a raw conversation_id and optional label.
 * Throws if the conversation_id fails ULID validation.
 */
export function buildForkSpec(
  conversationId: string,
  forkLabel?: string,
): DispatchForkSpec {
  if (!isValidForkConversationId(conversationId)) {
    throw new Error(
      `Invalid fork_from conversation_id "${conversationId}": ` +
      `expected a 26-character ULID (e.g. "01KXYZ0000000000000000000").`,
    );
  }
  const spec: DispatchForkSpec = { conversation_id: conversationId };
  if (forkLabel) {
    spec.fork_label = forkLabel.slice(0, 32); // enforce max label length
  }
  return spec;
}

// ── Well-known fork labels ─────────────────────────────────────────────────

/**
 * Well-known fork labels recognized across fleet implementations.
 *
 * - `"immune-seed"`: Forked from a session pre-warmed with failure-pattern
 *   context; used for Fleet Immune System vaccination.
 * - `"parallel-subtask"`: One of N parallel siblings; aggregate scoring across
 *   the fork lineage rather than in isolation.
 * - `"ab-exploration"`: Exploratory task; produces rationale rather than
 *   shipped implementation.
 */
export const KNOWN_FORK_LABELS = [
  "immune-seed",
  "parallel-subtask",
  "ab-exploration",
] as const;

export type KnownForkLabel = (typeof KNOWN_FORK_LABELS)[number];

/**
 * Returns true if a task's fork label indicates exploratory work.
 *
 * Consumers can use this to adjust scoring expectations — exploratory forks
 * should be evaluated for insight rather than implementation.
 */
export function isExploratoryFork(forkLabel: string | undefined): boolean {
  return forkLabel === "ab-exploration";
}
