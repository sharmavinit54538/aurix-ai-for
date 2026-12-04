import QRCode from "qrcode";

function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(objectUrl);
}

/**
 * Generates or downloads a high-resolution PNG QR code for a public application URL.
 */
export async function downloadQrCodePng(
  applyUrl: string,
  filenameBase = "job-application-qr",
  existingDataUrl?: string | null,
): Promise<void> {
  const safeBase = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "job-qr";
  const dataUrl =
    existingDataUrl && existingDataUrl.startsWith("data:image/png")
      ? existingDataUrl
      : await QRCode.toDataURL(applyUrl, {
          width: 512,
          margin: 2,
          color: { dark: "#0f172a", light: "#ffffff" },
        });

  if (typeof window === "undefined" || typeof document === "undefined") return;
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `${safeBase}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Generates or downloads a crisp SVG QR code for a public application URL.
 */
export async function downloadQrCodeSvg(
  applyUrl: string,
  filenameBase = "job-application-qr",
  existingSvg?: string | null,
): Promise<void> {
  const safeBase = filenameBase.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "job-qr";
  const svgMarkup =
    existingSvg && existingSvg.includes("<svg")
      ? existingSvg
      : await QRCode.toString(applyUrl, {
          type: "svg",
          width: 512,
          margin: 2,
          color: { dark: "#0f172a", light: "#ffffff" },
        });

  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  triggerBlobDownload(blob, `${safeBase}.svg`);
}

/**
 * Produces both PNG data URL and inline SVG markup client-side using the real apply URL
 * as fallback when backend QR binary helper isn't already hydrated.
 */
export async function generateClientQrAssets(applyUrl: string): Promise<{
  qrDataUrl: string;
  qrSvg: string;
}> {
  const [qrDataUrl, qrSvg] = await Promise.all([
    QRCode.toDataURL(applyUrl, {
      width: 360,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    }),
    QRCode.toString(applyUrl, {
      type: "svg",
      width: 360,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    }),
  ]);
  return { qrDataUrl, qrSvg };
}
