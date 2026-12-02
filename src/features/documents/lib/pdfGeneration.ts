import { resolveAssetUrl } from "@/lib/company-branding";

export interface PDFGenerationOptions {
  companyName: string;
  companyAddress?: string;
  companyCity?: string;
  companyState?: string;
  companyCountry?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  logoUrl?: string | null;
  stampUrl?: string | null;
  signatureUrl?: string | null;
  signatoryName?: string;
  signatoryDesignation?: string;
  documentTitle: string;
  documentRef?: string;
  issueDate?: string;
  content: string;
  authorized?: boolean;
  showStamp?: boolean;
  showSignature?: boolean;
}

export interface PreloadedAssets {
  logoBlob?: Blob;
  stampBlob?: Blob;
  signatureBlob?: Blob;
  logoUrl?: string | null;
  stampUrl?: string | null;
  signatureUrl?: string | null;
}

async function fetchImageAsBlob(url: string): Promise<Blob | null> {
  try {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return null;
    return blob;
  } catch {
    return null;
  }
}

async function fetchAuthenticatedImageAsBlob(url: string): Promise<Blob | null> {
  try {
    const { getAccessToken } = await import("@/api/tokens");
    const token = getAccessToken();
    const response = await fetch(url, {
      cache: "no-cache",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: "include",
    });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return null;
    return blob;
  } catch {
    return null;
  }
}

export async function preloadBrandingAssets(options: PDFGenerationOptions): Promise<PreloadedAssets> {
  const results: PreloadedAssets = {};

  const assetUrls = [
    { key: "logoUrl", url: options.logoUrl },
    { key: "stampUrl", url: options.stampUrl },
    { key: "signatureUrl", url: options.signatureUrl },
  ];

  for (const { key, url } of assetUrls) {
    if (!url) continue;

    const resolvedUrl = resolveAssetUrl(url);
    if (!resolvedUrl) continue;

    if (key === "logoUrl") results.logoUrl = resolvedUrl;
    else if (key === "stampUrl") results.stampUrl = resolvedUrl;
    else if (key === "signatureUrl") results.signatureUrl = resolvedUrl;

    let isApiProtectedPath = resolvedUrl.startsWith("/api/");
    if (!isApiProtectedPath) {
      try {
        isApiProtectedPath = new URL(resolvedUrl).pathname.startsWith("/api/");
      } catch {
        isApiProtectedPath = false;
      }
    }

    const blob = isApiProtectedPath
      ? await fetchAuthenticatedImageAsBlob(resolvedUrl)
      : await fetchImageAsBlob(resolvedUrl);

    if (blob) {
      if (key === "logoUrl") results.logoBlob = blob;
      else if (key === "stampUrl") results.stampBlob = blob;
      else if (key === "signatureUrl") results.signatureBlob = blob;
    }
  }

  return results;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function generateBrandedPDF(
  options: PDFGenerationOptions,
  preloadedAssets?: PreloadedAssets
): Promise<Blob> {
  const assets = preloadedAssets || (await preloadBrandingAssets(options));

  const logoBase64 = assets.logoBlob ? await blobToBase64(assets.logoBlob) : undefined;
  const stampBase64 = assets.stampBlob ? await blobToBase64(assets.stampBlob) : undefined;
  const signatureBase64 = assets.signatureBlob ? await blobToBase64(assets.signatureBlob) : undefined;

  const htmlContent = generatePDFHTML(options, {
    logoBase64,
    stampBase64,
    signatureBase64,
  });

  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    throw new Error("Failed to open print window. Please allow popups.");
  }

  printWindow.document.write(htmlContent);
  printWindow.document.close();

  return new Promise((resolve, reject) => {
    const checkReady = () => {
      if (printWindow.document.readyState === "complete") {
        printWindow.focus();
        setTimeout(() => {
          printWindow.print();
          setTimeout(() => {
            printWindow.close();
            resolve(new Blob([htmlContent], { type: "text/html" }));
          }, 1000);
        }, 500);
      } else {
        setTimeout(checkReady, 100);
      }
    };
    checkReady();
  });
}

