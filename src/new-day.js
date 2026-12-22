const nextDay = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };

// Calls `fn` just after each local midnight and whenever the tab is shown again, since a computer
// that slept past midnight runs its timers late. Returns a function that stops both.
export function onNewDay(fn) {
  let id;
  let stopped = false;
  // Stopping from inside `fn` arms no next midnight.
  const arm = () => { id = setTimeout(() => { fn(); if (!stopped) arm(); }, Math.max(1000, nextDay(Date.now()) - Date.now() + 50)); };
  const seen = () => { if (document.visibilityState === "visible") fn(); };
  arm();
  document.addEventListener("visibilitychange", seen);
  return () => { stopped = true; clearTimeout(id); document.removeEventListener("visibilitychange", seen); };
}
