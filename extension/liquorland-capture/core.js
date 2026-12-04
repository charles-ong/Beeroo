// Pure logic for the Liquorland capture extension (no browser APIs), shared by background.js and the Node tests.
//
// The extension only keeps beer-list responses that the user's own browser received while they browsed. It never
// makes a request, clicks anything or changes the page's data.
(function (root) {
  "use strict";

  const LIST_PATH = /^\/api\/products\/ll\/([a-z]+)\/beer-and-cider\/?$/;
  // query keys of the plain beer list; any other key is a filter (e.g. delivery=yes) and would capture a subset
  const ALLOWED_KEYS = new Set(["page", "show", "v", "facets", "sort"]);
  const STALE_MS = 12 * 60 * 60 * 1000; // a half-captured state older than this starts again
  const STATES = [
    ["NSW", "2100"], ["ACT", "2600"], ["VIC", "3000"], ["QLD", "4000"],
    ["SA", "5000"], ["WA", "6000"], ["TAS", "7000"], ["NT", "0800"],
  ];

  /** "" if `url` is the plain beer list, else why it is not used. */
  function rejectReason(url) {
    let u;
    try {
      u = new URL(url, "https://www.liquorland.com.au");
    } catch (e) {
      return "bad url";
    }
    if (!LIST_PATH.test(u.pathname)) return "not the product list";
    if (u.searchParams.get("facets") !== "beer") return "not the Beer list (open Beer & Cider > Beer, no other filters)";
    for (const key of u.searchParams.keys()) {
      if (!ALLOWED_KEYS.has(key)) return `a filter is applied (${key}); clear filters to capture the whole list`;
    }
    return "";
  }

  function siteOf(payload) {
    const m = /sitestate=(\w+)/.exec((payload && payload.debugQuery) || "");
    return m ? m[1] : null;
  }

  /** Only what scripts/import_ll_har.py and scrapers/liquorland.py read (a full page is ~90 KB of images and ratings). */
  function trim(payload) {
    const page = ((payload.meta || {}).page) || {};
    return {
      debugQuery: payload.debugQuery,
      meta: { page: { current: page.current, total: page.total, size: page.size, productCount: page.productCount } },
      products: (payload.products || []).map((p) => ({
        id: p.id, name: p.name, brand: p.brand, isAvailable: p.isAvailable, volumeMl: p.volumeMl,
        unitOfMeasure: p.unitOfMeasure, productUrl: p.productUrl,
        price: {
          current: (p.price || {}).current, normal: (p.price || {}).normal,
          acrossAnySix: (p.price || {}).acrossAnySix, memberOnlyPrice: (p.price || {}).memberOnlyPrice,
        },
        promotion: { calloutText: (p.promotion || {}).calloutText },
      })),
    };
  }

  function progress(entry) {
    const ids = new Set();
    let expected = 0;
    for (const pg of Object.values(entry.pages)) {
      for (const p of pg.products) if (p.id) ids.add(p.id);
      expected = Math.max(expected, pg.meta.page.productCount || 0);
    }
    return { have: ids.size, expected, complete: expected > 0 && ids.size >= expected };
  }

  /**
   * Add one response to `store` ({partial: {site: {started, pages}}, captured: {site: iso}}), in place.
   * Returns {site, have, expected, complete} or {ignored: reason}.
   */
  function addResponse(store, url, text, now) {
    const why = rejectReason(url);
    if (why) return { ignored: why };
    let payload;
    try {
      payload = JSON.parse(text);
    } catch (e) {
      return { ignored: "not JSON" };
    }
    const site = siteOf(payload);
    if (!site || !Array.isArray(payload.products)) return { ignored: "no state in the response" };

    store.partial = store.partial || {};
    let entry = store.partial[site];
    if (!entry || now - entry.started > STALE_MS) entry = store.partial[site] = { started: now, pages: {} };
    const page = trim(payload);
    entry.pages[`${page.meta.page.size}:${page.meta.page.current}`] = page;
    return { site, ...progress(entry) };
  }

  /** Take a complete state's pages out of `store` and record it as captured. Returns the file body (a JSON list). */
  function finish(store, site, now) {
    const pages = Object.values(store.partial[site].pages);
    delete store.partial[site];
    store.captured = store.captured || {};
    store.captured[site] = new Date(now).toISOString();
    return JSON.stringify(pages);
  }

  /** States ordered oldest-captured first: [{state, postcode, site, captured}]. */
  function dueOrder(store) {
    const captured = (store && store.captured) || {};
    return STATES
      .map(([state, postcode]) => ({ state, postcode, site: `ll_${state.toLowerCase()}`, captured: captured[`ll_${state.toLowerCase()}`] || null }))
      .sort((a, b) => (a.captured || "").localeCompare(b.captured || ""));
  }

  function fileName(site, now) {
    const stamp = new Date(now).toISOString().replace(/[-:]/g, "").slice(0, 15);
    return `beeroo-liquorland/liquorland-${site.replace(/^ll_/, "")}-${stamp}.json`;
  }

  const api = { rejectReason, siteOf, trim, addResponse, finish, dueOrder, fileName, STATES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BeerooLL = api;
})(typeof self !== "undefined" ? self : this);
