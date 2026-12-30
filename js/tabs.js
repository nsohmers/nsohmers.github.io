// htmx loads the panel. This file keeps the tab state, keyboard, and URL in sync.
const list = document.querySelector(".tab-list");
const panel = document.getElementById("tab-panel");

if (list && panel) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];

  // The previous and next links under the panel, named after the tabs.
  const pager = document.querySelector(".tab-pager");
  const steps = pager ? [...pager.querySelectorAll("button")] : [];
  let current = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
  let moveFocus = false;

  const updatePager = () => {
    for (const button of steps) {
      const target = tabs[current + Number(button.dataset.step)];
      button.hidden = !target;
      if (target) button.querySelector("span").textContent = target.textContent.trim();
    }
  };

  for (const button of steps) {
    button.addEventListener("click", () => {
      const target = tabs[current + Number(button.dataset.step)];
      if (!target) return;
      moveFocus = true;
      target.click();
    });
  }
  updatePager();

  const select = (tab) => {
    for (const t of tabs) {
      t.setAttribute("aria-selected", String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", tab.id);
    history.replaceState(history.state, "", `#${tab.dataset.tab}`);

    // Slide the content in from the side the new tab is on.
    const next = tabs.indexOf(tab);
    const from = next === current ? 0 : next > current ? 14 : -14;
    panel.style.setProperty("--from", `${from}px`);
    current = next;
    updatePager();

    // The pressed link may now be hidden, so focus moves to the tab.
    if (moveFocus) {
      moveFocus = false;
      tab.focus({ preventScroll: true });
      if (list.getBoundingClientRect().top < 0) list.scrollIntoView({ block: "start" });
    }
  };

  // Load every tab in the background, so that switching needs no network wait.
  // If one hasn't arrived or failed, htmx requests it on click as usual.
  const loaded = new Map();
  for (const tab of tabs) {
    fetch(tab.href, { priority: "low" })
      .then((response) => (response.ok ? response.text() : null))
      .then((html) => html && loaded.set(tab, html))
      .catch(() => {});
  }
  list.addEventListener("htmx:beforeRequest", (event) => {
    const tab = event.detail.elt;
    if (!loaded.has(tab)) return;
    event.preventDefault();
    htmx.swap(panel, loaded.get(tab), { swapStyle: "innerHTML" });
    select(tab);
  });

  // Runs only after the content has loaded, so a failed request changes nothing.
  panel.addEventListener("htmx:afterSwap", (event) => {
    const tab = event.detail.requestConfig?.elt;
    if (tabs.includes(tab)) select(tab);
  });

  list.addEventListener("keydown", (event) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    if (event.key === " ") {
      event.preventDefault();
      tabs[i].click();
      return;
    }
    const next = {
      ArrowRight: (i + 1) % tabs.length,
      ArrowLeft: (i - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabs[next].focus();
  });

  // Open the tab named in the URL, such as /#experience.
  const openFromHash = () => {
    const tab = tabs.find((t) => `#${t.dataset.tab}` === location.hash);
    if (window.htmx && tab && tab.getAttribute("aria-selected") !== "true") tab.click();
  };
  document.addEventListener("DOMContentLoaded", openFromHash);
  window.addEventListener("hashchange", openFromHash);
}
