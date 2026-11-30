# Manager implementation report

Updated: 30 November 2026

## Implemented in this change

- The mounted `DashboardShell` and the manager dashboard now read the same manager navigation list. The list uses distinct, existing routes, including the actual team calendar route, and removes duplicate links to the same landing page.
- The standalone `ManagerSidebar` also reads that list. The active app uses `DashboardShell`.
- Dashboard quick actions now point to manager team, attendance, task, and approval pages. Asset assignment, interview scheduling, and direct team membership creation were removed from the manager quick actions.
- The shared Settings landing page filters out unauthorized cards before rendering. A manager sees My Profile, Security & MFA, and Notifications, backed by the existing sections. Other roles retain their existing permission filtering.
- The Super Admin dashboard route guard now denies HR Admin as well as Manager and other company roles. A focused regression test was added.

## Existing issues found

- The mounted manager sidebar previously contained only Dashboard; `ManagerSidebar.tsx` was unused.
- The standalone manager sidebar and dashboard link groups disagreed, including a Team Calendar link to the team directory and several duplicate destinations.
- Settings showed restricted cards, although a manager could not open them.
- Dashboard quick actions exposed asset assignment, recruitment scheduling, and direct team membership creation.
- The route guard allowed HR Admin into `/dashboard/super-admin`.
- Manager API calls use both `/manager/*` and `/managers/*`. The supplied OpenAPI contract documents the plural dashboard and team list calls, but none of the singular `/manager/*` calls.

## API and RBAC status

The bundled `openapi.json` documents `GET /api/v1/managers/dashboard` and `GET /api/v1/managers/team`, matching the existing dashboard and team list service paths. It contains **zero** `/api/v1/manager/*` paths. The manager team detail, hierarchy, attendance, leave, centralized approvals, tasks, roster, onboarding, offboarding, performance, calendar, and reports calls therefore cannot be verified as live integrations from this repository. The dashboard and team list have documented paths, but response and authorization behavior were not verified against a live backend. No endpoint was fabricated or swapped merely to avoid a 403.

Backend owners need to provide a current OpenAPI document or backend source defining the undocumented manager-scoped routes, authentication and tenant scope, reporting hierarchy rules, pagination, response schemas, workflow assignment, self-approval prevention, and mutation errors. In particular team detail/hierarchy, pending approvals and history, task and timesheet reviews, roster, onboarding/offboarding, performance, calendar, and report routes used by `managerApi.ts` need confirmation or implementation. The documented generic `/api/v1/leaves/{leave_id}/review` and `/api/v1/timesheets/{timesheet_id}/review` cannot safely be substituted without their manager authorization and workflow contracts.

Client route access is enforced by `route-guards.ts`; the Super Admin boundary was tightened. Client filtering is not a substitute for backend tenant and reporting hierarchy checks. Team isolation, cross-tenant denial, self-approval prevention, payslip isolation, and workflow transitions require authenticated backend tests; they are **not verified** here.

## Mock data and visual status

No new mock statistics or fake API responses were added. Existing manager pages still need a data and error-state audit after API contracts are supplied. The referenced design screenshot was not present in the supplied attachment directory, so pixel-level comparison was unavailable.

## Verification

- Focused routing and manager API tests: 27 passed across 3 files.
- Full TypeScript check: fails with hundreds of pre-existing errors across employee, settings, service, and test modules. The changed manager/settings/guard files had no reported diagnostics in a filtered rerun before the final shell connection.
- Production build: passed (`vite build`, 8.34 seconds); Vite reported large bundle warnings.
- Browser, mobile, theme, authentication, and multi-role end-to-end checks were not run against a live backend.

## Remaining blockers

The manager portal is **not verified production ready**. The missing manager API contract and backend authorization tests block the requested complete implementation. The repository-wide TypeScript errors also block a clean typecheck. The pages remain visible because they already exist, but their live behavior must not be treated as complete until the backend contracts and tests are supplied.
