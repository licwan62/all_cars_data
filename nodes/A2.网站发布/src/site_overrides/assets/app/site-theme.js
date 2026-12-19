(() => {
  const themes = [
    ["blue", "云白蓝"], ["green", "松石绿"], ["paper", "暖纸棕"],
    ["iris", "雾紫"], ["night", "午夜蓝"]
  ];
  const key = "car-site-theme-v1";
  const valid = value => themes.some(([id]) => id === value);
  const preferred = window.matchMedia("(prefers-color-scheme: dark)");
  function read() {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function apply(value) {
    const id = valid(value) ? value : preferred.matches ? "night" : "blue";
    document.documentElement.dataset.carTheme = id;
    document.querySelectorAll(".theme-picker input").forEach(input => { input.checked = input.value === id; });
    const trigger = document.querySelector(".theme-trigger");
    if (trigger) trigger.setAttribute("aria-label", "主题 · " + themes.find(t => t[0] === id)[1]);
  }
  apply(read());
  preferred.addEventListener("change", () => { if (!valid(read())) apply(null); });
  window.addEventListener("storage", event => { if (event.key === key || event.key === null) apply(read()); });
  function mountTopicReturn() {
    if (!/\/(eu-generations|us-a6-family)\.html$/.test(location.pathname)) return;
    const title = document.querySelector("h1");
    if (!title) return;
    const header = document.createElement("div");
    header.className = "topic-page-heading";
    const back = document.querySelector('a[href="size-match.html"]') || document.createElement("a");
    const token = new URLSearchParams(location.search).get("return");
    back.href = token ? "size-match.html?restore=" + encodeURIComponent(token) : "size-match.html";
    back.textContent = "← 返回配对结果";
    title.before(header);
    header.append(back, title);
  }

  function mountChartScale() {
    if (!location.pathname.includes("/data/source/html/")) return;
    const sheet = document.querySelector("main.pickup, main.nonpickup");
    if (!sheet) return;
    const width = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--page-width")) || sheet.offsetWidth;
    if (!width) return;
    const viewport = sheet.closest(".ci-chart-scroll") || document.createElement("div");
    if (!viewport.contains(sheet)) {
      sheet.before(viewport);
      viewport.append(sheet);
    }
    document.body.classList.add("standalone-chart-page");
    viewport.classList.add("standalone-chart-scroll");
    const controls = document.createElement("div");
    controls.className = "chart-scale-controls standalone-chart-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "图幅缩放");
    viewport.before(controls);
    let original = false;
    function resize() {
      sheet.style.setProperty("--sheet-scale", original ? 1 : Math.min(1, viewport.clientWidth / Math.max(width, sheet.scrollWidth)));
    }
    for (const [label, native] of [["适宽", false], ["原尺寸", true]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.setAttribute("aria-pressed", String(!native));
      button.onclick = () => {
        original = native;
        for (const item of controls.children) item.setAttribute("aria-pressed", String(item === button));
        resize();
      };
      controls.append(button);
    }
    new ResizeObserver(resize).observe(viewport);
    resize();
  }
  function mount() {
    if (window !== window.top || document.querySelector(".theme-control")) return;
    mountTopicReturn();
    mountChartScale();
    const wrap = document.createElement("div");
    wrap.className = "theme-control";
    const button = document.createElement("button");
    button.className = "theme-trigger";
    button.type = "button";
    button.textContent = "主题";
    const panel = document.createElement("fieldset");
    panel.className = "theme-picker";
    panel.id = "car-theme-picker";
    panel.hidden = true;
    button.setAttribute("aria-controls", panel.id);
    const heading = document.createElement("legend");
    heading.textContent = "页面主题";
    panel.append(heading);
    function toggle(open) {
      panel.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
      if (open) panel.querySelector(":checked")?.focus();
    }
    for (const [id, name] of themes) {
      const label = document.createElement("label");

      const radio = document.createElement("input");
      radio.type = "radio"; radio.name = key; radio.value = id;
      const sample = document.createElement("span");
      sample.className = "theme-sample";
      sample.dataset.carTheme = id;
      sample.setAttribute("aria-hidden", "true");
      label.append(radio, sample, name);
      radio.onchange = () => {
        try { localStorage.setItem(key,id); } catch {}
        apply(id);
        for (const frame of document.querySelectorAll("iframe")) {
          try { frame.contentDocument?.documentElement.setAttribute("data-car-theme", id); } catch {}
        }
      };
      panel.append(label);
    }
    wrap.append(button,panel);
    (document.querySelector(".car-island") || document.body).append(wrap);
    apply(read()); toggle(false);
    button.onclick = () => toggle(panel.hidden);
    document.addEventListener("pointerdown", e => { if (!wrap.contains(e.target)) toggle(false); });
    document.addEventListener("focusin", e => { if (!wrap.contains(e.target)) toggle(false); });
    wrap.addEventListener("keydown", e => { if (e.key === "Escape") { toggle(false); button.focus(); } });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",mount); else mount();
})();