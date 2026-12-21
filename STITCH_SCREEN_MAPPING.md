# Stitch Screen Mapping — Sentinel Banking Fraud Intelligence

Read-only mapping from Stitch Project `14276856623687409780` (Desktop) and `14945612135767689417` (Mobile Reference) to the existing React application in `frontend/src/`.

---

## 1. Screen-to-Route Mapping

| # | Stitch Screen Title & ID | Dimensions | Target React Route | Existing React Component(s) | Backend API Status & Notes |
|---|---|---|---|---|---|
| 1 | **Shell & Design System** (`ccb8f90b9dd74ba78876bce0ac64a930`) | `1280×2949` (`2560×5924`) | Global Shell | `Layout.tsx`, `Sidebar.tsx`, `Topbar.tsx`, `tailwind.config.js`, `index.css` | Provides global `240px`/`64px` navy sidebar, topbar, token showroom, and table/badge primitives. |
| 2 | **Analyst Overview Dashboard** (`ad08fe75537c4c638f1b2a620f1d4459`) | `1280×1779` (`2560×3558`) | `/` | `Dashboard.tsx`, `KPICard.tsx`, `FraudBreakdownChart.tsx`, `FraudRateGauge.tsx`, `MetricsBarChart.tsx` | **Live:** `GET /api/v1/health` & `GET /api/v1/overview/metrics`. Time-series/threat-vector feeds in Stitch are simulated and must remain empty/not-connected until backend routes exist. |
| 3 | **Transaction Monitoring & Forensic Ledger** (`f8b936a226f7445ba5d5e9eac7a73568`) | `1280×1378` (`2560×2756`) | `/transactions` | `TransactionSearch.tsx` | **Not wired:** `transaction_service.py` exists in `backend/` but has no HTTP route yet (`GET /api/v1/transactions`). Preserve client-side form validation + `NotConnectedBanner`. |
| 4 | **Customer Management & Customer Intelligence** (`a34041f746f843ef98f1b23d0031083e`) | `1280×2218` (`2560×4438`) | `/customers` | `CustomerSearch.tsx` | **Not wired:** No backend customer route exists yet (`GET /api/v1/customers`). Preserve client-side form validation + `NotConnectedBanner`. |
| 5 | **Fraud Alert Centre & Forensic Triage** (`ce84795e7e364f9d8add90647f744256`) | `1280×1759` (`2560×3518`) | `/alerts` | `AlertManagement.tsx` | **Not wired:** `alert_service.py` exists (`get_alerts`, `update_alert_review_status`) but has no HTTP routes yet (`GET /api/v1/alerts`, `PATCH /api/v1/alerts/:id/status`). |
| 6 | **Forensic Investigations & Dossier Triage** (`8d0a17abfc9a42609f9edbccfc449d5f`) | `1280×2845` (`2560×5690`) | `/investigations` | `InvestigationManagement.tsx` | **Not wired:** `investigation_service.py` exists (`create_investigation`, `update_investigation`, `get_investigations`) but has no HTTP routes yet. |
| 7 | **Transaction Intelligence & Explainable Risk Dossier** (`92fd2ddc745649cda530ec8db0fb7a17`) | `1280×1862` (`2560×3722`) | `/transactions/:id` (and `/alerts/:id`, `/investigations/:id` patterns) | `TransactionDetail.tsx` (`AlertDetail.tsx`, `InvestigationDetail.tsx`) | **Not wired:** `get_transaction_by_id` and `get_customer_transaction_history` exist in `backend/transaction_service.py` without HTTP routes. SHAP/L4 override controls in Stitch are design-only until ML scoring integration. |
| 8 | **Enterprise Analyst Login (Refined)** (`9c44e92798f0447c814af958cbd17928`) | `1280×1024` (`2560×2048`) | `/login` | `Login.tsx` | **Live:** Connected to `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` with Argon2id + `HttpOnly` cookie + CSRF. |
| 9 | *Enterprise Analyst Login (Older)* (`627ed880c31944a49994bde7420f439e`) | `1280×1024` | — | *Ignored* | Explicitly excluded per user instruction; use Refined (`9c44e92798f0447c814af958cbd17928`). |
| Ref | **Mobile Overview Dashboard** (Project `14945612135767689417`, `f776739f55634505beee3e57a06aac1c`) | `780×4550` (`MOBILE`) | Responsive `< 768px` | `Sidebar.tsx` (mobile drawer), `Layout.tsx`, `Dashboard.tsx` | Reference for mobile top bar, collapsible/drawer navigation, and stacked metric/audit cards. |

---

## 2. Simulated / Placeholder Data Identified in Stitch Designs

The following elements appear in Stitch HTML as visual placeholders and **must never** be hardcoded or presented as real MySQL records:
- **Fictional Entities:** `"Marcus Vance Sterling"`, `"Apex Logistics UK Ltd"`, `"Elena Rostova / Cy-Exch"`, `"CUST-88219"`, `"CUST-41092"`, `"CUST-90124"`, `"TX-9842-FED"`.
- **Simulated Metrics & Trends:** `"+12.4% vs last hr"`, `"14"` unread alert badge, `"All (1,280)"`, `"Critical (14)"`, `"All Active (42)"`, `"Critical SLA Risk (6)"`.
- **Simulated Threat Patterns & Explainability:** `"Multi-Hop SWIFT Drain Pattern"`, `"Card Velocity Stuffer (SE Asia IP)"`, `"Rapid Velocity P2P Smurfing"`, SHAP feature attribution bars, `"AUTO: LIVE (3s)"` polling toggle, and `"Export STIX 2.1 / SAR Pack"` buttons.
- **Unbacked Navigation Links:** `Fraud Network Explorer`, `Audit Logs`, and `Settings` appear in Stitch's sidebar; omit or mark as disabled/out-of-scope so users are not routed to broken pages.
- **Prototype State Switchers:** `"Loading Skeleton"`, `"Zero State"`, `"Gateway Desync Warning"` demo toolbar buttons in Stitch screens 3, 4, 7, and Mobile should **not** be rendered in production UI (use real loading/error/empty states driven by TanStack Query).

---

## 3. Required Assets & Reusable Components

### Assets
- **Fonts:** `Inter` (`400, 500, 600, 700`) and `JetBrains Mono` (`400, 500, 600`) via Google Fonts in `frontend/index.html`.
- **Icons:** `lucide-react` (`16px` for buttons/tables, `20px` for navigation, `1.5px` stroke). No external PNG/SVG image assets are required by the Stitch screens (brand shield/logo can be rendered with crisp inline SVG or `ShieldCheck` / `Building2` Lucide icon).

### Reusable Components to Standardize / Build
1. **Shell & Navigation:** `AppShell` (`Layout.tsx`), `Sidebar` (`240px`/`64px` + mobile drawer), `Topbar` (page title, live `/api/v1/health` pill, user role badge, Logout button).
2. **Data Display:** `KPICard` (white surface, `mono-kpi`, `2px` bottom severity bar), `RiskBadge` (pill with `6px` dot for `HIGH`/`MEDIUM`/`LOW`/`NOT_SCORED` & alert/investigation enums), `DataTable` (sticky `#F8FAFC` header, `JetBrains Mono` ID/currency cells, empty/loading states).
3. **Forms & Feedback:** `FormField`, `FormSection`, `FilterBar`, `NotConnectedBanner`, `ApiError`, `EmptyState`, `Skeleton`.
4. **Overlays:** `SlideOverDrawer` (`380px` right-docked detail/triage drawer for future connected detail views).
