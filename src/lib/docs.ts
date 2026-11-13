export const CATEGORIES = [
  "Passport",
  "Identity",
  "Insurance",
  "Medical",
  "Property",
  "Finance",
  "Farm/Agriculture",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const ACCEPTED_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_PAGES = 50;
export const DAILY_PAGE_LIMIT = 300;

export function isAcceptedFile(name: string, mime: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const expected = ACCEPTED_MIME[mime];
  if (!expected) return false;
  return expected === ext || (expected === "jpg" && ext === "jpeg");
}

export type ExpiryStatus = "expired" | "soon" | "upcoming" | "ok" | "none";

/** expired: past; soon: within 30 days (red); upcoming: within 90 days (yellow). */
export function expiryStatus(expiry: string | null | undefined, today = new Date()): ExpiryStatus {
  if (!expiry) return "none";
  const d = daysUntil(expiry, today);
  if (d < 0) return "expired";
  if (d <= 30) return "soon";
  if (d <= 90) return "upcoming";
  return "ok";
}

export function daysUntil(date: string, today = new Date()) {
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - t) / 86400000);
}

const CATEGORY_KEYWORDS: Record<Category, string[]> = {
  Passport: ["passport", "visa"],
  Identity: ["aadhaar", "aadhar", "pan card", "pan ", "identity", "id card", "voter", "driving licence", "driving license", "licence", "license"],
  Insurance: ["insurance", "policy", "premium", "claim", "insured"],
  Medical: ["medical", "health report", "report", "prescription", "doctor", "hospital", "blood", "diagnosis", "lab"],
  Property: ["property", "house", "land", "deed", "flat", "registry", "plot"],
  Finance: ["bank", "finance", "tax", "loan", "salary", "investment", "statement", "itr"],
  "Farm/Agriculture": ["farm", "agri", "crop", "khasra", "khatauni", "kisan", "land record"],
  Other: [],
};

/** Best-effort category hints from a question, used to widen retrieval with document details. */
export function detectCategories(question: string): Category[] {
  const q = ` ${question.toLowerCase()} `;
  return CATEGORIES.filter((c) => CATEGORY_KEYWORDS[c].some((k) => q.includes(k)));
}

export function mentionsExpiry(question: string) {
  return /expir|valid till|valid until|renew|due date|deadline/i.test(question);
}

/** Keeps only [n] markers that point at a provided source. */
export function validCitationNumbers(text: string, available: number[]) {
  const set = new Set(available);
  const used = new Set<number>();
  for (const m of text.matchAll(/\[(\d{1,3})\]/g)) {
    const n = Number(m[1]);
    if (set.has(n)) used.add(n);
  }
  return [...used].sort((a, b) => a - b);
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function safeRedirect(path: unknown): string {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return "/dashboard";
  return path;
}

export type Citation = {
  n: number;
  kind: "passage" | "details";
  documentId: string;
  documentName: string;
  category: string;
  page: number | null;
  snippet: string;
};

export const REMOVED_NOTE = "This answer used a document that is no longer available to you, so it was removed.";

type StoredMessage = { role?: string; parts?: Array<{ type: string; text?: string }>; metadata?: { citations?: Citation[] } } & Record<string, unknown>;

/** Strips quoted content from a saved assistant message whose sources include any of `docIds`. Returns null when unaffected. */
export function redactMessage<T extends StoredMessage>(msg: T, docIds: Set<string>): T | null {
  const cites = msg.metadata?.citations ?? [];
  if (!cites.some((c) => docIds.has(c.documentId))) return null;
  return {
    ...msg,
    parts: [{ type: "text", text: REMOVED_NOTE }],
    metadata: { ...msg.metadata, citations: [] },
  };
}
