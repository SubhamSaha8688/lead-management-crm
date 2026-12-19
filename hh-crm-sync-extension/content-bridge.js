// Bridge between the AI Lead Management CRM web page and the extension background worker
window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data) return;
  if (event.data.type !== "HH_SYNC_LEAD_UPDATE") return;

  chrome.runtime.sendMessage(
    {
      type: "SYNC_TO_HENRY_HARVIN",
      payload: event.data.payload
    },
    (response) => {
      if (chrome.runtime.lastError) {
        window.postMessage(
          {
            type: "HH_SYNC_LEAD_RESULT",
            payload: {
              success: false,
              message: chrome.runtime.lastError.message
            }
          },
          "*"
        );
        return;
      }

      window.postMessage(
        {
          type: "HH_SYNC_LEAD_RESULT",
          payload: response
        },
        "*"
      );
    }
  );
});
