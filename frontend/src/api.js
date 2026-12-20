const KEY = "shaadi_api";

export const apiBase = () =>
  (import.meta.env.VITE_API_URL || localStorage.getItem(KEY) || "").trim().replace(/\/$/, "");

export const setApiBase = (u) => {
  const clean = (u || "").trim().replace(/\/$/, "");
  if (clean) localStorage.setItem(KEY, clean);
  else localStorage.removeItem(KEY);
};

async function call(path, method = "GET", body) {
  const base = apiBase();
  if (!base) throw new Error("API URL is not configured.");
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `${res.status} ${res.statusText}`);
  return data;
}

export const api = {
  meta: () => call("/meta"),
  listEvents: () => call("/events"),
  createEvent: (payload = {}) => call("/events", "POST", payload),
  getEvent: (id) => call(`/events/${id}`),
  updateEvent: (id, payload) => call(`/events/${id}`, "PUT", payload),
  deleteEvent: (id) => call(`/events/${id}`, "DELETE"),
  solve: (id, payload = { mode: "full" }) => call(`/events/${id}/solve`, "POST", payload),
  rsvp: (id, payload) => call(`/events/${id}/rsvp`, "POST", payload),
  addGuest: (id, payload) => call(`/events/${id}/guests`, "POST", payload),
  deleteGuest: (id, gid) => call(`/events/${id}/guests/${gid}`, "DELETE"),
  checkin: (id, guestId, checkedIn) => call(`/events/${id}/checkin`, "POST", { guestId, checkedIn }),
  importCsv: (id, payload) => call(`/events/${id}/import`, "POST", payload),
  moveGuest: (id, payload) => call(`/events/${id}/move`, "POST", payload),
  scenario: (id, payload) => call(`/events/${id}/scenario`, "POST", payload),
  listVersions: (id) => call(`/events/${id}/versions`),
  getVersion: (id, ver) => call(`/events/${id}/versions/${ver}`),
  rollback: (id, version) => call(`/events/${id}/rollback`, "POST", { version }),
  exportCsv: (id, type = "full") => call(`/events/${id}/export?type=${encodeURIComponent(type)}`),
};
