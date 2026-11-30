# Manager RBAC Matrix

## Role Definitions

| Role | Code | Description | Can Access Manager Portal |
|------|------|-------------|--------------------------|
| Super Admin | `super_admin` | Platform owner, multi-tenant | ❌ (separate portal) |
| HR Admin | `hr_admin` | Organization HR operations | ✅ (full access) |
| Manager | `manager` | Team/Department management | ✅ (own team only) |
| Employee | `employee` | Self-service only | ❌ |
| IT Admin | `it_admin` | Technical operations | ❌ |
| Executive | `executive` | Business intelligence | ❌ |
| Recruiter | `recruiter` | Talent acquisition | ❌ |

## Route Access Matrix

| Route | super_admin | hr_admin | manager | employee | it_admin | executive | recruiter |
|-------|-------------|----------|---------|----------|----------|-----------|-----------|
| `/dashboard/manager` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/team` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/attendance` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/leaves` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/approvals` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/performance` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/calendar` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/reports` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/tasks` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/timesheets` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/roster` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/onboarding` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| `/dashboard/manager/offboarding` | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |

## Feature-Level Permissions

### Team Management
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| View all employees | ✅ | ✅ (own team) | Manager sees direct + indirect reports |
| Employee profile drawer | ✅ | ✅ | |
| Reporting hierarchy | ✅ | ✅ | |
| Export team data | ✅ | ✅ | |
| Add team member | ✅ | ✅ (with approval) | Backend enforces |

### Attendance
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| Daily attendance view | ✅ | ✅ (own team) | |
| Weekly/monthly analytics | ✅ | ✅ | |
| Attendance regularization approve/reject | ✅ | ✅ | |
| Shift schedule view | ✅ | ✅ | |
| Shift change requests approve/reject | ✅ | ✅ | |
| Export attendance | ✅ | ✅ | |

### Leave Management
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| Leave requests (team) | ✅ | ✅ | |
| Leave calendar | ✅ | ✅ | |
| Leave history | ✅ | ✅ | |
| Leave balances | ✅ (all) | ✅ (team only) | Manager cannot see org-wide balances |
| Approve/reject leave | ✅ | ✅ | |
| Cancel approved leave (future) | ✅ | ✅ | |

### Approvals Center
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| Leave approvals | ✅ | ✅ | |
| Attendance approvals | ✅ | ✅ | |
| Expense approvals | ✅ | ✅ | If configured |
| Travel approvals | ✅ | ✅ | If configured |
| Timesheet approvals | ✅ | ✅ | |
| WFH approvals | ✅ | ✅ | If configured |
| Shift change approvals | ✅ | ✅ | |

### Performance
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| Team performance overview | ✅ | ✅ | |
| Goals & OKRs | ✅ | ✅ | |
| Performance reviews | ✅ | ✅ | |
| Employee feedback | ✅ | ✅ | |
| Training assignments | ✅ | ✅ | |
| 1-on-1 meetings | ✅ | ✅ | |
| Export performance data | ✅ | ✅ | |

### Calendar
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| Team leave events | ✅ | ✅ | |
| Holiday events | ✅ | ✅ | |
| Shift events | ✅ | ✅ | |
| Meeting events | ✅ | ✅ | If available |
| Birthday/Anniversary | ✅ | ✅ | |
| Export calendar | ✅ | ✅ | |

### Reports
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| Attendance reports | ✅ | ✅ | |
| Absenteeism reports | ✅ | ✅ | |
| Late arrival reports | ✅ | ✅ | |
| Leave utilization | ✅ | ✅ | |
| Productivity reports | ✅ | ✅ | |
| Overtime reports | ✅ | ✅ | |
| Timesheet reports | ✅ | ✅ | |
| Performance reports | ✅ | ✅ | |
| Approval turnaround | ✅ | ✅ | |
| CSV/PDF export | ✅ | ✅ | |

### Workforce Operations
| Feature | hr_admin | manager | Notes |
|---------|----------|---------|-------|
| Tasks & assignments | ✅ | ✅ | |
| Timesheet approval | ✅ | ✅ | |
| Roster management | ✅ | ✅ | |
| Team onboarding | ✅ | ✅ | |
| Team offboarding | ✅ | ✅ | |

### My Workspace (Self-Service)
| Feature | hr_admin | manager | employee | Notes |
|---------|----------|---------|----------|-------|
| My Attendance | ✅ | ✅ | ✅ | |
| My Leaves | ✅ | ✅ | ✅ | |
| My Payslips | ✅ | ✅ | ✅ | |
| My Documents | ✅ | ✅ | ✅ | |
| My Assets | ✅ | ✅ | ✅ | |
| My Expenses | ✅ | ✅ | ✅ | |
| My Profile | ✅ | ✅ | ✅ | |

## Data Access Boundaries

### Manager Data Scope
```
Manager (Team Lead)
├── Direct Reports (Team Members)
│   ├── Attendance Records
│   ├── Leave Requests & Balances
│   ├── Performance Data
│   ├── Tasks & Assignments
│   ├── Timesheets
│   ├── Onboarding Status
│   ├── Offboarding Status
│   └── Roster Assignments
└── Indirect Reports (via hierarchy)
    ├── Summary metrics only
    └── No sensitive data (salary, bank details, etc.)
