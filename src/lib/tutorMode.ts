// How a tutor teaches (migration 020). Existing tutors start on In person until they update it.
export const TEACH_MODES: [string, string][] = [["in_person", "In person"], ["online", "Online"], ["both", "Both"]];

export const modeTags = (mode: string | null) =>
  mode === "both" ? ["In person", "Online"] : mode === "online" ? ["Online"] : ["In person"];
