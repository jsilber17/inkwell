"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { ErrorText, Loading, RatingBadge } from "@/components/Bits";
import { FeedbackView } from "@/components/FeedbackView";
import { TutorSheet } from "@/components/TutorSheet";
import { RequireAuth } from "@/lib/auth";
import { del, post, refreshAll, useApi } from "@/lib/api";
import { KIND_LABEL, plural, prettyDate, RATING_LABEL } from "@/lib/format";
import type { Piece, Rating } from "@/lib/types";

function SelfRate({ piece, onDone }: { piece: Piece; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!piece.task) return null;
  const rate = async (rating: Rating) => {
    setBusy(true);
    try {
      await post(`/api/pieces/${piece.id}/self-rating`, { rating });
      refreshAll(`/api/pieces/${piece.id}`, "/api/skills");
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <p className="text-sm">
        <span className="font-semibold">How did you do?</span> {piece.task.criterion}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {(["missed", "partly", "nailed"] as Rating[]).map((r) => (
          <button
            key={r}
            disabled={busy}
            onClick={() => rate(r)}
            className={`btn py-3 ${piece.self_rating === r ? "bg-accent text-accent-ink" : "bg-surface2 text-ink"}`}
          >
            {RATING_LABEL[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

function PieceView() {
  const params = useSearchParams();
  const id = params.get("id");
  const justFinished = params.get("done") === "1";
  const router = useRouter();
  const { data: piece, error, mutate } = useApi<Piece>(id ? `/api/pieces/${id}` : null);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [selection, setSelection] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  if (error) return <ErrorText error={error} />;
  if (!piece) return <Loading />;

  const openTutor = () => {
    const sel = window.getSelection();
    const text = sel && bodyRef.current && sel.anchorNode && bodyRef.current.contains(sel.anchorNode) ? sel.toString().trim() : "";
    setSelection(text);
    setTutorOpen(true);
  };

  const saveVersion = async () => {
    try {
      await post(`/api/pieces/${piece.id}/versions`);
      mutate();
    } catch (e) {
      setActionError(e);
    }
  };

  const remove = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await del(`/api/pieces/${piece.id}`);
      refreshAll("/api/pieces", "/api/today");
      router.replace("/write");
    } catch (e) {
      setActionError(e);
    }
  };

  const task = piece.task;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/write" className="text-sm text-muted">
          ← Write
        </Link>
        <h1 className="mt-1 font-serif text-3xl font-semibold">{piece.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="chip">{KIND_LABEL[piece.kind]}</span>
          {piece.skill_label && <span className="chip">{piece.skill_label}</span>}
          <span>{plural(piece.words, "word")}</span>·<span>{prettyDate(piece.date)}</span>
          {piece.self_rating && (
            <span>
              · you: <RatingBadge rating={piece.self_rating} />
            </span>
          )}
        </div>
      </div>

      {task && (
        <section className="card space-y-2 text-sm">
          <p className="label">{task.type === "exercise" ? `Exercise · ${task.title}` : "Prompt"}</p>
          <p className="text-base">{task.type === "exercise" ? task.instructions : task.text}</p>
          <p>
            <span className="font-semibold text-ink2">Constraint:</span> {task.constraint}
          </p>
          <p>
            <span className="font-semibold text-ink2">Judged on:</span> {task.criterion}
          </p>
        </section>
      )}

      {task && (justFinished || !piece.self_rating) && (
        <section className="card">
          <SelfRate piece={piece} onDone={() => router.replace(`/piece?id=${piece.id}`)} />
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href={`/edit?id=${piece.id}`} className="btn-primary flex-1">
          Keep writing
        </Link>
        <button className="btn-primary flex-1" onClick={openTutor} disabled={!piece.body.trim()}>
          Ask the tutor
        </button>
      </div>
      <p className="-mt-3 text-xs text-muted">Tip: select a passage before asking to send only that part.</p>

      <article ref={bodyRef} className="prose-piece card">
        {piece.body || <span className="text-muted">Nothing written yet.</span>}
      </article>

      {piece.feedback.length > 0 && (
        <section className="space-y-3">
          <h2 className="label">Tutor</h2>
          {piece.feedback.map((fb, i) => (
            <details key={fb.id} className="card" open={i === 0}>
              <summary className="cursor-pointer text-sm font-semibold capitalize">
                {fb.mode} · {fb.tone} · {RATING_LABEL[fb.rating]}
              </summary>
              <div className="mt-3">
                <FeedbackView fb={fb} onAccepted={() => mutate()} />
              </div>
            </details>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="label">Versions</h2>
          <button className="btn-ghost px-3 py-1.5" onClick={saveVersion}>
            Save current as version
          </button>
        </div>
        {piece.versions.length === 0 ? (
          <p className="text-sm text-muted">No saved versions yet.</p>
        ) : (
          <ul className="card divide-y divide-hairline p-0">
            {piece.versions
              .slice()
              .reverse()
              .map((v) => (
                <li key={v.n} className="px-4 py-3">
                  <button className="flex w-full justify-between text-left text-sm" onClick={() => setOpenVersion(openVersion === v.n ? null : v.n)}>
                    <span>
                      Version {v.n} · {v.source === "tutor_edit" ? "tutor edit" : "yours"}
                    </span>
                    <span className="text-muted">
                      {plural(v.words, "word")} · {prettyDate(v.created_at.slice(0, 10))}
                    </span>
                  </button>
                  {openVersion === v.n && <p className="prose-piece mt-3 text-base">{v.body}</p>}
                </li>
              ))}
          </ul>
        )}
      </section>

      <ErrorText error={actionError} />
      <button className={`btn w-full ${confirmDelete ? "bg-bad text-white" : "bg-surface2 text-bad"}`} onClick={remove}>
        {confirmDelete ? "Tap again to delete this piece and its feedback" : "Delete piece"}
      </button>

      <TutorSheet piece={piece} selection={selection} open={tutorOpen} onClose={() => setTutorOpen(false)} />
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <Suspense fallback={<Loading />}>
        <PieceView />
      </Suspense>
    </RequireAuth>
  );
}
