// Keeps captured pages per state and, once a state's whole beer list has been seen, saves it as one JSON file in
// Downloads/beeroo-liquorland/ for scripts/import_ll_downloads.py (run by a LaunchAgent) to import.
importScripts("core.js");

const KEY = "beerooLL";
let queue = Promise.resolve(); // one message at a time, so concurrent pages don't overwrite each other's storage

async function load() {
  return (await chrome.storage.local.get(KEY))[KEY] || { partial: {}, captured: {} };
}

async function save(store) {
  await chrome.storage.local.set({ [KEY]: store });
}

async function handle(message) {
  const store = await load();
  const now = Date.now();
  if (message.type === "status") return { due: BeerooLL.dueOrder(store)[0] };
  if (message.type !== "page") return {};

  const result = BeerooLL.addResponse(store, message.url, message.text, now);
  if (result.ignored) return { ignored: result.ignored, due: BeerooLL.dueOrder(store)[0] };
  if (result.complete) {
    const body = BeerooLL.finish(store, result.site, now);
    try {
      await chrome.downloads.download({
        url: "data:application/json;charset=utf-8," + encodeURIComponent(body),
        filename: BeerooLL.fileName(result.site, now),
        conflictAction: "uniquify",
        saveAs: false,
      });
    } catch (e) {
      return { current: result, error: `could not save the file: ${e.message}` };
    }
  }
  await save(store);
  return { current: result, due: BeerooLL.dueOrder(store)[0] };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  queue = queue.then(() => handle(message)).then(reply, (e) => reply({ error: String(e && e.message || e) }));
  return true; // reply asynchronously
});
