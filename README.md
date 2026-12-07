# SchoolFlow — Intelligent School Timetable & Proxy Management System

A multi-tenant SaaS web application for school Principals, Timetable Administrators, and Teachers to configure school structures dynamically, automatically generate constraint-optimized timetables, manually fine-tune schedules, and resolve teacher absences via a global intelligent proxy allocation engine.

## Architecture

- **`shared/` (`@schoolflow/shared`)**: Pure TypeScript domain models, Zod validation schemas, and database/UI-independent algorithms:
  - `generateSchoolTimetable` — Constraint-satisfaction + soft-optimization timetable engine with hard/soft constraints and conflict diagnostics.
  - `validateTimetable` — Real-time hard constraint and weekly capacity validator.
  - `computeGlobalProxyPlan` — Global multi-absence proxy allocator respecting configurable priority rules, category eligibility, availability, and daily/consecutive workload limits.
  - `calculateConfigImpact` — Configuration change impact previewer.
- **`server/` (`@schoolflow/server`)**: Express.js + TypeScript REST API with RBAC (`principal`, `timetable_admin`, `teacher`), multi-tenant `school_id` isolation, transactional proxy locking, Excel/CSV/PDF report exports, and pluggable persistence:
  - **Supabase PostgreSQL + Auth + RLS** (`supabase/migrations/001_initial_schema.sql`, `002_rls_policies.sql`, `003_rpc_functions.sql`) when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured.
  - **Local Relational SQLite** (`node:sqlite`, stored at `./data/schoolflow.db`) automatically used in development when Supabase environment variables are not set.
- **`client/` (`@schoolflow/client`)**: React 19, TypeScript, Tailwind CSS v4, TanStack Query, React Router, and Lucide Icons.

## Quick Start

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4050/api`

### Demo Accounts (Seeded Automatically on First Run)
- **Platform Super Admin**: `superadmin@schoolflow.io` / `SuperAdmin@1234` (leave school code blank; manages all schools, 7-day trials, Monthly/Annual plans, payments, and cross-school Principal activity — hidden from schools)
- **Principal (Oakridge International Academy)**: `principal@oakridge.edu` / `Demo@1234` (school code: `oakridge`)
- **Timetable Admin (Oakridge)**: `admin@oakridge.edu` / `Demo@1234` (school code: `oakridge`)
- **Teacher (Oakridge — Math)**: `ananya@oakridge.edu` / `Demo@1234` (school code: `oakridge`)
- **Principal (Horizon Public School — Tenant Isolation Demo)**: `principal@horizon.edu` / `Demo@1234` (school code: `horizon`)

### Key Capabilities
- **7-Day Trial & Monthly / Full-Year Subscriptions**: Every newly registered school receives an automatic 7-day free trial; only the Platform Super Admin can view/manage plans, record payments, activate Monthly or Full-Year subscriptions, suspend schools, or inspect activity across all schools.
- **Old Teacher Timetable Image Upload (OCR)**: Principals can upload photos/scans of old teacher timetables in **Timetable → Upload Timetable Image**, extract classes/periods/subjects via `tesseract.js` OCR, review/edit, and import directly into the active timetable for immediate Proxy Management usage.
- **Custom Principal Proxy Rules**: Principals can define custom condition/action proxy rules (category, designation, period number, class level group, daily load, subject match) in **Configuration → Proxy Rules**.

You can also click **Register New School** on the sign-in page to create a completely blank school from scratch.

## Connecting Supabase PostgreSQL

1. Create a Supabase project and run the SQL scripts in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_rpc_functions.sql`
2. Copy `.env.example` to `.env` and populate:
   ```env
   DATA_PROVIDER=supabase
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   JWT_SECRET=your-strong-secret
   ```
3. Run `npm run build` and start the server (`npm start --workspace=server`).

## Testing & Verification

```bash
npm test       # Runs unit and end-to-end API integration tests (Vitest)
npm run build  # Builds shared, server, and client production bundles
```
