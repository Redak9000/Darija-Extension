let lastSentText = "";

// Extracts selected text from input fields or textareas
// Returns the selected portion of text within the active input element
function getInputSelectionText(activeElement) {
  if (!activeElement) {
    return "";
  }

  const tagName = activeElement.tagName?.toLowerCase();
  const isTextInput =
    tagName === "textarea" ||
    (tagName === "input" && ["text", "search", "url", "tel", "email"].includes(activeElement.type));

  if (!isTextInput) {
    return "";
  }

  const start = activeElement.selectionStart;
  const end = activeElement.selectionEnd;

  if (typeof start !== "number" || typeof end !== "number" || start === end) {
    return "";
  }

  return activeElement.value.slice(start, end).trim();
}

// Gets the currently selected text on the webpage
// First checks for text selected in input fields, then falls back to page selection
function getSelectedText() {
  const inputSelection = getInputSelectionText(document.activeElement);
  if (inputSelection) {
    return inputSelection;
  }

  return window.getSelection ? window.getSelection().toString().trim() : "";
}

// Sends the currently selected text to the extension via message passing
// Only sends if text has changed since last selection to avoid duplicate messages
function pushSelectionToExtension() {
  const selectedText = getSelectedText();

  if (!selectedText || selectedText === lastSentText) {
    return;
  }

  lastSentText = selectedText;

  chrome.runtime.sendMessage({
    type: "SELECTION_UPDATED",
    text: selectedText
  });
}

document.addEventListener("mouseup", pushSelectionToExtension);
document.addEventListener("keyup", pushSelectionToExtension);
document.addEventListener("selectionchange", pushSelectionToExtension);