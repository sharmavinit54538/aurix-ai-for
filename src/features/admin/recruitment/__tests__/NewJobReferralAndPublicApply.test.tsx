import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import recruitmentReducer from "../recruitmentSlice";
import { NewJobPage } from "../pages/NewJobPage";
import { CandidateJobApplicationPage } from "@/pages/CandidateJobApplicationPage";
import { EmployeeReferralsView } from "@/features/portal/employee/components/EmployeeReferralsView";
import { RECRUITMENT_MODULES_LIST } from "../constants/modules";
import { checkRouteAccess } from "@/lib/route-guards";
import { departmentsApi } from "@/services/departmentsApi";
import { recruitmentApi } from "@/services/recruitmentApi";

const navigateMock = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => navigateMock,
  useParams: () => ({ ukey: "ukey-acc-2026" }),
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn(async () => "data:image/png;base64,ZmFrZXBuZw=="),
    toString: vi.fn(async () => "<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
  },
}));

vi.mock("@/components/ui/select", () => {
  const Ctx = React.createContext<{ value?: string; onValueChange?: (v: string) => void }>({});
  return {
    Select: ({ value, onValueChange, children }: any) => (
      <Ctx.Provider value={{ value, onValueChange }}>
        <div data-value={value}>{children}</div>
      </Ctx.Provider>
    ),
    SelectTrigger: ({ children, ...props }: any) => (
      <button type="button" {...props}>
        {children}
      </button>
    ),
    SelectValue: ({ placeholder }: any) => {
      const ctx = React.useContext(Ctx);
      return <span>{ctx.value || placeholder}</span>;
    },
    SelectContent: ({ children }: any) => <div>{children}</div>,
    SelectItem: ({ value, children }: any) => {
      const ctx = React.useContext(Ctx);
      return (
        <button
          type="button"
          data-select-item={value}
          onClick={() => ctx.onValueChange?.(value)}
        >
          {children}
        </button>
      );
    },
  };
});

function createStore() {
  return configureStore({
    reducer: { recruitment: recruitmentReducer },
  });
}

