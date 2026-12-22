# SENTINEL — Banking Fraud Intelligence Design System

Extracted read-only from Stitch Project `14276856623687409780` (**Sentinel Banking Fraud Intelligence**, Desktop `1280px` / `2560px` canvas) and responsive Mobile reference `14945612135767689417` (`780px` canvas).

---

## 1. Brand Personality & Aesthetic Direction

- **Product Identity:** **SENTINEL — Banking Fraud Intelligence** (Enterprise banking security, fraud surveillance, and transaction intelligence).
- **Aesthetic Model:** **Corporate / Modern High-Density** — a dark navy command perimeter (sidebar & login brand panel) framing a cool, low-glare light analytical canvas (`#F4F7FA`) with crisp `1px` hairline borders and calibrated semantic risk colors.
- **Core Principles:**
  1. **Foundational Contrast:** Dark navy navigation (`#102A43` / `#0B1D30`) separates global navigation from high-density analytical tables and white cards (`#FFFFFF`).
  2. **Structural Integrity:** Compact `4px` spacing grid, `1px` borders (`#E2E8F0` / `#CBD5E1`), minimal shadows, sticky table headers.
  3. **Telemetry Typography:** `Inter` (with tabular numbers `tnum`) for UI structure paired with `JetBrains Mono` for transaction IDs, account numbers, IPs, currency figures, and UTC timestamps.

---

## 2. Color Tokens

### 2.1 Core Architecture & Structural Palette
| Token | Hex / Value | Usage |
|---|---|---|
| `canvas` / `bg-app` | `#F4F7FA` | Main workspace background |
| `surface` / `card` | `#FFFFFF` | Cards, stat tiles, data tables |
| `surface-well` | `#F8FAFC` | Table headers, input recesses, muted rows |
| `nav-root` | `#0B1D30` | Deep navy root / login brand backdrop |
| `nav-surface` | `#102A43` | Sidebar background |
| `nav-elevated` | `#1B3A57` | Selected sidebar nav item / elevated dark container |
| `nav-text-muted` | `#829AB1` | Inactive nav labels & secondary icons |
| `nav-divider` | `rgba(255, 255, 255, 0.08)` | Hairline dividers inside dark sidebar |

### 2.2 Interactive Accent
| Token | Hex | Usage |
|---|---|---|
| `primary` | `#1769AA` | Primary CTA buttons, active tabs, focus rings, active row left accent |
| `primary-hover` | `#125386` | Hover state for primary actions |
| `primary-active` | `#0D3E64` | Pressed state for primary actions |
| `primary-tint` | `#EBF4FA` | Selected table row / highlight tint |

### 2.3 Text & Border Hierarchy
| Token | Hex | Usage |
|---|---|---|
| `text-primary` | `#102A43` | Headings, primary table cell values, KPI numbers |
| `text-secondary` | `#486581` | Labels, metadata, table headers |
| `text-muted` | `#829AB1` | Placeholders, disabled labels, trailing icons |
| `border-default` | `#E2E8F0` | Standard card & container borders (`1px solid`) |
| `border-strong` | `#CBD5E1` | Input borders, table header bottom border, popover borders |
| `border-subtle` | `#EDF2F7` | Internal row hairline dividers |

### 2.4 Risk Severity & Audit Status Palette
Strictly reserved for risk attribution, fraud status badges, and system alerts:

| Severity / State | Text & Dot | Background Tint | Border |
|---|---|---|---|
| **Critical / High Risk** | `#D32F2F` | `#FEECEB` | `#FCA5A5` |
| **Warning / Medium Risk** | `#ED6C02` | `#FFF4E5` | `#FCD34D` |
| **Low Risk / Telemetry / Info** | `#0288D1` | `#E1F5FE` | `#BAE6FD` |
| **Cleared / Normal / Success** | `#2E7D32` | `#EDF7ED` | `#86EFAC` |

---

## 3. Typography

- **Primary Sans:** `Inter` (`font-feature-settings: "tnum" 1` for tabular alignment).
- **Technical Monospace:** `JetBrains Mono` (used for Transaction IDs, Account Numbers, Card Reference Tokens, IPs, Currency, UTC timestamps, and KPI numerals).
- **Mobile Display (Reference):** `Plus Jakarta Sans` (used on mobile KPI values/headings in project `14945612135767689417`).

