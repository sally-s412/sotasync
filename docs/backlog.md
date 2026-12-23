# Internal backlog

Items outside approved scope or blocked on decisions/integrations. Not shown in the product.

| ID | Item | Why it is here | Owner / needs |
|---|---|---|---|
| B-01 | ~~Figma frames for screens marked Pending~~ — **done 09/12**: 34 Desktop · Light · VI app frames in section `405:26249`, plus the landing five-module block in Light and Dark. Remaining: Dark-mode, EN and Tablet/Mobile variants of the new app screens | Desktop light VI first; variants follow the existing PoC pattern (mobile 390 + dark) | Design |
| B-02 | Consultation form destination | Form posts to `VITE_CONSULT_ENDPOINT`; without it the form says the request was not sent. Needs a real lead-intake endpoint (e.g. CRM webhook) | **PO decision** + backend |
| B-03 | Backend adapter for all services (`src/services/api/contracts.ts`) | Data lives in browser storage today | Backend (Tùng) — contracts need review before implementation |
| B-04 | Authentication, authorization and tenant isolation | FE permission checks only hide UI; the server must enforce access | Backend |
| B-05 | Email delivery (SMTP/provider) | Messages stop at "queued"; no delivery is simulated | Integration |
| B-06 | Scheduled automation runs | Rules run on demand in the browser; schedules need a server job | Backend |
| B-07 | AI provider for drafting and Q&A | Current drafts use templates; Q&A is rule-based over scoped data | Integration + data-handling review |
| B-08 | Calendar, accounting, messaging, storage, SSO integrations | Admin can only file a connection request | Integration |
| B-09 | Online payments, e-invoicing, tax/accounting entries | Out of approved scope; payments are recorded manually | Not approved |
| B-10 | Payroll, tax, attendance (HRM) | Out of approved scope | Not approved |
| B-11 | SIS/LMS, student records, tuition (Education) | Admissions CRM ends at "Applied"/"Admitted" | Not approved |
| B-12 | EN translations for sample data and money short units (tr/tỷ) | Sample data is Vietnamese by design | Content |
| B-13 | ~~Code-splitting~~ — **done 23/12**: feature modules load per route; main bundle 726 → 478 kB (152 kB gzip). Remaining: seed data and landing still in the main bundle | Performance | FE |
| B-14 | Brand mark is the provisional "Orbit" concept | Awaiting PO choice (Orbit vs Node Path) | **PO decision** |
| B-15 | Migration to `continuity243/KimKim-ERP` | Only after PO acceptance; the repo was not accessible from this environment | PO + repo access |
| B-16 | Contract rule and acceptance-evidence policy (PO register Q4, Q5) | Demo implements the **proposal** defaults (contract from 50,000,000 ₫, evidence required, verifier ≠ recorder/owner) as editable settings in Admin → Settings; not an approved policy | **PO decision** |
| B-17 | ~~Figma frames for P1/P2 Demo screens~~ — **done 23/12**: 7 Desktop · Light · VI frames in section `481:37198` (page "SOTASYNC - TechFest PoC"): E05 quote evidence/verification + SO checklist + approval history `481:37201`, E06 payment reversal `481:37501`, E07 SLA `481:37753`, P07 developers `482:37393`, A03 AI runs `482:37571`, A04 run detail `482:37773`, A05 suppression list `482:37988`. Remaining: Dark, EN, tablet/mobile variants; sidebar active item still inherited from the cloned base frame | Built in FE first | Design |
<<<<<<< HEAD
| B-18 | Backend beyond the lead slice | Foundation + CRM leads done 23/12; customers, quotations (approval, acceptance evidence + verification, contract) and draft sales orders done 24/12 (ADR-008). Next: invoices, payments and payment reversal, web api-mode ERP screens, then P2 (suppressions, API keys, webhooks, runs), outbox/jobs, SSO providers | BE |
| B-19 | Real app on its own Vercel link (Neon free tier, Q2 approved) | Config ready in `deploy/app` + steps in `docs/architecture/deploy-app-vercel.md` (one project serves web api mode + API function on one domain; operator script for the first workspace). Not deployed or verified on Vercel yet. The Demo stays on mock mode | **PO action** |
=======
| B-18 | Backend beyond the lead slice | Foundation + CRM leads done 23/12; customers, quotations (approval, acceptance evidence + verification, contract) draft sales orders, invoices and payments with reversal done 24/12 (ADR-008). Next: web api-mode screens for quotations/orders/receivables, then P2 (suppressions, API keys, webhooks, runs), outbox/jobs, SSO providers | BE |
| B-19 | Staging (Neon + Vercel free tiers, Q2 approved) | Waits for the PO to enter the Neon and Vercel credentials in the environment's secure form. The Demo stays on mock mode | **PO action** |
>>>>>>> origin/main