function generatePDFHTML(
  options: PDFGenerationOptions,
  base64Assets: { logoBase64?: string; stampBase64?: string; signatureBase64?: string }
): string {
  const {
    companyName,
    companyAddress,
    companyCity,
    companyState,
    companyCountry,
    companyPhone,
    companyEmail,
    companyWebsite,
    documentTitle,
    documentRef,
    issueDate,
    content,
    authorized: _authorized = false,
    showStamp = true,
    showSignature = true,
  } = options;

  const addressLine = [companyAddress, companyCity, companyState, companyCountry].filter(Boolean).join(", ");
  const contactLine = [companyWebsite, companyEmail, companyPhone].filter(Boolean).join(" • ");

  const logoImg = base64Assets.logoBase64
    ? `<img src="${base64Assets.logoBase64}" alt="${companyName} Logo" style="height: 80px; max-width: 200px; object-fit: contain;">`
    : "";

  const stampImg = showStamp && base64Assets.stampBase64
    ? `<img src="${base64Assets.stampBase64}" alt="${companyName} Official Stamp" style="height: 100px; max-width: 100px; object-fit: contain;">`
    : "";

  const signatureImg = showSignature && base64Assets.signatureBase64
    ? `<img src="${base64Assets.signatureBase64}" alt="Authorized Signature" style="height: 60px; max-width: 200px; object-fit: contain;">`
    : "";

  const displayDate = issueDate || new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${documentTitle} - ${companyName}</title>
  <style>
    @page {
      margin: 2cm;
      size: A4;
    }
    body {
      font-family: Georgia, "Times New Roman", Times, serif;
      font-size: 12pt;
      line-height: 1.6;
      color: #1e293b;
      margin: 0;
      padding: 0;
    }
    .document-container {
      max-width: 21cm;
      margin: 0 auto;
      padding: 2cm;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #1e293b;
      padding-bottom: 24px;
      margin-bottom: 32px;
    }
    .header-left {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .company-info h1 {
      margin: 0;
      font-size: 18pt;
      font-weight: bold;
      color: #1e293b;
    }
    .company-info .address {
      font-size: 10pt;
      color: #64748b;
      margin-top: 4px;
    }
    .company-info .contact {
      font-size: 9pt;
      color: #94a3b8;
      margin-top: 4px;
    }
    .header-right {
      text-align: right;
      font-size: 9pt;
      color: #64748b;
    }
    .header-right .badge {
      display: inline-block;
      padding: 2px 8px;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      font-size: 8pt;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 8px;
    }
    .document-title {
      text-align: center;
      margin: 32px 0;
    }
    .document-title h2 {
      font-size: 16pt;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      border-bottom: 2px solid #1e293b;
      padding-bottom: 8px;
      display: inline-block;
    }
    .content {
      white-space: pre-wrap;
      font-family: inherit;
      font-size: 11pt;
      line-height: 1.7;
      color: #334155;
    }
    .footer {
      margin-top: 48px;
      padding-top: 24px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .signatory-block {
      flex: 1;
      max-width: 45%;
    }
    .signatory-block .label {
      font-size: 9pt;
      color: #64748b;
      margin-bottom: 4px;
    }
    .signatory-block .company-name {
      font-weight: bold;
      font-size: 11pt;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .signatory-block .signature-area {
      min-height: 80px;
      margin: 16px 0;
    }
    .signatory-block .signature-line {
      border-top: 1px solid #94a3b8;
      width: 200px;
      padding-top: 4px;
    }
    .signatory-block .name {
      font-weight: bold;
      font-size: 10pt;
    }
    .signatory-block .designation {
      font-size: 9pt;
      color: #64748b;
    }
    .signatory-block .date {
      font-size: 8pt;
      color: #94a3b8;
      margin-top: 4px;
    }
    .stamp-block {
      flex: 1;
      max-width: 30%;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
    }
    .stamp-block .stamp {
      margin-bottom: 8px;
    }
    .page-info {
      font-size: 8pt;
      color: #94a3b8;
      font-family: monospace;
      text-align: right;
    }
  </style>
</head>
<body>
  <div class="document-container">
    <div class="header">
      <div class="header-left">
        <div class="logo">${logoImg}</div>
        <div class="company-info">
          <h1>${companyName}</h1>
          ${addressLine ? `<div class="address">${addressLine}</div>` : ""}
          ${contactLine ? `<div class="contact">${contactLine}</div>` : ""}
        </div>
      </div>
      <div class="header-right">
        <div class="badge">Official Document</div>
        <div>Date: ${displayDate}</div>
        ${documentRef ? `<div>Ref: ${documentRef}</div>` : ""}
      </div>
    </div>

    <div class="document-title">
      <h2>${documentTitle}</h2>
    </div>

    <div class="content">${content}</div>

    <div class="footer">
      <div class="signatory-block">
        <div class="label">For and on behalf of:</div>
        <div class="company-name">${companyName}</div>
        <div class="signature-area">
          ${signatureImg || '<div style="height: 60px;"></div>'}
        </div>
        <div class="signature-line">
          <div class="name">${options.signatoryName || "Authorized Signatory"}</div>
          <div class="designation">${options.signatoryDesignation || "People Operations & HR"}</div>
          ${signatureImg ? `<div class="date">Signature dated ${displayDate}</div>` : ""}
        </div>
      </div>
      ${showStamp ? `
      <div class="stamp-block">
        <div class="stamp">${stampImg}</div>
      </div>
      ` : ""}
    </div>
  </div>
</body>
</html>
  `;
}

export async function downloadBrandedPDF(
  options: PDFGenerationOptions,
  filename?: string
): Promise<void> {
  const blob = await generateBrandedPDF(options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || `${options.documentTitle.replace(/\s+/g, "_")}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}