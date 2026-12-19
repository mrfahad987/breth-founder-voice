/* Breth Page B & C live bundle for theme 612339470 (nasal strips p737440192) */
(function(root){
  'use strict';
  if (root.__BRETH_LP_BC_LOADED) return;
  root.__BRETH_LP_BC_LOADED = true;

  /* === Pricing Engines === */
/*!
 * page_b_pricing.js: dynamic pricing engine for Page B. v4: Page A's exact live offers (1 / 3 / 6 pouches).
 * MOCK / STAGED ONLY. Prepared 18 Dec 2026 (UTC+8). Nothing here writes to Salla. No new Salla offers are needed:
 * Page B uses the same existing Salla offers and settings as Page A (the main strips page).
 *
 * Where the numbers come from
 * 1. Product prices: Salla storefront API, public, read-only, CORS open:
 *      GET https://api.salla.dev/store/v1/products/{id}/details      header Store-Identifier: 517382386
 *    Effective price = sale_price if > 0, else price.
 * 2. Gift offers: Salla storefront API
 *      GET https://api.salla.dev/store/v1/products/{id}/specialoffer
 *    Lists the ACTIVE offers on the product, including buy.min_amount (ex-VAT) and the gift product.
 *    Live 18 Dec 2026 (same three offers Page A uses), all buy_x_get_y on category «المنتجات», cart-value based:
 *      1137491478 earplugs free from 206 ex-VAT, 497671447 tin free from 343 ex-VAT, 1870068752 mouth tape free from 480 ex-VAT.
 *    A gift is unlocked when the tier total (incl. VAT) / 1.15 >= min_amount - 0.004, the same test as the live theme (b0a994e9).
 *    Only offers still listed as active count. If the offer lists cannot be read, no gift is shown.
 * 3. Tier price = pouches x live strips price (Page A charges the pouches; gifts are free items).
 *    "Bought separately" value = tier price + live price of each unlocked gift + the shipping fee saved when shipping is free
 *    (same maths as Page A's savings line). Saving = that value - tier price.
 * 4. Shipping: free from 199 SAR, otherwise 19 SAR customer fee (live theme FREE_SHIP_FROM / SHIP_FEE).
 * 5. Cashback: Page A shows «يرجع لك X رصيد بالمتجر بعد التوصيل · صالح 45 يوم», X = round(price x 10% / 1.15, 2) in live JS b0a994e9.
 *
 * Test harness (preview only): ?sim_pouch=79 or ?sim_pouch=59 sets the strips price (mouth tape follows).
 * ?sim_tin= / ?sim_ear= / ?sim_tape= / ?sim_ship= override those.
 */
(function (root) {
  'use strict';

  var STORE_ID = '517382386';
  var API = 'https://api.salla.dev/store/v1/';
  var PRODUCTS = { strips: 737440192, tape: 729967260, tin: 791820228, ear: 1666508203 };
  var VAT = 1.15;

  /* Customer shipping fee 19 SAR incl. VAT under 199. 21 SAR is the internal courier/fulfilment cost, never shown. */
  var SHIPPING = { customerFee: 19, freeFrom: 199, source: 'default' };

  /* Page A cashback display (live theme config CASHBACK ON, PCT 10, DAYS 45; live display divides by 1.15). */
  var CASHBACK = { on: true, pct: 10, days: 45, exVatDisplay: false };

  /* Known gift offer ids (used to recognise the gift; thresholds are read live from min_amount). */
  var GIFT_OFFERS = { 1000440183: 'ear', 1775985270: 'tin', 361668720: 'tape', 1137491478: 'ear', 497671447: 'tin', 1870068752: 'tape' };
  var GIFT_BY_PRODUCT = { 1666508203: 'ear', 791820228: 'tin', 729967260: 'tape' };

  /* Page A tiers: 1 pouch / 3 pouches (default) / 6 pouches. Quantities only. */
  var KITS = [
    { id: 'p1', pouches: 1, name: 'عبوة وحدة', badge: '', nights: 30, mix: { c: 1, s: 0, p: 0 } },
    { id: 'p3', pouches: 3, name: '3 عبوات', badge: 'الأكثر اختيارا', nights: 90, mix: { c: 1, s: 2, p: 0 } },
    { id: 'p6', pouches: 6, name: '6 عبوات', badge: 'أفضل قيمة', dk: 1, nights: 180, mix: { c: 2, s: 2, p: 2 } }
  ];
  var DEFAULT = 'p3';

  function h(x) { return Math.round(x * 100); }
  function money(halalas) { var n = halalas / 100; return (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, ''); }
  function pctText(x) { return (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, ''); }
  function qs() { try { return new URLSearchParams(root.location.search); } catch (e) { return new URLSearchParams(''); } }

  function getJSON(url) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl && setTimeout(function () { ctl.abort(); }, 8000);
    return fetch(url, { headers: { 'Store-Identifier': STORE_ID, 'Accept': 'application/json', 'Accept-Language': 'ar' }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (t) clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function num(v) { if (v && typeof v === 'object') v = v.amount; var n = Number(v); return isFinite(n) ? n : null; }
  function effectivePrice(d) {
    var sale = num(d.sale_price), p = num(d.price);
    var v = (sale !== null && sale > 0) ? sale : p;
    return v !== null && v > 0 ? v : null;
  }

  function loadLive() {
    var keys = Object.keys(PRODUCTS);
    return Promise.all(keys.map(function (k) {
      return getJSON(API + 'products/' + PRODUCTS[k] + '/details').then(function (j) {
        var v = j && j.data ? effectivePrice(j.data) : null;
        if (v === null) throw new Error('no price ' + k);
        return [k, v];
      });
    })).then(function (pairs) {
      var prices = {}; pairs.forEach(function (p) { prices[p[0]] = p[1]; });
      return Promise.all(keys.map(function (k) {
        return getJSON(API + 'products/' + PRODUCTS[k] + '/specialoffer').then(function (j) { return (j && j.data) || []; }, function () { return null; });
      })).then(function (lists) {
        var ok = lists.every(function (l) { return l !== null; });
        var gifts = {};
        lists.forEach(function (l) {
          (l || []).forEach(function (o) {
            if (o.status && o.status !== 'active') return;
            if (o.offer_type !== 'buy_x_get_y') return;
            var g = o.get || {}, gp = (g.products || [])[0];
            var key = GIFT_OFFERS[o.id] || (gp && GIFT_BY_PRODUCT[gp.id]) || null;
            var min = num(o.buy && o.buy.min_amount);
            if (!key || min === null || !(g.discount_type === 'free-product' || g.type === 'product')) return;
            if (!gifts[key] || min < gifts[key].minEx) gifts[key] = { key: key, offerId: o.id, minEx: min, name: o.name };
          });
        });
        return { prices: prices, gifts: gifts, offersOk: ok, source: 'salla-storefront' };
      });
    });
  }

  function applySim(live) {
    var q = qs(), sim = {};
    ['pouch', 'tin', 'ear', 'tape', 'ship'].forEach(function (k) { var v = parseFloat(q.get('sim_' + k)); if (isFinite(v) && v > 0) sim[k] = v; });
    var prices = Object.assign({}, live.prices);
    if (sim.pouch) { prices.strips = sim.pouch; prices.tape = sim.pouch; }
    if (sim.tin) prices.tin = sim.tin;
    if (sim.ear) prices.ear = sim.ear;
    if (sim.tape) prices.tape = sim.tape;
    var shipping = Object.assign({}, SHIPPING);
    if (root.BRETH && typeof root.BRETH.SHIP_FEE === 'number') { shipping.customerFee = root.BRETH.SHIP_FEE; shipping.source = 'window.BRETH.SHIP_FEE'; }
    if (root.BRETH && typeof root.BRETH.FREE_SHIP_FROM === 'number') shipping.freeFrom = root.BRETH.FREE_SHIP_FROM;
    if (sim.ship) { shipping.customerFee = sim.ship; shipping.source = 'sim'; }
    return { prices: prices, shipping: shipping, sim: sim, gifts: live.gifts, offersOk: live.offersOk, source: live.source };
  }

  function unlockedGifts(totalH, ctx) {
    var out = [];
    if (!ctx.offersOk) return out;
    ['ear', 'tin', 'tape'].forEach(function (k) {
      var g = ctx.gifts[k];
      if (!g) return;
      if ((totalH / 100) / VAT >= g.minEx - 0.004) out.push({ key: k, offerId: g.offerId, minEx: g.minEx, value: h(ctx.prices[k]) });
    });
    return out;
  }

  function computeTier(t, ctx) {
    var P = ctx.prices;
    var price = h(P.strips) * t.pouches;
    var gifts = unlockedGifts(price, ctx);
    var shipFree = price >= h(ctx.shipping.freeFrom);
    var giftValue = gifts.reduce(function (s, g) { return s + g.value; }, 0);
    var shipSaved = shipFree ? h(ctx.shipping.customerFee) : 0;
    var save = giftValue + shipSaved;
    var gross = price + save;
    var cb = CASHBACK.on && CASHBACK.pct > 0 ? Math.round(price * CASHBACK.pct / 100 / (CASHBACK.exVatDisplay ? VAT : 1)) : 0;
    return {
      id: t.id, name: t.name, badge: t.badge, dk: t.dk, pouches: t.pouches, stripCount: t.pouches, nights: t.nights,
      price: price, gross: gross, save: save, savePct: gross ? save / gross * 100 : 0,
      giftValue: giftValue, shipSaved: shipSaved, gifts: gifts,
      perNight: price / t.nights, instalment: Math.round(price / 4), cashback: cb,
      shipFree: shipFree, shipFee: shipFree ? 0 : h(ctx.shipping.customerFee),
      customerPays: price + (shipFree ? 0 : h(ctx.shipping.customerFee))
    };
  }

  function compute(ctx) {
    var kits = {}; KITS.forEach(function (k) { kits[k.id] = computeTier(k, ctx); });
    var ladder = ['ear', 'tin', 'tape'].filter(function (k) { return ctx.offersOk && ctx.gifts[k]; }).map(function (k) {
      var g = ctx.gifts[k];
      return { key: k, offerId: g.offerId, minEx: g.minEx, unlockIncl: Math.ceil(VAT * g.minEx - 0.004), value: h(ctx.prices[k]) };
    }).sort(function (a, b) { return a.minEx - b.minEx; });
    return { kits: kits, ladder: ladder, prices: ctx.prices, shipping: ctx.shipping, cashback: CASHBACK, sim: ctx.sim, offersOk: ctx.offersOk, source: ctx.source };
  }

  function load() {
    return loadLive().then(function (live) { return compute(applySim(live)); });
  }

  root.PageBPricing = { load: load, compute: compute, money: money, pctText: pctText, KITS: KITS, DEFAULT: DEFAULT, PRODUCTS: PRODUCTS, SHIPPING: SHIPPING, CASHBACK: CASHBACK };
})(window);

/*!
 * page_c_pricing.js: dynamic pricing engine for Page C (founder advertorial, nasal strips). STAGED PREVIEW ONLY.
 * Prepared 18 Dec 2026 (UTC+8). Nothing here writes to Salla. Read-only public storefront calls only.
 * Same approach as Page B's page_b_pricing.js (same endpoints, headers, sim harness and halala maths).
 *
 * Where the numbers come from
 * 1. Product prices: Salla storefront API (public, read-only, CORS *):
 *      GET https://api.salla.dev/store/v1/products/{id}/details        header Store-Identifier: 517382386
 *    strips 737440192, tin 791820228, earplugs 1666508203, mouth tape 729967260.
 * 2. Gift rules: Salla storefront API
 *      GET https://api.salla.dev/store/v1/products/737440192/specialoffer
 *    Lists the ACTIVE buy_x_get_y offers on the strips product with buy.min_amount (EX-VAT cart value) and the
 *    free reward product. A gift is shown on a tier only while its offer is active AND the tier's ex-VAT
 *    value reaches min_amount. min_amount is converted to VAT-incl. (x 1.15) before comparing.
 *    Active on 18 Dec 2026: earplugs free from 206 ex-VAT (236.90 incl.), tin from 343 ex-VAT (394.45 incl.),
 *    mouth tape from 480 ex-VAT (552 incl.).
 * 3. Page A parity (Fahad, 18 Dec 2026 20:10: Page B and Page C use the exact same offers as Page A).
 *    The Page A ladder is defined in the live theme JS (b0a994e9, unchanged on the CDN on 18 Dec), OFFER MODE
 *    'gift_ear': 1 pouch; 3 pouches + free earplugs (default, tag «الأكثر اختياراً»);
 *    6 pouches + free tin + free earplugs (tag «أفضل قيمة»). Gifts on Page A are per tier, display only;
 *    Salla applies the real gift in the cart from the storefront offers above.
 *    Tier price = pouches x live pouch price. Page A "was" (fa()): only for tiers with a free gift =
 *    pouches x pouch + live price of the tier's gifts + shipping fee if the tier total >= free-shipping line.
 *    Page A savings «وفّرت» = was - price. The storefront-threshold gifts are still computed per tier
 *    (cartGifts) so the handoff can flag where the cart may differ from the Page A label.
 *
 * Shipping: customer fee 19 SAR incl. VAT, free from 199 SAR (customer-facing threshold; the 190 internal
 * buffer is never shown). If the page runs inside the live theme and window.BRETH.SHIP_FEE / freeFrom exist,
 * those win.
 *
 * Test harness (preview only):
 *   ?sim_pouch=79 | ?sim_pouch=59   overrides the live strips price
 *   ?sim_tin= / ?sim_ear= / ?sim_tape=   override gift product prices
 *   ?sim_ship= / ?sim_free=        override shipping fee / free-shipping threshold
 *   ?sim_offline=1                 with sim_pouch: use the 18 Dec gift rules without calling Salla
 */
(function (root) {
  'use strict';

  var STORE_ID = '517382386';
  var API = 'https://api.salla.dev/store/v1/';
  var PRODUCTS = { strips: 737440192, tin: 791820228, ear: 1666508203, tape: 729967260 };
  var VAT = 1.15;

  var SHIPPING = { customerFee: 19, freeFrom: 199, source: 'default' };
  var COD_FEE = 10;          // الدفع عند الاستلام, fee added at checkout (18 Dec 2026)
  var CASHBACK_RATE = 0.10;  // «رصيد بمحفظتك»: 10% of the product value before VAT, as shown on the 11 Dec page

  /* Page C ladder = the live PDP ladder on 8 Dec: 1 pouch / 3 pouches / 6 pouches, 3 preselected. */
  /* = Page A live ladder (live theme JS b0a994e9, function zt() in MODE 'gift_ear'). Quantities and gift keys only. */
  var TIERS = [
    { id: 't1', qty: 1, label: 'عبوة وحدة', badge: '', gifts: [] },
    { id: 't3', qty: 3, label: '3 عبوات + سدادات أذن مجاناً', badge: 'الأكثر اختياراً', preselect: true, gifts: ['ear'] },
    { id: 't6', qty: 6, label: '6 عبوات + حافظ + سدادات أذن مجاناً', badge: 'أفضل قيمة', gifts: ['tin', 'ear'] }
  ];
  var GIFT_NAMES = { ear: 'سدادات أذن', tin: 'حافظ', tape: 'لصقات فم' };

  /* Offline QA only (?sim_offline=1): mirror of the 18 Dec 2026 storefront gift rules and gift prices. */
  var OFFLINE = {
    prices: { tin: 39, ear: 19, tape: 69 },
    gifts: [ { key: 'ear', minEx: 206 }, { key: 'tin', minEx: 343 }, { key: 'tape', minEx: 480 } ]
  };

  function h(x) { return Math.round(x * 100); }
  function money(halalas) { var n = halalas / 100; return (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, ''); }
  function qs() { try { return new URLSearchParams(root.location.search); } catch (e) { return new URLSearchParams(''); } }

  function getJSON(url) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctl && setTimeout(function () { ctl.abort(); }, 8000);
    return fetch(url, { headers: { 'Store-Identifier': STORE_ID, 'Accept': 'application/json', 'Accept-Language': 'ar' }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (t) clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function amount(v) { if (v && typeof v === 'object') v = v.amount; v = Number(v); return isFinite(v) && v > 0 ? v : null; }
  function effectivePrice(d) { var s = amount(d.sale_price), p = amount(d.price); return s !== null ? s : p; }

  function keyOfProduct(id) {
    id = Number(id);
    for (var k in PRODUCTS) if (PRODUCTS[k] === id) return k;
    return null;
  }

  function giftsFromOffers(list) {
    var out = [];
    (list || []).forEach(function (o) {
      if (o.status && o.status !== 'active') return;
      if (o.offer_type !== 'buy_x_get_y') return;
      var g = o.get || {};
      if (g.discount_type && g.discount_type !== 'free-product') return;
      var min = Number((o.buy || {}).min_amount);
      if (!isFinite(min) || min <= 0) return;
      (g.products || []).forEach(function (p) {
        var k = keyOfProduct(p.id);
        if (k && k !== 'strips') out.push({ key: k, minEx: min, offerId: o.id });
      });
    });
    return out;
  }

  function loadLive() {
    var keys = Object.keys(PRODUCTS);
    return Promise.all(keys.map(function (k) {
      return getJSON(API + 'products/' + PRODUCTS[k] + '/details').then(function (j) {
        var v = j && j.data ? effectivePrice(j.data) : null;
        if (v === null) throw new Error('no price ' + k);
        return [k, v];
      });
    })).then(function (pairs) {
      var prices = {}; pairs.forEach(function (p) { prices[p[0]] = p[1]; });
      return getJSON(API + 'products/' + PRODUCTS.strips + '/specialoffer').then(
        function (j) { return { prices: prices, gifts: giftsFromOffers(j && j.data), offersOk: true, source: 'salla-storefront' }; },
        function () { return { prices: prices, gifts: [], offersOk: false, source: 'salla-storefront' }; });
    });
  }

  function applySim(live) {
    var q = qs(), sim = {};
    ['pouch', 'tin', 'ear', 'tape', 'ship', 'free'].forEach(function (k) { var v = parseFloat(q.get('sim_' + k)); if (isFinite(v) && v > 0) sim[k] = v; });
    var prices = Object.assign({}, live.prices);
    if (sim.pouch) prices.strips = sim.pouch;
    ['tin', 'ear', 'tape'].forEach(function (k) { if (sim[k]) prices[k] = sim[k]; });
    var shipping = Object.assign({}, SHIPPING);
    if (root.BRETH && typeof root.BRETH.SHIP_FEE === 'number') { shipping.customerFee = root.BRETH.SHIP_FEE; shipping.source = 'window.BRETH.SHIP_FEE'; }
    if (root.BRETH && typeof root.BRETH.freeFrom === 'function') { var f = Number(root.BRETH.freeFrom()); if (f > 0) shipping.freeFrom = f; }
    if (sim.ship) { shipping.customerFee = sim.ship; shipping.source = 'sim'; }
    if (sim.free) shipping.freeFrom = sim.free;
    return { prices: prices, gifts: live.gifts, offersOk: live.offersOk, shipping: shipping, sim: sim, source: live.source };
  }

  function computeTier(t, ctx) {
    var P = ctx.prices, price = h(P.strips) * t.qty;
    var exVat = price / VAT;
    var cartGifts = [];
    (ctx.gifts || []).forEach(function (g) {
      if (exVat + 0.5 >= h(g.minEx) && cartGifts.indexOf(g.key) < 0 && amount(P[g.key]) !== null) cartGifts.push(g.key);
    });
    var gifts = (t.gifts || []).filter(function (k) { return amount(P[k]) !== null; });   // Page A tier gifts
    var giftValue = 0; gifts.forEach(function (k) { giftValue += h(P[k]); });
    var shipFree = price >= h(ctx.shipping.freeFrom);
    var shipSaved = shipFree ? h(ctx.shipping.customerFee) : 0;
    var was = gifts.length ? price + giftValue + shipSaved : price;   // Page A fa(): was only when the tier has a free gift
    var giftMismatch = gifts.filter(function (k) { return cartGifts.indexOf(k) < 0; });
    return {
      id: t.id, qty: t.qty, label: t.label, badge: t.badge, preselect: !!t.preselect,
      nights: t.qty * 30, price: price, was: was > price ? was : null, save: was - price,
      perNight: price / (t.qty * 30), instalment: Math.round(price / 4),
      cashback: Math.round(price * CASHBACK_RATE),
      gifts: gifts, cartGifts: cartGifts, giftMismatch: giftMismatch, giftValue: giftValue, shipFree: shipFree,
      shipping: shipFree ? 0 : h(ctx.shipping.customerFee)
    };
  }

  function compute(ctx) {
    var tiers = TIERS.map(function (t) { return computeTier(t, ctx); });
    var products = {}; Object.keys(ctx.prices).forEach(function (k) { products[k] = { price: h(ctx.prices[k]) }; });
    return { tiers: tiers, pouch: h(ctx.prices.strips), prices: ctx.prices, products: products, shipping: ctx.shipping, sim: ctx.sim, source: ctx.source, offersOk: ctx.offersOk, codFee: h(COD_FEE) };
  }

  function load() {
    var q = qs(), simPouch = parseFloat(q.get('sim_pouch')) > 0;
    return loadLive().then(function (live) { return compute(applySim(live)); }, function (err) {
      if (simPouch && q.get('sim_offline') === '1') {
        return compute(applySim({ prices: Object.assign({}, OFFLINE.prices), gifts: OFFLINE.gifts, offersOk: true, source: 'sim-offline' }));
      }
      throw err;
    });
  }

  root.PageCPricing = { load: load, compute: compute, money: money, TIERS: TIERS, GIFT_NAMES: GIFT_NAMES, PRODUCTS: PRODUCTS, SHIPPING: SHIPPING, COD_FEE: COD_FEE };
})(window);


  var HTML_B = "<div class=\"pb\"><span>مليون لصقة بيعت</span><i>|</i><span>الطلب يوصلك خلال <bdi dir=\"ltr\">1-4</bdi> ايام</span></div>\n<div class=\"wrap\">\n<!-- HERO + BUY BOX -->\n<section class=\"hero\">\n  <span class=\"kick\">لصقات الخشم من بريث</span>\n  <h1>خشمك يتسكر بالليل؟ جهز لياليك مع بريث</h1>\n  <p class=\"sub\">لصقات تفتح خشمك من برا، مو دوا.</p>\n  <div class=\"kit\" id=\"kitTiles\"></div>\n</section>\n<section class=\"sheet\" id=\"buy\">\n  <div class=\"lbl\">اختر الكمية <span class=\"shiplbl\"></span></div>\n  <div id=\"opts1\" class=\"opts\"></div>\n  <div class=\"mix\" id=\"mix1\"></div>\n  <button class=\"cta\" id=\"cta1\" type=\"button\">أضف للسلة · <span class=\"ctp\"></span></button><div class=\"lp-err\" data-err hidden></div>\n  <div class=\"tab\">او 4 دفعات بـ <b class=\"tbp\"></b> بدون فوائد مع <img src=\"https://cdn.salla.network/images/payment/tabby_installment_mini.png\" alt=\"tabby\"><span>او</span><img src=\"https://cdn.salla.network/images/payment/tamara_installment_mini.png\" alt=\"تمارا\"></div>\n  <div class=\"cbk\"></div>\n  <div class=\"gline\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z\"/><path d=\"M8.5 12l2.5 2.5 4.5-5\"/></svg>ضمان استرجاع 30 يوم على اول عبوة حتى لو فتحتها<a href=\"#guarantee\">التفاصيل</a></div>\n  <div class=\"pays\">\n    <img src=\"https://cdn.salla.network/images/payment/mada_mini.png\" alt=\"مدى\">\n    <img src=\"https://cdn.salla.network/images/payment/credit_card_mini.png\" alt=\"فيزا وماستركارد\">\n    <img src=\"https://cdn.salla.network/images/payment/apple_pay_mini.png\" alt=\"Apple Pay\">\n    <img src=\"https://cdn.salla.network/images/payment/stc_pay_mini.png\" alt=\"STC Pay\">\n    <img src=\"https://cdn.salla.network/images/payment/tabby_installment_mini.png\" alt=\"tabby\">\n    <img src=\"https://cdn.salla.network/images/payment/tamara_installment_mini.png\" alt=\"تمارا\">\n    <img src=\"https://cdn.salla.network/images/payment/cod_mini.png\" alt=\"الدفع عند الاستلام\">\n  </div>\n  <div class=\"codn\">الدفع عند الاستلام متاح، ورسومه 10 ر.س تنضاف عند الدفع.</div>\n</section>\n\n<!-- WHAT'S IN THE BOX -->\n<section class=\"sec w\" id=\"inbox\">\n  <div class=\"eyb\">وش يوصلك؟</div>\n  <h2>كل اللي تحتاجه قبل النوم، في طلب واحد</h2>\n  <div class=\"box\">\n    <div class=\"boxhd\"><b id=\"boxName\"></b><span id=\"boxNights\"></span></div>\n    <div id=\"boxItems\"></div>\n    <div class=\"boxft\"><span>لو تشتريهم لحالهم: <s id=\"boxSep\"></s></span><span style=\"color:var(--ok)\" id=\"boxSave\"></span></div>\n  </div>\n  <p class=\"note\">القائمة تتغير هنا حسب الكمية اللي تختارها فوق.</p>\n</section>\n\n<!-- HOW IT WORKS -->\n<section class=\"sec d\">\n  <div class=\"eyb\">كيف تشتغل؟</div>\n  <h2>ترفع جوانب الخشم من برا</h2>\n  <p class=\"lead\">لصقات الخشم شي ميكانيكي من برا، مو دوا.</p>\n  <div class=\"ba\">\n    <figure><img src=\"https://cdn.files.salla.network/other/517382386/7825bb5b-2387-4dc7-9497-216cb48c82c9-original.webp\" alt=\"الخشم بدون لصقة\" loading=\"lazy\"><figcaption>بدون لصقة</figcaption></figure>\n    <figure><img src=\"https://cdn.files.salla.network/other/517382386/b91d1a3c-6f1a-4aa2-a889-0070a80156cf-original.webp\" alt=\"الخشم مع لصقة بريث\" loading=\"lazy\"><figcaption>مع اللصقة</figcaption></figure>\n  </div>\n  <ol class=\"mech\">\n    <li><b class=\"n\">1</b><span>داخل اللصقة 3 شرائح مرنة تحاول ترجع مستقيمة.</span></li>\n    <li><b class=\"n\">2</b><span>تشد جوانب الخشم لبرا، وتفتح فتحاته وانت لابسها.</span></li>\n    <li><b class=\"n\">3</b><span>لا دوا ولا مغناطيس، وما تغير شي من داخل الخشم.</span></li>\n  </ol>\n  <p class=\"note\">النتيجة تختلف من شخص لشخص.</p>\n</section>\n\n<section class=\"sec\">\n  <div class=\"eyb\">ليلتك بثلاث خطوات</div>\n  <h2>10 ثواني قبل النوم</h2>\n  <div class=\"night\">\n    <div class=\"nt\"><img src=\"https://cdn.salla.sa/BrwGPO/products/kGQENQ48rvJwOzKoCjG8oP32YFbbNT0tJk9zAqVl.jpg\" alt=\"تضغط لصقة الخشم\" loading=\"lazy\"><div class=\"tx\"><em>1 · لصقة الخشم</em><b>نشف خشمك وحط اللصقة</b><span>شيل الورقة، وحطها فوق فتحات الخشم، واضغط الأطراف.</span></div></div>\n    <div class=\"nt\"><img src=\"https://cdn.salla.sa/BrwGPO/products/GNv027Q9P3ctSVwD9SVhVqE9Pk7EDmwalDpy2vr6.jpg\" alt=\"تلصق لصقة الفم\" loading=\"lazy\"><div class=\"tx\"><em>2 · لصقة الفم</em><b>لصقة تذكر فمك يبقى مسكر</b><span>فيها فتحة صغيرة، وهي مو للتنفس. للي عمرهم 12 سنة وفوق.</span></div></div>\n    <div class=\"nt\"><img src=\"https://cdn.salla.sa/BrwGPO/13f6cca1-a842-4858-9dde-a1fbef5fb74c-500x500-Ub8v8UASeMhZQ7jIpRVVE7b8sQHqj7SITwwtKG0I.webp\" alt=\"سدادات أذن بريث\" loading=\"lazy\"><div class=\"tx\"><em>3 · سدادات الأذن (هدية)</em><b>ركبها وتجهزت</b><span class=\"earline\"></span></div></div>\n  </div>\n  <div class=\"warn\">اذا خشمك مسكر او حسيت بضيق، لا تلصقها. واذا طاحت لصقة الخشم بالليل وخشمك سكر، شيل لصقة الفم.</div>\n</section>\n\n<!-- REVIEWS -->\n<section class=\"sec w\">\n  <div class=\"eyb\">من عملاء بريث</div>\n  <h2>شوف وش قالوا اللي جربوا لصقات الخشم</h2>\n  <div class=\"revs\">\n    <div class=\"rv\"><span class=\"tg\">الثبات</span><div class=\"st\">★★★★★</div><p>من اول يوم حسيت بالفرق جربت ماركات وللاسف ولا وحده بقت ثابته عندما اصحى من النوم الا هاذي</p><div class=\"who\"><b>عبدالملك</b><span>مكة المكرمة · نوفمبر 2026</span></div></div>\n    <div class=\"rv\"><span class=\"tg\">النوم</span><div class=\"st\">★★★★★</div><p>كنت محتاره اشتريه من سنه والحين جربته وبرجع اطلبه مره ثانيه وثالثه، تحسنت جودة النوم عندي، قبل جربت من شركات ثانيه وكان ينفك من انفي وانا نايمه اما هذا ثابت ماشاءالله</p><div class=\"who\"><b>Roaa</b><span>الطائف · ديسمبر 2026</span></div></div>\n    <div class=\"rv\"><span class=\"tg\">الحركة والتمرين</span><div class=\"st\">★★★★★</div><p>صراحه جميل وتحس بالفرق من اول مره ولا تطيح معك سواءً وقت الحركه او التمرين او النوم</p><div class=\"who\"><b>عيسى</b><span>أبها · ديسمبر 2026</span></div></div>\n    <div class=\"rv\"><span class=\"tg\">اول مرة</span><div class=\"st\">★★★★★</div><p>ممتازه جداً استخدمها يومياً وفرقت معي كثير احذت اللون الشفاف خلال يومين بتضبط معك وزنيتها على الانف</p><div class=\"who\"><b>Abdulwahed</b><span>الرياض · نوفمبر 2026</span></div></div>\n    <div class=\"rv\"><span class=\"tg\">ملاحظة</span><div class=\"st\">★★★★<em>★</em></div><p>جميل بس يكون معاه مسحات طبية أفضل لمسح الاصق بعد الأستخدام من على الأنف</p><div class=\"who\"><b>نبيل</b><span>جدة · نوفمبر 2026</span></div></div>\n  </div>\n  <p class=\"note\">تقييمات منشورة في متجر بريث على لصقات الخشم، منقولة زي ما كتبها أصحابها.</p>\n</section>\n\n<!-- GUARANTEE -->\n<section class=\"sec\" id=\"guarantee\">\n  <div class=\"eyb\">جربها وانت مرتاح</div>\n  <h2>ضمان بريث</h2>\n  <div class=\"gbox\">\n    <div class=\"gl\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z\"/><path d=\"M8.5 12l2.5 2.5 4.5-5\"/></svg>ضمان استرجاع 30 يوم على اول عبوة حتى لو فتحتها</div>\n    <ul>\n      <li>مرة وحدة لكل عميل، على اول عبوة.</li>\n      <li>للطلبات اللي فيها 6 عبوات او أقل.</li>\n      <li>تطلب الاسترجاع عن طريق الواتساب خلال 30 يوم من استلام الطلب.</li>\n      <li>ينخصم من المبلغ رسوم الشحن.</li>\n    </ul>\n    <a href=\"https://brethsa.com/ar/%D8%B6%D9%85%D8%A7%D9%86-%D8%A8%D8%B1%D9%8A%D8%AB/page-1386199873\">كل تفاصيل الضمان ‹</a>\n  </div>\n</section>\n\n<!-- FAQ -->\n<section class=\"sec w\">\n  <h2>أسئلة سريعة</h2>\n  <div class=\"faq\">\n    <details open><summary>وش تجيني هدية؟</summary><p class=\"giftfaq\"></p></details>\n    <details><summary>أقدر اختار ألوان لصقات الخشم؟</summary><p>ايه. لصقات الخشم 3 ألوان: شفافة، رياضية سودا، ووردية. توزعها زي ما تبي قبل الطلب.</p></details>\n    <details><summary>لصقة الفم، لمين وكيف؟</summary><p>للي عمرهم 12 سنة وفوق. اذا خشمك مسكر او حسيت بضيق، لا تلصقها. اذا عندك حالة طبية او حامل، اسأل دكتورك قبل لا تستخدمها. لصقة الفم من بريث مو جهاز طبي، وما هي لتشخيص أي مرض أو علاجه أو الشفاء منه.</p></details>\n    <details><summary>كيف استخدم لصقات الخشم؟</summary><p>نشف خشمك، شيل الورقة من ورا، وحط اللصقة فوق فتحات الخشم واضغط الأطراف. تاخذ 10 ثواني. كل لصقة لليلة وحدة.</p></details>\n    <details><summary>تثبت طول الليل؟</summary><p>تقدر تلبسها 12 ساعة. السبورت السودا ثباتها أقوى للي يعرق كثير، والشفافة ثباتها ممتاز بعد. نشف خشمك قبل وبدون كريمات.</p></details>\n    <details><summary>تكبر الخشم؟</summary><p>لا، ما تكبر الخشم. واول ما تفكها يرجع زي ما هو.</p></details>\n    <details><summary>تناسب مين؟</summary><p>لصقات الخشم للكبار، وللأطفال من 5 سنين تحت إشراف الأهل. هي لصقة للراحة، ما تعالج الأمراض ولا تغني عن الطبيب.</p></details>\n    <details><summary>التوصيل والدفع؟</summary><p>الطلب يوصلك خلال <bdi dir=\"ltr\">1-4</bdi> ايام. <span class=\"shipfaq\"></span> الدفع بمدى، فيزا وماستركارد، Apple Pay و STC Pay، او بالدفع عند الاستلام (رسومه 10 ر.س). وتقدر تقسم على 4 دفعات بدون فوائد مع tabby او تمارا.</p></details>\n  </div>\n</section>\n\n<!-- REPEATED OFFER -->\n<section class=\"sheet\" id=\"offer2\" style=\"margin-top:0;border-radius:0;padding-top:26px;padding-bottom:12px\">\n  <div class=\"eyb\" style=\"padding:0 4px\">جاهز تجهز ليلتك؟</div>\n  <h2 style=\"padding:0 4px;margin-bottom:12px\">اختر الكمية واطلب</h2>\n  <div id=\"opts2\" class=\"opts\"></div>\n  <div class=\"mix\" id=\"mix2\"></div>\n  <button class=\"cta\" id=\"cta2\" type=\"button\">أضف للسلة · <span class=\"ctp\"></span></button><div class=\"lp-err\" data-err hidden></div>\n  <div class=\"tab\">او 4 دفعات بـ <b class=\"tbp\"></b> بدون فوائد مع <img src=\"https://cdn.salla.network/images/payment/tabby_installment_mini.png\" alt=\"tabby\"><span>او</span><img src=\"https://cdn.salla.network/images/payment/tamara_installment_mini.png\" alt=\"تمارا\"></div>\n  <div class=\"cbk\"></div>\n  <div class=\"gline\"><svg viewBox=\"0 0 24 24\"><path d=\"M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z\"/><path d=\"M8.5 12l2.5 2.5 4.5-5\"/></svg>ضمان استرجاع 30 يوم على اول عبوة حتى لو فتحتها</div>\n  <div class=\"pays\">\n    <img src=\"https://cdn.salla.network/images/payment/mada_mini.png\" alt=\"مدى\">\n    <img src=\"https://cdn.salla.network/images/payment/credit_card_mini.png\" alt=\"فيزا وماستركارد\">\n    <img src=\"https://cdn.salla.network/images/payment/apple_pay_mini.png\" alt=\"Apple Pay\">\n    <img src=\"https://cdn.salla.network/images/payment/stc_pay_mini.png\" alt=\"STC Pay\">\n    <img src=\"https://cdn.salla.network/images/payment/tabby_installment_mini.png\" alt=\"tabby\">\n    <img src=\"https://cdn.salla.network/images/payment/tamara_installment_mini.png\" alt=\"تمارا\">\n    <img src=\"https://cdn.salla.network/images/payment/cod_mini.png\" alt=\"الدفع عند الاستلام\">\n  </div>\n  <div class=\"codn\">الدفع عند الاستلام متاح، ورسومه 10 ر.س تنضاف عند الدفع.</div>\n</section>\n</div>\n<div class=\"simflag\" id=\"simflag\" hidden></div>\n<div class=\"priceload\" id=\"priceload\">جاري تحميل الأسعار…</div>\n<div class=\"sticky\" id=\"sticky\"><div class=\"si\"><div class=\"nm\"><b class=\"sn\"></b><span class=\"ctp\"></span></div><button class=\"cta\" type=\"button\">أضف للسلة</button></div></div>";
  var HTML_C = "<div class=\"simflag\" id=\"simflag\" hidden></div>\n<div class=\"wrap\">\n<div class=\"hero\" id=\"hero\"><span class=\"brx-c-tag\">من بريث · رسالة من المؤسس</span>\n  <h1>كنت اصحى تعبان كل يوم، ومحد قال لي ان السبب ممكن يكون خشمي</h1>\n  <p class=\"sub\">قصتي مع خشم يتسكر كل ليلة، وليش سوينا بريث. كتبتها لك بنفسي.</p>\n  <div class=\"by\"><span class=\"av\">ف</span><span><b>فهد، مؤسس بريث</b> · 3 دقايق قراءة</span></div>\n  <div class=\"heroimg\"><img src=\"__ASSET_C__/hero_dawn_bedside.webp\" alt=\"سرير غير مرتب عند الفجر، وعلى الكومودينو كاسة موية وجوال\" fetchpriority=\"high\"></div>\n  <div class=\"trust\"><span>مليون لصقة</span><span>ضمان استرجاع 30 يوم على اول عبوة حتى لو فتحتها</span><span>الطلب يوصلك خلال 1-4 ايام</span></div>\n</div>\n\n<section>\n  <h2>هذا انت؟</h2>\n  <p>اذا وحدة من هذي تشبهك، كمل القراية:</p>\n  <ul class=\"ticks\">\n    <li>تصحى وفمك ناشف وحلقك يابس</li>\n    <li>خشمك يتسكر اول ما تنسدح</li>\n    <li>تنام ساعات كافية، وتصحى كأنك ما نمت</li>\n    <li>اللي جنبك يقول لك انك تنام وفمك مفتوح</li>\n    <li>جربت مخدة جديدة وبخاخ ونومة على الجنب، وللحين نفس الشي</li>\n  </ul>\n</section>\n\n<section>\n  <h2>انا عشت هذا سنين</h2>\n  <p>عندي انحراف بالحاجز الانفي. خشمي كان دايما مسكر، خصوصا بالليل.</p>\n  <p>كنت انام وفمي مفتوح، واصحى تعبان وفمي ناشف.</p>\n  <p>سويت اكثر من عملية، وللاسف ما ارتحت مثل ما كنت ابي.</p>\n  <p>وصلت لمرحلة ابي فيها شي بسيط. شي بدون ادوية، البسه وانام.</p>\n</section>\n\n<section>\n  <h2>الشي اللي محد قال لي عنه</h2>\n  <p>لما يتسكر خشمك وانت نايم، ما توقف تتنفس. تتحول للتنفس من فمك وانت ما تدري.</p>\n  <div class=\"pull\">وهذا كان سر الفم الناشف اللي اصحى عليه كل يوم.</div>\n  <p>المشكلة عندي ما كانت في المخدة ولا في القهوة. كان خشمي ما ياخذ راحته بالليل.</p>\n</section>\n\n<section>\n  <h2>لقيت الفكرة في لصقة صغيرة، وطورناها</h2>\n  <p>لقيت لصقة خشم من شركة امريكية. الفكرة عجبتني، بس حسيت انها تحتاج شغل. فاخذناها وطورناها:</p>\n  <ol class=\"steps\">\n    <li>خففنا اللاصق اللي بالنص، وزدناه على الجوانب</li>\n    <li>زدنا قوة الشرائح المرنة عشان تفتح خشمك بشكل افضل</li>\n    <li>وخلينا شكلها حلو، وتجي بثلاث انواع</li>\n  </ol>\n  <h3>كيف تشتغل؟</h3>\n  <p>داخل اللصقة 3 شرائح مرنة. تلصقها على خشمك من برا، والشرائح تحاول ترجع مستقيمة، فترفع جوانب الخشم وتفتح فتحاته وانت لابسها.</p>\n  <p>شي ميكانيكي من برا، مو دوا. وما يدخل خشمك شي.</p>\n  <div class=\"card\"><img loading=\"lazy\" src=\"__ASSET_C__/how_it_works.webp\" alt=\"ترفع جوانب الخشم من برا\"></div>\n  <div class=\"chips\"><div><b>50%</b>لاصق أقوى بـ50% من اللصقات العادية</div><div><b>30</b>لصقة في العبوة</div><div><b>0</b>بدون ادوية</div></div>\n  <p class=\"small\">النتيجة تختلف من شخص لشخص.</p>\n  <a class=\"btn\" href=\"#offer\">شوف العروض</a>\n</section>\n\n<section>\n  <h2>اسمع القصة بصوتي</h2>\n  <div class=\"voice\" id=\"voice\">\n    <button type=\"button\" aria-label=\"تشغيل رسالة المؤسس\" id=\"vbtn\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"#fff\" id=\"vico\"><path d=\"M8 5v14l11-7z\"/></svg></button>\n    <div class=\"meta\"><div class=\"t\">رسالة من المؤسس</div><div class=\"n\">فهد</div><div class=\"bar\"><i id=\"vbar\"></i></div></div>\n    <div class=\"dur\" id=\"vdur\">1:26</div>\n  </div>\n  <p class=\"small\" style=\"margin-top:8px\">دقيقة ونص، اقول لك فيها ليش سويت بريث وكيف تختار اللي يناسبك.</p>\n</section>\n\n<section>\n  <h2>10 ثواني قبل النوم</h2>\n  <ol class=\"steps\">\n    <li>نظف خشمك ونشفه. بدون كريمات او زيوت.</li>\n    <li>شيل الورقة من ورا، وامسك اللصقة من الاطراف.</li>\n    <li>حطها على نص خشمك فوق الفتحتين، واضغط الاطراف 30 ثانية.</li>\n    <li>الصبح شيلها بهدوء من الاطراف.</li>\n  </ol>\n</section>\n\n<section>\n  <h2>3 انواع، نفس الفكرة</h2>\n  <div class=\"card\"><img loading=\"lazy\" src=\"__ASSET_C__/three_packs.webp\" alt=\"لصقات بريث بثلاث انواع: شفافة وسبورت ووردية\"></div>\n  <div class=\"types\">\n    <div><span class=\"dot\" style=\"background:#fff\"></span><span><b>شفافة:</b> للنوم وللدوام، ما تبين قدام الناس</span></div>\n    <div><span class=\"dot\" style=\"background:#111\"></span><span><b>سبورت سوداء:</b> للي يتمرن ويعرق كثير، مقاومة للعرق</span></div>\n    <div><span class=\"dot\" style=\"background:#f4a7c4\"></span><span><b>وردية:</b> نفس الثبات، بلون يناسب البنات</span></div>\n  </div>\n</section>\n\n<section>\n  <h2>مليون لصقة، وهذا كلام اللي جربوها</h2>\n  <p class=\"small\">تقييمات عملاء بطلب مؤكد، منقولة زي ما كتبوها.</p>\n  <div class=\"revs\">\n    <div class=\"rev\"><div class=\"stars\">★★★★★</div><q>يعني تقريباً استعمال المنتج ٤ ايام، كنت اعاني من انسداد ف الانف وقت النوم، بس فيه فرق واضح💯💯💯</q><div class=\"who\">Tawfik Elgaafarawy · الرياض · <b>طلب مؤكد</b></div></div>\n    <div class=\"rev\"><div class=\"stars\">★★★★★</div><q>بصراحة كانت عندي مشكلة عند النوم فتح الفم ومع اللصقات اختفت هذي المشكلة والنوم افضل، انصح بها شكرا بريث</q><div class=\"who\">عبدالرحمن البراك · الرياض · <b>طلب مؤكد</b></div></div>\n    <div class=\"rev\"><div class=\"stars\">★★★★★</div><q>ممتاز و اللصقة قوية تمسك ماتنفك وقت النوم لكن وقت إزالتها تنفك بسهوله 👍🏻</q><div class=\"who\">ظافر العمري · بيشة · <b>طلب مؤكد</b></div></div>\n    <div class=\"rev\"><div class=\"stars\">★★★★★</div><q>ثاني مره استخدمها المره الاولى طلبت باك واحد المره الثانيه طلبت ثلاثه باكات واليوم باذن الله بطلب سته باكات المنتج جميل جربت من كذا شركه بس هذه الصراحه كانت شي مختلف مريحه ماهي مزعجه ثابته لوقت طويل</q><div class=\"who\">Nyazi Turkestani · الرياض · <b>طلب مؤكد</b></div></div>\n    <div class=\"rev\"><div class=\"stars\">★★★★★</div><q>المنتج ممتاز جدا . ومريح حتى للي يلبسون نظارة فا اشوف المنتج خورافي ويستحق كل المدح</q><div class=\"who\">Faisal Al-Ghamdi · الجبيل · <b>طلب مؤكد</b></div></div>\n    <div class=\"rev\"><div class=\"stars\">★★★★<span style=\"color:#d6dbe1\">★</span></div><q>عجبتي الصراحه لانه عملي ومريح وانا عندي انحراف بل حاجز الانفي ف مره ساعدني بس سعره غالي شوي</q><div class=\"who\">محمد طارق · الرياض · <b>طلب مؤكد</b></div></div>\n  </div>\n  <a class=\"btn\" href=\"#offer\" style=\"margin-top:14px\">ابي اجربها</a>\n</section>\n\n<section>\n  <h2>جربها وانت مرتاح</h2>\n  <div class=\"guar\"><div class=\"seal\"><span><b>30</b>يوم ضمان</span></div>\n  <div><p style=\"font-weight:700;margin-bottom:6px\">ضمان استرجاع 30 يوم على اول عبوة حتى لو فتحتها</p><p class=\"small\" style=\"margin:0\">ما ناسبتك؟ ارسل لنا واتساب مع رقم طلبك. التفاصيل تحت في الاسئلة.</p></div></div>\n</section>\n\n<section id=\"offer\">\n  <h2>اختر عبوتك</h2>\n  <div class=\"opts\" role=\"group\" aria-label=\"النوع\">\n    <button class=\"opt\" aria-pressed=\"true\" data-t=\"شفافة\">شفافة</button>\n    <button class=\"opt\" aria-pressed=\"false\" data-t=\"سبورت\">سبورت</button>\n    <button class=\"opt\" aria-pressed=\"false\" data-t=\"وردية\">وردية</button>\n  </div>\n  <div id=\"tiers\" aria-live=\"polite\"><noscript><a class=\"btn\" href=\"https://brethsa.com/ar/nasal-strips/p737440192\">شوف الاسعار في صفحة المنتج</a></noscript></div>\n  <button class=\"btn blue\" id=\"atc\" type=\"button\" disabled>أضف للسلة<span id=\"atcp\"></span></button><div class=\"lp-err\" id=\"c-err\" hidden></div>\n  <div class=\"after\">\n    <div id=\"cbline\" hidden><i>✓</i><span>يرجع لك <b id=\"cb\"></b> ر.س رصيد بمحفظتك بعد التوصيل · صالح 45 يوم</span></div>\n    <div id=\"tbline\" hidden><i>✓</i><span class=\"inst\">او قسمها على 4 دفعات بـ <b id=\"tb\"></b> ر.س بدون فوائد <span class=\"instl\"><img src=\"https://cdn.salla.network/images/payment/tabby_installment_mini.png\" alt=\"tabby\"><span>او</span><img class=\"sq\" src=\"https://cdn.salla.network/images/payment/tamara_installment_mini.png\" alt=\"تمارا\"></span></span></div>\n    <div><i>✓</i><span>الطلب يوصلك خلال 1-4 ايام · شحن مجاني من <b data-ship=\"free\"></b> ر.س</span></div>\n    <div><i>✓</i><span>ضمان استرجاع 30 يوم على اول عبوة حتى لو فتحتها</span></div>\n  </div>\n  <div class=\"pay\">دفع آمن · <span class=\"txt\">مدى</span><img src=\"https://cdn.salla.network/images/payment/credit_card_mini.png\" alt=\"Visa Mastercard\"><span class=\"txt\">Apple Pay</span><span class=\"txt\">STC Pay</span><img src=\"https://cdn.salla.network/images/payment/tabby_installment_mini.png\" alt=\"tabby\"><img class=\"sq\" src=\"https://cdn.salla.network/images/payment/tamara_installment_mini.png\" alt=\"تمارا\"><img src=\"https://cdn.salla.network/images/payment/cod_mini.png\" alt=\"الدفع عند الاستلام\"></div>\n  <div class=\"codn\">الدفع عند الاستلام متاح، ورسومه <b data-ship=\"cod\"></b> ر.س تنضاف عند الدفع.</div>\n  <p class=\"small\" style=\"margin-top:8px\">الاسعار شاملة ضريبة القيمة المضافة 15%</p>\n</section>\n\n<section>\n  <h2>اسئلة سريعة</h2>\n  <details><summary>كيف استخدمها؟</summary><p>نظف خشمك ونشفه، شيل الورقة من ورا، حطها فوق الفتحتين واضغط الاطراف 30 ثانية. لصقة وحدة لكل ليلة.</p></details>\n  <details><summary>تناسب مين؟</summary><p>الكبار، والاطفال من 5 سنين تحت اشراف الاهل. اذا عندك حساسية من اللاصق الطبي لا تستخدمها.</p></details>\n  <details><summary>متى احس بالفرق؟</summary><p>النتيجة تختلف من شخص لشخص. عشان كذا عليها ضمان على اول عبوة، تجربها وانت مرتاح.</p></details>\n  <details><summary>تأثر على البشرة؟</summary><p>مصنوعة من مواد آمنة وغير مهيجة. شيلها بهدوء من الاطراف، واذا حسيت بتهيج وقفها.</p></details>\n  <details><summary>كيف الضمان؟</summary><p>ضمان استرجاع 30 يوم على اول عبوة حتى لو فتحتها. يشمل لصقات الخشم ولصقات الفم، مرة وحدة لكل عميل، للطلبات حتى 6 عبوات. ارسل لنا واتساب «ماناسبني» مع رقم طلبك، ونرجع لك مبلغ اول عبوة بعد خصم رسوم الشحن 21 ر.س.</p></details>\n  <details><summary>متى يوصل طلبي؟</summary><p>الطلب يوصلك خلال 1-4 ايام. الشحن مجاني للطلبات من <b data-ship=\"free\"></b> ر.س، وتحتها <b data-ship=\"fee\"></b> ر.س.</p></details>\n  <div class=\"disc\">لصقات بريث ما تعالج الامراض ولا تغني عن الطبيب. اذا عندك انحراف بالحاجز، او انقطاع نفس اثناء النوم، او انسداد دايم، راجع الطبيب.</div>\n</section>\n</div>\n<div class=\"sticky\" id=\"sticky\"><div class=\"wrap\"><div class=\"l\"><b id=\"stk\"> </b>ضمان 30 يوم على اول عبوة</div><a class=\"btn\" href=\"#offer\">ابي اجربها</a></div></div>";

  var NASAL_ID = 737440192;
  var TYPE_OPT = 2087159109;
  var FIXED_OPT = 1772750051;
  var FIXED_VAL = 1692522914;
  var TYPE_MAP = {
    c: 37152967, clear: 37152967, 'شفافة': 37152967,
    s: 1544812480, sport: 1544812480, 'سبورت': 1544812480,
    p: 1278638470, pink: 1278638470, 'وردية': 1278638470
  };

  function addItemsSequential(items) {
    var p = Promise.resolve();
    items.forEach(function(it) {
      if (!it || !it.qty || it.qty <= 0) return;
      p = p.then(function() {
        var opts = {};
        opts[TYPE_OPT] = it.typeVal;
        opts[FIXED_OPT] = FIXED_VAL;
        if (!root.salla || !root.salla.cart || !root.salla.cart.addItem) {
          return Promise.reject(new Error('salla.cart.addItem unavailable'));
        }
        return root.salla.cart.addItem({
          id: NASAL_ID,
          quantity: it.qty,
          options: opts,
          skip_page_options: true
        });
      });
    });
    return p;
  }

  function openSideCart() {
    var trig = document.querySelector('header salla-cart-summary a, header salla-cart-summary, .store-header salla-cart-summary');
    var drawer = document.getElementById('cart-drawer');
    if (trig && drawer) {
      try {
        trig.click();
        setTimeout(function() {
          var cls = drawer.className + ' ' + ((drawer.querySelector('.drawer-container') || drawer).className || '');
          if (!/open|active|show/.test(cls) && getComputedStyle(drawer).visibility === 'hidden') {
            location.href = '/ar/cart';
          }
        }, 1800);
        return;
      } catch (e) {}
    }
    location.href = '/ar/cart';
  }

  function ensureFont() {
    if (!document.querySelector('link[href*="Noto+Kufi+Arabic"]')) {
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@400;500;600;700;800&display=swap';
      document.head.appendChild(l);
    }
  }

  function mountB(container, assetBase) {
    var bBase = assetBase + '/b';
    var wrap = document.createElement('div');
    wrap.id = 'brx-lp-b';
    wrap.className = 'pb-loading';
    wrap.innerHTML = HTML_B.replace(/__ASSET_B__/g, bBase);
    container.innerHTML = '';
    container.appendChild(wrap);

    var KITS = root.PageBPricing.KITS;
    var RES = null;
    var IMG = { strips: 'https://cdn.salla.sa/BrwGPO/6b117009-87eb-489c-b4e1-5ed2f1bccb6b-500x500-7j0tOXIvhZ9aOVPyYbwNe6euc97cwXC0H5RxKcyD.webp', tape: 'https://cdn.salla.sa/BrwGPO/e6e5b727-8993-4374-8ede-175961d0c8ef-500x500-QhnLp2ZsM9a0jZySDhh0KPnutxUnNguFlFSuhbcy.webp', ear: 'https://cdn.salla.sa/BrwGPO/13f6cca1-a842-4858-9dde-a1fbef5fb74c-500x500-Ub8v8UASeMhZQ7jIpRVVE7b8sQHqj7SITwwtKG0I.webp', tin: 'https://cdn.salla.sa/BrwGPO/0bcf00be-e183-47ac-8aa5-93f854753f83-500x500-fOyjBWjwg7kCtvRLTyBG3UDd4FgeM83APN0Nk2dO.webp' };
    var GIFT = { ear: 'سدادات أذن', tin: 'حافظ بمرآة', tape: 'لصقات فم' };
    var cur = root.PageBPricing.DEFAULT, mixes = {};
    KITS.forEach(function(k) { mixes[k.id] = JSON.parse(JSON.stringify(k.mix)); });
    function K(id) { return KITS.filter(function(k) { return k.id == id; })[0]; }
    function M(halalas) { return root.PageBPricing.money(halalas); }
    function pouchesTxt(n) { return n == 1 ? 'عبوة وحدة' : n == 2 ? 'عبوتين' : n + ' عبوات'; }
    function mixTxt(m) { var a = []; if (m.c) a.push(m.c + ' شفافة'); if (m.s) a.push(m.s + ' رياضية'); if (m.p) a.push(m.p + ' وردية'); return a.join(' · '); }
    function giftChips(k) { var g = k.gifts.map(function(x) { return '<span>' + GIFT[x.key] + ' هدية</span>'; }); if (k.shipFree) g.push('<span>شحن مجاني</span>'); return g.length ? '<span class="gifts">' + g.join('') + '</span>' : ''; }
    function saveBadge(k) { return k.save ? ' <span class="save"><span>وفرت ' + M(k.save) + ' ر.س</span>' + (k.giftValue ? '<span class="pc">' + root.PageBPricing.pctText(k.savePct) + '٪</span>' : '') + '</span>' : ''; }
    function optsHTML() {
      return KITS.map(function(k0) {
        var k = RES.kits[k0.id];
        return '<div class="opt' + (k.id == cur ? ' on' : '') + '" data-k="' + k.id + '">' +
          (k.badge ? '<span class="badge' + (k.dk ? ' dk' : '') + '">' + k.badge + '</span>' : '') +
          '<span class="rd"></span><div class="t"><b>' + k.name + saveBadge(k) + '</b>' + giftChips(k) +
          '<small>' + k.nights + ' ليلة · ' + M(Math.round(k.perNight)) + ' ر.س لليلة</small></div>' +
          '<div class="p">' + (k.save ? '<s>' + M(k.gross) + '</s>' : '') + '<b>' + M(k.price) + ' ر.س</b></div></div>';
      }).join('');
    }
    function mixHTML() {
      var k = K(cur), m = mixes[cur];
      return '<div class="mixh"><span>ألوان لصقات الخشم: <b>' + mixTxt(m) + '</b></span><button type="button" data-tg>تغيير</button></div>' +
        '<div class="mixb">' + [['c', 'شفافة'], ['s', 'رياضية'], ['p', 'وردية']].map(function(x) {
          return '<div class="mc">' + x[1] + '<div class="st"><button type="button" data-m="' + x[0] + '" data-d="1">+</button><b>' + m[x[0]] + '</b><button type="button" data-m="' + x[0] + '" data-d="-1">−</button></div></div>';
        }).join('') + '<div class="mixn">المجموع ' + pouchesTxt(k.pouches) + '. زود لون وقلل لون ثاني.</div></div>';
    }
    function shipText() { return 'الشحن ' + M(Math.round(RES.shipping.customerFee * 100)) + ' ر.س، ومجاني للطلبات من ' + M(Math.round(RES.shipping.freeFrom * 100)) + ' ر.س.'; }
    function rows(k) {
      var r = [['strips', String(k.pouches), k.pouches == 1 ? 'عبوة لصقات الخشم' : 'عبوات لصقات الخشم', '30 لصقة بكل عبوة، ' + k.nights + ' ليلة', '', '']];
      k.gifts.forEach(function(g) {
        if (g.key == 'ear') r.push(['ear', '1', 'سدادات أذن', '', 'هدية', M(g.value) + ' ر.س']);
        if (g.key == 'tin') r.push(['tin', '1', 'حافظ تخزين بمرآة', 'للصقات بريث', 'هدية', M(g.value) + ' ر.س']);
        if (g.key == 'tape') r.push(['tape', '1', 'عبوة لصقات الفم', '30 لصقة', 'هدية', M(g.value) + ' ر.س']);
      });
      if (k.shipFree) r.push(['ship', '', 'الشحن', '', 'مجاني', M(k.shipSaved) + ' ر.س']);
      return r;
    }
    function tiles(k) {
      var t = [['strips', pouchesTxt(k.pouches) + ' خشم', '']];
      var gs = k.gifts.map(function(g) { return g.key; });
      if (gs.indexOf('tin') >= 0) t.push(['tin', 'حافظ بمرآة', 'gift']); else if (gs.indexOf('tape') >= 0) t.push(['tape', 'لصقات الفم', 'gift']); else t.push(['strips', '30 لصقة بكل عبوة', '']);
      if (gs.indexOf('ear') >= 0) t.push(['ear', 'سدادات أذن', 'gift']); else t.push(['strips', k.nights + ' ليلة', '']);
      return t.map(function(x) { return '<figure class="' + x[2] + '"><img src="' + IMG[x[0]] + '" alt=""><figcaption>' + x[1] + '</figcaption></figure>'; }).join('');
    }
    function giftFaq() {
      if (!RES.ladder.length) return 'ما فيه هدايا مفعلة حاليا.';
      return 'الهدايا تعتمد على قيمة طلبك، نفس عروض صفحة المنتج الرئيسية: ' + RES.ladder.map(function(g) { return GIFT[g.key] + ' هدية للطلبات من ' + M(Math.round(g.unlockIncl * 100)) + ' ر.س'; }).join('، ') + '. ' + shipText();
    }
    function earLine() {
      var g = RES.ladder.filter(function(x) { return x.key == 'ear'; })[0];
      return g ? 'سدادات أذن بريث تجيك هدية اذا وصل طلبك ' + M(Math.round(g.unlockIncl * 100)) + ' ر.س.' : 'سدادات أذن بريث.';
    }
    function render() {
      if (!RES) return;
      var k = RES.kits[cur];
      ['1', '2'].forEach(function(n) {
        wrap.querySelector('#opts' + n).innerHTML = optsHTML();
        var mx = wrap.querySelector('#mix' + n), open = mx.classList.contains('open');
        mx.innerHTML = mixHTML();
        if (open) mx.classList.add('open');
      });
      wrap.querySelectorAll('.ctp').forEach(function(e) { e.textContent = M(k.price) + ' ر.س'; });
      wrap.querySelectorAll('.tbp').forEach(function(e) { e.textContent = M(k.instalment) + ' ر.س'; });
      wrap.querySelectorAll('.cbk').forEach(function(e) { e.textContent = k.cashback ? 'يرجع لك ' + M(k.cashback) + ' ر.س رصيد بالمتجر بعد التوصيل · صالح ' + RES.cashback.days + ' يوم' : ''; });
      wrap.querySelector('.sn').textContent = k.name;
      wrap.querySelector('#boxName').textContent = k.name;
      wrap.querySelector('#boxNights').textContent = k.nights + ' ليلة';
      var ft = wrap.querySelector('#inbox .boxft');
      if (k.save) {
        ft.hidden = false;
        ft.innerHTML = '<span>' + (k.giftValue ? 'لو تشتريهم لحالهم: ' : 'السعر مع الشحن: ') + '<s id="boxSep">' + M(k.gross) + ' ر.س</s></span><span style="color:var(--ok)" id="boxSave"><span>وفرت ' + M(k.save) + ' ر.س</span>' + (k.giftValue ? '<span class="pc">' + root.PageBPricing.pctText(k.savePct) + '٪</span>' : '') + '</span>';
      } else { ft.hidden = true; ft.innerHTML = ''; }
      wrap.querySelectorAll('.shiplbl').forEach(function(e) { e.textContent = k.shipFree ? 'الشحن مجاني على هذا الاختيار' : 'الشحن ' + M(k.shipFee) + ' ر.س'; });
      wrap.querySelectorAll('.shipfaq').forEach(function(e) { e.textContent = shipText(); });
      wrap.querySelector('#boxItems').innerHTML = rows(k).map(function(i) {
        return '<div class="bi">' + (i[0] == 'ship' ? '<span class="shp" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg></span>' : '<img src="' + IMG[i[0]] + '" alt="" loading="lazy">') + (i[1] ? '<span class="x">×' + i[1] + '</span>' : '') + '<div class="tx"><b>' + i[2] + '</b>' + (i[3] ? '<small>' + i[3] + '</small>' : '') + '</div>' + (i[4] ? '<span class="gf">' + i[4] + '</span>' : '') + (i[5] ? '<span class="pr">' + i[5] + '</span>' : '') + '</div>';
      }).join('');
      wrap.querySelector('#kitTiles').innerHTML = tiles(RES.kits[root.PageBPricing.DEFAULT]);
      var gf = wrap.querySelector('.giftfaq'); if (gf) gf.textContent = giftFaq();
      var el = wrap.querySelector('.earline'); if (el) el.textContent = earLine();
    }

    var busy = false;
    function doAdd() {
      if (busy || !RES) return;
      busy = true;
      var m = mixes[cur];
      var items = [];
      ['c', 's', 'p'].forEach(function(k) { if (m[k] > 0) items.push({ typeVal: TYPE_MAP[k], qty: m[k] }); });
      var btns = wrap.querySelectorAll('.cta');
      var errs = wrap.querySelectorAll('[data-err]');
      errs.forEach(function(e) { e.hidden = true; e.textContent = ''; });
      btns.forEach(function(b) { b.dataset.prev = b.innerHTML; b.disabled = true; b.textContent = 'جاري الإضافة…'; });
      addItemsSequential(items).then(function() {
        busy = false;
        btns.forEach(function(b) { b.disabled = false; b.innerHTML = b.dataset.prev; });
        openSideCart();
      }, function(err) {
        busy = false;
        btns.forEach(function(b) { b.disabled = false; b.innerHTML = b.dataset.prev; });
        errs.forEach(function(e) { e.hidden = false; e.textContent = 'ما قدرنا نضيفها للسلة. جرب مرة ثانية، أو كلمنا واتساب.'; });
        try { console.warn('[breth-lpb] add failed', err); } catch (e) {}
      });
    }

    wrap.addEventListener('click', function(e) {
      var o = e.target.closest('.opt'); if (o) { cur = o.dataset.k; render(); return; }
      var tg = e.target.closest('[data-tg]'); if (tg) { var mx = tg.closest('.mix'); mx.classList.toggle('open'); return; }
      var b = e.target.closest('[data-m]'); if (b) {
        var m = mixes[cur], k = K(cur), key = b.dataset.m, d = +b.dataset.d, tot = m.c + m.s + m.p;
        if (d > 0 && tot >= k.pouches) { var other = ['c', 's', 'p'].filter(function(z) { return z != key && m[z] > 0; })[0]; if (other) { m[other]--; m[key]++; } }
        else if (d < 0 && m[key] > 0 && tot > 1) { m[key]--; var o2 = ['c', 's', 'p'].filter(function(z) { return z != key; })[0]; m[o2]++; }
        else if (d < 0 && m[key] > 0 && k.pouches == 1) { return; }
        render(); wrap.querySelectorAll('.mix').forEach(function(x) { x.classList.add('open'); });
        return;
      }
      var cta = e.target.closest('.cta'); if (cta) { doAdd(); }
    });

    var st = wrap.querySelector('#sticky'), c1 = wrap.querySelector('#cta1');
    if (st && c1 && root.IntersectionObserver) {
      new IntersectionObserver(function(e) { st.classList.toggle('show', !e[0].isIntersecting && e[0].boundingClientRect.top < 0); }).observe(c1);
    }

    root.PageBPricing.load().then(function(res) {
      RES = res; root.__pageB = res;
      wrap.classList.remove('pb-loading');
      var sf = wrap.querySelector('#simflag');
      if (res.sim && res.sim.pouch) { sf.hidden = false; sf.textContent = 'محاكاة سعر العبوة: ' + root.PageBPricing.money(Math.round(res.sim.pouch * 100)) + ' ر.س (للمعاينة فقط)'; }
      render();
      document.documentElement.setAttribute('data-breth-lp', 'b1');
      document.documentElement.setAttribute('data-pricing', 'ok');
    }, function(err) {
      wrap.classList.remove('pb-loading'); wrap.classList.add('pb-error');
      wrap.querySelector('#priceload').textContent = 'تعذر تحميل الأسعار من المتجر. حدث الصفحة مرة ثانية.';
      root.__pageBError = String(err);
      document.documentElement.setAttribute('data-pricing', 'fail');
    });
  }

  function mountC(container, assetBase) {
    var cBase = assetBase + '/c';
    var wrap = document.createElement('div');
    wrap.id = 'brx-lp-c';
    wrap.innerHTML = HTML_C.replace(/__ASSET_C__/g, cBase);
    container.innerHTML = '';
    container.appendChild(wrap);

    var AUDIO = 'https://cdn.jsdelivr.net/gh/mrfahad987/breth-founder-voice@e9659a83f8886ee9923ac20301bce457504eefaa/founder-voice-web.mp3';
    var a = null, playedOnce = false;
    var btn = wrap.querySelector('#vbtn'), ico = wrap.querySelector('#vico'), bar = wrap.querySelector('#vbar'), dur = wrap.querySelector('#vdur');
    function f(s) { s = Math.floor(s || 0); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
    btn.addEventListener('click', function() {
      if (!a) {
        a = new Audio(AUDIO); a.preload = 'none';
        a.addEventListener('timeupdate', function() { bar.style.width = (a.currentTime / 86 * 100) + '%'; dur.textContent = f(a.currentTime) + ' / 1:26'; });
        a.addEventListener('ended', function() { ico.innerHTML = '<path d="M8 5v14l11-7z"/>'; });
      }
      if (a.paused) {
        a.play();
        ico.innerHTML = '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>';
        btn.setAttribute('aria-label', 'ايقاف');
        if (!playedOnce) {
          playedOnce = true;
          try {
            if (typeof root.gtag === 'function') {
              root.gtag('event', 'founder_audio_play', { audio_name: 'founder_voice_v1', audio_duration: 86, page_language: 'ar', ab_variant: 'c1' });
            }
            if (Array.isArray(root.dataLayer)) {
              root.dataLayer.push({ event: 'founder_audio_play', audio_name: 'founder_voice_v1', audio_duration: 86, page_language: 'ar', ab_variant: 'c1' });
            }
          } catch (e) {}
        }
      } else {
        a.pause();
        ico.innerHTML = '<path d="M8 5v14l11-7z"/>';
        btn.setAttribute('aria-label', 'تشغيل رسالة المؤسس');
      }
    });

    var M = function(x) { return root.PageCPricing.money(x); };
    var state = { tiers: null, sel: null, type: 'شفافة' };
    function esc(s) { return String(s).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    var GIFT_CHIP = { ear: 'سدادات الأذن', tin: 'علبة الحفظ', tape: 'لصقات الفم' };

    function renderTiers() {
      var box = wrap.querySelector('#tiers');
      box.innerHTML = state.tiers.map(function(t) {
        var ds = '<span>' + t.nights + ' ليلة</span> · <span>' + M(Math.round(t.perNight)) + ' ر.س لليلة</span>' + (t.shipFree ? '' : ' · <span>+ شحن ' + M(t.shipping) + ' ر.س</span>');
        var chips = '';
        if (t.id === state.sel) {
          chips = t.gifts.map(function(k) { return '<span class="gr">' + esc(GIFT_CHIP[k]) + ' <s>' + M(state.giftPrice[k]) + ' ر.س</s> <em>هدية</em></span>'; }).join('');
          if (t.shipFree) chips += '<span class="gr">🚚 الشحن <s>' + M(state.shipFee) + ' ر.س</s> <em>مجاني</em></span>';
        }
        return '<div class="tier ' + t.id + (t.id === state.sel ? ' on' : '') + '" data-id="' + t.id + '" role="radio" aria-checked="' + (t.id === state.sel) + '" tabindex="0">' +
          (t.badge ? '<span class="badge">' + esc(t.badge) + '</span>' : '') + '<span class="rd"></span>' +
          '<div class="tx"><div class="nm">' + esc(t.label) + '</div><div class="ds">' + ds + '</div>' +
          (t.save > 0 ? '<div class="sv">وفرت ' + M(t.save) + ' ر.س</div>' : '') + (chips ? '<div class="grs">' + chips + '</div>' : '') + '</div>' +
          '<div class="pr">' + (t.was ? '<s>' + M(t.was) + '</s>' : '') + '<b>' + M(t.price) + ' ر.س</b></div></div>';
      }).join('');
      [].slice.call(box.querySelectorAll('.tier')).forEach(function(el) {
        function pick() { state.sel = el.dataset.id; renderTiers(); renderSel(); }
        el.addEventListener('click', pick);
        el.addEventListener('keydown', function(e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pick(); } });
      });
    }
    function renderSel() {
      var t = state.tiers.filter(function(x) { return x.id === state.sel; })[0]; if (!t) return;
      wrap.querySelector('#atcp').textContent = ' · ' + M(t.price) + ' ر.س';
      wrap.querySelector('#atc').disabled = false;
      wrap.querySelector('#cb').textContent = M(t.cashback); wrap.querySelector('#cbline').hidden = false;
      wrap.querySelector('#tb').textContent = M(t.instalment); wrap.querySelector('#tbline').hidden = false;
    }
    function shipTexts(res) {
      [].slice.call(wrap.querySelectorAll('[data-ship]')).forEach(function(el) {
        var k = el.getAttribute('data-ship');
        el.textContent = k === 'free' ? M(Math.round(res.shipping.freeFrom * 100)) : k === 'fee' ? M(Math.round(res.shipping.customerFee * 100)) : M(res.codFee);
      });
    }

    root.PageCPricing.load().then(function(res) {
      shipTexts(res);
      state.tiers = res.tiers;
      state.shipFee = Math.round(res.shipping.customerFee * 100);
      state.giftPrice = {}; ['ear', 'tin', 'tape'].forEach(function(k) { state.giftPrice[k] = (res.products[k] || {}).price; });
      var pre = res.tiers.filter(function(x) { return x.preselect; })[0] || res.tiers[0]; state.sel = pre.id;
      renderTiers(); renderSel();
      wrap.querySelector('#stk').textContent = 'من ' + M(res.pouch) + ' ر.س';
      if (res.sim && res.sim.pouch) { var sf = wrap.querySelector('#simflag'); sf.hidden = false; sf.textContent = 'محاكاة سعر العبوة: ' + M(Math.round(res.sim.pouch * 100)) + ' ر.س (للمعاينة فقط)'; }
      root.__pageCPricing = res;
      document.documentElement.setAttribute('data-breth-lp', 'c1');
      document.documentElement.setAttribute('data-pricing', 'ok');
    }, function(err) {
      wrap.querySelector('#tiers').innerHTML = '<div class="pricefail">تعذر تحميل الأسعار من المتجر. حدث الصفحة مرة ثانية.</div>';
      document.documentElement.setAttribute('data-pricing', 'fail');
      if (root.console) console.warn('PageCPricing', err);
    });

    [].slice.call(wrap.querySelectorAll('.opt')).forEach(function(o, _, all) {
      o.addEventListener('click', function() {
        all.forEach(function(x) { x.setAttribute('aria-pressed', 'false'); });
        o.setAttribute('aria-pressed', 'true');
        state.type = o.getAttribute('data-t') || 'شفافة';
      });
    });

    var busy = false;
    var atcBtn = wrap.querySelector('#atc');
    var cErr = wrap.querySelector('#c-err');
    atcBtn.addEventListener('click', function() {
      if (busy || !state.tiers) return;
      var t = state.tiers.filter(function(x) { return x.id === state.sel; })[0];
      if (!t) return;
      busy = true;
      cErr.hidden = true; cErr.textContent = '';
      var prev = atcBtn.innerHTML;
      atcBtn.disabled = true; atcBtn.textContent = 'جاري الإضافة…';
      var typeVal = TYPE_MAP[state.type] || TYPE_MAP.clear;
      addItemsSequential([{ typeVal: typeVal, qty: t.qty }]).then(function() {
        busy = false;
        atcBtn.disabled = false; atcBtn.innerHTML = prev;
        openSideCart();
      }, function(err) {
        busy = false;
        atcBtn.disabled = false; atcBtn.innerHTML = prev;
        cErr.hidden = false; cErr.textContent = 'ما قدرنا نضيفها للسلة. جرب مرة ثانية، أو كلمنا واتساب.';
        try { console.warn('[breth-lpc] add failed', err); } catch (e) {}
      });
    });

    var st = wrap.querySelector('#sticky'), offer = wrap.querySelector('#offer'), hero = wrap.querySelector('#hero');
    var past = false, inOffer = false;
    function upd() { st.classList.toggle('show', past && !inOffer); }
    if (st && offer && hero && root.IntersectionObserver) {
      new IntersectionObserver(function(e) { past = !e[0].isIntersecting && e[0].boundingClientRect.top < 0; upd(); }).observe(hero);
      new IntersectionObserver(function(e) { inOffer = e[0].isIntersecting; upd(); }, { threshold: .15 }).observe(offer);
    }
  }

  root.__BRETH_MOUNT_LP = function(variant, assetBase) {
    ensureFont();
    function doMount() {
      var main = document.querySelector('main') || document.body;
      var rootEl = document.getElementById('brx-lp-root');
      if (!rootEl) {
        rootEl = document.createElement('div');
        rootEl.id = 'brx-lp-root';
        main.insertBefore(rootEl, main.firstChild);
      }
      if (variant === 'c1') {
        mountC(rootEl, assetBase);
      } else {
        mountB(rootEl, assetBase);
      }
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', doMount);
    } else {
      doMount();
    }
  };
})(window);
