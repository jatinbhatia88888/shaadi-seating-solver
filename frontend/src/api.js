const KEY = "shaadi_api";
export const apiBase = () => (import.meta.env.VITE_API_URL || localStorage.getItem(KEY) || "").replace(/\/$/, "");
export const setApiBase = (u) => localStorage.setItem(KEY, u);

async function call(path, method = "GET", body) {
  const r = await fetch(apiBase() + path, {
    method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
export const api = {
  create: () => call("/events", "POST", { demo: true }),
  get: (id) => call(`/events/${id}`),
  update: (id, b) => call(`/events/${id}`, "PUT", b),
  solve: (id, mode = "full") => call(`/events/${id}/solve`, "POST", { mode }),
  rsvp: (id, b) => call(`/events/${id}/rsvp`, "POST", b),
  exportCsv: (id) => call(`/events/${id}/export`),
};
