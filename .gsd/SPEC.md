# Payroll API Integration and Stabilization

Status: FINALIZED

## Objective
Complete the remaining payroll module API integrations and P0/P1 fixes described in the user's pasted task, across the `apiofc360-dev` backend and `aurix-ai-for-main` frontend.

## Scope and constraints
- Modify payroll module code only.
- Preserve the integrations explicitly marked complete in the request.
- Verify backend contracts before adding or changing frontend API methods.
- Use the shared API client and real backend responses; do not add mock data or raw `fetch()` calls.
- Include idempotency keys on the financial mutations listed in the request.
- Keep the existing UI and add only the controls, states, and error details required by the integrations.
- Execute one requested phase at a time, verify it, report its results, and stop before the next phase.

## Acceptance
- Phase 0 removes the duplicate payroll v2 router mount and the two stale "pending backend" messages, with verification evidence.
- Later phases are completed only after an explicit phase-by-phase report and continuation, following the detailed user-provided requirements.
