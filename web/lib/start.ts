"use client";

import { post } from "./api";
import type { Kind, PieceSummary } from "./types";

/** Create a piece (or reuse today's) and return the editor URL with the timer on. */
export async function startWriting(opts: { kind: Kind; prompt_id?: string; exercise_id?: string; existing?: PieceSummary[] }) {
  const reuse = opts.existing?.find(
    (p) => (opts.prompt_id && p.prompt_id === opts.prompt_id) || (opts.exercise_id && p.exercise_id === opts.exercise_id),
  );
  const piece = reuse ?? (await post<PieceSummary>("/api/pieces", { kind: opts.kind, prompt_id: opts.prompt_id, exercise_id: opts.exercise_id }));
  return `/edit?id=${piece.id}`;
}
