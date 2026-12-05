import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import {
  ScanFace,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  MapPin,
  Clock,
  User,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  attendanceApi,
  AttendancePunchResult,
  extractFaceApiError,
  extractErrorCode,
  resolveOrganizationTimezone,
} from "@/services/attendance";
import { toLocalISODate } from "@/lib/datetime";
import { aurix, useAurix } from "@/lib/aurix-store";
import { isCompanyRole, isSuperAdmin, normalizeRole } from "@/lib/roles";
import { generateIdempotencyKey } from "@/features/payroll/utils/idempotency";
import { logger } from "@/lib/logger";

const CAMERA_INIT_TIMEOUT_MS = 15_000;
const VERIFICATION_TIMEOUT_MS = 35_000;

// ── Geolocation Helper with Accuracy ────────────────────────────
function getGeolocation(): Promise<{ lat: number; lng: number; accuracy?: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          }),
        () => resolve(null),
        { timeout: 7000, enableHighAccuracy: true }
      );
    } else {
      resolve(null);
    }
  });
}

function fmtHours(sec: number) {
  if (sec <= 0) return "0h 00m";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m.toString().padStart(2, "0")}m`;
}

// ── Format raw UUID or Employee Code Cleanly ───────────────────
function formatEmployeeId(rawId?: string | null): { display: string; full: string } {
  if (!rawId) return { display: "—", full: "" };
  const str = String(rawId).trim();
  // Strip redundant leading EMP- or EMP_ if present
  const clean = str.replace(/^EMP[-_]?/i, "");
  
  // Check if it's a standard UUID (e.g. d52bd75d-9ddd-4512-8aa8-091a3a369899)
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean);
  if (isUuid) {
    return {
      display: `EMP-${clean.slice(0, 8).toUpperCase()}`,
      full: `EMP-${clean}`,
    };
  }

  // If long non-UUID code, truncate gracefully
  if (clean.length > 16) {
    return {
      display: `EMP-${clean.slice(0, 12)}…`,
      full: `EMP-${clean}`,
    };
  }

  return {
    display: `EMP-${clean}`,
    full: `EMP-${clean}`,
  };
}

// ── Format ISO Timestamp into Readable Time & Date in Org Timezone ─
function formatPunchTimestamp(
  rawTime?: string | null,
  organizationTimezone?: string | null
): { time: string; tag: string } {
  const dateObj = rawTime ? new Date(rawTime) : new Date();
  const valid = !isNaN(dateObj.getTime());
  const target = valid ? dateObj : new Date();
  const tz = resolveOrganizationTimezone(organizationTimezone);

  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(target);

  const now = new Date();
  const isToday = toLocalISODate(target, tz) === toLocalISODate(now, tz);

  const tag = isToday
    ? "Today"
    : new Intl.DateTimeFormat("en-IN", {
        timeZone: tz,
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(target);

  return { time, tag };
}


export type FaceAttendanceMode = "check-in" | "check-out" | "break-in" | "break-out";

export interface FaceAttendanceDialogProps {
  open: boolean;
  mode: FaceAttendanceMode;
  onOpenChange: (open: boolean) => void;
  onSuccess: (result: AttendancePunchResult) => void;
  employeeDetails?: {
    id: string;
    employee_id: string;
    full_name: string;
    department?: string | null;
    designation?: string | null;
  } | null;
  currentUser?: any;
  notes?: string;
  organizationTimezone?: string | null;
  onSyncRequired?: () => Promise<void> | void;
}

export function FaceAttendanceDialog({
  open,
  mode,
  onOpenChange,
  onSuccess,
  employeeDetails,
  currentUser,
  notes,
  organizationTimezone,
  onSyncRequired,
}: FaceAttendanceDialogProps) {
  const ws = useAurix();
  const effectiveUser = ws.user ?? currentUser;
  const effectiveRole = normalizeRole(effectiveUser?.role);
  const isAuthorizedUser = Boolean(
    effectiveUser &&
      !isSuperAdmin(effectiveRole) &&
      (!effectiveUser?.role || isCompanyRole(effectiveRole))
  );
  const resolvedOrgTimezone = resolveOrganizationTimezone(
    organizationTimezone,
    ws.company?.timezone
  );

  const [stage, setStage] = useState<
    "initializing" | "detecting" | "verifying" | "success" | "error"
  >("initializing");
  const [countdown, setCountdown] = useState<number>(2);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastErrorCode, setLastErrorCode] = useState<string | null>(null);
  const [punchResult, setPunchResult] = useState<AttendancePunchResult | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const coordsRef = useRef<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const isLocatingRef = useRef<boolean>(false);

  const cameraGenerationRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const autoCaptureTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const retryCaptureTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initTimeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verificationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isCapturingRef = useRef<boolean>(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const lastSubmittedSignatureRef = useRef<string | null>(null);
  const uncertainOutcomeRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const isOpenRef = useRef<boolean>(open);
  isOpenRef.current = open;
  const isAuthorizedRef = useRef<boolean>(isAuthorizedUser);
  isAuthorizedRef.current = isAuthorizedUser;

  const modeRef = useRef(mode);
  const notesRef = useRef(notes);
  const onSuccessRef = useRef(onSuccess);
  const onOpenChangeRef = useRef(onOpenChange);
  const onSyncRequiredRef = useRef(onSyncRequired);

  useEffect(() => {
    modeRef.current = mode;
    notesRef.current = notes;
    onSuccessRef.current = onSuccess;
    onOpenChangeRef.current = onOpenChange;
    onSyncRequiredRef.current = onSyncRequired;
  }, [mode, notes, onSuccess, onOpenChange, onSyncRequired]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Stop all camera tracks, timers, pending requests, and release hardware
  const stopCamera = useCallback(() => {
    cameraGenerationRef.current += 1;

    if (autoCaptureTimerRef.current) {
      clearInterval(autoCaptureTimerRef.current);
      clearTimeout(autoCaptureTimerRef.current);
      autoCaptureTimerRef.current = null;
    }
    if (retryCaptureTimerRef.current) {
      clearTimeout(retryCaptureTimerRef.current);
      retryCaptureTimerRef.current = null;
    }
    if (initTimeoutTimerRef.current) {
      clearTimeout(initTimeoutTimerRef.current);
      initTimeoutTimerRef.current = null;
    }
    if (verificationTimeoutRef.current) {
      clearTimeout(verificationTimeoutRef.current);
      verificationTimeoutRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (err) {
          logger.warn("Failed to stop media stream track:", err);
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      const videoStream = videoRef.current.srcObject as MediaStream | null;
      if (videoStream && typeof videoStream.getTracks === "function") {
        videoStream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore duplicate stop errors
          }
        });
      }
      videoRef.current.srcObject = null;
    }
    isCapturingRef.current = false;
    isLocatingRef.current = false;
    if (isMountedRef.current) {
      setCameraActive(false);
      setIsLocating(false);
    }
  }, []);

  // Request high-accuracy geolocation (generation-guarded)
  const requestLocation = useCallback(async (expectedGeneration?: number) => {
    if (!isAuthorizedRef.current || !isOpenRef.current) {
      return null;
    }
    const gen = expectedGeneration ?? cameraGenerationRef.current;
    setIsLocating(true);
    isLocatingRef.current = true;
    try {
      const loc = await getGeolocation();
      if (!isMountedRef.current || !isOpenRef.current || gen !== cameraGenerationRef.current) {
        return null;
      }
      setCoords(loc);
      coordsRef.current = loc;
      return loc;
    } catch {
      if (!isMountedRef.current || gen !== cameraGenerationRef.current) {
        return null;
      }
      setCoords(null);
      coordsRef.current = null;
      return null;
    } finally {
      if (isMountedRef.current && gen === cameraGenerationRef.current) {
        setIsLocating(false);
        isLocatingRef.current = false;
      }
    }
  }, []);

  // Capture frame from video to Base64 JPEG
  const captureFrameBase64 = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.95);
    } catch {
      return null;
    }
  }, []);

  // Submit to real backend endpoint
  const verifyAndSubmit = useCallback(
    async (
      base64Image: string,
      forcedCoords?: { lat: number; lng: number; accuracy?: number } | null
    ) => {
      if (!isAuthorizedRef.current || !isOpenRef.current || !isMountedRef.current) return;
      if (isCapturingRef.current) return;

      const generation = cameraGenerationRef.current;
      isCapturingRef.current = true;
      setStage("verifying");

      const hadUncertainOutcome = uncertainOutcomeRef.current;

      // Sync authoritative attendance state first if a previous network outcome was uncertain
      if (hadUncertainOutcome) {
        try {
          await onSyncRequiredRef.current?.();
          const current = await attendanceApi.getMyTodayStatus();
          if (!isMountedRef.current || !isOpenRef.current || generation !== cameraGenerationRef.current) {
            return;
          }
          if (
            (modeRef.current === "check-in" && (current.checkedIn || current.checkedOut)) ||
            (modeRef.current === "check-out" && current.checkedOut)
          ) {
            stopCamera();
            idempotencyKeyRef.current = null;
            lastSubmittedSignatureRef.current = null;
            uncertainOutcomeRef.current = false;
            setErrorMessage(
              current.checkedOut
                ? "Attendance for today is already checked out."
                : "You are already checked in for today."
            );
            setStage("error");
            return;
          }
          uncertainOutcomeRef.current = false;
        } catch {
          if (!isMountedRef.current || generation !== cameraGenerationRef.current) return;
          stopCamera();
          setErrorMessage(
            "Could not verify current attendance status after previous network error. Please refresh and try again."
          );
          setStage("error");
          return;
        }
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      if (verificationTimeoutRef.current) {
        clearTimeout(verificationTimeoutRef.current);
      }
      verificationTimeoutRef.current = setTimeout(() => {
        if (generation !== cameraGenerationRef.current || !isMountedRef.current) return;
        stopCamera();
        setErrorMessage("Verification timed out. Please check your connection and try again.");
        setStage("error");
      }, VERIFICATION_TIMEOUT_MS);

      const currentCoords =
        forcedCoords !== undefined
          ? forcedCoords
          : coordsRef.current;
      const requestSignature = JSON.stringify({
        mode: modeRef.current,
        base64Image,
        lat: currentCoords?.lat ?? null,
        lng: currentCoords?.lng ?? null,
        notes: notesRef.current ?? null,
      });
      const canReuseKey =
        hadUncertainOutcome &&
        Boolean(idempotencyKeyRef.current) &&
        lastSubmittedSignatureRef.current === requestSignature;
      const idempotencyKey = canReuseKey && idempotencyKeyRef.current
        ? idempotencyKeyRef.current
        : generateIdempotencyKey();
      idempotencyKeyRef.current = idempotencyKey;
      lastSubmittedSignatureRef.current = requestSignature;

      try {
        const deviceInfo = typeof navigator !== "undefined" ? navigator.userAgent : "Browser";
        let result: AttendancePunchResult;
        if (modeRef.current === "check-in") {
          result = await attendanceApi.checkIn({
            image_base64: base64Image,
            latitude: currentCoords?.lat,
            longitude: currentCoords?.lng,
            accuracy: currentCoords?.accuracy,
            deviceInfo,
            notes: notesRef.current,
            idempotencyKey,
            signal: abortController.signal,
          });
        } else if (modeRef.current === "check-out") {
          result = await attendanceApi.checkOut({
            image_base64: base64Image,
            latitude: currentCoords?.lat,
            longitude: currentCoords?.lng,
            accuracy: currentCoords?.accuracy,
            deviceInfo,
            notes: notesRef.current,
            idempotencyKey,
            signal: abortController.signal,
          });
        } else if (modeRef.current === "break-in") {
          result = await attendanceApi.startBreak({
            image_base64: base64Image,
            latitude: currentCoords?.lat,
            longitude: currentCoords?.lng,
            accuracy: currentCoords?.accuracy,
            deviceInfo,
            notes: notesRef.current,
            idempotencyKey,
            signal: abortController.signal,
          });
        } else {
          result = await attendanceApi.endBreak({
            image_base64: base64Image,
            latitude: currentCoords?.lat,
            longitude: currentCoords?.lng,
            accuracy: currentCoords?.accuracy,
            deviceInfo,
            idempotencyKey,
            signal: abortController.signal,
          });
        }

        if (!isMountedRef.current || !isOpenRef.current || generation !== cameraGenerationRef.current) {
          stopCamera();
          return;
        }

        // Verification success: stop camera immediately and clear key
        idempotencyKeyRef.current = null;
        lastSubmittedSignatureRef.current = null;
        uncertainOutcomeRef.current = false;
        stopCamera();
        setPunchResult(result);
        setStage("success");
        onSuccessRef.current(result);
      } catch (err: any) {
        const isAborted =
          axios.isCancel(err) ||
          err?.name === "AbortError" ||
          abortController.signal.aborted;

        if (!isMountedRef.current || generation !== cameraGenerationRef.current) {
          return;
        }

        stopCamera();

        if (isAborted) {
          return;
        }

        const httpStatus = err?.response?.status || err?.status;
        if (httpStatus === 401) {
          idempotencyKeyRef.current = null;
          lastSubmittedSignatureRef.current = null;
          setLastErrorCode("SESSION_EXPIRED");
          setErrorMessage("Session expired. Please log in again to continue.");
          setStage("error");
          return;
        }

        // Network failure or 5xx creates uncertain outcome: retrieve authoritative status
        const isUncertainNetworkOutcome = !httpStatus || httpStatus >= 500;
        if (isUncertainNetworkOutcome) {
          uncertainOutcomeRef.current = true;
          void onSyncRequiredRef.current?.();
        } else {
          // Deterministic client/validation rejection: next retry will capture a fresh operation
          idempotencyKeyRef.current = null;
          lastSubmittedSignatureRef.current = null;
        }

        const code = extractErrorCode(err) || err?.errorCode;
        setLastErrorCode(code || null);
        const userMsg = extractFaceApiError(err);
        setErrorMessage(userMsg);

        const isAlreadyCheckedIn =
          code === "ALREADY_CHECKED_IN" ||
          userMsg.toLowerCase().includes("already checked in") ||
          String(err?.message || "").toLowerCase().includes("already checked in") ||
          String(err?.response?.data?.message || "").toLowerCase().includes("already checked in") ||
          String(err?.response?.data?.detail || "").toLowerCase().includes("already checked in");

        if (isAlreadyCheckedIn && modeRef.current === "check-in") {
          void onSyncRequiredRef.current?.();
          setStage("error");
          return;
        }

        setStage("error");
      } finally {
        if (abortControllerRef.current === abortController) {
          abortControllerRef.current = null;
        }
        if (generation === cameraGenerationRef.current) {
          isCapturingRef.current = false;
        }
      }
    },
    [stopCamera]
  );

  // Initialize camera and start automated detection
  const startCamera = useCallback(async () => {
    stopCamera();

    if (!isAuthorizedRef.current) {
      setCameraError("Unauthorized access. Attendance camera is restricted to eligible employees.");
      setErrorMessage("Unauthorized access. Attendance camera is restricted to eligible employees.");
      setStage("error");
      return;
    }

    if (!isOpenRef.current || !isMountedRef.current) {
      return;
    }

    const generation = ++cameraGenerationRef.current;
    isCapturingRef.current = false;
    if (!uncertainOutcomeRef.current) {
      idempotencyKeyRef.current = null;
      lastSubmittedSignatureRef.current = null;
    }
    setCameraError(null);
    setErrorMessage(null);
    setLastErrorCode(null);
    setPunchResult(null);
    setStage("initializing");
    setCountdown(2);

    try {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera API is not supported in this browser.");
      }

      // Fetch accurate GPS coordinates (generation-guarded)
      void requestLocation(generation);

      const stream = await new Promise<MediaStream>((resolve, reject) => {
        let settled = false;
        initTimeoutTimerRef.current = setTimeout(() => {
          if (settled) return;
          settled = true;
          initTimeoutTimerRef.current = null;
          const timeoutErr = new Error(
            "Camera initialization timed out. Please verify camera permissions and device availability."
          );
          timeoutErr.name = "CameraInitTimeoutError";
          reject(timeoutErr);
        }, CAMERA_INIT_TIMEOUT_MS);

        navigator.mediaDevices
          .getUserMedia({
            video: {
              width: { ideal: 640 },
              height: { ideal: 480 },
              facingMode: "user",
            },
            audio: false,
          })
          .then((s) => {
            if (initTimeoutTimerRef.current) {
              clearTimeout(initTimeoutTimerRef.current);
              initTimeoutTimerRef.current = null;
            }
            if (settled) {
              s.getTracks().forEach((track) => {
                try {
                  track.stop();
                } catch {
                  // Ignore track stop errors
                }
              });
              return;
            }
            settled = true;
            resolve(s);
          })
          .catch((e) => {
            if (initTimeoutTimerRef.current) {
              clearTimeout(initTimeoutTimerRef.current);
              initTimeoutTimerRef.current = null;
            }
            if (settled) return;
            settled = true;
            reject(e);
          });
      });

      if (!isMountedRef.current || !isOpenRef.current || generation !== cameraGenerationRef.current) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors
          }
        });
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});

        if (!isMountedRef.current || !isOpenRef.current || generation !== cameraGenerationRef.current) {
          stream.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch {
              // Ignore track stop errors
            }
          });
          if (videoRef.current && videoRef.current.srcObject === stream) {
            videoRef.current.srcObject = null;
          }
          if (streamRef.current === stream) {
            streamRef.current = null;
          }
          return;
        }
      }

      setCameraActive(true);
      setStage("detecting");

      // Verification timeout safety guard so camera never stays open indefinitely
      verificationTimeoutRef.current = setTimeout(() => {
        if (!isMountedRef.current || generation !== cameraGenerationRef.current) return;
        stopCamera();
        setErrorMessage("Verification timed out. Please ensure camera & location access and try again.");
        setStage("error");
      }, VERIFICATION_TIMEOUT_MS);

      // Auto-detection countdown (2s -> 1s -> auto-capture)
      let count = 2;
      const interval = setInterval(() => {
        if (!isMountedRef.current || !isOpenRef.current || generation !== cameraGenerationRef.current) {
          clearInterval(interval);
          if (autoCaptureTimerRef.current === interval) {
            autoCaptureTimerRef.current = null;
          }
          return;
        }

        count -= 1;
        setCountdown(count);
        if (count <= 0) {
          clearInterval(interval);
          if (autoCaptureTimerRef.current === interval) {
            autoCaptureTimerRef.current = null;
          }

          if (!isMountedRef.current || !isOpenRef.current || generation !== cameraGenerationRef.current) {
            return;
          }

          // Before submitting: if location is null and not fetching, do not auto-submit blindly.
          // Allow inline warning and Retry location button to show.
          if (!coordsRef.current && !isLocatingRef.current) {
            return;
          }

          const frame = captureFrameBase64();
          if (frame) {
            void verifyAndSubmit(frame);
          } else {
            // Slight retry for video frame stabilization
            retryCaptureTimerRef.current = setTimeout(() => {
              retryCaptureTimerRef.current = null;
              if (!isMountedRef.current || !isOpenRef.current || generation !== cameraGenerationRef.current) {
                return;
              }
              const retryFrame = captureFrameBase64();
              if (retryFrame) {
                void verifyAndSubmit(retryFrame);
              } else {
                stopCamera();
                setErrorMessage("Unable to capture clear face frame. Please ensure camera is not blocked.");
                setStage("error");
              }
            }, 400);
          }
        }
      }, 900);

      autoCaptureTimerRef.current = interval;
    } catch (err: any) {
      if (!isMountedRef.current || generation !== cameraGenerationRef.current) {
        return;
      }
      stopCamera();
      console.warn("Face attendance camera initialization failed:", err);
      const msg =
        err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError"
          ? "Camera permission denied. Please allow camera access in browser permissions."
          : err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError"
          ? "No camera found. Please connect a webcam to continue."
          : err?.name === "NotReadableError" || err?.name === "TrackStartError"
          ? "Camera is currently in use by another application or tab. Please close other camera apps and retry."
          : err?.message || "Failed to initialize camera.";
      setCameraError(msg);
      setErrorMessage(msg);
      setStage("error");
    } finally {
      if (initTimeoutTimerRef.current && generation === cameraGenerationRef.current) {
        clearTimeout(initTimeoutTimerRef.current);
        initTimeoutTimerRef.current = null;
      }
    }
  }, [captureFrameBase64, requestLocation, stopCamera, verifyAndSubmit]);

  const handleRetryLocation = useCallback(async () => {
    const gen = cameraGenerationRef.current;
    const loc = await requestLocation(gen);
    if (gen !== cameraGenerationRef.current || !isOpenRef.current || !isMountedRef.current) return;
    if (loc && stage === "detecting") {
      const frame = captureFrameBase64();
      if (frame) {
        void verifyAndSubmit(frame, loc);
      }
    }
  }, [captureFrameBase64, requestLocation, stage, verifyAndSubmit]);

  const handleManualSubmitWithoutLocation = useCallback(() => {
    if (!isOpenRef.current || !isMountedRef.current) return;
    const frame = captureFrameBase64();
    if (frame) {
      void verifyAndSubmit(frame, null);
    }
  }, [captureFrameBase64, verifyAndSubmit]);

  const isLocationError =
    lastErrorCode === "LOCATION_REQUIRED" ||
    lastErrorCode === "OUTSIDE_GEOFENCE" ||
    lastErrorCode === "SUSPICIOUS_LOCATION" ||
    errorMessage?.toLowerCase().includes("location") ||
    errorMessage?.toLowerCase().includes("geofence");

  const handleRetryWithLocation = useCallback(async () => {
    if (!isOpenRef.current || !isAuthorizedRef.current) return;
    await requestLocation();
    if (isOpenRef.current && isMountedRef.current) {
      void startCamera();
    }
  }, [requestLocation, startCamera]);

  // Lifecycle when dialog open state changes
  useEffect(() => {
    if (open) {
      void startCamera();
    } else {
      stopCamera();
      uncertainOutcomeRef.current = false;
      idempotencyKeyRef.current = null;
      lastSubmittedSignatureRef.current = null;
      setStage("initializing");
      setCameraError(null);
      setErrorMessage(null);
      setLastErrorCode(null);
      setPunchResult(null);
      setCountdown(2);
    }
    return () => {
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  // Stop camera on tab hide, browser navigation (popstate/pagehide), or session expiration
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        stopCamera();
      }
    };
    const handleNavigationOrUnload = () => {
      stopCamera();
    };
    const handleSessionExpiredEvent = () => {
      stopCamera();
      if (isOpenRef.current) {
        onOpenChangeRef.current(false);
      }
    };

    let previousAuthUser = aurix.get().user;
    const unsubscribeAurix = aurix.subscribe(() => {
      const nextUser = aurix.get().user;
      const nextRole = normalizeRole(nextUser?.role);
      const stillAuthorized = Boolean(
        nextUser && !isSuperAdmin(nextRole) && (!nextUser.role || isCompanyRole(nextRole))
      );
      if ((previousAuthUser && !nextUser) || !stillAuthorized) {
        stopCamera();
        if (isOpenRef.current) {
          onOpenChangeRef.current(false);
        }
      }
      previousAuthUser = nextUser;
    });

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("popstate", handleNavigationOrUnload);
    window.addEventListener("pagehide", handleNavigationOrUnload);
    window.addEventListener("ofc360:session-expired", handleSessionExpiredEvent);

    return () => {
      unsubscribeAurix();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("popstate", handleNavigationOrUnload);
      window.removeEventListener("pagehide", handleNavigationOrUnload);
      window.removeEventListener("ofc360:session-expired", handleSessionExpiredEvent);
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!isAuthorizedUser) {
      stopCamera();
      if (isOpenRef.current) {
        onOpenChangeRef.current(false);
      }
    }
  }, [isAuthorizedUser, stopCamera]);

  const empName =
    punchResult?.employeeName ||
    employeeDetails?.full_name ||
    currentUser?.fullName ||
    currentUser?.name ||
    "Verified Employee";

  const rawEmpId =
    punchResult?.employeeId ||
    employeeDetails?.employee_id ||
    employeeDetails?.id ||
    currentUser?.employeeId ||
    currentUser?.id;

  const empIdInfo = formatEmployeeId(rawEmpId);
  const punchTimeInfo = formatPunchTimestamp(
    punchResult?.time || punchResult?.checkInTime || punchResult?.checkOutTime,
    resolvedOrgTimezone
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(val) => {
        if (!val) {
          stopCamera();
        }
        onOpenChange(val);
      }}
    >
      <DialogContent className="max-w-md p-6 sm:rounded-2xl border-border bg-card/95 backdrop-blur-xl" closeClassName="top-5 right-5">
        <DialogHeader className="pr-12">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-primary font-semibold text-xs tracking-wider uppercase truncate">
              <ScanFace className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {mode === "check-in"
                  ? "Biometric Check-In"
                  : mode === "check-out"
                  ? "Biometric Check-Out"
                  : mode === "break-in"
                  ? "Biometric Break In"
                  : "Biometric Break Out"}
              </span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 ${
                stage === "success"
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                  : stage === "error"
                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                  : "bg-primary/20 text-primary border border-primary/30"
              }`}
            >
              {stage === "success" ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Verified
                </>
              ) : stage === "verifying" ? (
                <>
                  <RefreshCw className="h-2.5 w-2.5 animate-spin" />
                  Verifying...
                </>
              ) : stage === "detecting" ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-ping" />
                  Scanning
                </>
              ) : (
                "Live Camera"
              )}
            </span>
          </div>
          <DialogTitle className="font-display text-lg font-bold">
            {mode === "check-in"
              ? "Face Attendance Check-In"
              : mode === "check-out"
              ? "Face Attendance Check-Out"
              : mode === "break-in"
              ? "Verify Face to Start Break"
              : "Verify Face to End Break"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {stage === "success"
              ? mode === "break-in"
                ? "Biometric identity verified and break started successfully."
                : mode === "break-out"
                ? "Biometric identity verified and break ended successfully."
                : "Biometric identity verified and attendance recorded successfully."
              : stage === "verifying"
              ? "Verifying facial features against enrolled biometric profile with backend..."
              : stage === "error"
              ? "Verification was not completed. Please review the backend error below and retry."
              : mode === "break-in"
              ? "Look directly into the camera to verify your face and start break."
              : mode === "break-out"
              ? "Look directly into the camera to verify your face and end break."
              : "Look directly into the camera. Face will be auto-detected without manual clicks."}
          </DialogDescription>
        </DialogHeader>

        {/* Inline Location Warning Banner when location is null before submitting */}
        {coords === null && !isLocating && stage !== "success" && stage !== "error" && (
          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400 animate-in fade-in duration-200">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-amber-500" />
              <span className="font-medium">Location unavailable, allow location access</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRetryLocation}
                disabled={isLocating}
                className="h-7 gap-1 px-2.5 text-[11px] font-semibold border-amber-500/40 text-amber-600 hover:bg-amber-500/20 dark:text-amber-300"
              >
                <RefreshCw className={`h-3 w-3 ${isLocating ? "animate-spin" : ""}`} />
                Retry location
              </Button>
              {countdown <= 0 && stage === "detecting" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleManualSubmitWithoutLocation}
                  className="h-7 px-2 text-[10px] text-muted-foreground hover:text-foreground"
                >
                  Submit anyway
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Viewport Area for Live Camera / Verification / Error */}
        {stage !== "success" ? (
          <div className="relative aspect-[4/3] w-full rounded-2xl bg-black/95 overflow-hidden border border-border flex items-center justify-center shadow-inner">
            {/* Video element */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${
                stage === "initializing" || stage === "detecting" || stage === "verifying" ? "block" : "hidden"
              }`}
            />

            {/* Camera Initializing */}
            {stage === "initializing" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 text-center p-4">
                <RefreshCw className="h-8 w-8 animate-spin text-cyan-400" />
                <span className="text-xs font-medium text-foreground">Starting camera & calibrating sensors...</span>
                <span className="text-[11px] text-muted-foreground">Requesting camera permissions</span>
              </div>
            )}

            {/* Live Scanning Guide Overlay */}
            {(stage === "detecting" || stage === "verifying") && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-3">
                {/* Top Live Badge */}
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-semibold text-white border border-white/10">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Live Camera
                </div>

                {/* Oval Reticle Guide */}
                <div
                  className={`relative w-44 h-56 sm:w-48 sm:h-60 rounded-[50%] border-2 transition-all duration-300 ${
                    stage === "verifying"
                      ? "border-cyan-400 shadow-[0_0_35px_rgba(34,211,238,0.8)]"
                      : "border-primary/80 shadow-[0_0_25px_rgba(99,102,241,0.5)]"
                  }`}
                >
                  {/* Corner reticle brackets */}
                  <div className="absolute -top-1.5 -left-1.5 w-4 h-4 border-t-2 border-l-2 border-cyan-400" />
                  <div className="absolute -top-1.5 -right-1.5 w-4 h-4 border-t-2 border-r-2 border-cyan-400" />
                  <div className="absolute -bottom-1.5 -left-1.5 w-4 h-4 border-b-2 border-l-2 border-cyan-400" />
                  <div className="absolute -bottom-1.5 -right-1.5 w-4 h-4 border-b-2 border-r-2 border-cyan-400" />

                  {/* Animated Scan line when verifying */}
                  {stage === "verifying" && (
                    <div className="absolute inset-x-2 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_15px_#22d3ee] animate-pulse top-1/2 -translate-y-1/2" />
                  )}
                </div>

                {/* Status pill with auto-countdown */}
                <div className="mt-3 rounded-full bg-black/80 backdrop-blur-md px-3.5 py-1.5 text-[11px] font-medium text-white border border-white/15 flex items-center gap-2 shadow-xl">
                  {stage === "verifying" ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                      <span>Verifying face with backend...</span>
                    </>
                  ) : (
                    <>
                      <ScanFace className="h-3.5 w-3.5 text-cyan-400 animate-pulse" />
                      <span>Hold steady... Auto-detecting in {countdown}s</span>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Error Screen Overlay */}
            {stage === "error" && (
              <div className="absolute inset-0 bg-background/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in zoom-in-95 duration-200">
                <div
                  className={`h-14 w-14 rounded-2xl flex items-center justify-center mb-3 shadow-[0_0_25px] ${
                    isLocationError
                      ? "bg-amber-500/20 border border-amber-500 text-amber-500 shadow-amber-500/35"
                      : "bg-rose-500/20 border border-rose-500 text-rose-500 shadow-rose-500/35"
                  }`}
                >
                  {isLocationError ? <MapPin className="h-8 w-8" /> : <AlertCircle className="h-8 w-8" />}
                </div>
                <h3 className="font-display text-sm font-bold text-foreground">
                  {isLocationError ? "Location Verification Failed" : "Verification Failed"}
                </h3>
                <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 max-w-sm leading-relaxed font-medium">
                  {errorMessage || cameraError || "Could not verify employee face with backend."}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {isLocationError
                    ? "Please check that location permissions are granted and you are within the authorized office area."
                    : "Attendance was not marked. Please try again with clear lighting and steady positioning."}
                </p>
                {isLocationError && (
                  <Button
                    size="sm"
                    onClick={handleRetryWithLocation}
                    className="mt-4 gap-1.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-semibold text-xs rounded-xl shadow-md cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Re-acquire Location & Retry
                  </Button>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Biometric Success Receipt Card */
          <div className="w-full rounded-2xl border border-emerald-500/25 bg-gradient-to-b from-card/95 via-card/85 to-card/95 p-5 flex flex-col items-center shadow-sm animate-in fade-in zoom-in-95 duration-200">
            {/* Glowing Success Badge */}
            <div className="relative flex items-center justify-center mb-2.5">
              <div className="absolute h-14 w-14 rounded-full bg-emerald-500/20 blur-xl animate-pulse" />
              <div className="relative h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-500/20 via-emerald-500/10 to-teal-500/15 border-2 border-emerald-500/50 flex items-center justify-center text-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.3)]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
            </div>

            <h3 className="font-display text-base font-bold text-foreground tracking-tight">
              {mode === "check-in"
                ? "Check-In Verified & Recorded!"
                : mode === "check-out"
                ? "Check-Out Verified & Recorded!"
                : mode === "break-in"
                ? "Break Started & Verified!"
                : "Break Ended & Verified!"}
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Biometric identity verified with high confidence
            </p>

            {/* Employee verification details card */}
            <div className="mt-3.5 w-full rounded-xl border border-border/80 bg-background/50 backdrop-blur-sm p-3.5 text-xs space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <User className="h-3.5 w-3.5 text-muted-foreground/70" />
                  Employee Name
                </span>
                <div className="flex items-center gap-2">
                  <div className="h-5 w-5 rounded-full bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center border border-primary/25 shrink-0 uppercase">
                    {empName ? empName.trim().charAt(0) : "E"}
                  </div>
                  <span className="font-semibold text-foreground truncate max-w-[170px]" title={empName}>
                    {empName}
                  </span>
                </div>
              </div>

              {rawEmpId && (
                <div className="flex items-center justify-between border-b border-border/50 pb-2">
                  <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground/70" />
                    Employee ID
                  </span>
                  <span
                    className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-muted/70 border border-border/60 text-foreground shrink-0 cursor-default"
                    title={empIdInfo.full}
                  >
                    {empIdInfo.display}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground/70" />
                  Punch Timestamp
                </span>
                <div className="flex items-center gap-1.5 font-mono text-xs">
                  <span className="font-semibold text-foreground">{punchTimeInfo.time}</span>
                  <span className="text-[10px] font-medium text-muted-foreground px-1.5 py-0.5 rounded bg-muted/60 border border-border/50">
                    {punchTimeInfo.tag}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between border-b border-border/50 pb-2">
                <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground/70" />
                  Attendance Status
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {punchResult?.status ||
                    (mode === "check-in"
                      ? "Present"
                      : mode === "check-out"
                      ? "Checked Out"
                      : mode === "break-in"
                      ? "On Break"
                      : "Checked In")}
                </span>
              </div>

              {punchResult?.workingHours != null && (
                <div className="flex items-center justify-between border-b border-border/50 pb-2">
                  <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                    <Clock className="h-3.5 w-3.5 text-muted-foreground/70" />
                    Working Hours
                  </span>
                  <span className="font-mono font-semibold text-foreground text-xs px-2 py-0.5 rounded bg-muted/60 border border-border/50">
                    {fmtHours(Math.round(punchResult.workingHours * 3600))}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-muted-foreground flex items-center gap-1.5 font-medium">
                  <MapPin className="h-3.5 w-3.5 text-muted-foreground/70" />
                  Location Verification
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-foreground text-[11px] px-2 py-0.5 rounded-md bg-muted/60 border border-border/50">
                  <MapPin className="h-3 w-3 text-emerald-500 shrink-0" />
                  {punchResult?.isInsideGeofence ? "Inside Office Geofence" : "GPS Logged"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Footer controls */}
        <div className="pt-2">
          {stage === "success" ? (
            <Button
              size="sm"
              onClick={() => {
                stopCamera();
                onOpenChange(false);
              }}
              className="w-full h-10 gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-semibold shadow-md shadow-emerald-500/25 text-xs rounded-xl transition-all cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" /> Done
            </Button>
          ) : stage === "error" ? (
            <div className="flex items-center justify-between gap-3 w-full">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  stopCamera();
                  onOpenChange(false);
                }}
                className="text-xs rounded-xl"
              >
                Close
              </Button>
              {isLocationError ? (
                <Button
                  size="sm"
                  onClick={handleRetryWithLocation}
                  className="gap-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-semibold shadow-md shadow-amber-500/25 text-xs rounded-xl cursor-pointer"
                >
                  <MapPin className="h-3.5 w-3.5" /> Retry with Location
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={startCamera}
                  className="gap-2 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-700 hover:to-fuchsia-700 text-white font-semibold shadow-md shadow-violet-500/25 text-xs rounded-xl cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Try Again
                </Button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-end w-full">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  stopCamera();
                  onOpenChange(false);
                }}
                className="text-xs rounded-xl"
              >
                Cancel
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
