"""RSS + polite HTML crawler for the 13 target cycling intelligence sources."""

from __future__ import annotations

import concurrent.futures
import email.utils
import html
import json
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

SOURCES: list[dict[str, str]] = [
    {
        "id": "bikerumor",
        "name": "Bikerumor",
        "url": "https://bikerumor.com/",
        "feed_url": "https://bikerumor.com/feed/",
        "lang": "en",
        "focus": "新品科技・整車・零組件",
    },
    {
        "id": "pinkbike",
        "name": "Pinkbike",
        "url": "https://www.pinkbike.com/",
        "feed_url": "https://www.pinkbike.com/pinkbike_xml_feed.php",
        "lang": "en",
        "focus": "MTB・Enduro・DH 評測與賽事",
    },
    {
        "id": "cyclingnews",
        "name": "Cyclingnews",
        "url": "https://www.cyclingnews.com/",
        "feed_url": "https://www.cyclingnews.com/feeds.xml",
        "lang": "en",
        "focus": "公路賽・環法・職業車隊與器材",
    },
    {
        "id": "emtb_news",
        "name": "eMTB-News.de",
        "url": "https://www.emtb-news.de/news/",
        "feed_url": "https://www.emtb-news.de/news/feed/",
        "lang": "de",
        "focus": "德語區 e-MTB・電輔系統・展會",
    },
    {
        "id": "ebike_mtb",
        "name": "E-MOUNTAINBIKE",
        "url": "https://ebike-mtb.com/en/",
        "feed_url": "https://ebike-mtb.com/en/feed/",
        "lang": "en",
        "focus": "深度 e-MTB / SUV 電輔整車評測與幾何",
    },
    {
        "id": "road_cc",
        "name": "road.cc",
        "url": "https://road.cc/",
        "feed_url": "https://road.cc/rss",
        "lang": "en",
        "focus": "公路車・Gravel・通勤器材與評測",
    },
    {
        "id": "biketo",
        "name": "美騎網 Biketo",
        "url": "https://www.biketo.com/",
        "feed_url": "https://www.biketo.com/",
        "lang": "zh-CN",
        "focus": "華語自行車產業・品牌・賽事與新品",
    },
    {
        "id": "tour_magazin",
        "name": "TOUR Magazin",
        "url": "https://www.tour-magazin.de/en/",
        "feed_url": "https://www.tour-magazin.de/en/",
        "lang": "en",
        "focus": "德國權威公路車・風洞空力實測・器材評鑑",
    },
    {
        "id": "flow_mtb",
        "name": "Flow Mountain Bike",
        "url": "https://flowmountainbike.com/",
        "feed_url": "https://flowmountainbike.com/feed/",
        "lang": "en",
        "focus": "澳洲權威 MTB・e-MTB 深度實測與越野評鑑",
    },
    {
        "id": "bicycle_cluster",
        "name": "Bicycle Cluster",
        "url": "https://www.bicyclecluster.com/analytics",
        "feed_url": "https://www.bicyclecluster.com/sitemap-news.xml",
        "lang": "en",
        "focus": "B2B 自行車供應鏈・展會趨勢・OEM/ODM 與產業公開新聞",
    },
    {
        "id": "mtb_guides",
        "name": "MTB Guides",
        "url": "https://mtb-guides.com/",
        "feed_url": "https://mtb-guides.com/feed/",
        "lang": "en",
        "focus": "全球 MTB 林道指南・雪場 Bike Park 轉型與越野攻略",
    },
    {
        "id": "ride_mtb",
        "name": "Ride MTB",
        "url": "https://www.ride-mtb.com/",
        "feed_url": "https://www.ride-mtb.com/en/news",
        "lang": "en",
        "focus": "瑞士阿爾卑斯權威 MTB 媒體・下坡賽事・林道與產業評論",
    },
    {
        "id": "bicycle_retailer",
        "name": "Bicycle Retailer",
        "url": "https://www.bicycleretailer.com/",
        "feed_url": "https://www.bicycleretailer.com/rss.xml",
        "lang": "en",
        "focus": "北美自行車產業商業動態・零售通路・關稅、併購與財報",
    },
]

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,de;q=0.7",
}

NS = {
    "content": "http://purl.org/rss/1.0/modules/content/",
    "dc": "http://purl.org/dc/elements/1.1/",
    "media": "http://search.yahoo.com/mrss/",
}

