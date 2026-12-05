// =============================================================================
// VAAPP / VAXPLAYER SOURCE: HUANGGUOAI.COM
// Adapted to the provider interface used by phimngan_net.
// Build: 1.0.0
//
// IMPORTANT:
// - The supplied huangguo.js is a Surge/Loon response-rewrite script, not a
//   Vax provider. It contains ad-field names but no list/detail/API contract.
// - This provider therefore parses public HTML and opens the original detail
//   page in Vax's embedded WebView, then hands a detected HLS/MP4 URL to the
//   native SnifferBridge when that bridge exists.
// - Site selectors/routes can change. Unknown page structures fail safely.
// =============================================================================

var BASEURL = "https://huangguoai.com";
var SOURCE_ID = "huangguoai";
var SOURCE_NAME = "黄果短剧";

function getManifest() {
    return JSON.stringify({
        id: SOURCE_ID,
        name: SOURCE_NAME,
        version: "1.0.0",
        baseUrl: BASEURL,
        iconUrl: BASEURL + "/favicon.ico",
        isEnabled: true,
        type: "shortfilm",
        playerType: "embedtoexoplay",
        author: "Vax compatible rewrite"
    });
}

function getHomeSections() {
    return JSON.stringify([
        { slug: "/", title: "首页推荐", type: "Grid" },
        { slug: "/latest", title: "最新更新", type: "Grid" },
        { slug: "/category", title: "分类浏览", type: "Grid" }
    ]);
}

function getPrimaryCategories() {
    return JSON.stringify([
        { name: "全部短剧", slug: "/" },
        { name: "最新更新", slug: "/latest" },
        { name: "分类", slug: "/category" }
    ]);
}

function getFilterConfig() {
    return JSON.stringify({ sort: [], category: [] });
}

function safeString(v) {
    return v === null || v === undefined ? "" : String(v);
}

function decodeHtml(s) {
    return safeString(s)
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#(\d+);/g, function (_, n) {
            return String.fromCharCode(parseInt(n, 10));
        });
}

function absoluteUrl(url, base) {
    url = decodeHtml(safeString(url).trim());
    if (!url) return "";
    if (/^(https?:)?\/\//i.test(url)) {
        return url.indexOf("//") === 0 ? "https:" + url : url;
    }
    if (/^(data:|blob:|javascript:)/i.test(url)) return "";
    if (url.charAt(0) !== "/") url = "/" + url;
    return (base || BASEURL) + url;
}

function cleanUrl(raw) {
    return safeString(raw).split("|")[0].trim();
}

function pageFrom(filtersJson) {
    try {
        var f = JSON.parse(filtersJson || "{}");
        var n = parseInt(f.page, 10);
        return n > 0 ? n : 1;
    } catch (e) {
        return 1;
    }
}

function appendPage(url, page) {
    if (page <= 1) return url;
    return url + (url.indexOf("?") >= 0 ? "&" : "?") + "page=" + page;
}

function getUrlList(slug, filtersJson) {
    var path = cleanUrl(slug || "/");
    var url = /^https?:\/\//i.test(path) ? path : absoluteUrl(path);
    return appendPage(url || BASEURL, pageFrom(filtersJson));
}

function getUrlSearch(keyword, filtersJson) {
    var page = pageFrom(filtersJson);
    // Common query convention; the search form is still opened as a normal
    // site page if the server changes its parameter name.
    var url = BASEURL + "/search?q=" + encodeURIComponent(safeString(keyword));
    return appendPage(url, page);
}

function getUrlDetail(slug) {
    var path = cleanUrl(slug || "/");
    return /^https?:\/\//i.test(path) ? path : absoluteUrl(path);
}

function getUrlCategories() { return BASEURL + "/category"; }
function getUrlCountries() { return ""; }
function getUrlYears() { return ""; }

// -----------------------------------------------------------------------------
// HTML extraction helpers. Use Vax's _$ parser when available; regex fallback
// is deliberately conservative and deduplicates links.
// -----------------------------------------------------------------------------

function attrFromTag(tag, name) {
    var re = new RegExp("\\b" + name + "\\s*=\\s*([\"'])([\\s\\S]*?)\\1", "i");
    var m = safeString(tag).match(re);
    return m ? decodeHtml(m[2]) : "";
}

