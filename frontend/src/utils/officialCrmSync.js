const HH_BASE = "https://crm.henryharvin.com/portal-new";

export const CRM_POPUP_COLUMNS = [
  { key: "name", label: "Customer Name", type: "text" },
  { key: "email", label: "Email", type: "email" },
  { key: "alt_email", label: "Alternate Email", type: "email" },
  { key: "countryCode", label: "Country Code", type: "text", placeholder: "+91" },
  { key: "mobile", label: "Mobile", type: "text" },
  { key: "alt_mobile", label: "Alternate Mobile", type: "text" },
  { key: "course", label: "Course", type: "text" },
  {
    key: "language",
    label: "Language",
    type: "select",
    options: ["English", "Hindi", "Bengali", "Punjabi", "Urdu", "Marathi", "Telugu", "Tamil", "Gujarati", "Kannada", "Odia", "Malayalam", "Assamese"]
  },
  {
    key: "lead_quality",
    label: "Quality",
    type: "select",
    options: ["Paid", "Next Batch", "Hot", "Warm + NPU", "Hot + NPU", "Warm", "Cold", "Call Again", "NI", "NPU", "Incorrect", "Repeated", "Testing by developer", "No Number", "Invalid Number", "Lead Revived", "unallocated"]
  },
  {
    key: "painarea",
    label: "Pain Area",
    type: "select",
    options: ["Need Followup", "No Response", "Free", "Trust", "Brand", "Govt Certificate", "Trainer Profile", "Curriculum", "Other Related Course", "Fee Issue", "Next Week", "Next Month", "Classroom", "Dates", "Weekday"]
  },
  { key: "upselling_opportunity", label: "Upselling Opportunities", type: "text" },
  { key: "followuptime", label: "Followup Date & Time (YYYY-MM-DD HH:MM)", type: "text", placeholder: "2026-12-23 11:00" },
  { key: "description", label: "Description", type: "textarea" }
];

const QUALITY_MAP = {
  "Hot Lead": "Hot",
  "Warm Lead": "Warm",
  "Cold Lead": "Cold",
  "Call Again": "Call Again",
  "Not Interested": "NI",
  "Converted/Customer": "Paid",
  "Wrong number": "Incorrect",
  "Voicemail": "NPU"
};

export function mapQualityToOfficial(quality) {
  if (!quality) return "";
  return QUALITY_MAP[quality] || quality;
}

/**
 * Syncs selected fields directly to Official Henry Harvin CRM via GET requests
 * using the browser's active logged-in session cookies.
 */
export async function syncToOfficialCrm(leadId, fieldsObj = {}) {
  const cleanId = String(leadId || "").replace(/[^\d]/g, "");
  if (!cleanId) return { success: false, count: 0 };

  const allowedKeys = new Set(CRM_POPUP_COLUMNS.map((c) => c.key));
  const urls = [];

  Object.entries(fieldsObj).forEach(([col, rawVal]) => {
    if (!allowedKeys.has(col)) return;
    if (rawVal === undefined || rawVal === null) return;
    let val = String(rawVal).trim();
    if (!val) return;

    if (col === "lead_quality") {
      val = mapQualityToOfficial(val);
    }
    if (col === "followuptime") {
      // Ensure YYYY-MM-DD HH:MM format (space instead of T)
      val = val.replace("T", " ").slice(0, 16);
    }

    if (col === "description") {
      urls.push(
        `${HH_BASE}/des/for/update?l_id=${cleanId}&des=${encodeURIComponent(val)}`
      );
      return;
    }

    urls.push(
      `${HH_BASE}/api/update-popup-lead/${cleanId}?col=${encodeURIComponent(col)}&value=${encodeURIComponent(val)}`
    );
  });

  if (urls.length === 0) return { success: true, count: 0 };

  // Top-level navigation in a single reusable mini-popup ensures SameSite=Lax session cookies
  // (laravel_session, cf_clearance) are always sent to crm.henryharvin.com without needing an extension.
  const popup = window.open(
    urls[0],
    "hh_crm_sync_popup",
    "width=420,height=180,left=20,top=20,resizable=yes,scrollbars=no"
  );

  for (let i = 1; i < urls.length; i++) {
    await new Promise((r) => setTimeout(r, 750));
    try {
      if (popup && !popup.closed) {
        popup.location.href = urls[i];
      } else {
        window.open(
          urls[i],
          "hh_crm_sync_popup",
          "width=420,height=180,left=20,top=20,resizable=yes,scrollbars=no"
        );
      }
    } catch (_) {
      window.open(
        urls[i],
        "hh_crm_sync_popup",
        "width=420,height=180,left=20,top=20,resizable=yes,scrollbars=no"
      );
    }
  }

  setTimeout(() => {
    try {
      if (popup && !popup.closed) popup.close();
    } catch (_) {}
  }, 1200);

  return { success: true, count: urls.length };
}
