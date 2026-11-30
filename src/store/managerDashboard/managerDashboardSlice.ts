import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { resolveDateRangeForPreset } from "@/services/managerDashboardApi";
import { managerDashboardDomainUpdated } from "./managerDashboardActions";
import {
  archiveManagerNotificationThunk,
  fetchManagerDashboardOverview,
  markManagerNotificationReadThunk,
  reviewManagerApproval,
} from "./managerDashboardThunks";
import type {
  DateRangePreset,
  DomainState,
  ManagerDashboardFilters,
  ManagerDashboardState,
} from "./managerDashboardTypes";

function emptyDomain<T>(data: T): DomainState<T> {
  return { status: "idle", data, error: null };
}

function createInitialFilters(): ManagerDashboardFilters {
  const { startDate, endDate } = resolveDateRangeForPreset("today");
  return {
    preset: "today",
    startDate,
    endDate,
    team: "all",
  };
}

export function createInitialManagerDashboardState(): ManagerDashboardState {
  return {
    scopeKey: null,
    lastFiltersKey: null,
    filters: createInitialFilters(),
    lastRefreshedAt: null,
    isRefreshing: false,
    activeReviewIds: [],
    profile: emptyDomain(null),
    summary: emptyDomain(null),
    team: emptyDomain([]),
    attendance: emptyDomain(null),
    approvals: emptyDomain({ items: [], unsupportedCategories: [] }),
    tasks: emptyDomain(null),
    timesheets: emptyDomain(null),
    performance: emptyDomain(null),
    leaves: emptyDomain(null),
    roster: emptyDomain(null),
    lifecycle: emptyDomain(null),
    calendar: emptyDomain([]),
    notifications: emptyDomain([]),
    activity: emptyDomain([]),
  };
}

const initialState: ManagerDashboardState = createInitialManagerDashboardState();

const ALL_DOMAINS = [
  "profile",
  "summary",
  "team",
  "attendance",
  "approvals",
  "timesheets",
  "performance",
  "leaves",
  "roster",
  "lifecycle",
  "calendar",
  "notifications",
  "activity",
] as const;

const managerDashboardSlice = createSlice({
  name: "managerDashboard",
  initialState,
  reducers: {
    setDateRangePreset(state, action: PayloadAction<DateRangePreset>) {
      const preset = action.payload;
      const resolved = resolveDateRangeForPreset(
        preset,
        state.filters.startDate,
        state.filters.endDate,
      );
      state.filters.preset = preset;
      state.filters.startDate = resolved.startDate;
      state.filters.endDate = resolved.endDate;
    },
    setCustomDateRange(
      state,
      action: PayloadAction<{ startDate: string; endDate: string }>,
    ) {
      state.filters.preset = "custom";
      state.filters.startDate = action.payload.startDate;
      state.filters.endDate = action.payload.endDate;
    },
    setTeamFilter(state, action: PayloadAction<string>) {
      state.filters.team = action.payload || "all";
    },
    syncScopeKey(state, action: PayloadAction<string>) {
      if (state.scopeKey && state.scopeKey !== action.payload) {
        return createInitialManagerDashboardState();
      }
    },
    resetManagerDashboard() {
      return createInitialManagerDashboardState();
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(managerDashboardDomainUpdated, (state, action) => {
        (state[action.payload.domain] as DomainState<any>) = action.payload.value;
      })
      .addCase(fetchManagerDashboardOverview.pending, (state) => {
        state.isRefreshing = true;
        for (const key of ALL_DOMAINS) {
          if (state[key].status === "idle") {
            state[key].status = "loading";
          }
        }
      })
      .addCase(fetchManagerDashboardOverview.fulfilled, (state, action) => {
        state.isRefreshing = false;
        state.lastRefreshedAt = action.payload.refreshedAt;
        state.scopeKey = action.payload.scopeKey;
        state.lastFiltersKey = action.payload.filtersKey;
      })
      .addCase(fetchManagerDashboardOverview.rejected, (state) => {
        state.isRefreshing = false;
      })
      .addCase(reviewManagerApproval.pending, (state, action) => {
        const id = action.meta.arg.id;
        if (!state.activeReviewIds.includes(id)) {
          state.activeReviewIds.push(id);
        }
      })
      .addCase(reviewManagerApproval.fulfilled, (state, action) => {
        state.activeReviewIds = state.activeReviewIds.filter(
          (id) => id !== action.payload.id,
        );
        state.approvals.data.items = state.approvals.data.items.filter(
          (item) => item.id !== action.payload.id,
        );
      })
      .addCase(reviewManagerApproval.rejected, (state, action) => {
        const id = action.meta.arg.id;
        state.activeReviewIds = state.activeReviewIds.filter((x) => x !== id);
      })
      .addCase(markManagerNotificationReadThunk.fulfilled, (state, action) => {
        state.notifications.data = state.notifications.data.map((n) =>
          n.id === action.payload ? { ...n, read: true } : n,
        );
      })
      .addCase(archiveManagerNotificationThunk.fulfilled, (state, action) => {
        state.notifications.data = state.notifications.data.filter(
          (n) => n.id !== action.payload,
        );
      });
  },
});

export const {
  setDateRangePreset,
  setCustomDateRange,
  setTeamFilter,
  syncScopeKey,
  resetManagerDashboard,
} = managerDashboardSlice.actions;

export default managerDashboardSlice.reducer;
