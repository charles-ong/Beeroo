// Runs in the page itself (world: MAIN) so it can see the beer-list responses the page loads. It hands a copy of each
// one to content.js and changes nothing: the page gets the original response, and no request is made or repeated.
(() => {
  "use strict";
  const LIST = /\/api\/products\/ll\/[a-z]+\/beer-and-cider/;
  const hand = (url, text) => window.postMessage({ __beerooLL: true, url: String(url), text }, location.origin);

  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const url = response.url || (args[0] && args[0].url) || String(args[0]);
      if (response.ok && LIST.test(url)) response.clone().text().then((t) => hand(url, t), () => {});
    } catch (e) { /* never break the page */ }
    return response;
  };

  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__beerooUrl = url;
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    if (this.__beerooUrl && LIST.test(String(this.__beerooUrl))) {
      this.addEventListener("load", () => {
        try {
          if (this.status !== 200) return;
          const url = new URL(this.__beerooUrl, location.href).href;
          if (this.responseType === "" || this.responseType === "text") hand(url, this.responseText);
          else if (this.responseType === "json") hand(url, JSON.stringify(this.response));
        } catch (e) { /* never break the page */ }
      });
    }
    return send.apply(this, args);
  };
})();
