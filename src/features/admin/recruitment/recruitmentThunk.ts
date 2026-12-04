import { createAsyncThunk } from "@reduxjs/toolkit";
import { apiInstance } from "@/api";
import { parseApiError } from "@/api/utils";
import type { RootState } from "@/redux/store";
import type { RecruitmentDataPayload } from "./recruitmentTypes";
import type {
  Candidate,
  Interview,
  Interviewer,
  InterviewRecommendation,
  Job,
  Offer,
  ScreeningResult,
  ScreeningResultsData,
  ScreeningRun,
  Stage,
} from "./types";
import {
  extractItems,
  mapInterviewToFrontend,
  mapJobToFrontend,
  mapScreeningResultItemToFrontend,
  mapScreeningResultsToFrontend,
} from "./utils/apiMappers";
import screeningApi from "@/services/screeningApi";
import interviewApi, {
  type CancelInterviewPayload,
  type InterviewListParams,
  type RescheduleInterviewPayload,
  type RoundFeedbackPayload,
  type ScheduleInterviewPayload,
} from "@/services/interviewApi";

function isUuid(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

import recruitmentApi from "@/services/recruitmentApi";

let inFlightFetchRecruitmentPromise: Promise<RecruitmentDataPayload> | null = null;

export const fetchRecruitmentData = createAsyncThunk<
  RecruitmentDataPayload,
  { force?: boolean } | void,
  { rejectValue: string }
>(
  "recruitment/fetchData",
  async (_, thunkAPI) => {
    if (inFlightFetchRecruitmentPromise) {
      return inFlightFetchRecruitmentPromise;
    }
    inFlightFetchRecruitmentPromise = (async () => {
      try {
        return await recruitmentApi.fetchRecruitmentDashboardData();
      } finally {
        inFlightFetchRecruitmentPromise = null;
      }
    })();

    try {
      return await inFlightFetchRecruitmentPromise;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to fetch recruitment data").message);
    }
  },
  {
    condition: (arg, { getState }) => {
      if (arg?.force) return true;
      const { recruitment } = getState() as RootState;
      if (recruitment.loading || inFlightFetchRecruitmentPromise) {
        return false;
      }
      if (recruitment.lastFetchedAt && Date.now() - recruitment.lastFetchedAt < 30_000) {
        return false;
      }
      return true;
    },
  },
);

/** @deprecated Use fetchRecruitmentData */
export const fetchRecruitmentDashboard = fetchRecruitmentData;

export const fetchJobById = createAsyncThunk<Job, string, { rejectValue: string }>(
  "recruitment/fetchJobById",
  async (id, thunkAPI) => {
    try {
      const response = await apiInstance.get(`/jobs/${id}`);
      const body = response.data as { success?: boolean; data?: Record<string, unknown>; message?: string };
      if (body?.success && body.data) {
        return mapJobToFrontend(body.data);
      }
      return thunkAPI.rejectWithValue(body?.message ?? "Job not found");
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Job not found").message);
    }
  },
);

export const upsertJob = createAsyncThunk<unknown, Job, { rejectValue: string }>(
  "recruitment/upsertJob",
  async (job, thunkAPI) => {
    try {
      const minExp = job.minExperience ?? (parseInt(job.experience || "0", 10) || 0);
      const maxExp =
        job.maxExperience ??
        (job.experience?.includes("-") ? parseInt(job.experience.split("-")[1] || "", 10) || null : null);
      const empTypeMap: Record<string, string> = {
        "Full-time": "FULL_TIME",
        "Part-time": "PART_TIME",
        Contract: "CONTRACT",
        Internship: "INTERN",
        Temporary: "TEMPORARY",
        Freelance: "FREELANCE",
      };
      const payload = {
        title: job.title,
        category: job.category || undefined,
        department: job.department,
        designation: job.title,
        employment_type: empTypeMap[job.employmentType] || "FULL_TIME",
        work_mode: job.workMode === "Onsite" ? "On-site" : job.workMode || "On-site",
        currency: job.currency || "INR",
        experience_level: job.experienceLevel || undefined,
        experience_required: job.experience || undefined,
        min_experience: minExp,
        max_experience: maxExp,
        min_salary: job.salaryMin > 0 ? job.salaryMin : null,
        max_salary: job.salaryMax > 0 ? job.salaryMax : null,
        salary_visible: Boolean(job.salaryVisible),
        location: job.location,
        vacancies: job.vacancies || 1,
        job_description: job.description || "",
        responsibilities: Array.isArray(job.responsibilities)
          ? job.responsibilities.join("\n")
          : job.responsibilities,
        requirements: Array.isArray(job.requirements)
          ? job.requirements.join("\n")
          : job.requirements,
        benefits: Array.isArray(job.benefits) && job.benefits.length > 0 ? job.benefits.join("\n") : null,
        application_deadline: job.applicationDeadline || null,
        referral_enabled: Boolean(job.referralEnabled),
        referral_bonus_amount:
          job.referralEnabled && job.referralBonusAmount != null ? job.referralBonusAmount : null,
        referral_deadline: job.referralEnabled ? job.referralDeadline || null : null,
        referral_eligibility: job.referralEnabled ? job.referralEligibility || null : null,
        referral_instructions: job.referralEnabled ? job.referralInstructions || null : null,
        application_form_config: job.applicationFormConfig ?? undefined,
        status: job.status === "active" ? "PUBLISHED" : job.status.toUpperCase(),
        rounds: ["Screening", "Role Evaluation", "HR Round"],
        skills: job.skills || [],
      };

      const response = isUuid(job.id)
        ? await apiInstance.put(`/jobs/${job.id}`, payload)
        : await apiInstance.post("/jobs", payload);

      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return response.data;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to save job").message);
    }
  },
);

export const deleteJob = createAsyncThunk<string, string, { rejectValue: string }>(
  "recruitment/deleteJob",
  async (id, thunkAPI) => {
    try {
      await apiInstance.delete(`/jobs/${id}`);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return id;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to delete job").message);
    }
  },
);

export const archiveJob = createAsyncThunk<string, string, { rejectValue: string }>(
  "recruitment/archiveJob",
  async (id, thunkAPI) => {
    try {
      await apiInstance.post(`/jobs/${id}/close`);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return id;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to archive job").message);
    }
  },
);

export const duplicateJob = createAsyncThunk<string, string, { rejectValue: string }>(
  "recruitment/duplicateJob",
  async (id, thunkAPI) => {
    try {
      await apiInstance.post(`/jobs/${id}/duplicate`);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return id;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to duplicate job").message);
    }
  },
);

export const upsertCandidate = createAsyncThunk<void, Candidate, { rejectValue: string }>(
  "recruitment/upsertCandidate",
  async (candidate, thunkAPI) => {
    try {
      const [firstName, ...lastNames] = candidate.name.split(" ");
      const lastName = lastNames.join(" ") || "Candidate";
      const payload = {
        first_name: firstName,
        last_name: lastName,
        email: candidate.email,
        ...(candidate.phone?.trim() ? { phone: candidate.phone.trim() } : {}),
        ...(candidate.location?.trim() ? { location: candidate.location.trim() } : {}),
        summary: candidate.summary || "",
        skills: candidate.skills || [],
        tags: candidate.tags || [],
        years_experience: candidate.yearsExperience || 0,
        current_company: candidate.currentCompany || "",
        current_role: candidate.currentRole || "",
        expected_salary: candidate.expectedSalary || 0,
        notice_days: candidate.noticeDays || 0,
        source: candidate.source || "DIRECT",
        is_talent_pool: candidate.stage === "screening" || !candidate.jobId,
      };

      if (isUuid(candidate.id)) {
        await apiInstance.put(`/candidates/${candidate.id}`, payload);
      } else {
        await apiInstance.post("/candidates", payload);
      }

      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to save candidate").message);
    }
  },
);

export const moveStage = createAsyncThunk<
  { id: string; stage: Stage },
  { id: string; stage: Stage },
  { rejectValue: string }
>("recruitment/moveStage", async ({ id, stage }, thunkAPI) => {
  try {
    const state = thunkAPI.getState() as RootState;
    const cand = state.recruitment.candidates.find(
      (c) => c.applicationId === id || c.id === id,
    );
    const targetId = cand?.applicationId || (!cand && isUuid(id) ? id : null);

    if (!targetId || !isUuid(targetId)) {
      return thunkAPI.rejectWithValue(
        "Cannot move stage: missing valid backend application ID for this candidate.",
      );
    }

    await recruitmentApi.moveApplicationStage(targetId, { stage });
    await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    return { id, stage };
  } catch (error) {
    return thunkAPI.rejectWithValue(parseApiError(error, "Failed to move candidate stage").message);
  }
});

export const addNote = createAsyncThunk<
  { candidateId: string; text: string },
  { candidateId: string; text: string },
  { rejectValue: string }
>("recruitment/addNote", async ({ candidateId, text }, thunkAPI) => {
  try {
    await apiInstance.post("/crm/notes", { candidate_id: candidateId, note_text: text });
    await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    return { candidateId, text };
  } catch (error) {
    return thunkAPI.rejectWithValue(parseApiError(error, "Failed to add note").message);
  }
});

export const upsertInterview = createAsyncThunk<Interview, Interview, { rejectValue: string }>(
  "recruitment/upsertInterview",
  async (interview, thunkAPI) => {
    try {
      const hasBackendInterview =
        Boolean(interview.interviewId) && !interview.interviewId.startsWith("iv-");
      if (hasBackendInterview && interview.scheduledAt) {
        await interviewApi.scheduleRound(
          interview.interviewId,
          interview.roundId || interview.interviewId,
          {
            interviewer_id: interview.interviewerId || "",
            scheduled_at: interview.scheduledAt,
            duration_minutes: interview.durationMinutes || 45,
            mode: interview.mode || "ONLINE",
            meeting_url: interview.meetingUrl || undefined,
            location: interview.location || undefined,
            round_name: interview.round || undefined,
            notes: interview.notes || undefined,
          },
        );
      } else if (interview.applicationId) {
        await interviewApi.sendInterviewInvite(
          interview.applicationId,
          interview.round || "Interview",
        );
      } else {
        return thunkAPI.rejectWithValue(
          "Cannot schedule interview: missing valid interview or application ID.",
        );
      }

      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return interview;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to save interview").message);
    }
  },
);

export const upsertOffer = createAsyncThunk<Offer, Offer, { rejectValue: string }>(
  "recruitment/upsertOffer",
  async (offer, thunkAPI) => {
    try {
      const appId = offer.applicationId || offer.candidateId;
      const jDate = offer.joiningDate.includes("T")
        ? offer.joiningDate.split("T")[0]
        : offer.joiningDate;
      const expDate = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
      const payload = {
        ctc: offer.salary,
        joining_date: jDate,
        offer_expiry_date: expDate,
      };

      await apiInstance.post(`/applications/${appId}/offer`, payload);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return offer;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to save offer").message);
    }
  },
);

export const runScreening = createAsyncThunk<
  ScreeningRun,
  { jobId: string; applicationIds?: string[]; model?: string; force?: boolean },
  { rejectValue: string }
>("recruitment/runScreening", async ({ jobId, applicationIds, model, force }, thunkAPI) => {
  try {
    const res = await screeningApi.runScreening(jobId, {
      application_ids: applicationIds,
      model,
      force,
    });
    return {
      runId: res.run_id,
      status: res.status,
      completed: 0,
      total: res.total,
    };
  } catch (error) {
    return thunkAPI.rejectWithValue(parseApiError(error, "Failed to run AI screening").message);
  }
});

export const fetchScreeningResults = createAsyncThunk<
  ScreeningResultsData & { jobId: string },
  string,
  { rejectValue: string }
>("recruitment/fetchScreeningResults", async (jobId, thunkAPI) => {
  try {
    const raw = await screeningApi.getScreeningResults(jobId);
    const mapped = mapScreeningResultsToFrontend(raw);
    return {
      ...mapped,
      jobId,
    };
  } catch (error) {
    return thunkAPI.rejectWithValue(
      parseApiError(error, "Failed to fetch screening results").message,
    );
  }
});

export const submitDecision = createAsyncThunk<
  ScreeningResult,
  {
    screeningId: string;
    action: "SHORTLIST" | "REJECT" | "KEEP_REVIEW";
    reason?: string;
    jobId?: string;
  },
  { rejectValue: string }
>(
  "recruitment/submitDecision",
  async ({ screeningId, action, reason, jobId }, thunkAPI) => {
    try {
      const res = await screeningApi.submitDecision(screeningId, {
        action,
        reason,
      });

      if (res?.data) {
        const mapped = mapScreeningResultItemToFrontend(res.data as unknown as Record<string, unknown>);
        if (jobId) {
          thunkAPI.dispatch(fetchScreeningResults(jobId)).catch(() => {});
        }
        return mapped;
      }

      if (jobId) {
        await thunkAPI.dispatch(fetchScreeningResults(jobId));
      }

      return {
        id: screeningId,
        screeningId,
        applicationId: "",
        candidateId: "",
        candidateName: "",
        status: "COMPLETED",
        error: null,
        decision: action === "SHORTLIST" ? "SHORTLIST" : action === "REJECT" ? "REJECT" : "REVIEW",
        confidence: 0,
        matchScore: 0,
        strengths: [],
        weaknesses: [],
        missingSkills: [],
        redFlags: [],
        greenFlags: [],
        hiringRecommendation: "",
        hrNotes: "",
        questionsToAsk: [],
        modelUsed: "",
        screenedAt: null,
        humanDecision: action,
        humanDecisionBy: null,
        humanDecisionReason: reason || null,
        humanDecidedAt: new Date().toISOString(),
      };
    } catch (error) {
      return thunkAPI.rejectWithValue(
        parseApiError(error, "Failed to submit screening decision").message,
      );
    }
  },
);

export const fetchInterviews = createAsyncThunk<
  { items: Interview[]; total: number; page: number; limit: number },
  InterviewListParams | void,
  { rejectValue: string }
>(
  "recruitment/fetchInterviews",
  async (params, thunkAPI) => {
    try {
      const res = await interviewApi.getInterviews(params || {});
      const itemsRaw = extractItems(res);
      const items = itemsRaw.map(mapInterviewToFrontend);
      const total =
        res && typeof res === "object" && "total" in res && typeof res.total === "number"
          ? res.total
          : items.length;
      const page =
        res && typeof res === "object" && "page" in res && typeof res.page === "number"
          ? res.page
          : params?.page || 1;
      const limit =
        res && typeof res === "object" && "limit" in res && typeof res.limit === "number"
          ? res.limit
          : params?.limit || 50;

      return { items, total, page, limit };
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to fetch interviews").message);
    }
  },
);

export const fetchInterviewers = createAsyncThunk<
  Interviewer[],
  void,
  { rejectValue: string }
>(
  "recruitment/fetchInterviewers",
  async (_, thunkAPI) => {
    try {
      return await interviewApi.getInterviewers();
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to fetch interviewers").message);
    }
  },
);

export const scheduleInterviewRound = createAsyncThunk<
  unknown,
  { interviewId: string; roundId: string; payload: ScheduleInterviewPayload },
  { rejectValue: string }
>(
  "recruitment/scheduleInterviewRound",
  async ({ interviewId, roundId, payload }, thunkAPI) => {
    try {
      const res = await interviewApi.scheduleRound(interviewId, roundId, payload);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return res;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to schedule interview").message);
    }
  },
);

export const rescheduleInterviewSchedule = createAsyncThunk<
  unknown,
  { scheduleId: string; payload: RescheduleInterviewPayload },
  { rejectValue: string }
>(
  "recruitment/rescheduleInterviewSchedule",
  async ({ scheduleId, payload }, thunkAPI) => {
    try {
      const res = await interviewApi.rescheduleSchedule(scheduleId, payload);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return res;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to reschedule interview").message);
    }
  },
);

export const cancelInterviewSchedule = createAsyncThunk<
  unknown,
  { scheduleId: string; payload: CancelInterviewPayload },
  { rejectValue: string }
>(
  "recruitment/cancelInterviewSchedule",
  async ({ scheduleId, payload }, thunkAPI) => {
    try {
      const res = await interviewApi.cancelSchedule(scheduleId, payload);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return res;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to cancel interview").message);
    }
  },
);

export const sendInterviewReminder = createAsyncThunk<
  unknown,
  string,
  { rejectValue: string }
>(
  "recruitment/sendInterviewReminder",
  async (scheduleId, thunkAPI) => {
    try {
      const res = await interviewApi.sendReminder(scheduleId);
      return res;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to send interview reminder").message);
    }
  },
);

export const markInterviewNoShow = createAsyncThunk<
  unknown,
  string,
  { rejectValue: string }
>(
  "recruitment/markInterviewNoShow",
  async (scheduleId, thunkAPI) => {
    try {
      const res = await interviewApi.markNoShow(scheduleId);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return res;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to mark interview as no-show").message);
    }
  },
);

export const submitRoundFeedback = createAsyncThunk<
  unknown,
  {
    roundId: string;
    action: "pass" | "reject" | "hold" | InterviewRecommendation;
    payload: RoundFeedbackPayload;
  },
  { rejectValue: string }
>(
  "recruitment/submitRoundFeedback",
  async ({ roundId, action, payload }, thunkAPI) => {
    try {
      const res = await interviewApi.submitRoundFeedback(roundId, action, payload);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return res;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to submit interview feedback").message);
    }
  },
);

export const sendInterviewInvite = createAsyncThunk<
  unknown,
  { applicationId: string; roundNames?: string },
  { rejectValue: string }
>(
  "recruitment/sendInterviewInvite",
  async ({ applicationId, roundNames }, thunkAPI) => {
    try {
      const res = await interviewApi.sendInterviewInvite(applicationId, roundNames);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return res;
    } catch (error) {
      return thunkAPI.rejectWithValue(parseApiError(error, "Failed to send interview invite").message);
    }
  },
);



export const deleteCandidate = createAsyncThunk<string, string, { rejectValue: string }>(
  "recruitment/deleteCandidate",
  async (id, thunkAPI) => {
    try {
      await recruitmentApi.deleteCandidate(id);
      await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
      return id;
    } catch (error) {
      return thunkAPI.rejectWithValue(
        parseApiError(error, "Failed to delete candidate").message,
      );
    }
  },
);

export const bulkMoveApplications = createAsyncThunk<
  unknown,
  { applicationIds: string[]; stage: Stage; notes?: string },
  { rejectValue: string }
>("recruitment/bulkMoveApplications", async ({ applicationIds, stage, notes }, thunkAPI) => {
  try {
    const res = await recruitmentApi.bulkMoveApplications({
      application_ids: applicationIds,
      stage,
      notes,
    });
    await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    return res;
  } catch (error) {
    return thunkAPI.rejectWithValue(
      parseApiError(error, "Failed to bulk move applications").message,
    );
  }
});

export const bulkTagApplications = createAsyncThunk<
  unknown,
  { applicationIds: string[]; tags: string[] },
  { rejectValue: string }
>("recruitment/bulkTagApplications", async ({ applicationIds, tags }, thunkAPI) => {
  try {
    const res = await recruitmentApi.bulkTagApplications({
      application_ids: applicationIds,
      tags,
    });
    await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    return res;
  } catch (error) {
    return thunkAPI.rejectWithValue(
      parseApiError(error, "Failed to tag applications").message,
    );
  }
});

export const acceptOffer = createAsyncThunk<
  unknown,
  { offerId: string; notes?: string },
  { rejectValue: string }
>("recruitment/acceptOffer", async ({ offerId, notes }, thunkAPI) => {
  try {
    const res = await recruitmentApi.acceptOffer(offerId, notes ? { notes } : {});
    await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    return res;
  } catch (error) {
    return thunkAPI.rejectWithValue(parseApiError(error, "Failed to accept offer").message);
  }
});

export const rejectOffer = createAsyncThunk<
  unknown,
  { offerId: string; reason?: string },
  { rejectValue: string }
>("recruitment/rejectOffer", async ({ offerId, reason }, thunkAPI) => {
  try {
    const res = await recruitmentApi.rejectOffer(offerId, reason ? { reason } : {});
    await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    return res;
  } catch (error) {
    return thunkAPI.rejectWithValue(parseApiError(error, "Failed to reject offer").message);
  }
});

export const convertApplication = createAsyncThunk<
  unknown,
  { applicationId: string; payload?: Record<string, unknown> },
  { rejectValue: string }
>("recruitment/convertApplication", async ({ applicationId, payload }, thunkAPI) => {
  try {
    const res = await recruitmentApi.convertApplication(applicationId, payload);
    await thunkAPI.dispatch(fetchRecruitmentData({ force: true }));
    return res;
  } catch (error) {
    return thunkAPI.rejectWithValue(
      parseApiError(error, "Failed to convert candidate to employee").message,
    );
  }
});
