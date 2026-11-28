"""Build sales/tracker.html: every Confirmi lead, its messages and a follow-up plan.

Run:  python sales/build_tracker.py
Reads sales/confirmi-leads.csv (first lead list) and sales/leads-adlibrary-*.tsv (newer lists).
The page keeps what you tick (sent, replied...) in the browser, so rebuilding never loses it.
Lead files and the built page hold contact data: they stay out of git (.gitignore).
"""

import csv
import glob
import io
import json
import os
import re
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
TODAY = date.today()

# Product of the first 30 leads (outreach/confirmi-leads.md), as the DM names it.
OLD_PRODUCTS = {
    "100093384584531": "المضخة",
    "lekididz": "مسدس التدليك",
    "cherazadshopdz": "ابتسامة هوليوود",
    "100066715202296": "ماكينة الحلاقة Kemei",
    "rcarbondz": "tapis 7D",
    "61565532692853": "العرض",
    "100087523992462": "الوسادة الطبية",
    "100063763713535": "المرآة",
    "61568097806290": "حقيبة الكومبريسار",
    "100083412156915": "الساعات",
    "100094519826740": "Kemei KM-1313",
    "61554906386753": "جوارب تشقق الكعب",
    "61563095004562": "باك 3 صيكان",
    "100081864533127": "حقيبة سرير البيبي",
    "61568877382946": "ساعة GC",
    "61571260136288": "كيت المضخة TOYOTA",
    "61578168504447": "كيت المضخة TOYOTA",
    "61555297527707": "الخزنة Beetro",
    "coldshopdz": "الخزنة Beetro",
    "Nazotools": "الخزنة Beetro",
    "DECORASTAR": "خزانة الحمام",
    "61564198306823": "باك الهاتف والساعة",
    "61572656487796": "الأحذية",
    "61566201667478": "غطاء كراسي السيارة",
    "61586987005247": "الطابونة",
    "61580641986310": "الطابونة Pro Max",
    "61551637553350": "ماكينة الخياطة الصغيرة",
    "61551090830301": "باك 3 صيكان",
}
OLD_SINCE = {
    "100093384584531": "2025-12", "lekididz": "2025-05", "cherazadshopdz": "2025-02", "100066715202296": "2025-04",
    "rcarbondz": "2026-10", "61565532692853": "2025-03", "100087523992462": "2025-10", "100063763713535": "2024-10",
    "61568097806290": "2024-11", "100083412156915": "2024-10", "100094519826740": "2025-07", "61554906386753": "2025-07",
    "61563095004562": "2025-10", "100081864533127": "2025-05", "61568877382946": "2025-09",
}


def slug_of(url: str) -> str:
    return re.sub(r"^https?://(www\.)?facebook\.com/", "", url or "").strip("/")


def phones_of(text: str) -> list[str]:
    out = []
    for p in re.findall(r"0[5-7]\d{8}", re.sub(r"[\s.\-]", " ", text or "").replace(" ", "")):
        if p not in out:
            out.append(p)
    return out


def months_running(since: str) -> int:
    if not since:
        return 0
    y, m = map(int, since.split("-"))
    return (TODAY.year - y) * 12 + TODAY.month - m


def score(ads: int, since: str, note: str) -> str:
    if ads >= 3:
        return "A"
    if ads == 2 or months_running(since) >= 8 or "High-ticket" in note:
        return "B"
    return "C"


def hook(ads: int, since: str, lang: str) -> str:
    year = since[:4] if since else ""
    if ads >= 3:
        return f"، {ads} إعلانات خدامين 🔥" if lang == "ar" else f", {ads} pubs actives 🔥"
    if year and months_running(since) >= 8:
        return f"، راكم تخدمو عليه من {year} 👏" if lang == "ar" else f", vous êtes dessus depuis {year} 👏"
    return ""