BAD_IMG_PATTERNS = (
    "logo",
    "icon",
    "avatar",
    "gravatar",
    "flag",
    "wpml",
    "sitepress",
    "pixel",
    "1x1",
    "sprite",
    "badge",
    "spinner",
    "emoji",
    "smilies",
    ".svg",
    "data:image",
    "doubleclick",
    "facebook.com",
    "twitter.com",
    "blank.gif",
)


def parse_pubdate(raw: str | None) -> str:
    if not raw:
        return datetime.now(timezone.utc).isoformat()
    raw = raw.strip()
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return datetime.now(timezone.utc).isoformat()


def clean_text(raw_html: str) -> str:
    if not raw_html:
        return ""
    soup = BeautifulSoup(raw_html, "lxml")
    for tag in soup(["script", "style", "noscript", "iframe"]):
        tag.decompose()
    text = soup.get_text(" ", strip=True)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def extract_images_from_html(raw_html: str, base_url: str = "") -> list[dict[str, str]]:
    if not raw_html:
        return []
    soup = BeautifulSoup(raw_html, "lxml")
    seen: set[str] = set()
    images: list[dict[str, str]] = []
    for img in soup.find_all("img"):
        src = (
            img.get("data-src")
            or img.get("data-lazy-src")
            or img.get("data-original")
            or img.get("src")
            or ""
        ).strip()
        if not src:
            # fallback to largest srcset candidate
            srcset = img.get("srcset") or img.get("data-srcset") or ""
            if srcset:
                parts = [p.strip().split(" ")[0] for p in srcset.split(",") if p.strip()]
                if parts:
                    src = parts[-1]
        if not src:
            continue
        if base_url and src.startswith("/"):
            src = urljoin(base_url, src)
        if not src.startswith("http"):
            continue
        low = src.lower()
        if any(bad in low for bad in BAD_IMG_PATTERNS):
            continue
        # Skip tiny thumbnails like 150x150
        if re.search(r"[-_](?:150x150|100x100|80x80|64x64|32x32)\.", low):
            continue
        if src in seen:
            continue
        seen.add(src)
        alt = (img.get("alt") or img.get("title") or "").strip()
        images.append({"url": src, "alt": html.unescape(alt)})
    return images


def fetch_article_html(url: str, timeout: int = 12) -> str | None:
    """Politely fetch full HTML page when allowed; returns None on 403/timeout."""
    try:
        resp = requests.get(url, headers=HEADERS, timeout=timeout, allow_redirects=True)
        if resp.status_code == 200 and len(resp.text) > 1500:
            return resp.text
    except Exception:
        return None
    return None


def _fetch_biketo_html(source: dict[str, str], max_items: int = 20) -> list[dict[str, Any]]:
    """Parse latest news/product/racing/industry articles from biketo.com (gb18030)."""
    resp = requests.get(source["feed_url"], headers=HEADERS, timeout=18)
    resp.raise_for_status()
    page_text = resp.content.decode("gb18030", errors="ignore")
    soup = BeautifulSoup(page_text, "lxml")

    skip_phrases = ("香蕉币", "广告", "合作", "联系我们", "关于美骑", "招聘", "隐私", "登录", "注册")
    candidates: dict[str, dict[str, Any]] = {}
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        title = re.sub(r"\s+", " ", a.get_text(" ", strip=True))
        if len(title) < 8 or any(sp in title for sp in skip_phrases):
            continue
        m_id = re.search(r"/(news|product|racing|industry|edge)/(\d{4,7})\.html", href)
        if not m_id:
            continue
        section, num_id = m_id.group(1), int(m_id.group(2))
        if num_id < 50000:
            continue  # Skip pinned ancient announcement links
        full_url = urljoin("https://www.biketo.com/", href).replace("http://", "https://")
        if full_url in candidates:
            continue
        img_tag = a.find("img") or (a.parent.find("img") if a.parent else None)
        img_url = ""
        if img_tag:
            raw_src = (img_tag.get("data-original") or img_tag.get("data-src") or img_tag.get("src") or "").strip()
            if raw_src and not any(b in raw_src.lower() for b in BAD_IMG_PATTERNS):
                img_url = urljoin("https://www.biketo.com/", raw_src).replace("http://", "https://")
        sec_map = {"news": "資訊", "product": "產品", "racing": "賽事", "industry": "產業", "edge": "評測"}
        candidates[full_url] = {
            "num_id": num_id,
            "title": html.unescape(title),
            "url": full_url,
            "category": sec_map.get(section, "綜合"),
            "hero_image": img_url,
        }

    ordered = sorted(candidates.values(), key=lambda x: -x["num_id"])[:max_items]
    now_iso = datetime.now(timezone.utc).isoformat()
    items: list[dict[str, Any]] = []
    for idx, row in enumerate(ordered):
        items.append(
            {
                "id": f"biketo_{idx:02d}",
                "source_id": source["id"],
                "source_name": source["name"],
                "source_lang": source["lang"],
                "title": row["title"],
                "url": row["url"],
                "published_at": now_iso,
                "author": "美騎網 Biketo",
                "categories": [row["category"]],
                "summary_raw": "",
                "full_text": row["title"],
                "content_html": "",
                "images": [{"url": row["hero_image"], "alt": row["title"]}] if row["hero_image"] else [],
                "hero_image": row["hero_image"],
            }
        )
    return items


