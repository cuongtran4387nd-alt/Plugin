// =============================================================================
// PLUGIN VAX: HUANGGUO (黄果短剧) - huangguoai.com
// Chuyển từ huangguo.js (Park) sang khung getManifest/getUrl*/parse* của vax.
// Toàn bộ code đồng bộ (không fetch/Promise/async), chỉ dùng selector mà _$ hỗ trợ.
// =============================================================================

var BASEURL = "https://huangguoai.com";
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
var CATEGORIES = ["ai-duanju", "ai-manju", "ai-huanlian", "ai-mogai"];
var RANKS = ["hot", "recommend", "potential"];

function getManifest() {
    return JSON.stringify({
        "id": "huangguo",
        "name": "Huangguo 黄果短剧",
        "version": "1.1.0",
        "baseUrl": BASEURL,
        "referrer": BASEURL + "/",
        "isEnabled": true,
        "type": "shortfilm",
        "playerType": "embedtoexoplay",
        "author": "converted"
    });
}

function getHomeSections() {
    return JSON.stringify([
        { "slug": "recommend", "title": "Đề Xuất", "type": "Grid" },
        { "slug": "newest", "title": "Mới Nhất", "type": "Grid" },
        { "slug": "cat:ai-duanju", "title": "AI Short Drama", "type": "Grid" },
        { "slug": "cat:ai-manju", "title": "AI Manju (hoạt hình)", "type": "Grid" },
        { "slug": "rank:hot", "title": "BXH Hot", "type": "Grid" }
    ]);
}

function getPrimaryCategories() {
    return JSON.stringify([
        { "name": "AI Short Drama", "slug": "cat:ai-duanju" },
        { "name": "AI Manju", "slug": "cat:ai-manju" },
        { "name": "AI Đổi Mặt", "slug": "cat:ai-huanlian" },
        { "name": "AI Mogai", "slug": "cat:ai-mogai" },
        { "name": "BXH Hot", "slug": "rank:hot" },
        { "name": "BXH Đề Xuất", "slug": "rank:recommend" },
        { "name": "BXH Tiềm Năng", "slug": "rank:potential" }
    ]);
}