| Scale Token | Font Family | Size | Weight | Line Height | Letter Spacing |
|---|---|---|---|---|---|
| `headline-xl` | Inter | `24px` | `600` | `32px` | `-0.015em` |
| `headline-lg` | Inter | `20px` | `600` | `28px` | `-0.01em` |
| `headline-md` | Inter | `16px` | `600` | `22px` | `-0.005em` |
| `body-default` | Inter | `13px` | `400` | `18px` | `0em` |
| `body-medium` | Inter | `13px` | `500` | `18px` | `0em` |
| `body-sm` | Inter | `12px` | `400` | `16px` | `0em` |
| `data-label` | Inter | `11px` | `600` | `14px` | `0.06em` (uppercase) |
| `mono-kpi` | JetBrains Mono | `24px` | `600` | `28px` | `-0.02em` |
| `mono-medium` | JetBrains Mono | `12px` | `500` | `16px` | `-0.01em` |
| `mono-default` | JetBrains Mono | `12px` | `400` | `16px` | `-0.01em` |
| `mono-sm` | JetBrains Mono | `11px` | `400` | `14px` | `0em` |

---

## 4. Layout, Spacing & Breakpoints

- **Base Increment:** `4px` (`0.25rem`).
- **Spacing Tokens:** `space-xs` (`0.25rem`), `space-sm` (`0.5rem`), `space-md` (`0.75rem`), `space-lg` (`1rem`), `space-xl` (`1.5rem`), `gutter` (`1rem`), `gutter-dense` (`0.75rem`), `margin` (`1.5rem`), `margin-mobile` (`1rem`).
- **Shell Geometry:**
  - **Left Navigation Sidebar:** `240px` expanded, collapsible to `64px` icon-only rail.
  - **Top Command Bar:** Search trigger (`⌘K`), time-range selector, live system/API status pill, alert notifications, user profile & Logout.
  - **Secondary Investigation Drawer:** `380px` slide-over / dockable right panel for case logs and triage.
- **Responsive Breakpoints (informed by Desktop + Mobile Reference `14945612135767689417`):**
  - **Desktop Wide (`≥ 1440px`):** 12-column grid, `240px` sidebar, inline dockable drawers.
  - **Standard Desktop (`1024px – 1439px`):** 12-column grid, collapsible sidebar, slide-over drawers.
  - **Tablet (`768px – 1023px`):** 6-column grid, 2-up metric tiles, horizontal-scroll tables with sticky ID/status columns.
  - **Mobile (`< 768px`):** 4-column grid, compact top header + off-canvas drawer or bottom navigation bar, stacked KPI tiles and audit cards replacing dense tables.

---

## 5. Elevation, Borders & Radii

- **Resting Cards & Tables:** `#FFFFFF` + `1px solid #E2E8F0` (no heavy drop shadow).
- **Elevated Popovers / Dropdowns:** `#FFFFFF` + `1px solid #CBD5E1` + `0 1px 3px rgba(16, 42, 69, 0.06), 0 4px 12px rgba(16, 42, 69, 0.04)`.
- **Modal / Triage Overlay:** Backdrop `rgba(11, 29, 48, 0.65)` with `backdrop-filter: blur(2px)`, container shadow `0 8px 24px rgba(11, 29, 48, 0.16), 0 20px 48px rgba(11, 29, 48, 0.12)`.
- **Border Radii:**
  - Inputs, buttons, dropdowns, tabs: `4px` (`0.25rem`)
  - Cards, panels, tables: `8px` (`0.5rem`)
  - Modals & floating drawers: `12px` (`0.75rem`)
  - Risk & status badges: `9999px` (pill)

---

## 6. Core Component Specs & Iconography

- **Icons:** Stitch HTML prototypes render `Material Symbols Outlined` (`20px` nav, `16px` rows/buttons), while the design system specification targets minimalist `1.5px`-stroke line icons (`lucide-react`, already installed in `frontend/`). Keep icon usage consistent via `lucide-react` or a unified icon mapping.
- **Buttons:**
  - Primary: `#1769AA` bg, `#FFFFFF` text, `32px` height (`28px` compact), `4px` radius.
  - Secondary: `#FFFFFF` bg, `1px solid #CBD5E1`, `#102A43` text.
  - Destructive: `#D32F2F` bg, `#FFFFFF` text.
- **KPI Stat Tiles:** `#FFFFFF` card, uppercase `data-label` + icon header, `mono-kpi` (`24px` `JetBrains Mono`) value, optional `2px` bottom severity accent line.
- **Risk Badges:** Pill (`9999px`), `20px` height, `6px` horizontal padding, `6px` solid status dot, `11px` uppercase `600` weight.
- **Data Tables:** `36px` sticky header (`#F8FAFC`, `1px solid #CBD5E1`), `40px` rows (`32px` compact), `#F4F7FA` hover, `#EBF4FA` selected with `2px` `#1769AA` left border.
