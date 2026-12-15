"use client";

import { useState } from "react";
import { BookCover, ErrorText, Loading, PageTitle, ProgressBar } from "@/components/Bits";
import { ReadSheet } from "@/components/ReadSheet";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { del, patch, post, refreshAll, useApi } from "@/lib/api";
import { prettyDate } from "@/lib/format";
import type { Book } from "@/lib/types";

const GROUPS: { status: Book["status"]; label: string }[] = [
  { status: "reading", label: "Reading" },
  { status: "want", label: "Want to read" },
  { status: "finished", label: "Finished" },
];

function AddBook({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");
  const [current, setCurrent] = useState("");
  const [status, setStatus] = useState<Book["status"]>("reading");
  const [error, setError] = useState<unknown>(null);
  const save = async () => {
    try {
      await post("/api/books", {
        title: title.trim(),
        ...(author.trim() ? { author: author.trim() } : {}),
        ...(pages ? { total_pages: Number(pages) } : {}),
        ...(current ? { current_page: Number(current) } : {}),
        status,
      });
      refreshAll("/api/books", "/api/today");
      setTitle("");
      setAuthor("");
      setPages("");
      setCurrent("");
      onClose();
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add a book">
      <div className="space-y-3">
        <input className="input" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="input" placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
        <div className="flex gap-2">
          <input className="input" inputMode="numeric" placeholder="Total pages" value={pages} onChange={(e) => setPages(e.target.value.replace(/\D/g, ""))} />
          <input className="input" inputMode="numeric" placeholder="On page" value={current} onChange={(e) => setCurrent(e.target.value.replace(/\D/g, ""))} />
        </div>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Book["status"])}>
          {GROUPS.map((g) => (
            <option key={g.status} value={g.status}>
              {g.label}
            </option>
          ))}
        </select>
        <ErrorText error={error} />
        <button className="btn-primary w-full" disabled={!title.trim()} onClick={save}>
          Add book
        </button>
      </div>
    </Sheet>
  );
}

function BookCard({ book }: { book: Book }) {
  const [logOpen, setLogOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(book.note ?? "");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const update = async (fields: Partial<Book>) => {
    try {
      await patch(`/api/books/${book.id}`, fields);
      refreshAll("/api/books", "/api/today");
    } catch (e) {
      setError(e);
    }
  };
  const remove = async () => {
    if (!confirm) return setConfirm(true);
    await del(`/api/books/${book.id}`);
    refreshAll("/api/books", "/api/today", "/api/days", "/api/stats");
  };

  const pct = book.total_pages ? Math.min(100, (100 * book.current_page) / book.total_pages) : null;
  return (
    <li className="card space-y-4">
      <div className="flex items-center gap-4">
        <BookCover title={book.title} size="lg" />
        <button className="min-w-0 flex-1 space-y-2 text-left" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
          <div>
            <p className="font-semibold leading-snug">{book.title}</p>
            <p className="text-sm text-ink2">
              {book.author ?? "Unknown author"}
              {book.status === "finished" && book.finished ? ` · finished ${prettyDate(book.finished)}` : ""}
            </p>
          </div>
          {pct !== null && book.status === "reading" && (
            <div className="space-y-1">
              <ProgressBar value={book.current_page} max={book.total_pages!} color="var(--read)" />
              <p className="tabular text-xs text-muted">
                Page {book.current_page} of {book.total_pages} · {Math.round(pct)}%
              </p>
            </div>
          )}
          {pct === null && book.status === "reading" && <p className="tabular text-xs text-muted">Page {book.current_page}</p>}
        </button>
        {book.status !== "finished" && (
          <button className="chip shrink-0 bg-[color-mix(in_srgb,var(--read)_14%,transparent)] px-3 py-1.5 font-semibold text-read" onClick={() => setLogOpen(true)}>
            Log
          </button>
        )}
      </div>
      {book.note && !editing && <p className="whitespace-pre-wrap font-serif text-sm text-ink2">{book.note}</p>}
      {editing && (
        <div className="space-y-3 border-t border-[var(--gridline)] pt-4">
          <textarea className="input min-h-[6rem] font-serif" placeholder="Notes or a quote you want to keep" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn-ghost w-full" onClick={() => update({ note })}>
            Save note
          </button>
          <div className="flex flex-wrap gap-2">
            {GROUPS.filter((g) => g.status !== book.status).map((g) => (
              <button key={g.status} className="btn-ghost flex-1" onClick={() => update({ status: g.status })}>
                Move to {g.label.toLowerCase()}
              </button>
            ))}
          </div>
          <button className={`btn w-full ${confirm ? "bg-bad text-white" : "bg-surface2 text-bad"}`} onClick={remove}>
            {confirm ? "Tap again to remove the book and its reading log" : "Remove book"}
          </button>
        </div>
      )}
      <ErrorText error={error} />
      <ReadSheet book={book} open={logOpen} onClose={() => setLogOpen(false)} />
    </li>
  );
}

function LibraryView() {
  const { data, error } = useApi<{ books: Book[] }>("/api/books");
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-6">
      <PageTitle
        right={
          <button className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-ink shadow-[var(--shadow)]" onClick={() => setAdding(true)} aria-label="Add book">
            <svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M9 3v12M3 9h12" />
            </svg>
          </button>
        }
      >
        Books
      </PageTitle>
      <ErrorText error={error} />
      {!data ? (
        <Loading />
      ) : data.books.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 py-10 text-center">
          <p className="font-semibold">No books yet</p>
          <p className="max-w-xs text-sm text-ink2">Add the paper book you&apos;re reading, then log pages from Today.</p>
          <button className="btn-primary mt-1" onClick={() => setAdding(true)}>
            Add a book
          </button>
        </div>
      ) : (
        GROUPS.map((g) => {
          const books = data.books.filter((b) => b.status === g.status);
          if (!books.length) return null;
          return (
            <section key={g.status} className="space-y-2">
              <h2 className="label px-1">{g.label}</h2>
              <ul className="space-y-3">
                {books.map((b) => (
                  <BookCard key={b.id} book={b} />
                ))}
              </ul>
            </section>
          );
        })
      )}
      <AddBook open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <LibraryView />
    </RequireAuth>
  );
}