function getFilterConfig() {
    return JSON.stringify({ sort: [], category: [] });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pageOf(filtersJson) {
    var page = 1;
    if (filtersJson) {
        try {
            var f = typeof filtersJson === "string" ? JSON.parse(filtersJson) : filtersJson;
            page = parseInt(f.page) || 1;
        } catch (e) {}
    }
    return page < 1 ? 1 : page;
}

function absUrl(v) {
    if (!v || typeof v !== "string") return "";
    v = v.replace(/^\s+|\s+$/g, "");
    if (v.indexOf("//") === 0) return "https:" + v;
    if (/^https?:\/\//i.test(v)) return v;
    if (v.indexOf("/") === 0) return BASEURL + v;
    if (v.indexOf("data:") === 0) return "";
    return BASEURL + "/" + v;
}

function workIdOf(s) {
    var m = /\/(?:video|detail)\/(\d+)/.exec(String(s || ""));
    if (m) return m[1];
    m = /^(\d+)$/.exec(String(s || "").split("|")[0]);
    return m ? m[1] : "";
}

function workUrl(id) { return BASEURL + "/video/" + id + "/"; }

function getPipeData(raw) {
    if (!raw) return "";
    var i = raw.indexOf("|");
    if (i < 0) return "";
    var s = raw.substring(i + 1).replace(/^\s+/, "");
    if (s.toLowerCase().indexOf("data:") === 0) s = s.substring(5);
    return s;
}

function pickImg(img) {
    var src = img.attr("data-src") || img.attr("src") || "";
    return absUrl(src);
}

// ---------------------------------------------------------------------------
// URL GENERATION
// ---------------------------------------------------------------------------

function getUrlList(slug, filtersJson) {
    var page = pageOf(filtersJson);
    var s = String(slug || "").split("|")[0];
    if (s.indexOf("cat:") === 0) {
        var c = s.substring(4);
        if (CATEGORIES.indexOf(c) < 0) c = CATEGORIES[0];
        return BASEURL + "/api/videos/category/" + c + "?sort=hot&page=" + page + "&size=20";
    }
    if (s.indexOf("rank:") === 0) {
        var r = s.substring(5);
        if (RANKS.indexOf(r) < 0) r = RANKS[0];
        return BASEURL + "/ranks/" + r + "/";
    }
    if (s === "newest" || s === "recommend") {
        return BASEURL + "/" + s + "/" + (page > 1 ? page + "/" : "");
    }
    return BASEURL + "/recommend/" + (page > 1 ? page + "/" : "");
}

function getUrlSearch(keyword, filtersJson) {
    var page = pageOf(filtersJson);
    return BASEURL + "/search/?keyword=" + encodeURIComponent(keyword || "") + "&page=" + page;
}

function getUrlDetail(slug) {
    var id = workIdOf(slug);
    if (id) return workUrl(id);
    var s = String(slug || "").split("|")[0];
    return s.indexOf("http") === 0 ? s : BASEURL + (s.indexOf("/") === 0 ? s : "/" + s);
}

function getUrlCategories() { return ""; }
function getUrlCountries() { return ""; }
function getUrlYears() { return ""; }

// ---------------------------------------------------------------------------
// PARSERS
// ---------------------------------------------------------------------------

function listResult(items, hasNext) {
    return JSON.stringify({
        "items": items,
        "pagination": { "currentPage": 1, "totalPages": hasNext ? 99 : 1 }
    });
}

function parseListJson(body) {
    var payload = JSON.parse(body);
    var data = payload && payload.data;
    var items = [];
    if (!data || !data.items) return listResult(items, false);
    for (var i = 0; i < data.items.length; i++) {
        var it = data.items[i];
        if (!it || !/^\d+$/.test(String(it.id)) || !it.title) continue;
        items.push({
            "id": workUrl(String(it.id)),
            "title": String(it.title),
            "posterUrl": absUrl(it.cover),
            "quality": it.score ? String(it.score) : "",
            "episode_current": typeof it.duration === "string" ? it.duration : ""
        });
    }
    var p = data.pagination || {};
    var hasNext = items.length > 0 && Number(p.page) < Number(p.pages);
    return listResult(items, hasNext);
}

function parseListHtml(html) {
    var items = [];
    var seen = {};
    var $doc = _$(html);
    var $main = $doc.find("main");
    var $root = $main.length > 0 ? $main : $doc;
    var ranking = $root.find(".hg-rank-item").length > 0;
    var cardSel = ranking ? ".hg-rank-item" : ".hg-drama-card";
    var linkSel = ranking ? ".hg-rank-item__cover" : ".hg-drama-card__cover-link";
    var titleSel = ranking ? ".hg-rank-item__title" : ".hg-drama-card__title";

    $root.find(cardSel).each(function() {
        var a = this.find(linkSel);
        var id = workIdOf(a.attr("href"));
        if (!id || seen[id]) return;
        var img = a.find("img");
        var title = this.find(titleSel).text().trim() || img.attr("alt") || "";
        if (!title) return;
        seen[id] = true;
        items.push({
            "id": workUrl(id),
            "title": title,
            "posterUrl": pickImg(img),
            "quality": this.find(".hg-drama-card__score").text().trim(),
            "episode_current": this.find(".hg-drama-card__episode").text().trim()
        });
    });

    var hasNext = false;
    if (!ranking && items.length > 0) {
        hasNext = html.indexOf('rel="next"') !== -1 || html.indexOf('aria-label="Next page"') !== -1;
        if (!hasNext) {
            // Có thanh phân trang có số trang lớn hơn trang hiện tại?
            var cur = 1;
            var curM = /aria-current="page"[^>]*>\s*(\d+)/.exec(html);
            if (curM) cur = parseInt(curM[1]);
            $root.find(".hg-pager a").each(function() {
                var href = this.attr("href") || "";
                var m = /\/(\d+)\/?(?:[?#].*)?$/.exec(href) || /[?&]page=(\d+)/.exec(href);
                if (m && parseInt(m[1]) > cur) hasNext = true;
            });
        }
    }
    return listResult(items, hasNext);
}

function parseListResponse(html, apiUrl) {
    try {
        var body = String(html || "");
        if (body.replace(/^\s+/, "").charAt(0) === "{") return parseListJson(body);
        return parseListHtml(body);
    } catch (e) {
        log("huangguo parseList loi: " + e);
        return listResult([], false);
    }
}

function parseSearchResponse(html, apiUrl) {
    return parseListResponse(html, apiUrl);
}

function readInitialData(html) {
    var m = /<script[^>]*id=["']videoInitialData["'][^>]*>([\s\S]*?)<\/script>/i.exec(html);
    if (!m) return null;
    try { return JSON.parse(m[1]); } catch (e) { return null; }
}

function parseMovieDetail(html, apiUrl) {
    try {
        var id = workIdOf(apiUrl);
        var url = id ? workUrl(id) : String(apiUrl || "").split("|")[0];
        var data = readInitialData(String(html || "")) || {};
        var $doc = _$(html);

        var title = data.title ||
            $doc.find('meta[property="og:title"]').attr("content") ||
            $doc.find("h1").text().trim() || "Huangguo";
        var poster = absUrl(data.coverSrc || data.posterSrc) ||
            absUrl($doc.find('meta[property="og:image"]').attr("content"));
        var desc = typeof data.description === "string" ? data.description :
            ($doc.find('meta[property="og:description"]').attr("content") || "");
        if (data.tags && data.tags.length) desc = (desc ? desc + "\n" : "") + "Tag: " + data.tags.join(", ");

        // Danh sách tập thật từ a[data-ep-id]
        var eps = [];
        var seen = {};
        $doc.find("a[data-ep-id]").each(function() {
            var ep = this.attr("data-ep-id") || "";
            var m = /\/video\/(\d+)\/(?:ep-(\d+)\/?)?(?:[?#].*)?$/.exec(this.attr("href") || "");
            if (!/^[1-9]\d*$/.test(ep) || !m || m[1] !== id) return;
            if ((m[2] || "1") !== ep || seen[ep]) return;
            seen[ep] = true;
            eps.push(parseInt(ep));
        });
        eps.sort(function(a, b) { return a - b; });
        if (eps.length === 0) eps.push(1);

        var episodes = [];
        for (var i = 0; i < eps.length; i++) {
            episodes.push({
                "id": url + "|data:ep=" + eps[i],
                "name": "Tập " + eps[i],
                "slug": "ep-" + eps[i]
            });
        }

        return JSON.stringify({
            "id": url,
            "title": title,
            "posterUrl": poster,
            "backdropUrl": poster,
            "description": desc,
            "servers": [{ "name": "Huangguo", "episodes": episodes }]
        });
    } catch (e) {
        return JSON.stringify({ id: apiUrl, title: "Lỗi tải phim", servers: [] });
    }
}

function emptyPlay() {
    return JSON.stringify({ "url": "", "isEmbed": false, "headers": {} });
}

// Mã JS chạy trong WebView ngầm của vax (Custom-Js). Không dùng comment // vì app nén về 1 dòng.
// Cách 1: gọi API playback ngay trong trang (đúng cookie, Origin, Referer) rồi gửi m3u8 + header CDN về app.
// Cách 2 (dự phòng sau 1.5s): bắt request .m3u8 của chính trình phát của trang, kèm header đã đặt.
function buildSnifferJs(id, ep) {
    var code = "(function(){"
    + "if(window.__hg_sniffer){return;}window.__hg_sniffer=true;"
    + "var sent=false;var vid=" + JSON.stringify(String(id)) + ";var ep=" + JSON.stringify(String(ep)) + ";"
    + "function absu(u){try{return new URL(String(u),location.href).href;}catch(e){return String(u);}}"
    + "function baseH(){return {'Referer':location.href,'User-Agent':navigator.userAgent};}"
    + "function bridge(u,h){if(sent||!u){return;}sent=true;var b=window.SnifferBridge;"
    + "if(b&&typeof b.play==='function'){if(typeof b.log==='function'){b.log('Huangguo play: '+u);}b.play(u,JSON.stringify(h));}}"
    + "function fromApi(){try{fetch('/api/videos/'+vid+'/episodes/'+ep+'/playback',{method:'POST',credentials:'include',"
    + "headers:{'Content-Type':'application/json','Accept':'application/json'},body:'{}'})"
    + ".then(function(r){return r.json();})"
    + ".then(function(j){var d=j&&j.data;var u=d&&d.streams&&d.streams.main;"
    + "if(!u){if(window.SnifferBridge&&window.SnifferBridge.log){window.SnifferBridge.log('Huangguo API khong co streams.main');}return;}"
    + "var h=baseH();var c=d.cdn;"
    + "if(c&&c.m3u8Enabled&&c.authKey==='x-cdn-auth'&&c.authValue){h['x-cdn-auth']=String(c.authValue);h['x-cdn-app']=String(c.app);}"
    + "bridge(u,h);})"
    + ".catch(function(e){if(window.SnifferBridge&&window.SnifferBridge.log){window.SnifferBridge.log('Huangguo API loi: '+e);}});}catch(e){}}"
    + "var xo=XMLHttpRequest.prototype.open,xs=XMLHttpRequest.prototype.setRequestHeader,xd=XMLHttpRequest.prototype.send;"
    + "XMLHttpRequest.prototype.open=function(m,u){this.__hgu=String(u);this.__hgh={};return xo.apply(this,arguments);};"
    + "XMLHttpRequest.prototype.setRequestHeader=function(k,v){if(this.__hgh){this.__hgh[k]=v;}return xs.apply(this,arguments);};"
    + "XMLHttpRequest.prototype.send=function(){var u=this.__hgu||'';"
    + "if(u.toLowerCase().indexOf('.m3u8')>-1){var h=baseH();for(var k in this.__hgh){h[k]=this.__hgh[k];}"
    + "setTimeout(function(){bridge(absu(u),h);},1500);}return xd.apply(this,arguments);};"
    + "setTimeout(fromApi,200);setTimeout(function(){if(!sent){fromApi();}},2500);"
    + "})();";
    return code;
}

// Phát: mở trang tập trong WebView ngầm (như phimngan_net) để Custom-Js lấy link m3u8.
function parseDetailResponse(html, apiUrl, datasend) {
    try {
        var id = workIdOf(apiUrl);
        var mode = String(datasend || "") + "|" + getPipeData(String(apiUrl || ""));
        var em = /ep=(\d+)/.exec(mode);
        var ep = em ? em[1] : "1";
        if (!id) return emptyPlay();
        var pageUrl = BASEURL + "/video/" + id + "/" + (ep === "1" ? "" : "ep-" + ep + "/");
        return JSON.stringify({
            "url": pageUrl,
            "isEmbed": true,
            "headers": {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Referer": BASEURL + "/",
                "Block-Ads": "true",
                "Custom-Js": buildSnifferJs(id, ep)
            }
        });
    } catch (e) {
        log("huangguo parseDetailResponse loi: " + e);
        return emptyPlay();
    }
}

function parseEmbedResponse() { return "{}"; }
function parseCategoriesResponse() { return "[]"; }
function parseCountriesResponse() { return "[]"; }
function parseYearsResponse() { return "[]"; }
