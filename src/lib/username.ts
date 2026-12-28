// Usernames: the one rule, and what a new student is offered. No imports, so `npm test` can check it.
export const USERNAME = /^[a-z0-9_]{3,20}$/;
export const cleanUsername = (s: string) => s.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);

// One the database made, not the student: "student_1f9a" (027), or for accounts from before 3 Nov 2026 the front of their
// email plus the same 4 letters of the account id. Onboarding asks them to pick a real one.
export const madeByUs = (username: string, uid: string) => username.endsWith("_" + uid.slice(0, 4)) || /^student_[0-9a-f]+$/.test(username);

// "Ada Grace Okafor" -> adaokafor. null when the name is too short to make one.
export function fromName(full: string): string | null {
  const w = full.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).map((x) => x.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  const u = (w.length > 1 ? w[0] + w[w.length - 1] : w[0] ?? "").slice(0, 16);
  return u.length >= 3 ? u : null;
}
