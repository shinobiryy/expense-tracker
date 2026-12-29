// Light or dark, and the color. Runs before the page is drawn, so it is a plain script and not a module.
(() => {
  const modes = { auto: 'Automatic', light: 'Light', dark: 'Dark' };
  const colors = { green: 'Green', blue: 'Blue', indigo: 'Indigo', plum: 'Plum', copper: 'Copper', graphite: 'Graphite', teal: 'Teal', violet: 'Violet', rose: 'Rose', red: 'Red', gold: 'Gold', olive: 'Olive' };
  const night = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  const read = (kind, all, normal) => { try { const v = localStorage.getItem(`expense-${kind}`); return Object.hasOwn(all, v) ? v : normal; } catch { return normal; } };
  const theme = window.theme = {
    modes, colors, mode: read('mode', modes, 'auto'), color: read('color', colors, 'green'),
    set(kind, value) {
      theme[kind] = value;
      try { localStorage.setItem(`expense-${kind}`, value); } catch { /* Not kept, but used until the app is closed. */ }
      apply();
    },
  };
  function apply() {
    root.dataset.mode = theme.mode === 'auto' ? (night.matches ? 'dark' : 'light') : theme.mode;
    root.dataset.color = theme.color;
    dispatchEvent(new Event('theme'));
  }
  night.addEventListener('change', apply);
  // Changed in another tab of this app.
  addEventListener('storage', e => { if (e.key === 'expense-mode' || e.key === 'expense-color') { theme.mode = read('mode', modes, 'auto'); theme.color = read('color', colors, 'green'); apply(); } });
  apply();
})();
