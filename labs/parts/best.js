// The best that somebody has done in a game, kept in their own browser and nowhere else.

/** `best("hail")`: `get(key)` gives what was kept under a key, or null, and `put(key, value)` keeps it. Where a browser keeps nothing it lasts for as long as the page. */
export function best(name) {
  const at = `srkit-best-${name}`;
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem(at)) ?? {};
  } catch { /* no storage here */ }
  return {
    get: (key) => all[key] ?? null,
    put(key, value) {
      all = { ...all, [key]: value };
      try {
        localStorage.setItem(at, JSON.stringify(all));
      } catch { /* as above */ }
    },
  };
}
