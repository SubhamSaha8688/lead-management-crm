const HH_BASE = "https://crm.henryharvin.com";
const MEMBER_ID = "2872";
const AGENT_ID = "subham.saha@henryharvin.in";

async function callPopupUpdate(leadId, col, value) {
  const url = new URL(`${HH_BASE}/portal-new/api/update-popup-lead/${encodeURIComponent(leadId)}`);
  url.searchParams.set("col", col);
  url.searchParams.set("value", value);
  url.searchParams.set("member_id", MEMBER_ID);

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      "Accept": "*/*"
    }
  });

  if (!res.ok) {
    throw new Error(`Failed updating ${col} (HTTP ${res.status})`);
  }
  return res.json().catch(() => ({ ok: true }));
}

async function callDescriptionUpdate(leadId, description) {
  const url = new URL(`${HH_BASE}/portal-new/des/for/update`);
  url.searchParams.set("l_id", leadId);
  url.searchParams.set("des", description);
  url.searchParams.set("pre", "");
  url.searchParams.set("agentId", AGENT_ID);

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      "Accept": "*/*"
    }
  });

  if (!res.ok) {
    throw new Error(`Failed updating description (HTTP ${res.status})`);
  }
  return res.json().catch(() => ({ ok: true }));
}

async function syncLeadToHenryHarvin(payload) {
  const leadId = payload.lead_id;
  if (!leadId) {
    throw new Error("Missing lead_id for Official CRM sync.");
  }

  const tasks = [];

  if (payload.name) {
    tasks.push(callPopupUpdate(leadId, "name", payload.name));
  }
  if (payload.lead_quality) {
    tasks.push(callPopupUpdate(leadId, "lead_quality", payload.lead_quality));
  }
  if (payload.painarea) {
    tasks.push(callPopupUpdate(leadId, "painarea", payload.painarea));
  }
  if (payload.followuptime) {
    tasks.push(callPopupUpdate(leadId, "followuptime", payload.followuptime));
  }
  if (payload.language) {
    tasks.push(callPopupUpdate(leadId, "language", payload.language));
  }
  if (payload.description) {
    tasks.push(callDescriptionUpdate(leadId, payload.description));
  }

  if (tasks.length === 0) {
    return {
      success: true,
      leadId,
      message: "No Official CRM fields selected to sync.",
      syncedAt: new Date().toISOString()
    };
  }

  await Promise.all(tasks);

  const result = {
    success: true,
    leadId,
    syncedFieldsCount: tasks.length,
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

  return true;
});