def _parse_rss_xml(xml_bytes: bytes, source: dict[str, str], max_items: int = 25) -> list[dict[str, Any]]:
    root = ET.fromstring(xml_bytes)
    raw_items = root.findall(".//item")[:max_items]
    parsed: list[dict[str, Any]] = []
    for idx, it in enumerate(raw_items):
        title = html.unescape((it.findtext("title") or "").strip())
        link = (it.findtext("link") or "").strip()
        if not title or not link:
            continue
        pub_iso = parse_pubdate(it.findtext("pubDate"))
        author = (
            it.findtext("dc:creator", namespaces=NS)
            or it.findtext("author")
            or source["name"]
        ).strip()
        categories = [
            html.unescape(c.text.strip())
            for c in it.findall("category")
            if c.text and c.text.strip()
        ]
        desc_html = it.findtext("description") or ""
        content_html = it.findtext("content:encoded", namespaces=NS) or ""
        combined_html = content_html if len(content_html) > len(desc_html) else desc_html

        images = extract_images_from_html(combined_html, base_url=source["url"])
        for media in it.findall("media:content", namespaces=NS):
            m_url = (media.get("url") or "").strip()
            if m_url and m_url.startswith("http") and not any(b in m_url.lower() for b in BAD_IMG_PATTERNS):
                if not any(i["url"] == m_url for i in images):
                    images.insert(0, {"url": m_url, "alt": title})
        encl = it.find("enclosure")
        if encl is not None:
            e_url = (encl.get("url") or "").strip()
            if e_url and e_url.startswith("http") and not any(b in e_url.lower() for b in BAD_IMG_PATTERNS):
                if not any(i["url"] == e_url for i in images):
                    images.insert(0, {"url": e_url, "alt": title})

        desc_text = clean_text(desc_html)
        full_text = clean_text(combined_html)

        parsed.append(
            {
                "id": f"{source['id']}_{idx:02d}",
                "source_id": source["id"],
                "source_name": source["name"],
                "source_lang": source["lang"],
                "title": title,
                "url": link.split("?trk=rss")[0],
                "published_at": pub_iso,
                "author": html.unescape(author),
                "categories": categories,
                "summary_raw": desc_text[:500],
                "full_text": full_text[:18000],
                "content_html": combined_html,
                "images": images[:20],
                "hero_image": images[0]["url"] if images else "",
            }
        )
    return parsed


