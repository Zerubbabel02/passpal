// Level options follow the type of school. A student's current level always stays on the list, so nobody loses it.
const BY_KIND: Record<string, string[]> = {
  university: ["100", "200", "300", "400", "500", "600"],
  polytechnic: ["ND 1", "ND 2", "HND 1", "HND 2"],
  college: ["NCE 1", "NCE 2", "NCE 3", "Year 1", "Year 2", "Year 3"],
  nursing: ["Year 1", "Year 2", "Year 3"],
};

export function levelsFor(kind?: string | null, current?: string | null) {
  const list = BY_KIND[kind ?? ""] ?? BY_KIND.university;
  return current && !list.includes(current) ? [...list, current] : list;
}

// "300" reads as "300L"; "ND 1" and "Year 2" stay as they are.
export const levelLabel = (level: string) => (/^\d+$/.test(level) ? `${level}L` : level);
