"use client";

import { useEffect, useState } from "react";
import { post, refreshAll, useApi } from "@/lib/api";
import { countWords } from "@/lib/format";
import type { Feedback, Mode, Piece, Settings, Tone } from "@/lib/types";
import { ErrorText, Segmented } from "./Bits";
import { FeedbackView } from "./FeedbackView";
import { Sheet } from "./Sheet";

const MAX_WORDS = 3000;

export function TutorSheet({ piece, selection, open, onClose }: { piece: Piece; selection: string; open: boolean; onClose: () => void }) {
  const { data: settings } = useApi<Settings>("/api/settings");
  const [mode, setMode] = useState<Mode>("critique");
  const [tone, setTone] = useState<Tone>("workshop");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<Feedback | null>(null);

  useEffect(() => {
    if (settings) {
      setMode(settings.tutor_mode);
      setTone(settings.tutor_tone);
    }
  }, [settings]);

  useEffect(() => {
    if (open) {
      setResult(null);
      setError(null);
    }
  }, [open]);

  const text = selection || piece.body;
  const words = countWords(text);
  const tooLong = words > MAX_WORDS;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const fb = await post<Feedback>(`/api/pieces/${piece.id}/tutor`, {
        mode,
        tone,
        ...(question.trim() ? { question: question.trim() } : {}),
        ...(selection ? { selection } : {}),
      });
      setResult(fb);
      setQuestion("");
      refreshAll(`/api/pieces/${piece.id}`, "/api/settings", "/api/skills");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Tutor">
      {result ? (
        <div className="space-y-4">
          <FeedbackView fb={result} />
          <button className="btn-ghost w-full" onClick={() => setResult(null)}>
            Ask again
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <Segmented label="Mode" value={mode} onChange={setMode} options={[{ value: "critique", label: "Critique" }, { value: "edit", label: "Edit" }]} />
          <Segmented
            label="Tone"
            value={tone}
            onChange={setTone}
            options={[
              { value: "gentle", label: "Gentle" },
              { value: "workshop", label: "Workshop" },
              { value: "brutal", label: "Brutal" },
            ]}
          />
          <p className="text-sm text-ink2">
            {mode === "critique"
              ? "A rating on the criterion, what works and what to fix, quoting your text. No rewriting."
              : "A revised version as tracked changes, keeping your voice. Your original is never overwritten."}
          </p>
          <input className="input" placeholder="Anything to focus on? (optional)" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={1000} />
          <p className="text-sm text-muted">
            {selection ? `Sending your selection: ${words} words.` : `Sending the whole piece: ${words} words.`}
            {!piece.self_rating && piece.task && " Tip: rate yourself first, so you can compare."}
          </p>
          {tooLong && <p className="text-sm text-bad">The tutor reads up to {MAX_WORDS.toLocaleString()} words. Select a passage in the text first.</p>}
          <ErrorText error={error} />
          <button className="btn-primary w-full py-3 text-base" onClick={send} disabled={busy || tooLong || words === 0}>
            {busy ? "Reading your piece…" : "Send"}
          </button>
          {busy && <p className="text-center text-xs text-muted">This can take up to a minute.</p>}
        </div>
      )}
    </Sheet>
  );
}
