"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ErrorText, Loading } from "@/components/Bits";
import { RequireAuth } from "@/lib/auth";
import { patch, post, refreshAll, useApi } from "@/lib/api";
import { draftStore, type ActiveSession, type Draft } from "@/lib/draft";
import { clock, countWords } from "@/lib/format";
import type { Piece, Settings } from "@/lib/types";

const LOCAL_SAVE_MS = 2_000;
const SERVER_SAVE_MS = 10_000;
const HEARTBEAT_MS = 30_000;
const RESUME_WITHIN_MS = 4 * 60 * 60 * 1000;

function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.25 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.6);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.25);
      o.stop(ctx.currentTime + i * 0.25 + 0.7);
    });
  } catch {}
  navigator.vibrate?.(200);
}

/** Keep the editor inside the visible area above the iPhone keyboard. */
function useVisualViewport() {
  const [box, setBox] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setBox({ height: vv.height, top: vv.offsetTop });
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return box;
}

function Editor() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const { data: piece, error } = useApi<Piece>(id ? `/api/pieces/${id}` : null, { revalidateOnFocus: false, revalidateOnReconnect: false });
  const { data: settings } = useApi<Settings>("/api/settings");
  const goalMs = (settings?.write_minutes ?? 20) * 60_000;
  const box = useVisualViewport();

  const [body, setBody] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [now, setNow] = useState(Date.now());
  const [typing, setTyping] = useState({ since: 0, last: 0 });
  const [showTask, setShowTask] = useState(false);
  const [status, setStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [finishing, setFinishing] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);

  const bodyRef = useRef("");
  const titleRef = useRef("");
  const synced = useRef({ body: "", title: "" });
  const localSaved = useRef("");
  const sessionRef = useRef<ActiveSession | null>(null);
  const initStarted = useRef(false);

  // Load the draft (server copy, or a newer one left on the phone) and start or resume the timer.
  useEffect(() => {
    if (!piece || !id || initStarted.current) return;
    initStarted.current = true;
    (async () => {
      const draft = await draftStore.get<Draft>(`draft:${id}`);
      const newer = draft && draft.savedAt > Date.parse(piece.updated_at) && draft.body !== piece.body;
      const initial = newer ? draft.body : piece.body;
      const initialTitle = newer ? draft.title || piece.title : piece.title;
      bodyRef.current = initial;
      titleRef.current = initialTitle;
      synced.current = { body: piece.body, title: piece.title };
      localSaved.current = initial;
      setBody(initial);
      setTitle(initialTitle);

      let s = await draftStore.get<ActiveSession>(`session:${id}`);
      if (!s || Date.now() - s.startedAt > RESUME_WITHIN_MS) {
        try {
          const started = await post<{ id: string }>("/api/sessions", { piece_id: id });
          s = { id: started.id, startedAt: Date.now(), startWords: countWords(piece.body), chimed: false };
          await draftStore.set(`session:${id}`, s);
        } catch (e) {
          setActionError(e);
          s = undefined;
        }
      }
      sessionRef.current = s ?? null;
      setSession(s ?? null);
    })();
  }, [piece, id]);

  const saveLocal = useCallback(async () => {
    if (!id || bodyRef.current === localSaved.current) return;
    localSaved.current = bodyRef.current;
    await draftStore.set(`draft:${id}`, { body: bodyRef.current, title: titleRef.current, savedAt: Date.now(), syncedAt: 0 } satisfies Draft);
  }, [id]);

  const saveServer = useCallback(
    async (opts: { keepalive?: boolean } = {}) => {
      if (!id) return;
      const changed = bodyRef.current !== synced.current.body || titleRef.current !== synced.current.title;
      if (!changed) return;
      const snapshot = { body: bodyRef.current, title: titleRef.current };
      setStatus("saving");
      try {
        await patch(`/api/pieces/${id}`, { body: snapshot.body, ...(snapshot.title.trim() ? { title: snapshot.title.trim() } : {}) }, { keepalive: opts.keepalive });
        synced.current = snapshot;
        setStatus("saved");
      } catch {
        setStatus("offline");
      }
    },
    [id],
  );

  const heartbeat = useCallback(async (finish = false) => {
    const s = sessionRef.current;
    if (!s) return;
    const minutes = (Date.now() - s.startedAt) / 60_000;
    await patch(`/api/sessions/${s.id}`, { words_added: countWords(bodyRef.current) - s.startWords, minutes: Math.min(minutes, 240), finish });
  }, []);

  // Timers: the clock display, local autosave, server autosave, session heartbeat.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const local = setInterval(saveLocal, LOCAL_SAVE_MS);
    const server = setInterval(() => saveServer(), SERVER_SAVE_MS);
    const beat = setInterval(() => heartbeat().catch(() => {}), HEARTBEAT_MS);
    const onHide = () => {
      setNow(Date.now());
      if (document.visibilityState === "hidden") {
        saveLocal();
        saveServer({ keepalive: true });
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(tick);
      clearInterval(local);
      clearInterval(server);
      clearInterval(beat);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [saveLocal, saveServer, heartbeat]);

  const elapsed = session ? now - session.startedAt : 0;
  const remaining = goalMs - elapsed;

  // Chime once when the goal time is reached; the session keeps going.
  useEffect(() => {
    if (!session || session.chimed || remaining > 0 || !id) return;
    const s = { ...session, chimed: true };
    sessionRef.current = s;
    setSession(s);
    draftStore.set(`session:${id}`, s);
    chime();
  }, [remaining, session, id]);

  const finish = async () => {
    if (!id) return;
    setFinishing(true);
    setActionError(null);
    try {
      await saveLocal();
      await saveServer();
      if (bodyRef.current !== synced.current.body) throw new Error("Couldn't reach the server. Your draft is safe on this phone; try again.");
      await heartbeat(true);
      await draftStore.del(`draft:${id}`);
      await draftStore.del(`session:${id}`);
      refreshAll("/api/today", "/api/pieces", "/api/days", "/api/stats", "/api/challenge");
      router.replace(`/piece?id=${id}&done=1`);
    } catch (e) {
      setActionError(e);
      setFinishing(false);
    }
  };

  if (error) return <ErrorText error={error} />;
  if (!piece || body === null) return <Loading />;

  const words = countWords(body);
  const faded = typing.last && now - typing.last < 2500 && typing.last - typing.since > 5000;
  const task = piece.task;
  const taskLine = task ? (task.type === "exercise" ? `${task.title}: ${task.instructions}` : task.text) : null;

  return (
    <div
      className="fixed inset-x-0 z-30 flex flex-col bg-page"
      style={box ? { top: box.top, height: box.height } : { top: 0, bottom: 0 }}
    >
      <header
        className={`mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] transition-opacity duration-700 ${faded ? "opacity-10" : "opacity-100"}`}
      >
        <button className="btn-ghost px-3 py-1.5" onClick={finish} disabled={finishing}>
          {finishing ? "Saving…" : "Done"}
        </button>
        <div className="flex flex-col items-center">
          <span className={`tabular text-lg font-semibold ${remaining <= 0 ? "text-good" : ""}`} aria-live="off">
            {session ? (remaining > 0 ? clock(remaining) : `+${clock(-remaining)}`) : "--:--"}
          </span>
        </div>
        <span className="tabular w-20 text-right text-sm text-muted">
          {words} {words === 1 ? "word" : "words"}
          <span className="block text-[10px]">{status === "saving" ? "saving…" : status === "offline" ? "on phone" : "saved"}</span>
        </span>
      </header>

      {taskLine && (
        <button
          onClick={() => setShowTask((s) => !s)}
          className={`mx-auto w-full max-w-2xl px-5 text-left text-sm text-ink2 ${showTask ? "" : "truncate"} ${faded ? "opacity-10" : ""}`}
        >
          {taskLine}
          {showTask && task && (
            <span className="mt-1 block text-xs text-muted">
              Constraint: {task.constraint} · Judged on: {task.criterion}
            </span>
          )}
        </button>
      )}

      <div className="mx-auto w-full max-w-2xl px-5 pt-2">
        <input
          className="w-full bg-transparent font-serif text-xl font-semibold text-ink outline-none placeholder:text-muted"
          value={title}
          placeholder="Title"
          onChange={(e) => {
            setTitle(e.target.value);
            titleRef.current = e.target.value;
          }}
        />
      </div>
      {actionError ? (
        <div className="mx-auto w-full max-w-2xl px-5">
          <ErrorText error={actionError} />
        </div>
      ) : null}
      <textarea
        autoFocus
        className="prose-piece mx-auto w-full max-w-2xl flex-1 resize-none bg-transparent px-5 pb-6 pt-3 outline-none placeholder:text-muted"
        placeholder="Begin."
        value={body}
        spellCheck
        onChange={(e) => {
          const t = Date.now();
          setBody(e.target.value);
          bodyRef.current = e.target.value;
          setTyping((p) => ({ since: t - p.last > 3000 ? t : p.since, last: t }));
        }}
      />
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <Suspense fallback={<Loading />}>
        <Editor />
      </Suspense>
    </RequireAuth>
  );
}