def messages(name: str, product: str, ads: int, since: str, lang: str) -> list[str]:
    h = hook(ads, since, lang)
    if lang == "fr":
        end = "" if h else "."
        seen = f"J'ai vu votre pub pour {product}{h}{end}" if product else f"J'ai vu vos pubs{h}{end}"
        target = product or "votre boutique"
        return [
            f"Bonjour {name} 👋\n{seen}\n"
            "J'ai créé Confirmi pour les vendeurs en paiement à la livraison :\n"
            "✅ Confirmation des commandes en 1 clic (appel ou WhatsApp)\n"
            "🚫 Fausses commandes repérées avant l'envoi\n"
            "⚠️ Clients qui ont déjà refusé un colis signalés\n"
            "🚚 Envoi vers Yalidine ou ZR Express en 1 clic (suivi et étiquettes automatiques)\n"
            "📦 Colis en échec rattrapés avant le retour\n"
            "💰 Votre vrai bénéfice après pub, livraison et retours\n"
            "🎁 14 jours gratuits, je l'installe pour vous. Si vos retours ne baissent pas, vous ne payez rien.\n"
            "Je vous envoie une vidéo d'une minute ?",
            f"Bonjour {name}, je voulais juste m'assurer que mon message est bien arrivé 🙏\n"
            f"Je peux vous envoyer une vidéo d'une minute qui montre Confirmi avec {target} : "
            "les commandes confirmées et les fausses repérées avant l'envoi.",
            "Dernier message pour ne pas vous déranger 🙂\n"
            "Chaque colis retourné vous coûte la livraison et la pub payée pour la commande. "
            "Confirmi : 14 jours gratuits, et si vos retours ne baissent pas, vous ne payez rien.\n"
            "Le jour où vous voulez essayer, écrivez-moi « je veux essayer ».",
        ]
    end = "" if h else "."
    seen = f"شفت إعلان {product} تاعكم{h}{end}" if product else f"شفت الإعلانات تاعكم{h}{end}"
    target = product or "متجرك"
    return [
        f"السلام عليكم {name} 👋\n{seen}\n"
        "درت Confirmi للبائعين بالدفع عند الاستلام:\n"
        "✅ تأكيد الطلبيات بكليك (اتصال ولا واتساب)\n"
        "🚫 يكشف الطلبيات الفايك قبل ما تبعث\n"
        "⚠️ يعرّفلك الزبائن لي رجّعو طرود قبل\n"
        "🚚 يبعث لـ Yalidine ولا ZR Express بكليك (رقم التتبع والـétiquette وحدهم)\n"
        "📦 يلحّق الطرود لي فشل توصيلها قبل ما ترجع\n"
        "💰 يوريلك الربح الحقيقي بعد الإشهار والتوصيل والريتور\n"
        "🎁 14 يوم بلاش ونركبهولك أنا. وإذا ما نقصش الريتور ما تخلص والو.\n"
        "نبعثلك فيديو دقيقة تشوف كيفاش يخدم؟",
        f"السلام عليكم {name}، غير نتأكد وصلتك رسالتي 🙏\n"
        f"إذا تحب نبعثلك فيديو دقيقة تشوف فيه كيفاش Confirmi يأكد طلبيات {target} ويكشف الفايك قبل ما تبعث.",
        "آخر رسالة مني باش ما نقلقكش 🙂\n"
        "كل طرد يرجع يخسرك التوصيل والإشهار اللي خلصتو على الطلبية. "
        "Confirmi تجربو 14 يوم بلاش، وإذا ما نقصش الريتور ما تخلص والو.\n"
        "نهار ما تحب، ابعثلي «نحب نجرب».",
    ]


def load_leads() -> list[dict]:
    leads: dict[str, dict] = {}

    old = os.path.join(HERE, "confirmi-leads.csv")
    if os.path.exists(old):
        with io.open(old, encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                page = r.get("facebook_page", "").strip()
                key = slug_of(page) or r["shop"].strip()
                prio = (r.get("priority") or "C").strip()[:1] or "C"
                leads[key] = {
                    "id": key,
                    "name": r["shop"].strip(),
                    "prio": prio,
                    "ads": int(r.get("ads_seen") or 0),
                    "since": OLD_SINCE.get(key, ""),
                    "phones": phones_of(r.get("whatsapp_phone", "")),
                    "site": r.get("website", "").strip(),
                    "page": page,
                    "product": OLD_PRODUCTS.get(key, ""),
                    "lang": "ar",
                    "note": r.get("notes", "").strip(),
                    "list": "2026-11-18",
                }

    for path in sorted(glob.glob(os.path.join(HERE, "leads-adlibrary-*.tsv"))):
        found = re.search(r"(\d{4}-\d{2}-\d{2})", path)
        with io.open(path, encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f, delimiter="\t"):
                key = r["slug"].strip()
                if not key or key in leads:
                    continue
                ads = int(r.get("ads") or 0)
                note = (r.get("note") or "").strip()
                leads[key] = {
                    "id": key,
                    "name": r["name"].strip(),
                    "prio": score(ads, r.get("since", ""), note),
                    "ads": ads,
                    "since": r.get("since", "").strip(),
                    "phones": phones_of(r.get("phones", "")),
                    "site": (r.get("site") or "").strip(),
                    "page": f"https://www.facebook.com/{key}/",
                    "product": (r.get("product") or "").strip(),
                    "lang": (r.get("lang") or "ar").strip(),
                    "note": note,
                    "list": found.group(1) if found else "",
                }

    out = list(leads.values())
    for lead in out:
        lead["msgs"] = messages(lead["name"], lead["product"], lead["ads"], lead["since"], lead["lang"])
    out.sort(key=lambda l: (l["prio"], not l["phones"], -l["ads"], l["name"].lower()))
    # Newest lead list first, so "New clients today" starts with the sellers found last.
    out.sort(key=lambda l: l["list"], reverse=True)
    return out


def main() -> None:
    leads = load_leads()
    tpl = io.open(os.path.join(HERE, "tracker.template.html"), encoding="utf-8").read()
    data = json.dumps(leads, ensure_ascii=False).replace("</", "<\\/")
    html = tpl.replace("__LEADS__", data).replace("__BUILT__", TODAY.isoformat())
    io.open(os.path.join(HERE, "tracker.html"), "w", encoding="utf-8", newline="\n").write(html)
    # Phone copy, published as a private Claude artifact: the artifact adds its own <html>/<head>/<body>.
    head = re.search(r"<head>(.*?)</head>", html, re.S).group(1)
    head = re.sub(r"<meta[^>]*>\s*", "", head).strip()
    body = re.search(r"<body>(.*)</body>", html, re.S).group(1).strip()
    phone = '<meta name="claude:viewport-fit-sides" content="cover">\n' + head + "\n" + body + "\n"
    io.open(os.path.join(HERE, "tracker-phone.html"), "w", encoding="utf-8", newline="\n").write(phone)
    counts = {p: sum(1 for l in leads if l["prio"] == p) for p in "ABC"}
    wa = sum(1 for l in leads if l["phones"])
    print(f"{len(leads)} leads ({counts['A']} A, {counts['B']} B, {counts['C']} C), {wa} with a WhatsApp number -> sales/tracker.html")


if __name__ == "__main__":
    main()
