export type Rating = "missed" | "partly" | "nailed";
export type Kind = "journal" | "prompt" | "free" | "exercise" | "project";
export type Mode = "critique" | "edit";
export type Tone = "gentle" | "workshop" | "brutal";

export type Day = {
  date: string;
  write_minutes: number;
  words: number;
  pages: number;
  write_done: boolean;
  read_done: boolean;
  challenge: { read: boolean | null; write: boolean | null };
};

export type Exercise = {
  id: string;
  skill: string;
  skill_label: string;
  type: string;
  title: string;
  instructions: string;
  constraint: string;
  criterion: string;
  minutes: number;
};

export type PromptCard = {
  text: string;
  constraint: string;
  criterion: string;
  skill: string | null;
  skill_label: string | null;
  generated: boolean;
  regenerations_left: number;
};

export type PieceSummary = {
  id: string;
  title: string;
  kind: Kind;
  words: number;
  skill: string | null;
  skill_label: string | null;
  prompt_id: string | null;
  exercise_id: string | null;
  created_at: string;
  updated_at: string;
  date: string;
  self_rating: Rating | null;
  version_count: number;
  excerpt?: string;
};

export type Quoted = { quote: string; note: string };
export type Feedback = {
  id: string;
  piece_id: string;
  mode: Mode;
  tone: Tone;
  rating: Rating;
  self_rating: Rating | null;
  strengths?: Quoted[];
  issues?: Quoted[];
  next_step?: string;
  edited_body?: string;
  changes?: { before: string; after: string; why: string }[];
  summary?: string;
  diff?: [string, string][];
  accepted: boolean;
  selection: boolean;
  question: string | null;
  created_at: string;
  cost_usd: number;
};

export type Version = { id: string; n: number; body: string; words: number; source: "me" | "tutor_edit"; created_at: string };

export type Task =
  | { type: "exercise"; title: string; instructions: string; constraint: string; criterion: string }
  | { type: "prompt"; text: string; constraint: string; criterion: string };

export type Piece = PieceSummary & { body: string; task: Task | null; versions: Version[]; feedback: Feedback[] };

export type Book = {
  id: string;
  title: string;
  author: string | null;
  total_pages: number | null;
  status: "reading" | "want" | "finished";
  current_page: number;
  started: string | null;
  finished: string | null;
  note: string | null;
  last_logged: string | null;
};

export type Today = {
  date: string;
  goals: { write_minutes: number; pages: number };
  day: Day;
  rest_day: boolean;
  prompt: PromptCard;
  exercise: Exercise | null;
  book: Book | null;
  pieces_today: PieceSummary[];
  ai_available: boolean;
};

export type Settings = {
  write_minutes: number;
  pages: number;
  rest_day: number;
  writing_time: string;
  challenge_start: string;
  challenge_days: number;
  spend_cap_usd: number;
  tutor_mode: Mode;
  tutor_tone: Tone;
  usage: { month: string; cost_usd: number; calls: number };
  ai_available: boolean;
};

export type Skill = {
  key: string;
  label: string;
  status: "unknown" | "weak" | "developing" | "secure";
  last_practiced: string | null;
  evidence: { date: string; rating: Rating; source: "tutor" | "self"; type: string }[];
};
