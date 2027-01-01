// Shows the selected tab's panel and keeps the keyboard and URL in sync.
// Each tab's aria-controls names its panel, and its href is its #hash.
const list = document.querySelector(".tab-list");

if (list) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const panelOf = (tab) =>
    document.getElementById(tab.getAttribute("aria-controls"));

  // The previous and next links under the panel, named after the tabs.
  const pager = document.querySelector(".tab-pager");
  const steps = pager ? [...pager.querySelectorAll("button")] : [];
  let current = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");

  const updatePager = () => {
    for (const button of steps) {
      const target = tabs[current + Number(button.dataset.step)];
      button.hidden = !target;
      if (target) button.querySelector("span").textContent = target.textContent.trim();
    }
  };

  const select = (tab) => {
    // Slide the content in from the side the new tab is on.
    const next = tabs.indexOf(tab);
    const from = next === current ? 0 : next > current ? 14 : -14;
    panelOf(tab).style.setProperty("--from", `${from}px`);
    current = next;

    for (const t of tabs) {
      t.setAttribute("aria-selected", String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
      panelOf(t).hidden = t !== tab;
    }
    history.replaceState(history.state, "", tab.hash);
    updatePager();
  };

  for (const tab of tabs) {
    tab.addEventListener("click", (event) => {
      // Let the browser open new tabs and windows, or download.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      select(tab);
    });
  }

  for (const button of steps) {
    button.addEventListener("click", () => {
      const target = tabs[current + Number(button.dataset.step)];
      if (!target) return;
      select(target);
      // The pressed button may now be hidden, so focus moves to the tab.
      target.focus({ preventScroll: true });
      if (list.getBoundingClientRect().top < 0) list.scrollIntoView({ block: "start" });
    });
  }
  updatePager();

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
    const tab = tabs.find((t) => t.hash === location.hash);
    if (tab && tab !== tabs[current]) select(tab);
  };
  openFromHash();
  window.addEventListener("hashchange", openFromHash);
}
