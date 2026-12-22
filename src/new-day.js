// Calls `fn` just after each local midnight and whenever the tab is shown again, since a computer
// that slept past midnight runs its timers late. Returns a function that stops both, also from
// inside `fn`.
export function onNewDay(fn) {
  let id;
  const arm = () => {
    const now = new Date();
    id = setTimeout(() => { arm(); fn(); }, Math.max(1000, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now + 50));
  };
  const seen = () => { if (document.visibilityState === "visible") fn(); };
  arm();
  document.addEventListener("visibilitychange", seen);
  return () => { clearTimeout(id); document.removeEventListener("visibilitychange", seen); };
}