def _fetch_tour_magazin(source: dict[str, str], max_items: int = 20) -> list[dict[str, Any]]:
    """Parse latest English road/aero/pro-cycling articles from TOUR Magazin (__NEXT_DATA__ with Atom fallback)."""
    resp = requests.get(source["feed_url"], headers=HEADERS, timeout=18)
    resp.raise_for_status()
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', resp.text, re.S)

    candidates: dict[str, dict[str, Any]] = {}
    if m:
        try:
            payload = json.loads(m.group(1))
            content = payload.get("props", {}).get("pageProps", {}).get("content")
            stack: list[Any] = [content]
            while stack:
                node = stack.pop()
                if isinstance(node, dict):
                    title = str(node.get("title") or "").strip()
                    slug = str(node.get("slug") or "").strip().strip("/")
                    raw_date = str(node.get("date") or node.get("teaserDate") or "").strip()
                    if title and slug and raw_date and not node.get("hidden") and not node.get("redirectUrl"):
                        # Skip non-article portal/landing slugs
                        if "/" in slug and not slug.startswith(("http://", "https://")):
                            full_url = f"https://www.tour-magazin.de/en/{slug}/"
                            if full_url not in candidates:
                                imgs: list[dict[str, str]] = []
                                raw_img = node.get("image")
                                img_list = raw_img if isinstance(raw_img, list) else ([raw_img] if isinstance(raw_img, dict) else [])
                                for im in img_list:
                                    if not isinstance(im, dict):
                                        continue
                                    u = str(im.get("secure_url") or im.get("url") or "").strip()
                                    if u.startswith("http") and not any(b in u.lower() for b in BAD_IMG_PATTERNS):
                                        imgs.append({"url": u, "alt": title})
                                cats: list[str] = []
                                for tg in node.get("tags") or []:
                                    if isinstance(tg, dict):
                                        fields = tg.get("fields") or {}
                                        t_title = str(fields.get("title") or "").strip()
                                        if not t_title:
                                            continue
                                        if t_title.lower() in ("home_flag", "affiliate", "apotheken-umschau", "anzeige"):
                                            continue
                                        if fields.get("isCategory") or not fields.get("hidden"):
                                            cats.append(t_title.split(":")[-1].strip())
                                excerpt = clean_text(str(node.get("excerpt") or ""))
                                candidates[full_url] = {
                                    "title": html.unescape(title),
                                    "url": full_url,
                                    "published_at": parse_pubdate(raw_date),
                                    "categories": list(dict.fromkeys(cats))[:5],
                                    "summary_raw": excerpt[:500],
                                    "images": imgs[:10],
                                    "hero_image": imgs[0]["url"] if imgs else "",
                                }
                    for v in node.values():
                        if isinstance(v, (dict, list)):
                            stack.append(v)
                elif isinstance(node, list):
                    stack.extend(node)
        except Exception:
            candidates = {}

    if candidates:
        ordered = sorted(candidates.values(), key=lambda x: x["published_at"], reverse=True)[:max_items]
        items: list[dict[str, Any]] = []
        for idx, row in enumerate(ordered):
            items.append(
                {
                    "id": f"{source['id']}_{idx:02d}",
                    "source_id": source["id"],
                    "source_name": source["name"],
                    "source_lang": source["lang"],
                    "title": row["title"],
                    "url": row["url"],
                    "published_at": row["published_at"],
                    "author": source["name"],
                    "categories": row["categories"],
                    "summary_raw": row["summary_raw"],
                    "full_text": f"{row['title']} {row['summary_raw']}".strip(),
                    "content_html": "",
                    "images": row["images"],
                    "hero_image": row["hero_image"],
                }
            )
        return items

    # Fallback: official Atom feed (German edition)
    atom_resp = requests.get("https://www.tour-magazin.de/api/rss/", headers=HEADERS, timeout=18)
    atom_resp.raise_for_status()
    root = ET.fromstring(atom_resp.content)
    atom_ns = "{http://www.w3.org/2005/Atom}"
    fallback_items: list[dict[str, Any]] = []
    for idx, entry in enumerate(root.findall(f"{atom_ns}entry")[:max_items]):
        title = html.unescape((entry.findtext(f"{atom_ns}title") or "").strip())
        link_el = entry.find(f"{atom_ns}link")
        link = (link_el.get("href") or "").strip() if link_el is not None else ""
        if not title or not link:
            continue
        pub_iso = parse_pubdate(entry.findtext(f"{atom_ns}updated") or entry.findtext(f"{atom_ns}published"))
        summary = clean_text(entry.findtext(f"{atom_ns}summary") or "")
        author_el = entry.find(f"{atom_ns}author")
        author = (author_el.findtext(f"{atom_ns}name") or source["name"]).strip() if author_el is not None else source["name"]
        fallback_items.append(
            {
                "id": f"{source['id']}_{idx:02d}",
                "source_id": source["id"],
                "source_name": source["name"],
                "source_lang": "de",
                "title": title,
                "url": link,
                "published_at": pub_iso,
                "author": html.unescape(author),
                "categories": ["Road Bikes"],
                "summary_raw": summary[:500],
                "full_text": f"{title} {summary}".strip(),
                "content_html": "",
                "images": [],
                "hero_image": "",
            }
        )
    return fallback_items


