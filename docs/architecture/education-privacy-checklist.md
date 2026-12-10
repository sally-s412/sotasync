# Education vertical — Vietnam privacy & compliance checklist (D8)

Status: **REQUIRES PO APPROVAL + legal review** before BE-05. Engineering checklist, not legal advice.

Legal basis to review (verify with counsel):
- Law on Personal Data Protection No. 91/2025/QH15 — passed 26/06/2025, in force since 01/01/2026.
- Decree 356/2025/ND-CP guiding it — issued 31/12/2025, replaces Decree 13/2023/ND-CP.
- Children's data: the law requires consent of the legal representative (parent/guardian). Age thresholds and any child-consent rules must be confirmed from the decree text.

| # | Item | Proposed design | Owner / status |
|---|---|---|---|
| 1 | Data inventory | Student: name, DOB, gender, school/grade, contact; guardian: name, relation, phone, email; enrolment, attendance, scores, fees, consultation notes | Eng draft ✔ / PO confirm |
| 2 | Sensitive categories | Health/disability notes, financial data (fees, payments), precise location, children's data → treated as **sensitive**: separate fields, restricted permission, encrypted at rest (column-level for health), excluded from AI context by default | Legal confirm |
| 3 | Minors | `is_minor` derived from DOB; guardian record mandatory for minors; communications to minors go via guardian | Legal: age thresholds |
| 4 | Consent / lawful basis | `consents` table: subject, guardian, purpose, version of notice, channel, timestamp, evidence, withdrawn_at; separate purposes (education service, marketing, AI processing) | Legal: notice text |
| 5 | Notice | Privacy notice per tenant (school), versioned; shown at enrolment/lead capture | Tenant + legal |
| 6 | Purpose limitation | Lead data for admissions only; marketing requires separate consent | PO |
| 7 | Retention | Defaults: leads not enrolled 12 months; student records per school policy (e.g. graduation + 5 years); audit logs 2 years — configurable | PO + legal |
| 8 | Access control | Education permissions separate from CRM; teachers see own classes only; record-level rules | Eng |
| 9 | Data-subject rights | Access/export (JSON/CSV), correction, deletion/anonymisation, consent withdrawal, objection; SLA tracked | Eng (BE-05) |
| 10 | Deletion | Anonymise instead of delete where financial/audit retention applies; deletion job with audit | Eng |
| 11 | Processor role | SotaSync = processor for schools (controllers); DPA template; sub-processor list (Vercel, Neon, email, AI provider) | Legal |
| 12 | Cross-border transfer | Hosting in Singapore (AWS ap-southeast-1) → outbound transfer of Vietnamese personal data; transfer impact assessment dossier likely required | **Legal blocker** |
| 13 | Impact assessment | Processing impact assessment dossier before go-live | Legal |
| 14 | Breach response | Incident runbook; notify authority and data subjects within the deadline set by law; contact points | Ops + legal |
| 15 | AI | No student data to AI service without purpose consent; minimised, pseudonymised tool payloads; no model training on tenant data | Tùng + legal |
| 16 | Demo | Demo uses synthetic data only (already true) | ✔ |

## Hosting region, data categories and review items (Phase 02 update)

Status stays **IN REVIEW — requires legal review**. Technical controls below do **not** by themselves make the product compliant.

| Topic | Current technical position | Flag for legal review |
|---|---|---|
| Data categories | Student identity, guardian contact, academic records, fees/payments, consultation notes; optional health/disability notes | Which categories count as *sensitive* under Law 91/2025 + Decree 356/2025 |
| Minors | `is_minor` from DOB; guardian mandatory; minors not contacted directly | Age thresholds; when the child's own consent is also needed |
| Consent | Per-purpose `consents` records with notice version and evidence | Notice wording; consent for AI processing; withdrawal effects |
| Retention / deletion | Configurable retention; anonymise where finance/audit retention applies | Default periods per data category |
| Access control | Separate Education permissions; teachers see own classes; audit of every read of sensitive fields (planned) | Whether read-audit is mandatory |
| Cross-border transfer | **Proposed hosting: Vercel `sin1` + Neon `aws-ap-southeast-1` (Singapore)** — i.e. data leaves Vietnam | Transfer impact assessment dossier; whether a Vietnam-hosted DB is required for Education tenants |
| Hosting region alternatives | (a) Singapore for all modules; (b) Singapore for business modules, Vietnam-hosted Postgres for Education (adds a second DB + ops cost); (c) defer Education until (b) is decided | PO + legal choose; engineering keeps tenant-level DB routing possible |
| Sub-processors | Vercel, Neon, email provider (Q6), AI provider (Tùng) | DPA with each; list published to schools |

No real student or guardian data may enter any environment until this checklist is approved (Q8).
