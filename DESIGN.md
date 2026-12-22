---
name: Confirmi
description: A white and blue company dashboard for one cash-on-delivery seller.
colors:
  primary: "#1a56e8"
  on-primary: "#ffffff"
  background: "#ffffff"
  menu-ground: "#f5f7fb"
  ink: "#14233b"
  ink-soft: "#54647c"
  border: "#dfe5ee"
  rule: "#e9edf4"
  input-border: "#c6d0de"
  blue-soft: "#eaf0ff"
  blue-track: "#d3e0ff"
  blue-mid: "#7ea4f8"
  blue-ink: "#103a9e"
  positive: "#0c7a4b"
  negative: "#c62338"
typography:
  title:
    fontFamily: "Geist, IBM Plex Sans Arabic, sans-serif"
    fontSize: "22px"
    fontWeight: 600
  body:
    fontFamily: "Geist, IBM Plex Sans Arabic, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  label:
    fontFamily: "Geist, IBM Plex Sans Arabic, sans-serif"
    fontSize: "14px"
    fontWeight: 400
  strong:
    fontFamily: "Geist, IBM Plex Sans Arabic, sans-serif"
    fontSize: "17px"
    fontWeight: 600
  small:
    fontFamily: "Geist, IBM Plex Sans Arabic, sans-serif"
    fontSize: "13px"
    fontWeight: 500
rounded:
  lg: "0.5rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
  button-row:
    backgroundColor: "{colors.blue-soft}"
    textColor: "{colors.blue-ink}"
    rounded: "{rounded.lg}"
  card:
    backgroundColor: "{colors.background}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
---

# Design System: Confirmi

## Overview
**Creative North Star: "The work comes first"**

A company dashboard where what waits for the seller leads, before any chart. White page, pale blue-grey
menu, navy text and one blue. It is direct: the next action is written on the card or in the line, so most
work is one click.

**Key Characteristics:**
- One page, one scroll.
- The next action is always visible, in words.
- Same screens in Arabic (right to left, default) and French.

## Colors
White and navy, with one blue. Values live in `src/app/globals.css`, with a dark set under `.dark`: neutral dark grey (#18191b ground, #212225 cards) and the same blue. Blue text on dark uses the lighter tint `--primary-ink`.

### Primary
- **Confirmi blue** (#1a56e8): the main action, links, the chosen item, the main data series.
- **Soft blue** (#eaf0ff) and **track blue** (#d3e0ff): the usual action in a line, chosen lines, lighter data.

### Neutral
- **Navy ink** (#14233b): text. **Soft ink** (#54647c): secondary text.
- **Menu ground** (#f5f7fb): side menu, card foots, hovered lines. **Border** (#dfe5ee): card edges.

### Named Rules
**The one blue rule.** Blue means "you can click it", "this is chosen" or the main data. Never decoration.
**The green and red rule.** Green says good, red says bad or lost, amber says check it. A warning always has words.

## Typography
**One family:** Geist for Latin text and numbers, IBM Plex Sans Arabic for Arabic.
Money and counts use tabular figures. Sentence case everywhere. No small label above a heading.

## Layout
- Computer: side menu in groups, top line with order search and "New order", content up to 1280px wide.
- Phone (under 768px): five places in the bottom bar, slim line on top, an open order fills the screen.
- Long lists show their first lines with "Show all"; nothing scrolls inside its own box.
- Order lines: full columns from 1280px; below that the product sits under the name and the total under the phone.

## Elevation & Depth
Flat. Cards have a 1px edge and `--lift` (0 1px 2px, 5% navy). Only the order panel uses `--lift-panel`.
Dialogs dim the page; nothing is blurred.

## Shapes
One corner radius (8px) for cards, fields and buttons. Full round only for counts, status pills and the phone call button.

## Components
- **Stage card:** count, amount, and a tinted foot that names the next action. The call card is filled blue; the
  foot turns red when parcels need saving.
- **Order line:** name, phone, product, total, then its two usual actions and a menu for the rest.
- **Stage tabs:** underlined tab with its count.
- **Order panel:** opens over the list from the end side; Escape closes it and focus returns to the line.
- **Status pill:** pale tint with dark ink of the same colour; delivered is green with a tick.
- **Menu sheet (phone):** the pages that are not in the bottom bar, then settings and account.

## Do's and Don'ts
### Do:
- **Do** give each view one filled blue button.
- **Do** put `dir="auto"` on product names, so French names are cut at their end on the Arabic screen.
- **Do** give the phone large tap targets: 44px call buttons, whole lines that open the order.

### Don't:
- **Don't** put a list in its own scrolling box, or a card inside a card.
- **Don't** join facts with middle dots; use spacing.
- **Don't** use blur, gradients or a second accent colour.
