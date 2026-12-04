// Passes captured beer-list responses to the background worker and shows a small status panel. It never clicks or
// navigates: you set the state and page through the list yourself.
(() => {
  "use strict";
  let panel;

  function show(lines) {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", () => show(lines), { once: true });
      return;
    }
    if (!panel) {
      panel = document.createElement("div");
      panel.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:2147483647;max-width:340px;padding:10px 12px;" +
        "border-radius:8px;background:#1f2937;color:#f9fafb;font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.3)";
      const close = document.createElement("button");
      close.textContent = "×";
      close.title = "Hide";
      close.style.cssText = "float:right;margin:-4px -4px 0 8px;border:0;background:none;color:inherit;font-size:16px;cursor:pointer";
      close.addEventListener("click", () => panel.remove());
      panel.appendChild(close);
      panel.appendChild(document.createElement("div"));
      document.body.appendChild(panel);
    }
    const body = panel.lastChild;
    body.textContent = "";
    lines.forEach((line, i) => {
      const div = document.createElement("div");
      div.textContent = line;
      if (i === 0) div.style.fontWeight = "600";
      body.appendChild(div);
    });
  }

  function render(status) {
    if (!status) return;
    const lines = ["Beeroo capture"];
    if (status.current) {
      const c = status.current;
      const state = c.site.replace(/^ll_/, "").toUpperCase();
      lines.push(c.complete
        ? `${state}: all ${c.expected} entries captured and saved.`
        : `${state}: ${c.have} of ${c.expected} entries. Keep clicking the next-page button.`);
    }
    if (status.ignored) lines.push(`Not captured: ${status.ignored}.`);
    if (status.due) {
      const d = status.due;
      lines.push(`Due next: ${d.state} (postcode ${d.postcode}), ${d.captured ? "last " + d.captured.slice(0, 10) : "never captured"}.`);
    }
    if (status.error) lines.push(`Problem: ${status.error}`);
    show(lines);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data || event.data.__beerooLL !== true) return;
    chrome.runtime.sendMessage({ type: "page", url: event.data.url, text: event.data.text }, render);
  });

  if (/^\/beer-and-cider/.test(location.pathname)) chrome.runtime.sendMessage({ type: "status" }, render);
})();
