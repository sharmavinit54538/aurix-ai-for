import { createAsyncThunk } from "@reduxjs/toolkit";
import { leaveAssistantApi } from "@/services/leaveAssistantApi";
import type { LeaveEligibilityRequest } from "./leaveAssistantTypes";

export const fetchLeaveAssistantDashboard = createAsyncThunk(
  "leaveAssistant/fetchDashboard",
  async () => {
    return await leaveAssistantApi.getDashboard();
  },
);

export const checkLeaveEligibilityThunk = createAsyncThunk(
  "leaveAssistant/checkEligibility",
  async (payload: LeaveEligibilityRequest) => {
    return await leaveAssistantApi.checkEligibility(payload);
  },
);

export const askLeaveAssistantThunk = createAsyncThunk(
  "leaveAssistant/askQuestion",
  async (query: string) => {
    return await leaveAssistantApi.askQuestion(query);
  },
);

export const applyLeaveFromAssistantThunk = createAsyncThunk(
  "leaveAssistant/applyLeave",
  async (
    payload: {
      leave_type: string;
      start_date: string;
      end_date: string;
      reason: string;
    },
    { dispatch },
  ) => {
    const result = await leaveAssistantApi.applyLeave(payload);
    await dispatch(fetchLeaveAssistantDashboard());
    return result;
  },
);

export const reviewLeaveFromAssistantThunk = createAsyncThunk(
  "leaveAssistant/reviewLeave",
  async (
    payload: {
      leaveId: string;
      status: "APPROVED" | "REJECTED";
      rejection_reason?: string;
    },
    { dispatch },
  ) => {
    const result = await leaveAssistantApi.reviewLeave(payload.leaveId, {
      status: payload.status,
      rejection_reason: payload.rejection_reason,
    });
    await dispatch(fetchLeaveAssistantDashboard());
    return result;
  },
);

export const analyzeLeaveRequestThunk = createAsyncThunk(
  "leaveAssistant/analyzeRequest",
  async (leaveRequestId: string) => {
    return await leaveAssistantApi.analyzeLeaveRequest(leaveRequestId);
  },
);
