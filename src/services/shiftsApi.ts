import { getShifts as getShiftsCanonical, getShiftById } from "./attendance/shiftsApi";
import type { Shift as CanonicalShift } from "./attendance/types";

export interface Shift {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  break_duration_minutes?: number;
  working_days?: string[];
  description?: string;
  status?: string;
}

export interface ShiftsListResponse {
  items: Shift[];
  total: number;
  page: number;
  limit: number;
}

function toLegacyShift(s: CanonicalShift): Shift {
  return {
    id: s.id,
    name: s.name,
    start_time: s.start_time,
    end_time: s.end_time,
    break_duration_minutes: s.break_duration_minutes,
    working_days: s.working_days,
    description: s.description,
    status: s.is_active ? "active" : "inactive",
  };
}

export const shiftsApi = {
  getShifts: async (params?: { limit?: number; search?: string }): Promise<ShiftsListResponse> => {
    const res = await getShiftsCanonical(params);
    return {
      items: res.items.map(toLegacyShift),
      total: res.total,
      page: res.page,
      limit: res.limit,
    };
  },

  getShift: async (id: string): Promise<Shift> => {
    const shift = await getShiftById(id);
    return toLegacyShift(shift);
  },
};

export default shiftsApi;