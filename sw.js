/* Service worker — تحديث صامت تلقائي + تشغيل بدون إنترنت
   ارفع APP_VERSION مع كل نشر جديد: الكاش القديم بيتمسح في activate
   والنسخة الجديدة بتسيطر فورًا (skipWaiting + clients.claim) من غير
   إعادة تثبيت ومن غير المساس ببيانات المحل (LocalStorage منفصلة تمامًا
   عن كاش الملفات ده). */
const APP_VERSION = "v21";
var CACHE = "daftar-" + APP_VERSION;
var CORE_ASSETS = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* كل ملف لوحده: فشل ملف واحد ما يوقعش التثبيت كله */
      return Promise.all(CORE_ASSETS.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isCacheable(res) {
  return res && res.status === 200 && (res.type === "basic" || res.type === "default");
}

/* HTML والتنقّل: الشبكة أولًا عشان أي تحديث يوصل فورًا، والكاش بديل أوفلاين */
function networkFirst(e) {
  return fetch(e.request).then(function (res) {
    if (isCacheable(res)) {
      var copy = res.clone();
      caches.open(CACHE).then(function (cache) { cache.put(e.request, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(e.request).then(function (hit) {
      return hit || caches.match("./index.html").then(function (idx) {
        return idx || caches.match("./").then(function (root) {
          return root || new Response("", { status: 504, statusText: "Offline" });
        });
      });
    });
  });
}

/* الأيقونات والمانيفست: الكاش أولًا (ثابتة، والتحديث بييجي مع رفع APP_VERSION) */
function cacheFirst(e) {
  return caches.match(e.request).then(function (hit) {
    if (hit) return hit;
    return fetch(e.request).then(function (res) {
      if (isCacheable(res)) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(e.request, copy); });
      }
      return res;
    }).catch(function () {
      return new Response("", { status: 504, statusText: "Offline" });
    });
  });
}

/* باقي ملفات نفس النطاق: كاش فوري مع تحديث في الخلفية */
function staleWhileRevalidate(e) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(e.request).then(function (hit) {
      var net = fetch(e.request).then(function (res) {
        if (isCacheable(res)) cache.put(e.request, res.clone());
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    });
  });
}

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url;
  try { url = new URL(e.request.url); } catch (err) { return; }
  /* نفس النطاق بس: طلبات الـAPI الخارجية (تفعيل/OCR/نسخ) ما تتكاشش أبدًا */
  if (url.origin !== self.location.origin) return;

  var path = url.pathname;
  var isNavigation = e.request.mode === "navigate" ||
    e.request.destination === "document" ||
    path.endsWith("/") || path.endsWith(".html");
  var isStaticAsset = e.request.destination === "manifest" ||
    e.request.destination === "image" ||
    path.endsWith("/manifest.json") ||
    /\/icon-\d+\.png$/.test(path);

  if (isNavigation) e.respondWith(networkFirst(e));
  else if (isStaticAsset) e.respondWith(cacheFirst(e));
  else e.respondWith(staleWhileRevalidate(e));
});
