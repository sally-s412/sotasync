# QA checklist

Automated: `npm run build && npx vite preview --port 4173` then `BASE=http://localhost:4173 node qa/run-qa.mjs` (63 checks; screenshots to `qa/screens`, git-ignored).

- [x] All 53 listed routes render without console errors or error boundary (desktop)
- [x] No internal labels (PoC, Mock, Preview, Fixture, Techfest, giả lập, …) in rendered text
- [x] Landing products menu: open, Esc closes, focus returns
- [x] Consultation form never claims success without an endpoint
- [x] Counselor lands in admissions workspace; ERP routes show access card
- [x] Quote approval → AI email → review → verify → queued; never "sent"
- [x] Partial manual payment updates invoice balance
- [x] Permission matrix toggle writes an audit entry
- [x] HR user sees no sales/finance suggestions or ERP navigation
- [x] No horizontal overflow at 390 px and 834 px on key pages
- [x] Dark mode via the real theme setting (landing + app)
- [x] Type-check (`tsc`) and production build
Manual (done during this batch): EN screenshots of demo, leads, roles; dark sidebar logo and buttons; module section desktop/mobile.
Not yet covered: screen-reader pass, full EN pass of every page, Figma visual diff for app screens (no frames for most — backlog B-01).
