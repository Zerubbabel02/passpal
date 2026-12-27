// Asks the server to tell someone's phone about a buddy request, or that theirs was accepted. Never holds up the page.
export function tellBuddy(to: string, accepted = false) {
  fetch("/api/buddies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to, accepted }) }).catch(() => {});
}