```

### HR Admin Data Scope
```
HR Admin
├── All Employees (org-wide)
│   ├── All above data
│   ├── Salary/Compensation (payroll module)
│   ├── Bank Details (payroll module)
│   ├── Full Leave Balances
│   ├── All Approval Types
│   └── Org-wide Reports
└── Departments/Teams Management
```

### Forbidden for Manager
- ❌ Other department's employee details
- ❌ Salary/compensation data
- ❌ Bank account details
- ❌ Organization-wide payroll
- ❌ Global company settings
- ❌ User role management (create Super Admin, HR Admin)
- ❌ Platform revenue/subscription data
- ❌ Statutory compliance settings
- ❌ Other tenant's data (multi-tenant isolation)
- ❌ Approve own requests (unless backend policy allows)

## Route Guards Implementation

### File: `src/lib/route-guards.ts`

```typescript
// Manager portal access
"/dashboard/manager": ["manager", "hr_admin"],
"/dashboard/manager/team": ["manager", "hr_admin"],
"/dashboard/manager/attendance": ["manager", "hr_admin"],
"/dashboard/manager/leaves": ["manager", "hr_admin"],
"/dashboard/manager/approvals": ["manager", "hr_admin"],
"/dashboard/manager/performance": ["manager", "hr_admin"],
"/dashboard/manager/calendar": ["manager", "hr_admin"],
"/dashboard/manager/reports": ["manager", "hr_admin"],
"/dashboard/manager/tasks": ["manager", "hr_admin"],
"/dashboard/manager/timesheets": ["manager", "hr_admin"],
"/dashboard/manager/roster": ["manager", "hr_admin"],
"/dashboard/manager/onboarding": ["manager", "hr_admin"],
"/dashboard/manager/offboarding": ["manager", "hr_admin"],
```

### Super Admin Boundary
```typescript
// Super Admin cannot access company operational routes
if (isSuperAdmin(role)) {
  if (pathname.startsWith("/dashboard/manager")) {
    return { allowed: false, redirectPath: "/dashboard/super-admin" };
  }
}
```

## API-Level Authorization

### Backend Enforcement (Required)
All manager endpoints must verify:
1. Valid access token
2. Role is `manager` or `hr_admin`
3. Employee belongs to manager's authorized hierarchy
4. Tenant isolation (multi-tenant)

### Example Backend Check
```python
# Pseudocode for backend authorization
def check_manager_access(user, target_employee_id):
    if user.role == "hr_admin":
        return True  # HR Admin sees all
    
    if user.role == "manager":
        # Check if target is in manager's hierarchy
        return target_employee_id in get_manager_hierarchy(user.id)
    
    return False
```

## Frontend Permission Checks

### Sidebar Visibility
```typescript
// src/features/portal/manager/ManagerSidebar.tsx
const MANAGER_NAV_SECTIONS = [
  { title: "Team Management", roles: ["manager", "hr_admin"] },
  { title: "Attendance", roles: ["manager", "hr_admin"] },
  { title: "Leave Management", roles: ["manager", "hr_admin"] },
  { title: "Approvals", roles: ["manager", "hr_admin"] },
  { title: "Performance", roles: ["manager", "hr_admin"] },
  { title: "Workforce Operations", roles: ["manager", "hr_admin"] },
  { title: "Reports", roles: ["manager", "hr_admin"] },
  { title: "My Workspace", roles: ["manager", "hr_admin", "employee"] },
]
```

### Component-Level Checks
```typescript
// Hide HR-only features from Manager
{userRole === "hr_admin" && (
  <MenuItem>All Employee Balances</MenuItem>
)}

// Manager sees only team balances
{userRole === "manager" && (
  <MenuItem>Team Leave Balances</MenuItem>
)}
```

## Error Responses

### 403 Forbidden
```json
{
  "success": false,
  "message": "Insufficient permissions to access this resource",
  "code": "FORBIDDEN"
}
```
Frontend redirects to `/dashboard/forbidden` with reason.

### 401 Unauthorized
Triggers automatic token refresh. If refresh fails, redirects to `/login`.

### 404 Not Found
For employee data not in manager's scope, returns 404 to prevent enumeration.

### 409 Conflict
For duplicate approval actions (already approved/rejected).

### 422 Unprocessable Entity
For validation errors (missing rejection reason, invalid dates).

## Testing Checklist

- [ ] Manager can access all `/dashboard/manager/*` routes
- [ ] Manager cannot access `/dashboard/super-admin/*`
- [ ] Manager cannot access `/dashboard/payroll/*` (except payslips)
- [ ] Manager cannot access `/dashboard/hr/*`
- [ ] Manager sees only own team members
- [ ] Manager cannot view other department employees
- [ ] Manager cannot approve own leave request
- [ ] HR Admin sees all employees
- [ ] Super Admin redirected to platform dashboard
- [ ] Employee redirected to `/dashboard/employee`
- [ ] Invalid token redirects to login
- [ ] Expired token triggers refresh
- [ ] Multi-tenant isolation enforced