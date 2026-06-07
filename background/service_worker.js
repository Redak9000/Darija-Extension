const MENU_ID = "translate-to-darija";
const STORAGE_KEY = "lastSelectedText";

// Runs when the extension is first installed
// Creates the context menu option and configures side panel behavior
chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Translate to Darija",
    contexts: ["selection"]
  });

  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

// Handles context menu clicks when user selects "Translate to Darija"
// Stores the selected text and opens the side panel
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id || !info.selectionText) {
    return;
  }

  const selectedText = info.selectionText.trim();
  if (!selectedText) {
    return;
  }

  await chrome.storage.local.set({ [STORAGE_KEY]: selectedText });

  chrome.runtime.sendMessage({
    type: "SELECTION_UPDATED",
    text: selectedText,
    source: "context-menu"
  });

  await chrome.sidePanel.open({ tabId: tab.id });
});

// Listens for messages from content script and sidepanel
// Handles SELECTION_UPDATED and GET_LAST_SELECTION message types
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "SELECTION_UPDATED" && typeof message.text === "string") {
    const selectedText = message.text.trim();

    if (!selectedText) {
      sendResponse({ ok: false });
      return true;
    }

    chrome.storage.local.set({ [STORAGE_KEY]: selectedText }).then(() => {
      chrome.runtime.sendMessage({
        type: "SELECTION_UPDATED",
        text: selectedText,
        source: sender?.tab?.id ? "content-script" : "unknown"
      });
      sendResponse({ ok: true });
    });

    return true;
  }

  if (message?.type === "GET_LAST_SELECTION") {
    chrome.storage.local.get(STORAGE_KEY).then((result) => {
      sendResponse({ text: result[STORAGE_KEY] || "" });
    });
    return true;
  }

  return false;
});
