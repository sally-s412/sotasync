# PO decision register

Status of every open product, legal and infrastructure decision that blocks engineering. **Engineering recommends; only the PO decides.** Nothing here is approved until the "Decision" column says so with a date.
Last updated: 2026-12-10.

| # | Question | Blocks | Recommendation | Decision |
|---|---|---|---|---|
| D1–D10 | Ownership, monorepo, scope, quote model, approver, payments, SLA direction, privacy direction, hosting | — | — | **APPROVED 10/12/2026** (see ADR register) |
| **Q1** | Import KimKim-ERP-API into `sotasync/apps/api` with history; ownership/licence of that code | BE-00 item 00-2, BE-00A/B/C on real code | Approve import of a tagged commit via `git subtree` (history kept, attribution in README/NOTICE). Confirm in writing that the code is Sotatek work product (or Tùng grants a licence). Tùng's repo becomes read-only after import. | **DECIDED 23/12/2026 (PO): superseded.** Do not import; write a new backend in `sotasync/apps/api` (ADR-008). KimKim-ERP-API is a pattern reference only; Tùng's repository is not modified. |
| **Q2** | Create Vercel Staging projects + Neon Staging project (free tiers first) | Spike S1-Vercel, Staging deploy, E2E on Staging | Approve **free tiers** now (Neon Free, Vercel Hobby or the existing team). Paid plans only after Q2b. | **APPROVED 23/12/2026 (PO): free tiers.** Credentials are entered by the PO in the environment's secure form, never in chat or the repo. |
| Q2b | Paid plans (Vercel Pro seat, Neon Launch) | Production readiness | Approve at pilot: ≈ $20/month dev, ≈ $65–120/month initial commercial (`infra-domain-decision-sheet.md`) | **OPEN — REQUIRES PO APPROVAL** |
| **Q3** | Custom domain for Staging/Production | Cookie sessions + CSRF (00-8), Production | Buy/assign a company domain; use `staging.app.<domain>` / `app.<domain>` with `/api` rewrite (same-site cookie). Until then Staging uses Bearer tokens in `sessionStorage` behind Vercel Authentication — no insecure cross-site cookie workaround. | **OPEN** |
| **Q4** | Is a recorded contract required before creating a Sales Order? | BE-02 Sales Orders, P1 UI "SO prerequisites" | **Conditional** (tenant setting, default *required above a threshold*). See §Q4. | **OPEN** |
| **Q5** | Customer acceptance evidence & independent verification policy | BE-02 quote acceptance, P1 UI | Approve the policy in §Q5 | **OPEN** |
| **Q6** | Transactional email provider | BE-02b Mail | Choose after DPA/region review; shortlist with Singapore/EU processing and webhook delivery status. No sending until chosen. | **OPEN** |
| **Q7** | Keep lead status `contacted` (exists in Demo, not in KimKim API)? | CRM lead slice parity | **Yes, add it** to the API as an optional step between `new` and `qualified` (additive enum value, no migration of existing rows). Alternative: drop it from the FE and derive "contacted" from the first logged activity. | **OPEN** |
| Q8 | Education privacy checklist + hosting region for minors' data | BE-05 Education | Legal review before any real student data; see `education-privacy-checklist.md` §Hosting region | **OPEN — legal review** |
| Q9 | SRS v1.4 §24 amendment (ownership text) | Documentation consistency | Paste the text in `srs-v1.4-amendment.md` | **OPEN** |

---

## Q4 — Contract before Sales Order: mandatory, conditional or optional?

**Today in KimKim-ERP-API:** mandatory. `create_order` is offered only when `row.contract` exists (`quotations.ts` line 49), and `record_contract` must be done by the quote owner.
**Today in the SotaSync Demo:** the FE allows creating an order from an accepted quote without a contract step.

| Option | How it works | Pros | Cons / SME impact |
|---|---|---|---|
| A. Mandatory | Every order needs a contract record (number + document) | Strong audit trail; matches B2B enterprise practice | Many Vietnamese SMEs close small deals on an accepted quote or a Zalo/email confirmation; forcing a contract adds friction and leads to fake "contract" uploads |
| B. Optional | Contract can be attached any time; never blocks | Lowest friction | Large deals can start without any legal document; weak for finance and disputes |
| **C. Conditional (recommended)** | Tenant setting `salesOrder.contractRequired: "always" | "above_threshold" | "never"` + `thresholdAmount` (minor units). Default for new tenants: `above_threshold` at 50,000,000 VND (PO to set). Verified customer acceptance (Q5) is always required. | Fits SMEs (small deals flow on verified acceptance) and larger customers (always) | One more setting; FE must explain why the button is disabled (`allowedActions` + reason code `CONTRACT_REQUIRED`) |

Engineering impact of C: additive tenant setting; the server computes `create_order` availability; audit records which rule applied. No change to existing data.

## Q5 — Customer acceptance evidence & verification policy (proposal)

1. **Evidence types** (at least one required to record *accepted*):
   `signed_document` (PDF/e-contract), `customer_email` (file or message reference), `purchase_order` (customer PO document), `authorized_confirmation` (phone/meeting/Zalo confirmation by a named customer contact, with note), `customer_portal` (later phase: tokenised accept link).
2. **Who records:** the quote owner or a Sales user with `quotation:record-response`. Recording creates status `accepted` with `verification = unverified`. Missing evidence → `422 EVIDENCE_REQUIRED`.
3. **Independent verification:** a different user (never the recorder, never the quote owner) with `quotation:verify-acceptance`. Default roles: **Sales Manager, Finance, Owner/Director** (tenant-configurable). `customer_portal` acceptances are system-verified.
4. **Rejection / correction:** the verifier may *reject* the evidence with a reason → `verification = rejected`; the recorder adds new evidence (new event) and the cycle repeats. Evidence files are immutable; a correction is a new event, never an edit or delete.
5. **Audit:** every record/verify/reject is an append-only event (actor, time, evidence type, file hash, note) in quote history and `audit_events`.
6. **Sales Order allowed only when:** delivery status `accepted` **and** `verification = verified` **and** the Q4 contract rule is satisfied **and** no order exists yet (idempotent).

Open sub-questions for the PO: is `authorized_confirmation` acceptable for amounts above the Q4 threshold? Retention period of evidence files?
