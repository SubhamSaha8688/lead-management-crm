const HH_BASE = "https://crm.henryharvin.com/portal-new";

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
 * Syncs lead fields directly to Official Henry Harvin CRM via GET requests
 * using the browser's active logged-in session cookies (no extension needed).
 */
export async function syncToOfficialCrm({
  leadId,
  name,
  lead_quality,
  painarea,
  language,
  followuptime,
  description
}) {
  if (!leadId) return { success: false, count: 0 };

  const urls = [];

  if (name) {
    urls.push(
      `${HH_BASE}/api/update-popup-lead/${encodeURIComponent(leadId)}?col=name&value=${encodeURIComponent(name)}`
    );
  }
  if (lead_quality) {
    const mappedQuality = mapQualityToOfficial(lead_quality);
    urls.push(
      `${HH_BASE}/api/update-popup-lead/${encodeURIComponent(leadId)}?col=lead_quality&value=${encodeURIComponent(mappedQuality)}`
    );
  }
  if (painarea) {
    urls.push(
      `${HH_BASE}/api/update-popup-lead/${encodeURIComponent(leadId)}?col=painarea&value=${encodeURIComponent(painarea)}`
    );
  }
  if (language) {
    urls.push(
      `${HH_BASE}/api/update-popup-lead/${encodeURIComponent(leadId)}?col=language&value=${encodeURIComponent(language)}`
    );
  }
  if (followuptime) {
    urls.push(
      `${HH_BASE}/api/update-popup-lead/${encodeURIComponent(leadId)}?col=followuptime&value=${encodeURIComponent(followuptime)}`
    );
  }
  if (description) {
    urls.push(
      `${HH_BASE}/des/for/update?l_id=${encodeURIComponent(leadId)}&des=${encodeURIComponent(description)}`
    );
  }

  if (urls.length === 0) return { success: true, count: 0 };

  await Promise.all(
    urls.map((url) =>
      fetch(url, {
        method: "GET",
        mode: "no-cors",
        credentials: "include"
      }).catch(() => null)
    )
  );

  return { success: true, count: urls.length };
}
