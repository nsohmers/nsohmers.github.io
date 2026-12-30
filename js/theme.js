import { readPreference, savePreference } from "./preferences.js";

// The inline script in index.html reads the same key before first paint.
const STORAGE_KEY = "site-theme";
const THEMES = ["light", "dark"];

const root = document.documentElement;
const darkScheme = matchMedia("(prefers-color-scheme: dark)");

const systemTheme = () => (darkScheme.matches ? "dark" : "light");
const opposite = (theme) => (theme === "light" ? "dark" : "light");

/** Sets up the theme and the toggle that wipes the next one down the window. */
export function initTheme() {
  const tab = document.getElementById("theme-tab");
  const label = document.getElementById("theme-label");

  let savedTheme = readPreference(STORAGE_KEY, THEMES);
  // The latest choice, which the page may not show until its wipe starts.
  let currentTheme = savedTheme ?? systemTheme();
  let latestChange = 0;

  /** Shows the latest choice, in case quick changes are applied out of order. */
  const applyTheme = () => {
    const theme = currentTheme;
    root.dataset.theme = theme;
    label.textContent = `${opposite(theme)} mode`;
    tab.setAttribute("aria-label", `Switch to ${opposite(theme)} mode`);
  };

  /**
   * Runs update as a wipe (see style.css), or at once in older browsers.
   * The wipe deliberately plays with reduced motion on too.
   */
  const changeTheme = (update) => {
    // Turns off color transitions, so that everything changes together.
    root.classList.add("theme-switching");
    if (!document.startViewTransition) {
      update();
      root.getBoundingClientRect(); // applies the new colors now
      root.classList.remove("theme-switching");
      return;
    }
    const change = ++latestChange;
    const transition = document.startViewTransition(update);
    transition.ready.catch(() => {}); // rejects when a newer change cuts in
    transition.finished.finally(() => {
      // A newer change replaces this one and still needs the class.
      if (change === latestChange) root.classList.remove("theme-switching");
    });
  };

  const toggleTheme = () => {
    currentTheme = savedTheme = opposite(currentTheme);
    changeTheme(() => {
      applyTheme();
      savePreference(STORAGE_KEY, currentTheme);
    });
  };

  tab.addEventListener("click", toggleTheme);
  // During a wipe, browsers send every click to the root element instead.
  root.addEventListener("click", ({ target, clientX, clientY }) => {
    if (target !== root) return;
    const { left, right, top, bottom } = tab.getBoundingClientRect();
    const onTab =
      clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
    if (onTab) toggleTheme();
  });

  darkScheme.addEventListener("change", () => {
    if (savedTheme) return;
    currentTheme = systemTheme();
    changeTheme(applyTheme);
  });

  applyTheme();
}
