const service = [
  { title: "Welcome", slides: [["Welcome", "We're glad you're here."], ["Call to Worship", "Let us worship together."]] },
  { title: "Worship Set", slides: [["Verse 1", "Morning breaks across the sky"], ["Chorus", "We lift our voices as one"], ["Verse 2", "Through every season you remain"], ["Closing Chorus", "We lift our voices as one"]] },
  { title: "Announcements", slides: [["This Week", "Community dinner · Wednesday"], ["Giving", "Thank you for your generosity"]] },
  { title: "Sermon", slides: [["A Shared Table", "Luke 14"], ["Closing Prayer", "Go in peace."]] }
];
const cues = service.flatMap((item, itemIndex) =>
  item.slides.map(([title, preview], slideIndex) => ({ itemIndex, slideIndex, title, preview })));
const tabs = {
  Remote: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="m10 8 5 3-5 3V8Zm2 10h.01"/>',
  Playlist: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/>',
  Macros: '<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
  Props: '<rect x="6" y="4" width="14" height="14" rx="2"/><path d="M16 21H6a3 3 0 0 1-3-3V8m7 3h6m-3-3v6"/>',
  Looks: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  Stage: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4M7 9h10m-10 4h6"/>'
};
const props = ["Welcome banner", "Lower third", "Offering QR", "Service countdown"];
const looks = ["Full Screen", "Lower Thirds", "Sermon"];
const stageLayouts = ["Lyrics + Clock", "Current + Next", "Notes + Timer"];
const state = {
  tab: "Playlist",
  logo: false,
  position: 3,
  browsing: 1,
  props: new Set(),
  look: "Full Screen",
  screens: { "Worship Stage": "Lyrics + Clock", "Lectern": "Notes + Timer" },
  screenPicker: null
};

