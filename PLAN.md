# Confirmi — Build Plan

Target: **v1 in about 5–7 days** (2–3 hours a day). Read `CONTEXT.md` first.
Tick boxes as work is finished. Each phase should end working and tested.

## Phase 1 — Setup & foundation (Day 1)
- [x] Create Next.js + TypeScript project, Tailwind, shadcn/ui
- [x] Prisma + PostgreSQL (Neon) connection, `.env.example`
- [x] Database schema: Product, Order, OrderItem, Customer, CallLog, DeliveryFee, AdSpend, Settings
- [x] Seed: wilayas/communes JSON (69 wilayas / 1541 communes, JO N° 25 of 5 April 2026), default delivery fees, demo products and orders
- [x] Owner login (hashed password, session cookie), protect dashboard routes
- [x] i18n Arabic (RTL, default) + French
- [x] Dashboard layout: sidebar, header, light/dark mode, mobile drawer

## Phase 2 — Orders (Day 2)
- [x] Public order form `/order/[slug]` (wilaya → commune, delivery type, auto fee, total)
- [x] Phone validation, honeypot + rate limit, duplicate detection
- [x] Orders table: search, filters (status, date, wilaya, product), status badges
- [x] Order detail page + edit + manual order creation
- [x] Products management in Settings

## Phase 3 — Confirmation (Day 3)
- [x] "To confirm" queue (NEW, NO_ANSWER, due CALLBACK), oldest first
- [x] One-click outcomes, attempt counter, call log with note
- [x] Call-back scheduling (date/time picker)
- [x] WhatsApp pre-filled link + editable template; `tel:` link
- [x] Fast keyboard/phone-friendly flow (next order after action)

## Phase 4 — Customers & delivery (Day 4)
- [x] Customer list + profile with full history
- [x] Risk badge (returns/cancellations) + manual blacklist, flag on new orders
- [x] Delivery page: mark Shipped / Delivered / Returned, tracking number, bulk actions
- [x] Excel/CSV export of confirmed orders

## Phase 5 — Stats & dashboard home (Day 5)
- [x] Summary cards on home
- [x] Confirmation / delivery / return rates
- [x] Profit calculation + daily ad spend entry
- [x] Charts + date range filter

## Phase 6 — Polish & ship (Days 6–7)
- [x] Empty states, loading states, error messages, toasts
- [x] Mobile check of every page, RTL check
- [x] Settings: store name, delivery fees editor
- [x] Settings: password change
- [x] Deploy demo (Vercel + Neon), demo data
- [x] README (setup for a new client, deploy, reset-password script)
- [x] Screenshots, short demo video

## Phase 7 — Courier API (v2)
- [x] Courier module with one shape for every courier; `COURIER` env picks it (none / demo / yalidine)
- [x] Demo courier (no account) for development and demos
- [x] Yalidine adapter: create parcels, read statuses, stop desks, wilaya/commune name matching
- [x] Delivery page: "Send to courier" bulk action, desk picker, courier status + label, refresh button
- [x] Statuses refresh in the background (max every 10 min); Delivered / Returned closed automatically
- [x] Print labels (Delivery → To ship / On the road): courier API parcels print the courier's own labels in one PDF; other parcels get a label filled with the order (QR to tracking, wilaya, barcode, content, cash to collect), 4 per A4 with cut lines
- [ ] Live test with a real Yalidine account (first client): run Settings → Courier → Check connection first; check a real label prints well in "Print labels"

## Phase 8 — Ad pixels (v2)
- [x] Meta + TikTok Pixel IDs in Settings (validated, empty = off)
- [x] Order page: PageView, ViewContent, InitiateCheckout (once), Purchase / CompletePayment with total + event id
- [x] Meta Conversions API (token + test code in Settings, checked with Meta on save): Purchase sent by the server when the order is confirmed by phone; the form then sends Lead (Purchase as before when it is off)
- [x] Click data kept only while it is on (_fbp / _fbc or ?fbclid=, IP, browser, page); hashed phone, names, commune, wilaya; IP + browser wiped once sent; sent once; daily cron resends failures for 6 days
- [ ] Live test with a real pixel: Settings → test code from Events Manager → confirm one form order → Purchase shows in "Test events"

## Phase 9 — Telegram alerts (v2)
- [x] One bot per install (`TELEGRAM_BOT_TOKEN`), seller connects in one click from Settings
- [x] Alert for every form order: customer, phone, product, wilaya, total, duplicate / risk flags, confirm button
- [x] Evening summary at 21:00 (Vercel Cron, `CRON_SECRET`), on/off in Settings; test message button

## Phase 10 — ZR Express courier (v2)
- [x] ZR Express adapter (`COURIER=zrexpress`, API key + tenant id): bulk create, labels, statuses, stop desks
- [x] Stop desk id stored as text (ZR hubs use UUIDs; Yalidine ids still work)
- [ ] Live test with a real ZR Express account: run Settings → Courier → Check connection first

