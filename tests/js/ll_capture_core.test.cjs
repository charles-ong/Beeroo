// Tests for extension/liquorland-capture/core.js. Usage: node --test tests/js/ll_capture_core.test.cjs
// With BEEROO_LL_OUT set, also writes the file the extension would save, for tests/test_ll_capture.py to import.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const C = require("../../extension/liquorland-capture/core.js");

const FIX = path.join(__dirname, "..", "fixtures", "liquorland_act_products.json");
const LIST = "https://www.liquorland.com.au/api/products/ll/act/beer-and-cider?page=1&show=60&v=2&facets=beer";

function page(n, total, perPage = 20) {
  const d = JSON.parse(fs.readFileSync(FIX, "utf8"));              // 40 entries, ll_act
  d.products = d.products.slice((n - 1) * perPage, n * perPage);
  d.meta.page = { ...d.meta.page, current: n, total, size: perPage, productCount: 40 };
  return JSON.stringify(d);
}

test("only the plain beer list is used", () => {
  assert.equal(C.rejectReason(LIST), "");
  assert.match(C.rejectReason(LIST.replace("facets=beer", "facets=cider")), /Beer list/);
  assert.match(C.rejectReason(LIST + "&delivery=yes"), /filter is applied \(delivery\)/);
  assert.match(C.rejectReason("https://www.liquorland.com.au/api/products/ll/act/wine?facets=beer"), /not the product list/);
});

test("a state completes once every entry has been seen, then is recorded as captured", () => {
  const store = {};
  const first = C.addResponse(store, LIST, page(1, 2), 1000);
  assert.deepEqual(first, { site: "ll_act", have: 20, expected: 40, complete: false });
  assert.equal(C.addResponse(store, LIST, page(1, 2), 1001).have, 20);   // a repeated page adds nothing
  const second = C.addResponse(store, LIST.replace("page=1", "page=2"), page(2, 2), 1002);
  assert.equal(second.complete, true);

  const body = JSON.parse(C.finish(store, "ll_act", Date.UTC(2026, 11, 5, 7, 30)));
  assert.equal(body.length, 2);
  assert.equal(body[0].debugQuery, "sitestate=ll_act");
  assert.equal(body[0].products[0].image, undefined);                   // trimmed to what the importer reads
  assert.deepEqual(store.partial, {});
  assert.equal(store.captured.ll_act, "2026-12-05T07:30:00.000Z");
  assert.equal(C.fileName("ll_act", Date.UTC(2026, 11, 5, 7, 30)), "beeroo-liquorland/liquorland-act-20261205T073000.json");
  if (process.env.BEEROO_LL_OUT) fs.writeFileSync(process.env.BEEROO_LL_OUT, JSON.stringify(body));
});

test("a half-captured state older than 12 hours starts again", () => {
  const store = {};
  C.addResponse(store, LIST, page(1, 2), 0);
  assert.equal(C.addResponse(store, LIST.replace("page=1", "page=2"), page(2, 2), 13 * 3600 * 1000).have, 20);
});

test("rubbish and responses without a state are ignored", () => {
  assert.equal(C.addResponse({}, LIST, "<html>blocked</html>", 0).ignored, "not JSON");
  assert.equal(C.addResponse({}, LIST, JSON.stringify({ products: [] }), 0).ignored, "no state in the response");
});

test("states are due oldest first, never-captured first", () => {
  const order = C.dueOrder({ captured: { ll_nsw: "2026-12-01T00:00:00Z", ll_act: "2026-11-01T00:00:00Z" } });
  assert.equal(order.length, 8);
  assert.deepEqual(order.slice(-2).map((d) => d.state), ["ACT", "NSW"]);
  assert.equal(order[0].captured, null);
});
