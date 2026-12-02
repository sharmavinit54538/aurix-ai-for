import { useEffect, useRef, useState, useCallback } from "react";
import {
  AlertCircle,
  Calendar,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  Printer,
  RotateCcw,
  RotateCw,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { PayslipHistoryItem } from "@/services/payrollApi";
import { payrollApi } from "@/services/payrollApi";

interface PayslipPreviewDialogProps {
  isOpen: boolean;
  onClose: () => void;
  payslip: PayslipHistoryItem | null;
  isLoading: boolean;
  onDownload: () => void;
  _onPrint?: () => void;
}

export function PayslipPreviewDialog({
  isOpen,
  onClose,
  payslip,
  isLoading,
  onDownload,
  _onPrint,
}: PayslipPreviewDialogProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const pdfUrlRef = useRef<string | null>(null);
  const requestRef = useRef(0);
  const runId = payslip?.runId;
  const employeeId = payslip?.employeeId;
  const payslipId = payslip?.id;

  const releasePdf = useCallback(() => {
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    pdfUrlRef.current = null;
    setPdfBlobUrl(null);
  }, []);

  const fetchPdf = useCallback(async () => {
    if (!payslipId && (!runId || !employeeId)) return;

    const request = ++requestRef.current;

    setPdfError(null);
    releasePdf();
    setPdfLoading(true);

    try {
      const blob = payslipId
        ? await payrollApi.downloadPayslipById(payslipId)
        : await payrollApi.downloadPayslip(runId!, employeeId!);
      if (request !== requestRef.current) return;
      const signature = await blob.slice(0, 5).text();
      if (request !== requestRef.current) return;
      if (signature !== "%PDF-") {
        setPdfError("Invalid response: Expected PDF document.");
        return;
      }
      const url = URL.createObjectURL(blob.slice(0, blob.size, "application/pdf"));
      pdfUrlRef.current = url;
      setPdfBlobUrl(url);
    } catch (err) {
      if (request !== requestRef.current) return;
      const status = (err as { response?: { status?: number } })?.response?.status;
      setPdfError(status === 404
        ? "Payslip PDF not found. The payslip may not have been generated yet."
        : status === 401 || status === 403
          ? "You are not authorized to view this payslip."
          : status ? `Failed to load payslip (${status}).` : "Network error while loading payslip PDF.");
    } finally {
      if (request === requestRef.current) setPdfLoading(false);
    }
  }, [payslipId, runId, employeeId, releasePdf]);

  useEffect(() => {
    if (isOpen && (payslipId || (runId && employeeId))) void fetchPdf();
    else releasePdf();
    return () => {
      requestRef.current += 1;
      releasePdf();
    };
  }, [isOpen, payslipId, runId, employeeId, fetchPdf, releasePdf]);

  const handleZoomIn = () => setScale((s) => Math.min(s + 0.25, 3));
  const handleZoomOut = () => setScale((s) => Math.max(s - 0.25, 0.5));
  const handleFitWidth = () => setScale(1);
  const handleFitPage = () => setScale(0.75);
  const handleRotate = (direction: "cw" | "ccw") => {
    iframeRef.current?.contentWindow?.postMessage({ type: "rotate", direction }, "*");
  };

  const handlePrint = () => {
    iframeRef.current?.contentWindow?.focus();
    iframeRef.current?.contentWindow?.print();
  };

  const handleDownload = () => {
    onDownload();
  };

  const handleFullscreenToggle = () => {
    setIsFullscreen((prev) => !prev);
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="h-[100dvh] w-screen max-h-none max-w-none overflow-hidden rounded-none border-0 p-0 [&>button.absolute]:hidden">
        <div className="flex h-full min-h-0 flex-col bg-background">
        <DialogHeader className="shrink-0 space-y-3 border-b border-border/80 bg-card/40 p-4 text-left sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/60 px-3 py-1 text-xs font-semibold text-foreground/85">
                <FileText className="h-3.5 w-3.5 text-indigo-400" /> Payroll Documents
              </div>
              <DialogTitle className="flex items-center gap-2 truncate text-lg font-bold tracking-tight text-foreground sm:text-xl">
                <FileText className="h-5 w-5 shrink-0 text-indigo-400" />
                <span className="truncate">Payslip: {payslip?.periodName || "Payroll Cycle"}</span>
              </DialogTitle>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {payslip?.employeeName && <span className="inline-flex items-center gap-1.5"><User className="h-3.5 w-3.5" />{payslip.employeeName}</span>}
                {payslip?.employeeId && <span className="font-mono text-xs">ID: {payslip.employeeId}</span>}
                {payslip?.paymentDate && <span className="inline-flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" />Paid {new Date(payslip.paymentDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>}
              </div>
            </div>
            <Button variant="outline" size="icon" onClick={onClose} className="h-9 w-9 shrink-0 rounded-xl" aria-label="Close payslip preview"><X className="h-4 w-4" /></Button>
          </div>
          <div className="flex items-center gap-1">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleZoomOut}
                    disabled={scale <= 0.5}
                    className="h-8 w-8"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Zoom Out</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleFitWidth}
                    className="h-8 w-8"
                    aria-label="Fit to width"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Fit to Width</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleFitPage}
                    className="h-8 w-8"
                    aria-label="Fit to page"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Fit to Page</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleZoomIn}
                    disabled={scale >= 3}
                    className="h-8 w-8"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Zoom In</TooltipContent>
              </Tooltip>

              <span className="text-xs font-mono text-muted-foreground w-16 text-center">
                {Math.round(scale * 100)}%
              </span>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => handleRotate("ccw")}
                    className="h-8 w-8"
                    aria-label="Rotate counter-clockwise"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Rotate Left</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => handleRotate("cw")}
                    className="h-8 w-8"
                    aria-label="Rotate clockwise"
                  >
                    <RotateCw className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Rotate Right</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handlePrint}
                    disabled={isLoading || !pdfBlobUrl}
                    className="h-8 w-8"
                    aria-label="Print payslip"
                  >
                    <Printer className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Print</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleDownload}
                    disabled={isLoading || !pdfBlobUrl}
                    className="h-8 w-8"
                    aria-label="Download PDF"
                  >
                    <Download className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Download PDF</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleFullscreenToggle}
                    className="h-8 w-8"
                    aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                  >
                    {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={onClose}
                    className="h-8 w-8"
                    aria-label="Close preview"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Close</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </DialogHeader>

        <div className={`min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 ${isFullscreen ? "fixed inset-0 z-50 bg-background" : ""}`}>
          <div className="space-y-2">
          <div className="text-sm font-semibold text-muted-foreground">Inline Payslip View</div>
          <div className="relative min-h-[65vh] overflow-hidden rounded-2xl border border-border bg-card/60 p-1 sm:min-h-[72vh]">
          {isLoading || pdfLoading ? (
            <div className="flex min-h-[65vh] flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="space-y-3 text-center">
                <svg
                  className="animate-spin h-10 w-10 text-primary mx-auto"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                <p className="text-sm text-muted-foreground">Loading payslip PDF...</p>
              </div>
            </div>
          ) : pdfError ? (
            <div className="flex min-h-[65vh] items-center justify-center p-6 text-center">
              <div className="max-w-md">
                <AlertCircle className="mx-auto mb-3 h-10 w-10 text-destructive" />
                <h3 className="text-lg font-semibold text-foreground mb-2">Unable to Load Payslip</h3>
                <p className="text-sm text-muted-foreground mb-4">{pdfError}</p>
                <Button variant="outline" size="sm" onClick={fetchPdf} className="gap-1.5">
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </Button>
              </div>
            </div>
          ) : pdfBlobUrl ? (
            <iframe
              ref={iframeRef}
              src={pdfBlobUrl}
              className="h-[65vh] w-full border-0 bg-white sm:h-[72vh]"
              style={{
                transform: `scale(${scale})`,
                transformOrigin: "top center",
                width: `${100 / scale}%`,
              }}
              title={`Payslip - ${payslip?.periodName || "Preview"}`}
            />
          ) : (
            <div className="flex min-h-[65vh] items-center justify-center">
              <p className="text-muted-foreground">No payslip data available.</p>
            </div>
          )}
          </div>
          </div>
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default PayslipPreviewDialog;