def _fetch_flow_mtb(source: dict[str, str], max_items: int = 20) -> list[dict[str, Any]]:
    """Merge Flow Mountain Bike main feed and dedicated bike/e-MTB tests feed."""
    feed_urls = [
        source["feed_url"],
        "https://flowmountainbike.com/tests/feed/",
    ]
    merged: dict[str, dict[str, Any]] = {}
    last_error: Exception | None = None
    for f_url in feed_urls:
        try:
            resp = requests.get(f_url, headers=HEADERS, timeout=18)
            resp.raise_for_status()
            for it in _parse_rss_xml(resp.content, source, max_items=max_items):
                u = it["url"].rstrip("/")
                if u not in merged:
                    merged[u] = it
        except Exception as exc:
            last_error = exc
    if not merged and last_error is not None:
        raise last_error
    ordered = sorted(merged.values(), key=lambda x: x["published_at"], reverse=True)[:max_items]
    for idx, it in enumerate(ordered):
        it["id"] = f"{source['id']}_{idx:02d}"
    return ordered


def _fetch_bicycle_cluster(source: dict[str, str], max_items: int = 12) -> list[dict[str, Any]]:
    """Fetch public industry news articles from Bicycle Cluster via sitemap-news.xml.

    Note: https://www.bicyclecluster.com/analytics requires account login and is not scraped;
    only publicly accessible /news articles listed in sitemap-news.xml are collected.
    """
    resp = requests.get(source["feed_url"], headers=HEADERS, timeout=18)
    resp.raise_for_status()
    root = ET.fromstring(resp.content)
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    entries: list[tuple[str, str]] = []
    for u_el in root.findall(f".//{ns}url") or root.findall(".//url"):
        loc = (u_el.findtext(f"{ns}loc") or u_el.findtext("loc") or "").strip()
        lastmod = (u_el.findtext(f"{ns}lastmod") or u_el.findtext("lastmod") or "").strip()
        if loc and "/news/" in loc:
            entries.append((lastmod, loc))
    entries.sort(key=lambda x: x[0], reverse=True)
    target_entries = entries[: min(max_items, 12)]

    def _fetch_one(pair: tuple[str, str]) -> dict[str, Any] | None:
        lastmod, link = pair
        try:
            r = requests.get(link, headers=HEADERS, timeout=15)
            r.raise_for_status()
            soup = BeautifulSoup(r.text, "html.parser")
        except Exception:
            return None
        og_title = soup.find("meta", attrs={"property": "og:title"})
        title = (og_title.get("content") if og_title else "") or (soup.title.string if soup.title else "")
        title = re.sub(r"\s*[-|]\s*Bicycle Cluster\s*$", "", html.unescape(str(title or "")), flags=re.I).strip()
        title = re.sub(r"\s+Bicycle Cluster\s*$", "", title, flags=re.I).strip()
        if not title or "login" in title.lower():
            return None
        og_desc = soup.find("meta", attrs={"property": "og:description"}) or soup.find("meta", attrs={"name": "description"})
        summary = html.unescape(str(og_desc.get("content") or "")) if og_desc else ""
        if not summary:
            paras = [re.sub(r"\s+", " ", p.get_text(" ", strip=True)) for p in soup.find_all("p")]
            paras = [p for p in paras if len(p) > 45 and "cookie" not in p.lower() and "login" not in p.lower()]
            summary = " ".join(paras[:2])[:500]
        og_img = soup.find("meta", attrs={"property": "og:image"})
        hero = str(og_img.get("content") or "").strip() if og_img else ""
        if hero and any(b in hero.lower() for b in BAD_IMG_PATTERNS):
            hero = ""
        pub_iso = lastmod if lastmod else datetime.now(timezone.utc).isoformat()
        if len(pub_iso) == 10:
            pub_iso = f"{pub_iso}T00:00:00+00:00"
        return {
            "id": "",
            "source_id": source["id"],
            "source_name": source["name"],
            "source_url": source["url"],
            "source_lang": source["lang"],
            "title": title,
            "url": link,
            "published_at": pub_iso,
            "author": "Bicycle Cluster",
            "categories": ["Industry & Supply Chain"],
            "summary_raw": summary[:500],
            "full_text": f"{title} {summary}".strip(),
            "content_html": "",
            "images": [hero] if hero else [],
            "hero_image": hero,
        }

    items: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for it in pool.map(_fetch_one, target_entries):
            if it:
                items.append(it)
    items.sort(key=lambda x: x["published_at"], reverse=True)
    for idx, it in enumerate(items):
        it["id"] = f"{source['id']}_{idx:02d}"
    return items


