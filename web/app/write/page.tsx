"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorText, Loading, PageTitle, RatingBadge, Segmented } from "@/components/Bits";
import { RequireAuth } from "@/lib/auth";
import { api, useApi } from "@/lib/api";
import { KIND_LABEL, plural, prettyDate } from "@/lib/format";
import { startWriting } from "@/lib/start";
import type { Exercise, Kind, PieceSummary, Skill } from "@/lib/types";

type Page = { pieces: PieceSummary[]; next: string | null };
const KINDS: (Kind | "")[] = ["", "prompt", "exercise", "free", "journal"];

function Pieces() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [kind, setKind] = useState<Kind | "">("");
  const [skill, setSkill] = useState("");
  const [more, setMore] = useState<PieceSummary[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const { data: skills } = useApi<{ skills: Skill[] }>("/api/skills");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const params = new URLSearchParams();
  if (kind) params.set("kind", kind);
  if (skill) params.set("skill", skill);
  if (debounced) params.set("q", debounced);
  const key = `/api/pieces?${params}`;
  const { data, error } = useApi<Page>(key);

  useEffect(() => {
    setMore([]);
    setNext(data?.next ?? null);
  }, [data]);

  const loadMore = async () => {
    if (!next) return;
    const p = new URLSearchParams(params);
    p.set("before", next);
    const page = await api<Page>(`/api/pieces?${p}`);
    setMore((m) => [...m, ...page.pieces]);
    setNext(page.next);
  };

  const pieces = [...(data?.pieces ?? []), ...more];

  return (
    <div className="space-y-3">
      <input className="input" type="search" placeholder="Search your writing" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {KINDS.map((k) => (
          <button key={k || "all"} onClick={() => setKind(k)} className={`chip shrink-0 px-3 py-1.5 text-sm ${kind === k ? "bg-accent text-accent-ink" : ""}`}>
            {k ? KIND_LABEL[k] : "All"}
          </button>
        ))}
        <select className="chip shrink-0 px-3 py-1.5 text-sm" value={skill} onChange={(e) => setSkill(e.target.value)} aria-label="Skill">
          <option value="">Any skill</option>
          {skills?.skills.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <ErrorText error={error} />
      {!data ? (
        <Loading />
      ) : pieces.length === 0 ? (
        <p className="py-8 text-center text-muted">{debounced || kind || skill ? "Nothing matches." : "Nothing written yet. Today's prompt is waiting."}</p>
      ) : (
        <ul className="space-y-2">
          {pieces.map((p) => (
            <li key={p.id}>
              <Link href={`/piece?id=${p.id}`} className="card block space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate font-semibold">{p.title}</span>
                  <span className="shrink-0 text-xs text-muted">{prettyDate(p.date)}</span>
                </div>
                {p.excerpt && <p className="line-clamp-2 font-serif text-sm text-ink2">{p.excerpt}</p>}
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>{KIND_LABEL[p.kind]}</span>
                  {p.skill_label && <span>· {p.skill_label}</span>}
                  <span>· {plural(p.words, "word")}</span>
                  {p.self_rating && <RatingBadge rating={p.self_rating} />}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {next && (
        <button className="btn-ghost w-full" onClick={loadMore}>
          Load more
        </button>
      )}
    </div>
  );
}

function Exercises() {
  const router = useRouter();
  const { data, error } = useApi<{ exercises: Exercise[] }>("/api/exercises");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  if (error) return <ErrorText error={error} />;
  if (!data) return <Loading />;
  const bySkill = new Map<string, Exercise[]>();
  data.exercises.forEach((e) => bySkill.set(e.skill_label, [...(bySkill.get(e.skill_label) ?? []), e]));
  const start = async (e: Exercise) => {
    setBusy(e.id);
    try {
      router.push(await startWriting({ kind: "exercise", exercise_id: e.id }));
    } catch (x) {
      setErr(x);
      setBusy(null);
    }
  };
  return (
    <div className="space-y-5">
      <ErrorText error={err} />
      {[...bySkill.entries()].map(([label, items]) => (
        <section key={label} className="space-y-2">
          <h2 className="label">{label}</h2>
          {items.map((e) => (
            <details key={e.id} className="card">
              <summary className="cursor-pointer">
                <span className="font-semibold">{e.title}</span>
                <span className="ml-2 text-xs text-muted">
                  {e.type} · {e.minutes} min
                </span>
              </summary>
              <div className="mt-3 space-y-2 text-sm">
                <p className="text-base">{e.instructions}</p>
                <p>
                  <span className="font-semibold text-ink2">Constraint:</span> {e.constraint}
                </p>
                <p>
                  <span className="font-semibold text-ink2">Judged on:</span> {e.criterion}
                </p>
                <button className="btn-primary w-full" disabled={!!busy} onClick={() => start(e)}>
                  {busy === e.id ? "Opening…" : "Start"}
                </button>
              </div>
            </details>
          ))}
        </section>
      ))}
    </div>
  );
}

function WriteView() {
  const router = useRouter();
  const [tab, setTab] = useState<"pieces" | "exercises">("pieces");
  const [busy, setBusy] = useState(false);
  const newPiece = async (kind: Kind) => {
    setBusy(true);
    router.push(await startWriting({ kind }));
  };
  return (
    <div className="space-y-4">
      <PageTitle
        right={
          <div className="flex gap-2">
            <button className="btn-ghost" disabled={busy} onClick={() => newPiece("journal")}>
              Journal
            </button>
            <button className="btn-primary" disabled={busy} onClick={() => newPiece("free")}>
              New piece
            </button>
          </div>
        }
      >
        Write
      </PageTitle>
      <Segmented
        label="View"
        value={tab}
        onChange={setTab}
        options={[
          { value: "pieces", label: "Your writing" },
          { value: "exercises", label: "Exercises" },
        ]}
      />
      {tab === "pieces" ? <Pieces /> : <Exercises />}
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <WriteView />
    </RequireAuth>
  );
}
