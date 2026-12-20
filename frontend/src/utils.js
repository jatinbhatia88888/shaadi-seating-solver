// Client-side helpers, color ramps, live thermal/draught physics & plain-English seat explanations.

export const seatCost = (g) => (g?.wheelchair ? 2 : 1);

export const DIET_META = {
  veg: { label: "Veg", short: "V", color: "#2d7a4f" },
  jain: { label: "Jain", short: "J", color: "#c88a1e" },
  nonveg: { label: "Non-Veg", short: "NV", color: "#9e2a3b" },
  vegan: { label: "Vegan", short: "VG", color: "#3d8578" },
};

export const SIDE_META = {
  bride: { label: "Bride's Side", short: "B", color: "#a63a50" },
  groom: { label: "Groom's Side", short: "G", color: "#2f5f8f" },
  mutual: { label: "Mutual", short: "M", color: "#7a6d5d" },
};

// Warm winter palette: cool slate blue -> muted teal -> warm amber -> glowing hearth ember
export function warmthColor(w) {
  const t = Math.max(0, Math.min(1, Number(w || 0) / 10));
  const stops = [
    [52, 84, 118],   // 0.0 cold slate blue
    [66, 118, 134],  // 0.35 chilly teal
    [168, 130, 74],  // 0.65 cozy sand/amber
    [206, 128, 42],  // 0.85 hearth gold
    [186, 78, 44],   // 1.0 ember terracotta
  ];
  const pos = t * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(pos));
  const f = pos - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function occupancyColor(load, cap) {
  const f = cap ? load / cap : 0;
  if (f > 1) return "#b3261e";
  if (f >= 0.9) return "#2f6f4e";
  if (f >= 0.65) return "#c88a1e";
  if (f > 0) return "#507898";
  return "#3a4654";
}

export function dietDominantColor(members) {
  if (!members || !members.length) return "#3a4654";
  const c = { veg: 0, jain: 0, nonveg: 0, vegan: 0 };
  for (const g of members) c[g.diet || "veg"] = (c[g.diet || "veg"] || 0) + 1;
  if (c.jain > 0 && c.nonveg === 0 && c.jain >= c.veg * 0.4) return DIET_META.jain.color;
  if (c.nonveg > 0 && c.jain > 0) return "#8d493a"; // mixed alert
  if (c.nonveg > c.veg) return DIET_META.nonveg.color;
  if (c.vegan > c.veg) return DIET_META.vegan.color;
  return DIET_META.veg.color;
}

export function sideDominantColor(members) {
  if (!members || !members.length) return "#3a4654";
  let b = 0, g = 0;
  for (const m of members) {
    if (m.side === "bride") b++;
    else if (m.side === "groom") g++;
  }
  if (b > 0 && g === 0) return SIDE_META.bride.color;
  if (g > 0 && b === 0) return SIDE_META.groom.color;
  if (b === 0 && g === 0) return SIDE_META.mutual.color;
  return "#7b5e7b";
}

// Mirror of backend/venue.py so dragging heaters/doors updates table warmth instantaneously at 60fps
export function recomputeVenueMetrics(tables, venue) {
  const heaters = (venue?.heaters || []).filter((h) => h.active !== false);
  const doors = venue?.doors || [];
  const dj = venue?.dj;
  const stage = venue?.stage || { x: 3, y: -0.78 };

  return (tables || []).map((t) => {
    const tx = Number(t.x || 0);
    const ty = Number(t.y || 0);
    const contribs = heaters.map((h) => {
      const dh = Math.hypot(tx - h.x, ty - h.y);
      const eff = Math.max(0.8, h.radius || 2.4);
      return Math.max(0, 9.2 - (dh / eff) * 5.2) * (h.power || 1);
    });
    let rawW = 1.4;
    if (contribs.length) {
      contribs.sort((a, b) => b - a);
      rawW = 1.6 + contribs[0] + 0.22 * contribs.slice(1).reduce((s, x) => s + x, 0);
    }
    let dl = 0;
    for (const d of doors) {
      const dd = Math.hypot(tx - d.x, ty - d.y);
      const effR = Math.max(0.8, d.radius || 2.2) * (d.propped ? 1.45 : 1.0);
      if (dd < effR) dl = Math.max(dl, 1 - dd / effR);
    }
    const draught = dl >= 0.08;
    if (draught) rawW -= 1.8 + dl * 3.0;
    const warmth = Math.round(Math.max(0, Math.min(10, rawW)) * 10) / 10;

    let noise = 1.0;
    if (dj) {
      const dn = Math.hypot(tx - dj.x, ty - dj.y);
      const nr = Math.max(1.0, dj.radius || 2.4);
      noise = Math.round(Math.max(0, Math.min(10, 10 - (dn / nr) * 5.5)) * 10) / 10;
    }
    const ds = Math.hypot(tx - stage.x, ty - stage.y);
    const stage_score = Math.round(Math.max(0, Math.min(10, 10.5 - 1.55 * ds)) * 10) / 10;
    return { ...t, warmth, draught, draught_level: Math.round(dl * 100) / 100, noise, stage_score };
  });
}

