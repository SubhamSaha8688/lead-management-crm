const HH_BASE = "https://crm.henryharvin.com";

async function fetchCsrfToken() {
  const res = await fetch(`${HH_BASE}/portal-new/my-leads`, {
    method: "GET",
    credentials: "include"
  });

  if (!res.ok) {
    throw new Error(`Henry Harvin portal returned HTTP ${res.status}`);
  }

  const html = await res.text();

  // Try <meta name="csrf-token" content="...">
  const metaMatch = html.match(/<meta\s+name=["']csrf-token["']\s+content=["']([^"']+)["']/i);
  if (metaMatch && metaMatch[1]) {
    return metaMatch[1];
  }

  // Fallback: <input type="hidden" name="_token" value="...">
  const inputMatch = html.match(/name=["']_token["'][^>]*value=["']([^"']+)["']/i);
  if (inputMatch && inputMatch[1]) {
    return inputMatch[1];
  }

  throw new Error("Could not find CSRF token. Please make sure you are logged in to crm.henryharvin.com.");
}

async function syncLeadToHenryHarvin(payload) {
  const token = await fetchCsrfToken();

  const form = new URLSearchParams();
  form.append("_token", token);
  form.append("lead_id", payload.lead_id || "");
  if (payload.name) form.append("name", payload.name);
  if (payload.email) form.append("email", payload.email);
  form.append("alt_email", "");
  form.append("countryCode", "+91");
  if (payload.mobile) form.append("mobile", payload.mobile);
  form.append("alt_mobile", payload.alt_mobile || "");
  if (payload.quality) form.append("quality", payload.quality);
  if (payload.painarea) form.append("painarea", payload.painarea);
  if (payload.followup_time) form.append("followup_time", payload.followup_time);
  if (payload.description) form.append("description", payload.description);

  const res = await fetch(`${HH_BASE}/portal-new/update-this-lead`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With": "XMLHttpRequest",
      "Accept": "*/*"
    },
    body: form.toString()
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Update failed (HTTP ${res.status}): ${errText.slice(0, 120)}`);
  }

  const result = {
    success: true,
    leadId: payload.lead_id,
    syncedAt: new Date().toISOString()
  };

  await chrome.storage.local.set({ lastSync: result });
  return result;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "SYNC_TO_HENRY_HARVIN") return false;

  syncLeadToHenryHarvin(message.payload)
    .then((result) => sendResponse(result))
    .catch(async (err) => {
      const failResult = {
        success: false,
        leadId: message.payload?.lead_id || "",
        message: err.message || "Unknown error",
        syncedAt: new Date().toISOString()
      };
      await chrome.storage.local.set({ lastSync: failResult });
      sendResponse(failResult);
    });

  return true; // Keep message channel open for async sendResponse
});
