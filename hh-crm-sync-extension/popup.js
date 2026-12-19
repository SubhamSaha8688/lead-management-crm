chrome.storage.local.get(["lastSync"], ({ lastSync }) => {
  const el = document.getElementById("status");
  if (!lastSync) {
    el.textContent = "Ready. No updates synced yet in this session.";
    return;
  }

  const time = new Date(lastSync.syncedAt).toLocaleTimeString();
  if (lastSync.success) {
    el.innerHTML = `<div class="ok">✓ Last Sync Succeeded</div><div>Lead ID: ${lastSync.leadId}</div><div>Time: ${time}</div>`;
  } else {
    el.innerHTML = `<div class="err">✕ Last Sync Failed</div><div>Lead ID: ${lastSync.leadId || "N/A"}</div><div>${lastSync.message}</div><div>Time: ${time}</div>`;
  }
});