function stripTags(s) {
    return decodeHtml(safeString(s)
        .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&#160;|&nbsp;/g, " ")
        .replace(/\s+/g, " ")).trim();
}

function titleFromChunk(chunk) {
    var m = safeString(chunk).match(/<(h[1-6]|strong|p|span)[^>]*>([\s\S]*?)<\/\1>/i);
    if (m) {
        var t = stripTags(m[2]);
        if (t && t.length > 1) return t;
    }
    var alt = safeString(chunk).match(/<img\b[^>]*\balt\s*=\s*["']([^"']+)["']/i);
    if (alt && alt[1]) return decodeHtml(alt[1]).trim();
    var aria = safeString(chunk).match(/\baria-label\s*=\s*["']([^"']+)["']/i);
    return aria ? decodeHtml(aria[1]).trim() : "";
}

function posterFromChunk(chunk) {
    var img = safeString(chunk).match(/<img\b[^>]*>/i);
    if (!img) return "";
    var tag = img[0];
    var src = attrFromTag(tag, "data-src") ||
              attrFromTag(tag, "data-original") ||
              attrFromTag(tag, "data-lazy-src") ||
              attrFromTag(tag, "src");
    if (!src) {
        var srcset = attrFromTag(tag, "data-srcset") || attrFromTag(tag, "srcset");
        if (srcset) {
            var candidates = srcset.split(",");
            src = candidates[candidates.length - 1].trim().split(/\s+/)[0];
        }
    }
    return absoluteUrl(src);
}

function looksLikeDetailPath(href) {
    return /\/(detail|drama|series|movie|video|play|watch|short|作品|剧集)(\/|[-_0-9a-z]|$)/i.test(href) ||
           /\/(index|info)\.html?(\?|$)/i.test(href);
}