def _fetch_ride_mtb(source: dict[str, str], max_items: int = 15) -> list[dict[str, Any]]:
    """Fetch English MTB news cards from https://www.ride-mtb.com/en/news."""
    resp = requests.get(source["feed_url"], headers=HEADERS, timeout=18)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    seen: set[str] = set()
    items: list[dict[str, Any]] = []
    now_iso = datetime.now(timezone.utc).isoformat()
    for a in soup.find_all("a", href=True):
        href = str(a["href"]).strip()
        if "/en/news/" not in href or len(href) <= 12:
            continue
        full_url = urljoin("https://www.ride-mtb.com", href).split("?")[0].rstrip("/")
        if full_url in seen:
            continue
        heading = a.find(["h1", "h2", "h3", "h4"])
        raw_title = heading.get_text(" ", strip=True) if heading else a.get_text(" ", strip=True)
        title = html.unescape(re.sub(r"\s+", " ", raw_title)).strip()
        if len(title) < 12 or "subscription voucher" in title.lower():
            continue
        seen.add(full_url)
        p_el = a.find("p")
        summary = html.unescape(re.sub(r"\s+", " ", p_el.get_text(" ", strip=True)))[:400] if p_el else ""
        img_el = a.find("img")
        hero = ""
        if img_el:
            cand = str(img_el.get("src") or img_el.get("data-src") or "").strip()
            if cand and not any(b in cand.lower() for b in BAD_IMG_PATTERNS):
                hero = urljoin("https://www.ride-mtb.com", cand)
        items.append(
            {
                "id": f"{source['id']}_{len(items):02d}",
                "source_id": source["id"],
                "source_name": source["name"],
                "source_url": source["url"],
                "source_lang": source["lang"],
                "title": title[:180],
                "url": full_url,
                "published_at": now_iso,
                "author": "Ride MTB",
                "categories": ["Mountain Bike"],
                "summary_raw": summary,
                "full_text": f"{title} {summary}".strip(),
                "content_html": "",
                "images": [hero] if hero else [],
                "hero_image": hero,
            }
        )
        if len(items) >= max_items:
            break
    return items


def fetch_source_feed(source: dict[str, str], max_items: int = 25) -> dict[str, Any]:
    """Fetch and normalize items from a single RSS feed (or custom HTML/JSON parser)."""
    started = time.time()
    result: dict[str, Any] = {
        "source": source,
        "status": "ok",
        "error": None,
        "items": [],
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        if source["id"] == "biketo":
            result["items"] = _fetch_biketo_html(source, max_items=max_items)
        elif source["id"] == "tour_magazin":
            result["items"] = _fetch_tour_magazin(source, max_items=max_items)
        elif source["id"] == "flow_mtb":
            result["items"] = _fetch_flow_mtb(source, max_items=max_items)
        elif source["id"] == "bicycle_cluster":
            result["items"] = _fetch_bicycle_cluster(source, max_items=max_items)
        elif source["id"] == "ride_mtb":
            result["items"] = _fetch_ride_mtb(source, max_items=max_items)
        else:
            resp = requests.get(source["feed_url"], headers=HEADERS, timeout=18)
            resp.raise_for_status()
            result["items"] = _parse_rss_xml(resp.content, source, max_items=max_items)
    except Exception as exc:
        result["status"] = "error"
        result["error"] = str(exc)

    result["elapsed_sec"] = round(time.time() - started, 2)
    return result


def crawl_all_sources(max_per_source: int = 20) -> list[dict[str, Any]]:
    results = []
    for src in SOURCES:
        res = fetch_source_feed(src, max_items=max_per_source)
        results.append(res)
    return results