const panel = document.querySelector("#panel");
const nav = document.querySelector("#nav");
const back = document.querySelector("#back");
const next = document.querySelector("#next");
const feedback = document.querySelector("#feedback");
let feedbackTimer;
let previousTab = "Playlist";
const remoteLandscape = matchMedia("(orientation: landscape) and (min-width: 680px)");
const remoteEscape = value => String(value ?? "").replace(/[&<>"']/g, ch =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

function remoteMarkup(view) {
  const { items, selected, playlistName, liveTitle, liveText, liveBadge, image, destination,
    start, rows, message, stagePreview } = view;
  const previewText = liveText || "No slide preview available";
  return `<h2 id="heading" class="remote-heading">Remote</h2><div class="remote">
    <section class="remote-live" aria-label="Current slide">
      <div class="remote-meta"><span class="remote-live-tag">${remoteEscape(liveBadge)}</span> ${remoteEscape(liveTitle)}</div>
      ${stagePreview ? '<div id="stage-preview-status" class="muted" role="status"></div>' : ""}
      <div class="remote-preview ${previewText.length > 160 ? "long-copy" : ""}">
        ${stagePreview ? '<img id="stage-preview-frame" alt="Stage App preview frame" hidden>' : ""}
        ${remoteLandscape.matches && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(image || "")
          ? `<img src="${image}" alt="Rendered current slide">` : `<div class="remote-preview-text">${remoteEscape(previewText)}</div>`}
      </div>
    </section>
    <section class="remote-list" aria-label="Presentation slides">
      <label class="playlist-picker">${remoteEscape(playlistName)}
        <select aria-label="Presentation" id="remote-presentation" ${items.length ? "" : "disabled"}>
          ${items.map(item => `<option value="${remoteEscape(item.key)}" ${String(item.key) === String(selected) ? "selected" : ""}>${remoteEscape(item.label)}</option>`).join("")}
        </select>
      </label>
      <div class="remote-slides">
        ${start ? `<button class="card row" data-action="item" data-value="${remoteEscape(selected)}" ${start === "disabled" ? "disabled" : ""}>Start presentation</button>` : ""}
        ${rows.map(row => `<button class="card row ${row.badge === "LIVE" ? "live-slide" : ""}" data-action="slide" data-value="${remoteEscape(row.key)}" ${row.disabled ? "disabled" : ""} ${row.badge === "LIVE" ? 'aria-current="true"' : ""}>
          <span>${remoteEscape(row.title)}${row.preview && row.preview !== row.title ? `<small>${remoteEscape(row.preview)}</small>` : ""}</span>
          ${row.badge ? `<span class="badge">${remoteEscape(row.badge)}</span>` : ""}
        </button>`).join("")}
        ${message ? `<div class="muted">${remoteEscape(message)}</div>` : ""}
      </div>
    </section>
    <div class="remote-controls" aria-label="Slide navigation">
      <button data-action="remote-prev" ${back.disabled ? "disabled" : ""}>‹ Previous</button>
      <button class="remote-next" data-action="remote-next" ${next.disabled ? "disabled" : ""}>Next ›
        ${destination ? `<small>${remoteEscape(destination)}</small>` : ""}
      </button>
    </div>
  </div>`;
}

function demoRemote(current, upcoming, destination) {
  const active = state.browsing === current.itemIndex;
  return remoteMarkup({
    items: service.map((item, key) => ({ key, label: item.title })), selected: state.browsing,
    playlistName: "Sunday Service", liveTitle: state.logo ? "Logo" : service[current.itemIndex].title + " · " + current.title,
    liveBadge: "DEMO", liveText: state.logo ? "Audience output cleared" : current.preview,
    destination, start: active ? "" : "enabled",
    rows: cues.flatMap((cue, key) => cue.itemIndex !== state.browsing ? [] : [{
      key, title: cue.title, preview: cue.preview, disabled: !active,
      badge: !state.logo && key === state.position ? "LIVE" : upcoming && key === state.position + 1 && active ? "UP NEXT" : ""
    }])
  });
}

function announce(message) {
  clearTimeout(feedbackTimer);
  feedback.textContent = message;
  feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 2200);
}

function openSlide(position) {
  state.logo = false;
  state.position = position;
  state.browsing = cues[position].itemIndex;
  render();
}

function playlist() {
  const live = cues[state.position];
  const item = service[state.browsing];
  const slides = `<section class="slide-block" aria-label="Slides for ${item.title}">
    <h3>${item.title} · tap a slide to go live</h3>
    <div class="slide-grid">${cues.map((cue, index) => {
      if (cue.itemIndex !== state.browsing) return "";
      const isLive = !state.logo && index === state.position;
      const badge = isLive ? "LIVE" : index === state.position + 1 ? "UP NEXT" : "";
      return `<button class="card row ${isLive ? "live-slide" : ""}" data-action="slide" data-value="${index}" ${isLive ? 'aria-current="true"' : ""}>
        <span>${cue.title}<small>${cue.preview}</small></span>
        <span class="badge ${isLive ? "live-badge" : ""}">${badge}</span>
      </button>`;
    }).join("")}</div>
  </section>`;
  return `<div class="rundown inline-rundown"><div class="stack">${service.map((entry, index) => {
    const selected = state.browsing === index;
    return `<button class="card row ${selected ? "selected" : ""}" data-action="browse" data-value="${index}" aria-expanded="${selected}">
      <span>${entry.title}<small>${entry.slides.length} slides</small></span>
      <span class="badge ${!state.logo && index === live.itemIndex ? "live-badge" : ""}">${!state.logo && index === live.itemIndex ? "LIVE" : selected ? "OPEN" : ""}</span>
    </button>${selected ? slides : ""}`;
  }).join("")}</div></div>`;
}

function tile(label, action, value, detail = "", pressed = null) {
  return `<button class="card" data-action="${action}" data-value="${value}" ${pressed === null ? "" : `aria-pressed="${pressed}"`}>
    ${label}${detail ? `<small>${detail}</small>` : ""}
  </button>`;
}

const macros = [
  { name: "Start Service", detail: "Welcome slide · Full Screen", run() {
    state.logo = false;
    state.position = 0;
    state.browsing = 0;
    state.look = "Full Screen";
    state.props.clear();
  } },
  { name: "Sermon Mode", detail: "Sermon look · Stage notes", run() {
    state.look = "Sermon";
    state.screens["Worship Stage"] = "Notes + Timer";
  } },
  { name: "Clear Props", detail: "Clear every active prop", run() {
    state.props.clear();
  } }
];

const views = {
  Playlist: playlist,
  Macros: () => `<div class="grid">${macros.map((macro, index) => tile(macro.name, "macro", index, macro.detail)).join("")}</div>`,
  Props: () => {
    const available = props.filter(name => !state.props.has(name));
    return `<h3>Active</h3><div class="grid">${state.props.size
      ? [...state.props].map(name => tile(name, "prop", name, "Tap to clear", true)).join("")
      : '<div class="muted">No active props</div>'}</div>
      <h3>Available</h3><div class="grid">${available.length
        ? available.map(name => tile(name, "prop", name, "Tap to show", false)).join("")
        : '<div class="muted">All props are active</div>'}</div>`;
  },
  Looks: () => `<div class="grid">${looks.map(name => tile(name, "look", name, state.look === name ? "✓ Active audience look" : "", state.look === name)).join("")}</div>`,
  Stage: () => `<div class="grid">${Object.entries(state.screens).map(([screen, layout]) => tile(screen, "screen", screen, layout, state.screenPicker === screen)).join("")}</div>
    ${state.screenPicker ? `<h3>Layout for ${state.screenPicker}</h3><div class="grid">${stageLayouts.map(layout => {
      const active = state.screens[state.screenPicker] === layout;
      return tile(layout, "layout", layout, active ? "✓ Current layout" : "", active);
    }).join("")}</div>` : ""}`
};

let lastPresentationAwake;
function syncPresentationAwake() {
  const awake = state.tab === "Remote" || state.tab === "Presentation";
  if (lastPresentationAwake === awake) return;
  window.LifeShowNative?.setPresentationAwake?.(awake);
  lastPresentationAwake = awake;
}

function render() {
  syncPresentationAwake();
  document.querySelector(".shell").classList.toggle("remote-mode", state.tab === "Remote");
  document.querySelector("#remote-exit").hidden = state.tab !== "Remote";
  nav.querySelectorAll("button").forEach(button => {
    if (button.dataset.tab === state.tab) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (window.connection?.render()) return;
  const focused = panel.contains(document.activeElement) ? document.activeElement.dataset : null;
  const current = cues[state.position];
  const upcoming = cues[state.position + 1];
  const scroll = panel.querySelector(".remote-list")?.scrollTop || 0;
  document.querySelector("#cue-label").textContent = "Current cue · Demo";
  document.querySelector("#cue-title").textContent = state.logo ? "Logo" : current.title;
  document.querySelector("#live").textContent = state.logo ? "Audience output cleared" : service[current.itemIndex].title;
  document.querySelector("#logo-action").disabled = state.logo;
  back.disabled = state.position === 0;
  next.disabled = !upcoming && !state.logo;
  const destination = upcoming && (upcoming.itemIndex === current.itemIndex
    ? upcoming.title : service[upcoming.itemIndex].title);
  panel.innerHTML = state.tab === "Remote" ? demoRemote(current, upcoming, destination)
    : `<h2 id="heading">${state.tab}</h2>${views[state.tab]()}`;
  const remoteList = panel.querySelector(".remote-list");
  if (remoteList) remoteList.scrollTop = scroll;
  if (focused) [...panel.querySelectorAll("button")].find(button =>
    button.dataset.action === focused.action && button.dataset.value === focused.value)?.focus({preventScroll:true});
  next.textContent = state.logo ? "Resume current cue ›" : destination ? `Next: ${destination} ›` : "End of playlist";
}

nav.innerHTML = Object.entries(tabs).map(([tab, icon]) => `
  <button data-tab="${tab}">
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icon}</svg>
    <span>${tab}</span>
  </button>`).join("");
nav.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (window.connection) window.connection.closeSettings();
  if (button.dataset.tab === "Remote" && state.tab !== "Remote") {
    previousTab = state.tab;
    state.browsing = cues[state.position].itemIndex;
  }
  state.tab = button.dataset.tab;
  if (state.tab === "Remote") window.connection?.enterRemote();
  panel.scrollTop = 0;
  render();
});
document.querySelector("#remote-exit").addEventListener("click", () => {
  window.connection?.closeSettings();
  state.tab = previousTab;
  panel.scrollTop = 0;
  render();
});
remoteLandscape.addEventListener("change", render);
panel.addEventListener("change", event => {
  if (event.target.id !== "remote-presentation") return;
  const value = event.target.value;
  if (!window.connection?.panelAction("browse", value)) {
    state.browsing = Number(value);
    render();
  }
});
back.addEventListener("click", () => { if (!window.connection?.transport(-1)) openSlide(state.position - 1); });
next.addEventListener("click", () => { if (!window.connection?.transport(1)) openSlide(state.logo ? state.position : state.position + 1); });
document.querySelector("#logo-action").addEventListener("click", () => {
  if (window.connection?.logo()) return;
  state.props.clear();
  state.logo = true;
  render();
});
const actionDialog = document.querySelector("#action-confirmation");
actionDialog.addEventListener("click", event => {
  const button = event.target.closest("button[value]");
  if (button) actionDialog.close(button.value);
});
const actionVerbs = {
  macro: "Run", prop: "Change", "show-prop": "Show", "clear-prop": "Clear",
  look: "Apply", layout: "Set stage layout to"
};

function confirmAction(message) {
  if (actionDialog.open) return Promise.resolve(false);
  actionDialog.querySelector("#action-message").textContent = message;
  actionDialog.returnValue = "";
  actionDialog.showModal();
  return new Promise(resolve => actionDialog.addEventListener("close", () => {
    resolve(actionDialog.returnValue === "confirm");
  }, { once: true }));
}

function revealPresentation(value) {
  const row = [...panel.querySelectorAll('button[data-action="browse"]')]
    .find(button => button.dataset.value === value);
  if (!row) return;
  const context = Math.min(40, Math.round(panel.clientHeight * 0.12));
  const offset = row.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  panel.scrollTop += offset - context;
}

panel.addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button || button.disabled) return;
  const { action, value } = button.dataset;
  if (action === "remote-prev" || action === "remote-next") {
    (action === "remote-next" ? next : back).click();
    return;
  }
  if (Object.prototype.hasOwnProperty.call(actionVerbs, action)) {
    const label = [...(button.querySelector("span") || button).childNodes]
      .filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join("").trim();
    const context = window.connection?.actionContext();
    const tab = state.tab;
    const verb = action === "prop" ? (state.props.has(value) ? "Clear" : "Show") : actionVerbs[action];
    if (!await confirmAction(`${verb} ${label}?`)) return;
    const current = window.connection?.actionContext();
    if (tab !== state.tab || document.hidden || current?.[0] !== context?.[0] || current?.[1] !== context?.[1]) return;
  }
  if (window.connection?.panelAction(action, value)) return;
  switch (action) {
    case "browse":
      state.browsing = Number(value);
      render();
      revealPresentation(value);
      return;
    case "slide": openSlide(Number(value)); return;
    case "item": {
      const position = cues.findIndex(cue => cue.itemIndex === Number(value));
      if (position >= 0) openSlide(position);
      return;
    }
    case "macro": macros[value].run(); announce(`${macros[value].name} fired`); break;
    case "prop":
      if (state.props.delete(value)) announce(`${value} cleared`);
      else { state.props.add(value); announce(`${value} shown`); }
      break;
    case "look": state.look = value; announce(`${value} applied`); break;
    case "screen": state.screenPicker = state.screenPicker === value ? null : value; break;
    case "layout": state.screens[state.screenPicker] = value; announce(`${state.screenPicker} updated`); break;
  }
  render();
});
render();
