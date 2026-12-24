// Catches slips in common email addresses ("gmail.con", "iclod.com", "yahooo.com") before a sign-in email is
// sent to an address that doesn't exist. Two students were lost this way in Oct/Nov 2026 ("@gmail.con").
const COMMON = ["gmail.com", "yahoo.com", "icloud.com", "outlook.com", "hotmail.com", "ymail.com", "live.com"];
// Real addresses that sit close to a common one and must not be "corrected".
const REAL = new Set([...COMMON, "mail.com", "email.com", "gmx.com", "aol.com", "me.com", "mac.com", "msn.com", "zoho.com", "proton.me", "passpal.ng"]);

// How many single-letter changes turn a into b (Levenshtein distance).
function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return row[b.length];
}

/** The address the student probably meant, or null when it looks fine. */
export function emailTypo(email: string): string | null {
  const m = email.trim().toLowerCase().match(/^([^@\s]+)@([^@\s]+\.[a-z]{2,})$/);
  if (!m) return null;
  const [, user, domain] = m;
  if (REAL.has(domain)) return null;
  let best: string | null = null;
  let bestD = 3;
  for (const c of COMMON) {
    const d = distance(domain, c);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best ? `${user}@${best}` : null;
}