// Plain-English "Why this seat?" explanation for any guest
export function explainGuest(guest, table, tableMembers, ev, byId, assignments) {
  if (!guest || !table) return [];
  const reasons = [];
  if (guest.pinned_table === table.id) {
    reasons.push({ tone: "good", text: `Manually pinned to ${table.id} by host.` });
  }
  if (guest.age_group === "elder") {
    if (table.draught) reasons.push({ tone: "bad", text: `In a cold draught zone (${table.zone}).` });
    else reasons.push({ tone: "good", text: `Warmth ${table.warmth}/10, safely away from open door draughts.` });
  } else if (table.warmth >= 7) {
    reasons.push({ tone: "info", text: `Cozy table near active heater (${table.warmth}/10).` });
  }
  if (guest.wheelchair) {
    if (table.accessible) reasons.push({ tone: "good", text: `Step-free aisle access with 2-seat wheelchair bay reserved.` });
    else reasons.push({ tone: "bad", text: `${table.id} is not marked step-free for wheelchair access.` });
  }
  if (guest.noise_sensitive || guest.age_group === "elder") {
    if (table.noise <= 4) reasons.push({ tone: "good", text: `Quiet spot away from the DJ speakers (${10 - table.noise}/10 quiet).` });
    else reasons.push({ tone: "warn", text: `Moderately close to DJ zone (noise ${table.noise}/10).` });
  }
  const famSame = tableMembers.filter((m) => m.id !== guest.id && m.party === guest.party);
  const famTotal = (ev?.guests || []).filter((m) => m.party === guest.party).length - 1;
  if (famTotal > 0) {
    if (famSame.length === famTotal) reasons.push({ tone: "good", text: `All ${famTotal + 1} family members seated together.` });
    else reasons.push({ tone: "warn", text: `${famSame.length}/${famTotal} relatives here (party split).` });
  }
  for (const rule of ev?.separate || []) {
    const [a, b, why] = rule;
    if (a === guest.id || b === guest.id) {
      const other = byId[a === guest.id ? b : a];
      const ot = other && assignments?.[other.id];
      if (!other) continue;
      if (ot === table.id) reasons.push({ tone: "bad", text: `Conflict: shares table with ${other.name}${why ? ` (${why})` : ""}.` });
      else reasons.push({ tone: "good", text: `Kept apart from ${other.name} (seated at ${ot || "unseated"}).` });
    }
  }
  for (const rule of ev?.together || []) {
    const [a, b, why] = rule;
    if (a === guest.id || b === guest.id) {
      const other = byId[a === guest.id ? b : a];
      const ot = other && assignments?.[other.id];
      if (!other) continue;
      if (ot === table.id) reasons.push({ tone: "good", text: `Paired with ${other.name}${why ? ` (${why})` : ""}.` });
      else reasons.push({ tone: "warn", text: `Apart from friend ${other.name} (${ot || "unseated"}).` });
    }
  }
  if (guest.diet === "jain") {
    const hasNV = tableMembers.some((m) => m.diet === "nonveg");
    reasons.push(hasNV
      ? { tone: "warn", text: `Jain diner seated at a table with non-veg meals.` }
      : { tone: "good", text: `Pure vegetarian / Jain-friendly table.` });
  }
  return reasons;
}

export function fmtTime(ts) {
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export const SAMPLE_CSV = `name,family,age_group,wheelchair,side,diet,vip,keep_apart,keep_together,note
Dadaji Kapoor,Kapoor Elders,elder,no,groom,jain,2,,,Prefers warm front table
Dadiji Kapoor,Kapoor Elders,elder,yes,groom,jain,2,,,Needs step-free aisle
Nanaji Mehta,Mehta Elders,elder,no,bride,veg,2,,,Clear stage view
Naniji Mehta,Mehta Elders,elder,no,bride,jain,2,,,Avoid cold draughts
Vikram Chacha,Vikram Family,adult,no,groom,veg,1,Ramesh Mama,,Old property dispute
Seema Chachi,Vikram Family,adult,no,groom,jain,1,,,
Ramesh Mama,Ramesh Family,adult,no,bride,nonveg,1,Vikram Chacha,,
Sunita Mami,Ramesh Family,adult,no,bride,veg,1,,,
Kabir Malhotra,Malhotra Friends,adult,no,groom,nonveg,0,,Aarav Sethi,College roommate
Aarav Sethi,Sethi Family,adult,no,bride,veg,0,,Kabir Malhotra,College roommate
Pihu Kapoor,Kapoor Kids,child,no,groom,veg,0,,,Kids meal`;

export function downloadText(filename, text, mime = "text/csv;charset=utf-8") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