## Phase 12 — EcoTrack couriers (v2)
- [x] One EcoTrack adapter for every courier on the platform (`COURIER=ecotrack`, `ECOTRACK_URL` + `ECOTRACK_TOKEN` + `ECOTRACK_NAME`): create parcels, statuses, stop-desk communes, labels through the app (token stays on the server)
- [ ] Live test with a real EcoTrack courier account (DHD, Anderson…): Check connection first; the commune list and tracking endpoints are not confirmed yet

## Phase 13 — Noest courier (v2)
- [x] Noest adapter (`COURIER=noest`, `NOEST_API_TOKEN` + `NOEST_USER_GUID`): create + validate (draft deleted if validation fails), batch statuses, stop desks, labels through the app
- [x] 2026 wilayas sent under the wilaya they were split from (Noest has no commune list); Settings check says communes are not pre-checked
- [ ] Live test with a real Noest account: Check connection first, then one parcel

## Phase 14 — Courier picked in Settings (v2)
- [x] Settings → Courier: pick the courier, paste its keys, ship-from wilaya; saved in the database (secrets never sent back to the browser, empty field keeps the saved key, other couriers' keys kept)
- [x] Server env still works as a fallback while nothing is saved; "None" in Settings overrides it
- [x] Saving runs the connection check; warning when switching courier with parcels still on the road

## Phase 15 — Shopify and WooCommerce orders (v2)
- [x] Webhooks `/api/webhooks/shopify` and `/api/webhooks/woocommerce`: signed (HMAC-SHA256 with the key saved in Settings), a resent order saved once, WooCommerce ping answered
- [x] Store order → NEW order: products (by SKU or name, unknown ones added inactive), total and shipping fee, stop desk guessed from the shipping method, wilaya / commune matched (code, French or Arabic name, 2026 wilayas); not matched → "check the address" tag + typed address in the note
- [x] Settings → Online store: webhook address to copy, key (never sent back), generate a key for WooCommerce, last order received
- [x] Editing a store order keeps its other products and its total (store discounts)
- [ ] Live test with a real Shopify store and a real WooCommerce site: one test order each

## Phase 16 — Faster daily work (v2)
- [x] Edit the order from the call screen (owner and caller; the caller only while the order waits for a call)
- [x] Undo a call outcome (button for 10 seconds); the Meta Purchase waits 15 seconds so an undone confirmation is not sent
- [x] Cancel reasons in one tap (keys 1 to 6), counted in Stats and shown on the order
- [x] Settings split into 5 tabs; "get started" checklist on the home page (hidden for sellers who already have orders)
- [x] Installable on a phone (manifest on dashboard and login only, steps in Settings → Account)
- [ ] Install checked on a real Android phone and a real iPhone

## Phase 17 — One order screen (v2)
- [x] Home = four stages (to call, to send, on the road, to collect), list + order side by side, one main next-step button
- [x] Instant actions: next order opens at once, saved in the background, comes back with a message when it fails, undo
- [x] Menu of three places (Orders, Products, Profit) + Settings; old pages (delivery, rescue, abandoned) lead to the new screen
- [x] Best time to call (from the seller's own calls), one written reason per order, customer history in words
- [x] Same screen for the caller login: to call and parcels to save, no money totals

## Phase 18 — Products that sell
- [x] Sizes and colours, product photos (also one per colour), quantity offers: product page, order form, manual order, Shopify / WooCommerce
- [x] Several products in one order (new order, edit, and during the call): one parcel, one delivery fee; a store discount stays when a product is added
- [x] Second product offered on the order form (one tap, its own price, same delivery fee), chosen in each product under Offers; hidden when it is sold out or no longer for sale
- [x] Neon: migration `20261227120000_second_offer` applied (2026-12-27, before the code went live)
- [x] Backup in Settings: one Excel file with every order, customer and product (owner only; no photos, settings or ad spend)
- [x] Settings → Blacklist: refuse blacklisted phones on the order form (off by default; not kept as an abandoned order either)
- [x] Neon: migration `20261227200000_refuse_blacklisted` applied (2026-12-27)

## Phase 19 — Stock
- [x] Stock per size and colour, its own place in the menu: for sale, reserved, at home, on the road
- [x] Down when shipped, back when returned (database triggers, so every way of changing an order counts)
- [x] Goods received, recount, lost or damaged; history of every movement
- [x] Low-stock warning (screen + Telegram), how many days are left and how many to order
- [x] Sold-out sizes crossed out on the order form (can be turned off); "Send all" leaves out orders without a size or without stock
- [x] Neon: migrations `20261221120000_faster_calls` and `20261222120000_stock` applied (2026-12-22)

## Phase 21 — White and blue dashboard, less scrolling
- [x] New look: white page, navy text, blue main action; app icons, login and landing page follow
- [x] Home: four stage cards with their next action, then the results of the period with a chart
- [x] To do (`/todo`): a table per stage with the actions in the line, the order in a side panel; old links still work
- [x] One page scroll everywhere: first lines with "Show all", no list scrolling inside its own box
- [x] Side menu in groups, order search on top; phone: five places in the bottom bar and a Menu sheet
- [x] Phone: "Start calling" button, full-screen order with progress, swipe to the next one
- [x] Stats split into Summary / Products / Wilayas / Ads; Settings shows one subject at a time

## Phase 22 — Connectors
- [x] Settings → Connectors: a Connect button per courier; keys are checked with the courier's API before they are saved
- [x] EcoTrack couriers (DHD, Anderson, World Express, Golivri…) connect with only their token
- [x] Several couriers connected at once: one takes new parcels, the others keep refreshing theirs
- [x] Settings → Delivery: couriers as a grid of cards with their logos (`public/couriers`); Guepex added (same API as Yalidine)
- [ ] First connection and first parcel with a real account of each courier (not code)

## Phase 23 — Profit per ad campaign
- [x] Campaign and ad name saved on each order from the link (`utm_campaign`, `utm_content`): order form, abandoned forms saved by phone, Shopify, WooCommerce
- [x] Stats → Ads: profit per campaign after returns and ad spend (wins / loses / too early), detail per ad; lines to paste in Meta and TikTok
- [x] Ad spend per campaign, shared between its products in the product report
- [x] Neon: migration `20261223120000_campaigns` applied (2026-12-26)
- [ ] Live test: one real Meta ad and one real TikTok ad, check the campaign name arrives on the order
- [ ] Read the ad spend from Meta by itself (later)

## Phase 24 — Call new orders fast
- [x] To call: live waiting time on orders nobody has called yet (green under 15 min, orange under 1 h, then red)
- [x] "Just arrived" prompt opens a new order at once; the list stays oldest first
- [x] New orders appear by themselves every minute while the calling screen is in view

## Phase 20 — Easy switching
- [x] Import orders from Excel / CSV (Google Sheets: download as Excel first): columns found by title, preview, fixes, no order added twice (`/orders/import`)

## Selling readiness
- [x] README: ZR Express setup and a handover checklist for each new client
- [x] `npm run db:seed-client`: new client starts with no demo products or orders

## Landing page
- [x] Public `/landing` (no login): hero, order journey, confirm, risk, shipping, profit, phone, FAQ, closing
- [x] App fragments rebuilt with the app components and sample data that adds up; Arabic + French, light + dark
- [x] Order journey switch works by tap or keyboard with no JavaScript; contact button opens WhatsApp (`CONTACT_WHATSAPP`)
- [x] Money-first rewrite: where sellers lose money, savings calculator (orders, return rate, return fee, ad cost), one app preview, price (14 days free, setup 5,000 DA free this week, 5,000 DA/month, guarantee); offer amounts in `src/app/landing/offer.ts`

## Messenger / WhatsApp orders (no API)
- [x] Settings: copy-ready auto-reply with each active product's order link, plus Messenger/Instagram and WhatsApp Business setup steps

## Phase 11 — Save money (v2)
- [x] "Save the parcel": courier failed attempt → call queue (Will receive / No answer / Refuses), Telegram alert, manual flag without courier API
- [x] Courier cash check: money the courier collected vs. money paid out
- [x] Abandoned orders: keep the phone typed on the order form, call back list
- [x] Reminder on delivery day: one-click WhatsApp message to the customer (Delivery → On the road)
- [x] Wilaya return report: return rate + loss per wilaya, stop-desk-only switch (Stats page; form hides home delivery)
- [x] Cost per delivered order per product (ad spend per product)
- [x] Fake-order signals: form filled too fast, many phones from one device (warnings in confirmation, order page, Telegram)

## Ready for real sellers
- [x] Spam and login limits in the database (hold on Vercel / serverless), cleaned by the daily cron
- [x] Courier check in Settings (read-only): keys, every commune against the courier's list, stop desks
- [x] Communes of the new 2026 wilayas found by name when the courier still files them under the old wilaya
- [x] Optional caller login: calling screens only (to confirm, abandoned, save the parcel, new order)
- [x] Ad spend per product + cost per delivered order per product (Stats)
- [ ] First real seller on a free trial (not code)

## Order tracking (customer)
- [x] Private tracking link per order (`/track/<token>`, random token; no name, phone or address on the page)
- [x] Steps received → confirmed → on the way → delivered, with messages for no answer, call-back, failed delivery, cancelled, returned (Arabic + French)
- [x] `{track}` in WhatsApp messages; the delivery-day reminder sends it
- [x] Checked in the browser: "Track my order" button on the thank-you page, copy-link card on the order page

## Later (v2 ideas)
- Messenger bot (Messenger Platform, needs Meta App Review), WhatsApp Business API.
