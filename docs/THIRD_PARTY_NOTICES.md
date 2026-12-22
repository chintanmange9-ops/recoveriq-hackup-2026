# Third-Party Notices — RecoverIQ

Every open-source component we use is listed here **in the same commit that adopts it**, per the hackathon rule ("open-source frameworks, packages, boilerplate and public APIs are allowed provided they are cited in the README"). Organizer guidance allows up to ~60% open-source reuse; our authored core (scoring/allocation/compliance/webhook logic, screens, seed data, docs) remains the project heart. Verify each license at adoption time and pin versions.

## Used now (prototype)

| Component | License | Used for |
|---|---|---|
| React 18 + ReactDOM | MIT | UI framework |
| Vite + @vitejs/plugin-react (dev) | MIT | Build/dev server |
| Google Fonts: Archivo, Anton, JetBrains Mono | SIL Open Font License 1.1 | Typography (loaded via CSS) |
| Node.js built-ins (`node:test`) | MIT (Node.js license) | Unit tests |

## Planned for the hackathon sprint (not yet integrated — adopt deliberately, one commit each)

| Component | License (verify at adoption) | Purpose |
|---|---|---|
| Fastify or Express | MIT | Backend API (imports our tested `core.js` logic) |
| Prisma ORM + PostgreSQL / Supabase | Apache-2.0 / PostgreSQL License | Database, auth, realtime sync |
| BullMQ (+ Redis/Upstash) | MIT | Nudge scheduler + promise-to-pay breach jobs |
| Razorpay SDK/API | Provider terms (public API) | Payment links + webhooks (test mode first) |
| WhatsApp Business API / MSG91 SDK | Provider terms (public API) | Real nudges + delivery callbacks |
| PapaParse | MIT | Robust CSV ingest |
| Lucide | ISC | Icons (replacing emoji in UI) |
| Dexie (IndexedDB) + Workbox / vite-plugin-pwa | Apache-2.0 / MIT | Offline storage + PWA caching |
| React Hook Form + Zod | MIT | Forms/validation |
| TanStack Table | MIT | Large case-list virtualization |
| Recharts | MIT | Dashboard charts (if adopted) |
| Leaflet | BSD-2-Clause | Map tiles for sentiment/routes (if adopted) |
| shadcn/ui components (Radix primitives) | MIT | Selective UI primitives only — our brutalist design system stays custom |
| scikit-learn + SHAP (repo-side analysis) | BSD-3 / MIT | Future governed propensity model (needs real lender outcomes; rules remain fallback) |
| Sarvam Indic STT API | Provider terms (public API) | Awadhi/Bhojpuri/Hindi voice notes (needs API key) |

## Rules we follow

- MIT / Apache-2.0 / BSD / ISC only for code in the product core — no GPL-family components.
- No whole-app templates; borrow components/libraries, write all domain logic and integration glue ourselves, then commit daily during the sprint.
- Data sources/APIs are credited where used (e.g., OSRM/OpenStreetMap terms in the companion GoldenHour solution).