describe("Simplified Recruitment, Universal Jobs, Public Apply & Referrals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText: vi.fn(async () => undefined) },
      configurable: true,
    });
  });

  it("removes legacy Copilot, Requisition Summary, hardcoded tech skills, and Analytics module tile", async () => {
    vi.spyOn(departmentsApi, "getDepartments").mockResolvedValue({
      items: [
        { id: "d1", name: "Finance" },
        { id: "d2", name: "Logistics" },
      ],
      total: 2,
      page: 1,
      limit: 100,
    });

    render(
      <Provider store={createStore()}>
        <NewJobPage />
      </Provider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Finance")).toBeInTheDocument();
    });

    // Legacy Copilot & sidebars & arbitrary defaults must not exist
    expect(screen.queryByText(/OFC360 Copilot/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Requisition Summary/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/AI Autofill Role/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Custom AI Instruction/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Quick Adjustments/i)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("800000")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("1600000")).not.toBeInTheDocument();

    // Only one AI button present & 3 distribution options (Public URL, Referral, QR Code) without form fields builder
    expect(screen.getByRole("button", { name: /Generate JD with AI/i })).toBeInTheDocument();
    expect(screen.queryByText(/Public Application Form Fields/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Public URL, Referral & QR Code/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Public URL/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Referral/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. QR Code/i)).toBeInTheDocument();

    // Recruitment Analytics tile removed from modules hub list
    expect(
      RECRUITMENT_MODULES_LIST.some(
        (m) => m.id === "analytics" || m.title.includes("Recruitment Analytics"),
      ),
    ).toBe(false);
  });

  it("supports creating & publishing a non-technical Accountant job and generates Public URL, Referral, and QR Code", async () => {
    vi.spyOn(departmentsApi, "getDepartments").mockResolvedValue({
      items: [
        { id: "d-fin", name: "Finance" },
        { id: "d-hr", name: "Human Resources" },
      ],
      total: 2,
      page: 1,
      limit: 100,
    });

    const genSpy = vi.spyOn(recruitmentApi, "generateJobDescription").mockResolvedValue({
      title: "Accountant",
      formatted_jd: "## Job Overview\nManage GST filings, bookkeeping, and statutory financial reporting.",
      benefits: [],
    });

    const createSpy = vi.spyOn(recruitmentApi, "createJob").mockResolvedValue({
      id: "11111111-1111-1111-1111-111111111111",
      title: "Accountant",
      public_url: "https://www.ofc360.com/jobs/apply/ukey-acc-2026",
      unique_key: "ukey-acc-2026",
    });

    vi.spyOn(recruitmentApi, "getSourcingLink").mockResolvedValue({
      apply_url: "https://www.ofc360.com/jobs/apply/ukey-acc-2026",
      unique_key: "ukey-acc-2026",
    });

    vi.spyOn(recruitmentApi, "getMyReferralLink").mockResolvedValue({
      job_id: "11111111-1111-1111-1111-111111111111",
      job_title: "Accountant",
      referral_code: "REFACC26",
      referral_url: "https://www.ofc360.com/jobs/apply/ukey-acc-2026?ref=REFACC26",
    });

    vi.spyOn(recruitmentApi, "getJobQr").mockResolvedValue({
      apply_url: "https://www.ofc360.com/jobs/apply/ukey-acc-2026",
      unique_key: "ukey-acc-2026",
      qr_data_url: "data:image/png;base64,ZmFrZXBuZw==",
      qr_svg: "<svg></svg>",
    });

    vi.spyOn(recruitmentApi, "fetchRecruitmentDashboardData").mockResolvedValue({
      jobs: [],
      candidates: [],
      interviews: [],
      offers: [],
    });

    render(
      <Provider store={createStore()}>
        <NewJobPage />
      </Provider>,
    );

    await waitFor(() => expect(screen.getByText("Finance")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Job Title/i), {
      target: { value: "Accountant" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Finance & Accounting" }));
    fireEvent.click(screen.getByRole("button", { name: "Finance" }));
    fireEvent.change(screen.getByLabelText(/Job Location/i), {
      target: { value: "Mumbai, Maharashtra" },
    });

    // Referral option is enabled by default; optional bonus & rules expand on demand
    expect(screen.queryByLabelText(/Referral Bonus Amount/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Configure referral bonus & guidelines/i }));
    expect(screen.getByLabelText(/Referral Bonus Amount/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Referral Bonus Amount/i), {
      target: { value: "10000" },
    });

    // Generate non-technical JD via single AI button
    fireEvent.click(screen.getByRole("button", { name: /Generate JD with AI/i }));
    await waitFor(() => {
      expect(genSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          job_title: "Accountant",
          category: "Finance & Accounting",
          department: "Finance",
          company_benefits: undefined,
        }),
        expect.any(AbortSignal),
        expect.any(Function),
      );
      expect(screen.getByRole("button", { name: /Regenerate JD/i })).toBeInTheDocument();
    });

    // Publish Job -> generates Public URL, Referral Link, and QR Code + opens Success Dialog
    fireEvent.click(screen.getByRole("button", { name: /Publish Job/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Accountant",
          category: "Finance & Accounting",
          department: "Finance",
          location: "Mumbai, Maharashtra",
          referral_enabled: true,
          referral_bonus_amount: 10000,
          status: "PUBLISHED",
        }),
      );
      expect(screen.getByText("Job Published Successfully")).toBeInTheDocument();
      expect(
        screen.getAllByText("https://www.ofc360.com/jobs/apply/ukey-acc-2026").length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        screen.getAllByText("https://www.ofc360.com/jobs/apply/ukey-acc-2026?ref=REFACC26").length,
      ).toBeGreaterThanOrEqual(1);
      expect(screen.getByRole("button", { name: /Open QR Code & Share/i, hidden: true })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Download QR Code as PNG/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Download QR Code as SVG/i })).toBeInTheDocument();
    });
  });

  it("renders public job application form with hidden/visible salary rules and submits unauthenticated application", async () => {
    window.history.replaceState({}, "", "/jobs/apply/ukey-acc-2026?ref=REFABC123");

    vi.spyOn(recruitmentApi, "getPublicCareerByUkey").mockResolvedValue({
      id: "job-1",
      title: "Delivery Executive",
      slug: "delivery-executive",
      category: "Logistics & Delivery",
      department: "Operations",
      employment_type: "CONTRACT",
      work_mode: "Field-based",
      currency: "INR",
      salary_visible: false,
      min_salary: 250000,
      max_salary: 350000,
      location: "Delhi NCR",
      job_description: "## Job Overview\nCoordinate last-mile deliveries on assigned routes.",
      referral_enabled: true,
      application_form_config: { skills: "optional", linkedin: "hidden", cover_letter: "optional" },
      company_name: "Acme Logistics",
      company_logo_url: null,
    });

    const applySpy = vi.spyOn(recruitmentApi, "applyPublicCareerByUkey").mockResolvedValue({
      id: "app-9876",
    });

    render(<CandidateJobApplicationPage />);

    await waitFor(() => {
      expect(screen.getByText("Delivery Executive")).toBeInTheDocument();
      expect(screen.getByText("Acme Logistics")).toBeInTheDocument();
    });

    // Hidden salary must not appear; referral badge visible; LinkedIn hidden by config
    expect(screen.queryByText(/250,000/)).not.toBeInTheDocument();
    expect(screen.getByText(/Employee Referral Link/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/LinkedIn Profile/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "Rohan Mehta" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "rohan@example.com" } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: "+919876543210" } });
    fireEvent.change(screen.getByLabelText(/Current Location/i), { target: { value: "Noida" } });
    fireEvent.change(screen.getByLabelText(/Total Experience/i), { target: { value: "1" } });

    const fileInput = screen.getByLabelText(/Resume Upload/i) as HTMLInputElement;
    const pdf = new File(["%PDF-1.4\nresume"], "rohan-resume.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [pdf] } });

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /Submit Application/i }));

    await waitFor(() => {
      expect(applySpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Application Submitted")).toBeInTheDocument();
      expect(screen.getByText("app-9876")).toBeInTheDocument();
    });
  });

  it("renders Employee Referrals portal and enforces RBAC boundaries", async () => {
    vi.spyOn(recruitmentApi, "getReferralJobs").mockResolvedValue([
      {
        id: "job-ref-1",
        title: "Sales Executive",
        department: "Sales",
        location: "Pune",
        work_mode: "On-site",
        currency: "INR",
        referral_bonus_amount: 12000,
      },
    ]);
    vi.spyOn(recruitmentApi, "getMyReferrals").mockResolvedValue({
      items: [
        {
          id: "ref-1",
          candidate_name: "Priya Nair",
          candidate_email: "priya@example.com",
          job_title: "Sales Executive",
          status: "SHORTLISTED",
          reward_amount: 12000,
          reward_status: "PENDING",
          bonus_eligible: true,
        },
      ],
    });
    const linkSpy = vi.spyOn(recruitmentApi, "getMyReferralLink").mockResolvedValue({
      job_id: "job-ref-1",
      job_title: "Sales Executive",
      referral_code: "OPQREF01",
      referral_url: "https://www.ofc360.com/jobs/apply/pub-sales?ref=OPQREF01",
    });

    render(<EmployeeReferralsView />);

    await waitFor(() => {
      expect(screen.getAllByText("Sales Executive").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText("Priya Nair")).toBeInTheDocument();
      expect(screen.getByText("SHORTLISTED")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Copy Referral Link/i }));
    await waitFor(() => {
      expect(linkSpy).toHaveBeenCalledWith("job-ref-1");
    });

    // Frontend RBAC checks
    expect(checkRouteAccess("/dashboard/employee/referrals", "employee").allowed).toBe(true);
    expect(checkRouteAccess("/dashboard/employee/referrals", "super_admin").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/recruitment/jobs/new", "hr_admin").allowed).toBe(true);
    expect(checkRouteAccess("/dashboard/recruitment/jobs/new", "recruiter").allowed).toBe(true);
    expect(checkRouteAccess("/dashboard/recruitment/jobs/new", "employee").allowed).toBe(false);
    expect(checkRouteAccess("/dashboard/recruitment/jobs/new", "super_admin").allowed).toBe(false);
  });

  it("handles AI JD normalization, recommended skill approval, and AI 503 manual template fallback", async () => {
    vi.spyOn(departmentsApi, "getDepartments").mockResolvedValue({
      items: [{ id: "d-eng", name: "Engineering" }],
      total: 1,
      page: 1,
      limit: 100,
    });

    const genSpy = vi
      .spyOn(recruitmentApi, "generateJobDescription")
      .mockRejectedValueOnce(new Error("AI model is currently unavailable (503)."))
      .mockResolvedValueOnce({
        job_title: "Frontend Developer",
        title: "Frontend Developer",
        location: "Hyderabad",
        work_mode: "On-site",
        required_skills: ["JavaScript", "Python"],
        recommended_skills: ["HTML5", "CSS3", "React.js", "TypeScript"],
        normalization_changes: [
          { field: "job_title", original: "forented dev", normalized: "Frontend Developer" },
          { field: "location", original: "Hydrababd", normalized: "Hyderabad" },
          { field: "skills", original: "Java Script", normalized: "JavaScript" },
        ],
        validation_warnings: [],
        suggested_corrections: [],
        formatted_jd:
          "## Job Overview\n\nBuild on-site frontend interfaces in Hyderabad.\n\n## Required Skills\n\n- JavaScript\n- Python",
      });

    render(
      <Provider store={createStore()}>
        <NewJobPage />
      </Provider>,
    );

    await waitFor(() => expect(screen.getByText("Engineering")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Job Title/i), {
      target: { value: "forented dev" },
    });
    fireEvent.change(screen.getByLabelText(/Job Location/i), {
      target: { value: "Hydrababd" },
    });
    fireEvent.change(screen.getByLabelText(/Required Skills/i), {
      target: { value: "Java Script, Python" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

    // Case A: AI 503 shows explicit error & clearly labeled Insert Manual JD Template button
    fireEvent.click(screen.getByRole("button", { name: /Generate JD with AI/i }));
    await waitFor(() => {
      expect(screen.getByText(/unavailable/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Insert Manual JD Template/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Insert Manual JD Template/i }));
    expect(screen.queryByRole("button", { name: /Insert Manual JD Template/i })).not.toBeInTheDocument();

    // Case B: AI succeeds -> shows normalizations & recommended skills requiring recruiter approval
    fireEvent.click(screen.getByRole("button", { name: /Generate JD with AI/i }));
    await waitFor(() => {
      expect(genSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText(/forented dev → Frontend Developer/i)).toBeInTheDocument();
      expect(screen.getByText(/Hydrababd → Hyderabad/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /React\.js/i })).toBeInTheDocument();
    });

    // Required skill input updated to normalized JavaScript, Python; approve React.js adds it
    expect((screen.getByLabelText(/Job Title/i) as HTMLInputElement).value).toBe("Frontend Developer");
    expect((screen.getByLabelText(/Job Location/i) as HTMLInputElement).value).toBe("Hyderabad");
    fireEvent.click(screen.getByRole("button", { name: /React\.js/i }));
    expect(screen.queryByRole("button", { name: /^React\.js$/i })).not.toBeInTheDocument();
    expect(screen.getAllByText("React.js").length).toBeGreaterThanOrEqual(2);
  });

  it("generates Public URL, Referral link, and QR Code inline when clicking Generate All", async () => {
    vi.spyOn(departmentsApi, "getDepartments").mockResolvedValue({
      items: [{ id: "d-ops", name: "Operations" }],
      total: 1,
      page: 1,
      limit: 100,
    });
    vi.spyOn(recruitmentApi, "generateJobDescription").mockResolvedValue({
      formatted_jd: "## Job Overview\nLead warehouse operations.",
    });
    vi.spyOn(recruitmentApi, "createJob").mockResolvedValue({
      id: "22222222-2222-2222-2222-222222222222",
      title: "Warehouse Supervisor",
      public_url: "https://www.ofc360.com/jobs/apply/ukey-wh-2026",
      unique_key: "ukey-wh-2026",
    });
    vi.spyOn(recruitmentApi, "getSourcingLink").mockResolvedValue({
      apply_url: "https://www.ofc360.com/jobs/apply/ukey-wh-2026",
      unique_key: "ukey-wh-2026",
    });
    vi.spyOn(recruitmentApi, "getMyReferralLink").mockResolvedValue({
      job_id: "22222222-2222-2222-2222-222222222222",
      job_title: "Warehouse Supervisor",
      referral_code: "REFWH99",
      referral_url: "https://www.ofc360.com/jobs/apply/ukey-wh-2026?ref=REFWH99",
    });
    vi.spyOn(recruitmentApi, "getJobQr").mockResolvedValue({
      qr_data_url: "data:image/png;base64,ZmFrZXBuZw==",
      qr_svg: "<svg></svg>",
    });
    vi.spyOn(recruitmentApi, "fetchRecruitmentDashboardData").mockResolvedValue({
      jobs: [],
      candidates: [],
      interviews: [],
      offers: [],
    });

    render(
      <Provider store={createStore()}>
        <NewJobPage />
      </Provider>,
    );

    await waitFor(() => expect(screen.getByText("Operations")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Job Title/i), {
      target: { value: "Warehouse Supervisor" },
    });
    // Select both category and department Operations buttons
    screen.getAllByRole("button", { name: "Operations" }).forEach((btn) => fireEvent.click(btn));
    fireEvent.change(screen.getByLabelText(/Job Location/i), {
      target: { value: "Pune" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Generate JD with AI/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Regenerate JD/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Generate All/i }));

    await waitFor(() => {
      expect(screen.getByText("https://www.ofc360.com/jobs/apply/ukey-wh-2026")).toBeInTheDocument();
      expect(
        screen.getByText("https://www.ofc360.com/jobs/apply/ukey-wh-2026?ref=REFWH99"),
      ).toBeInTheDocument();
      expect(screen.getByText("Code: REFWH99")).toBeInTheDocument();
      expect(screen.getByAltText("QR code for Warehouse Supervisor")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Open QR Code & Share/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^PNG$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^SVG$/i })).toBeInTheDocument();
    });
  });
});