function addItem(items, seen, href, title, poster, desc, episode) {
    href = absoluteUrl(href);
    title = safeString(title).trim();
    if (!href || !title || !/^https?:\/\//i.test(href)) return;
    if (seen[href] || href === BASEURL + "/") return;
    if (/^(首页|首页推荐|更多|播放|详情|查看全部|搜索)$/i.test(title)) return;
    seen[href] = true;
    items.push({
        id: href,
        title: title,
        posterUrl: poster || "",
        backdropUrl: poster || "",
        description: desc || "",
        quality: "短剧",
        episode_current: episode || ""
    });
}

function parseListResponse(html, apiUrl) {
    var items = [];
    var seen = {};
    html = safeString(html);

    try {
        // DOM route: broad anchor scan avoids relying on a single CSS class.
        if (typeof _$ === "function") {
            var $doc = _$(html);
            $doc.find("a").each(function () {
                var href = this.attr("href") || "";
                if (!href || href.indexOf("javascript:") === 0 || href === "#") return;

                var title = "";
                try { title = this.attr("title") || this.find("h1,h2,h3,h4").first().text().trim(); } catch (e) {}
                if (!title) {
                    try { title = this.find("img").attr("alt") || ""; } catch (e2) {}
                }
                if (!title) {
                    try { title = this.text().trim(); } catch (e3) {}
                }
                var poster = "";
                try {
                    var im = this.find("img").first();
                    poster = im.attr("data-src") || im.attr("data-original") ||
                             im.attr("data-lazy-src") || im.attr("src") || "";
                } catch (e4) {}
                var ep = "";
                try { ep = this.find(".episode,.episodes,.update,.status").first().text().trim(); } catch (e5) {}
                if (looksLikeDetailPath(href) || (poster && title.length > 2 && href !== "/")) {
                    addItem(items, seen, href, title, absoluteUrl(poster), "", ep);
                }
            });
        }
    } catch (domError) {
        // Continue with the regex parser below.
    }

    // Regex fallback also covers sites where _$ is unavailable or returns
    // incomplete results for modern/lazy-loaded markup.
    if (!items.length) {
        var re = /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
        var m;
        while ((m = re.exec(html)) !== null) {
            var href = m[2];
            var chunk = m[0];
            var title = titleFromChunk(m[3]);
            if (!title) title = attrFromTag(m[0].slice(0, m[0].indexOf(">") + 1), "title");
            var poster = posterFromChunk(m[3]);
            if (looksLikeDetailPath(href) || (poster && title && title.length > 2)) {
                addItem(items, seen, href, title, poster, "", "");
            }
        }
    }

    // Structured data fallback (JSON-LD) for SSR pages.
    if (!items.length) {
        var scripts = html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
        for (var i = 0; i < scripts.length; i++) {
            var raw = scripts[i].replace(/^.*?>/s, "").replace(/<\/script>$/i, "");
            try {
                var data = JSON.parse(raw);
                var arr = Array.isArray(data) ? data : (data.itemListElement || []);
                for (var j = 0; j < arr.length; j++) {
                    var row = arr[j].item || arr[j];
                    if (row && row.url && (row.name || row.headline)) {
                        addItem(items, seen, row.url, row.name || row.headline,
                                absoluteUrl(row.image || row.thumbnailUrl), row.description || "", "");
                    }
                }
            } catch (jsonError) {}
        }
    }

    var page = 1;
    var pm = safeString(apiUrl).match(/[?&]page=(\d+)/i);
    if (pm) page = parseInt(pm[1], 10) || 1;
    var hasNext = /rel=["']next["']|aria-label=["'][^"']*(next|下一页)|下一页|下页/i.test(html);
    return JSON.stringify({
        items: items,
        pagination: { currentPage: page, totalPages: hasNext ? page + 1 : page }
    });
}

function parseSearchResponse(html, apiUrl) {
    return parseListResponse(html, apiUrl);
}

function metaContent(html, key) {
    var re = new RegExp("<meta\\b(?=[^>]*(?:property|name)=([\"\'])" + key.replace(/[.*+?^${}()|[\]\\]/g, "\\\\$&") + "\\1)[^>]*>", "i");
    var m = safeString(html).match(re);
    return m ? (attrFromTag(m[0], "content") || "") : "";
}

function pageTitle(html) {
    var title = metaContent(html, "og:title");
    if (!title) {
        var m = safeString(html).match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) ||
                safeString(html).match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
        if (m) title = stripTags(m[1]);
    }
    return title.replace(/\s*[-_|]\s*(黄果短剧|黄果AI).*$/i, "").trim();
}

function extractEpisodeLinks(html, pageUrl) {
    var result = [];
    var seen = {};
    var re = /<a\b[^>]*href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
    var m;
    while ((m = re.exec(safeString(html))) !== null) {
        var href = m[2];
        var label = titleFromChunk(m[3]) || stripTags(m[3]);
        if (!href || !label) continue;
        if (!/(episode|play|watch|video|\/ep\/|集|第.{1,5}集)/i.test(href + " " + label)) continue;
        var full = absoluteUrl(href);
        if (!full || seen[full] || full === pageUrl) continue;
        seen[full] = true;
        result.push({ id: full, name: label.slice(0, 80), slug: full });
    }
    return result;
}

function parseMovieDetail(html, apiUrl) {
    var realUrl = cleanUrl(apiUrl);
    if (!/^https?:\/\//i.test(realUrl)) realUrl = getUrlDetail(realUrl);
    try {
        html = safeString(html);
        var title = pageTitle(html) || "黄果短剧";
        var poster = metaContent(html, "og:image");
        var description = metaContent(html, "og:description");
        if (!description) {
            var dm = html.match(/<meta\b[^>]*(?:name|property)=["']description["'][^>]*>/i);
            if (dm) description = attrFromTag(dm[0], "content");
        }
        var episodes = extractEpisodeLinks(html, realUrl);

        // The supplied rewrite only documents ad fields; it does not provide
        // a confirmed episode API. If the page exposes no episode links, create
        // one page-level entry so Vax can still open the official player page.
        if (!episodes.length) {
            episodes.push({ id: realUrl, name: "打开播放页面", slug: realUrl });
        }

        return JSON.stringify({
            id: realUrl,
            title: title,
            posterUrl: absoluteUrl(poster),
            backdropUrl: absoluteUrl(poster),
            description: description,
            quality: "短剧",
            servers: [{ name: "黄果播放源", episodes: episodes }]
        });
    } catch (e) {
        return JSON.stringify({
            id: realUrl,
            title: "无法解析详情页",
            posterUrl: "",
            description: "",
            servers: [{ name: "网页播放", episodes: [{ id: realUrl, name: "打开原网页", slug: realUrl }] }]
        });
    }
}

function parseDetailResponse(html, apiUrl, datasend) {
    var targetUrl = cleanUrl(apiUrl);
    if (!/^https?:\/\//i.test(targetUrl)) targetUrl = getUrlDetail(targetUrl);

    // This script runs inside the embedded page. It does not invent a media
    // URL: it only forwards a real HLS/MP4 URL observed in network/DOM activity.
    var customJsCode = [
        "(function(){",
        " if(window.__huangguoVaxBridgeInstalled)return;",
        " window.__huangguoVaxBridgeInstalled=true;",
        " var sent={},pending=[];",
        " function send(u){",
        "  if(!u||typeof u!=='string')return;",
        "  var s=u.trim(), l=s.toLowerCase();",
        "  if(s.indexOf('blob:')===0||s.indexOf('data:')===0)return;",
        "  if(l.indexOf('.m3u8')<0&&l.indexOf('.mp4')<0)return;",
        "  if(sent[s])return;",
        "  if(!sent[s]&&pending.indexOf(s)<0)pending.push(s);",
        "  flush();",
        " }",
        " function flush(){",
        "  var b=window.SnifferBridge;",
        "  if(!b||typeof b.play!=='function')return;",
        "  while(pending.length){var s=pending.shift();if(sent[s])continue;sent[s]=true;",
        "  var h={Referer:location.href,'User-Agent':navigator.userAgent};",
        "  try{if(typeof b.log==='function')b.log('Huangguo media detected: '+s);}catch(e){}",
        "  try{b.play(s,JSON.stringify(h));}catch(e){sent[s]=false;pending.unshift(s);break;}",
        "  }",
        " }",
        " function scan(){",
        "  try{",
        "   flush();",
        "   var v=document.querySelectorAll('video');",
        "   for(var i=0;i<v.length;i++){",
        "    var x=v[i],u=x.currentSrc||x.src;",
        "    if(u)send(u);",
        "    var ss=x.querySelectorAll('source');",
        "    for(var j=0;j<ss.length;j++)send(ss[j].src||ss[j].getAttribute('src'));",
        "   }",
        "   var links=document.querySelectorAll('a[href],source[src]');",
        "   for(var k=0;k<links.length;k++){",
        "    var z=links[k].href||links[k].src||links[k].getAttribute('src');",
        "    if(z)send(z);",
        "   }",
        "  }catch(e){}",
        " }",
        " var f=window.fetch;",
        " if(typeof f==='function'){",
        "  window.fetch=function(){",
        "   var p=f.apply(this,arguments);",
        "   try{p.then(function(r){try{send(r.url);}catch(e){};}).catch(function(){});}catch(e){}",
        "   return p;",
        "  };",
        " }",
        " try{",
        "  var xo=XMLHttpRequest.prototype.open;",
        "  XMLHttpRequest.prototype.open=function(m,u){try{send(String(u));}catch(e){}return xo.apply(this,arguments);};",
        " }catch(e){}",
        " try{",
        "  var sd=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'src');",
        "  if(sd&&sd.set&&sd.get){",
        "   Object.defineProperty(HTMLMediaElement.prototype,'src',{",
        "    configurable:true,enumerable:sd.enumerable,",
        "    get:function(){return sd.get.call(this);},",
        "    set:function(v){send(String(v));return sd.set.call(this,v);}",
        "   });",
        "  }",
        " }catch(e){}",
        " try{document.addEventListener('loadedmetadata',scan,true);document.addEventListener('play',scan,true);}catch(e){}",
        " try{new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});}catch(e){}",
        " scan();",
        " setTimeout(scan,500);setTimeout(scan,1500);setTimeout(scan,3500);",
        "})();"
    ].join("");

    return JSON.stringify({
        url: targetUrl,
        isEmbed: true,
        headers: {
            "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
            "Referer": BASEURL + "/",
            "Custom-Js": customJsCode
        }
    });
}

function parseEmbedResponse() { return "{}"; }
function parseCategoriesResponse() { return "[]"; }
function parseCountriesResponse() { return "[]"; }
function parseYearsResponse() { return "[]"; }
