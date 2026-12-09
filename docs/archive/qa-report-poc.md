# QA & Handoff report — SotaSync Techfest 2026 PoC

Date: 2026-12-09 · Build: `npm run build` clean (TS strict, 0 errors) · Runtime: 0 console errors across all routes.

## Figma (file `iYc0gxmwtVWzvcwIHZOc1M`, page `210:5213`)
| What | Node |
|---|---|
| Landing variants section | `400:23092` |
| Landing Light VI / Dark VI / Light EN / Dark EN | `400:23093` / `400:24650` / `400:26140` / `400:26795` |
| Canonical brand component set (Orbit, **provisional**: needs PO sign-off) | `400:22390` |
| Header + Products mega menu | `371:11803` (menu `371:11914`) |
| PoC FE handoff / Landing FE handoff | `312:13338` / `350:21335` |
| PoC frames used as spec | B01 pipeline, B05 quote approval, B11 Personal Home, B15a payment, A04 confirm send, E01 admissions pipeline, E02 inquiry detail, E07 admissions dashboard |

## Preview
Private artifact (owner only until shared from claude.ai): https://claude.ai/artifact/MzJuEddt4rmdDoncg4Hw1F
Checked in the artifact viewer: the landing page renders, Landing → Demo Entry → back works, and there are no errors. In the viewer the URL bar does not follow internal `#/…` routes. This does not affect in-app navigation.

## Interaction tests (`qa/run-qa.mjs`, 1440×900 + 390×844): 22/22 PASS
Mega menu (click, hover, ArrowDown, Escape returns focus, outside click) · theme toggle persists across reload · VI/EN switches copy and `html[lang]` · "Liên hệ tư vấn" scrolls to the inline form and focuses the name field · form: empty-submit errors, email/phone format, network error, success (TV-2026-xxxx), duplicate · Landing CTA → Demo Entry · mega-menu CRM → PoC · pipeline won-stage guard · request-changes note required · accept blocked before approval · AI review → verify → confirm → queued · customer acceptance → SO-2026-0057 · overpay blocked + partial payment 500M → remaining 780M · refresh on a deep route keeps state · Education full journey (7/7 journey steps done) · Personal Home, HRM Preview label, 404 · mobile: no horizontal overflow, sidebar burger.

## Visual comparison (Figma export vs FE, same 1440 viewport): `qa/compare/*-side.png`
This is a side-by-side visual review, **not a pixel diff. No pixel-perfect claim.**
| Screen | Result |
|---|---|
| Landing Light VI / Dark VI / Light EN | Same section order, copy, mocks and colours. FE page is ~4% taller (section spacing). The Education workflow section was in dark colours in Light mode: **fixed** to match the Figma light section with a teal stage. |
| Header + mega menu | Matches the finalized `371:11914` (5 modules with Demo/Preview chips). The older reference export predates that change. |
| B01 Pipeline, B05 Quote, B15a Payment, E01, E07 | Layout, copy and values match. FE adds the journey bar (32px) above the page header. |
| E02 Inquiry detail | **Fixed**: 2-column fields, 360px right column, inline stepper. FE adds step tabs (Assign/Contact/Program/Application/AI email) for the E03–E06 steps. |
| B11 Personal Home | **Fixed**: added the revenue-mix donut, cash exception and missing queue row. The queue also injects BG-2026-0142 while it is pending (journey link). |

## Known defects / assumptions
1. Figma EN frames still show the **VI** pill as active in the language switch. FE shows the correct active state.
2. Figma Dark hero CTA has low prominence. FE uses the accent-bright CTA in dark mode.
3. Explorer/Workflow tabs that Figma shows collapsed use authored copy (dict keys `ex.*`, `wf.*`). Needs copy review.
4. HRM Lite and the Applications list have no dedicated Figma frame. They are built from shared PoC components and labelled Preview / Demo Fixture.
5. The Orbit logo is **provisional** until PO approval. Real or sample names containing "KimKim" were left unchanged on purpose.
6. Business "Dashboard" in the sidebar is outside PoC scope (shows a toast). The Personal Home is "Trang cá nhân".
7. Below 1024px the header collapses into the burger menu. From 1024 to 1099px "Liên hệ tư vấn" moves to the burger menu. From 1100 to 1239px the "Demo" nav link is hidden because the CTA covers it.
8. Mock data only: no backend, no real email provider. Every send is simulated.
