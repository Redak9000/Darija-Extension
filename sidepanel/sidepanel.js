const sourceTextEl = document.getElementById("sourceText");
const resultTextEl = document.getElementById("resultText");
const statusEl = document.getElementById("status");
const translateBtn = document.getElementById("translateBtn");
const clearBtn = document.getElementById("clearBtn");
const targetLanguageEl = document.getElementById("targetLanguage");
const providerNameEl = document.getElementById("providerName");
const apiKeyEl = document.getElementById("apiKey");
const modelNameEl = document.getElementById("modelName");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");

const SETTINGS_KEY = "translatorSettings";

// Default settings for the translator
const defaultSettings = {
  provider: "openrouter",
  apiKey: "",
  model: "openrouter/auto",
  targetLanguage: "english"
};

let settings = { ...defaultSettings };

// Language-specific configurations for fallback providers
const LANGUAGE_CONFIG = {
  english: {
    sourceCode: "en",
    targetCode: "en",
    name: "English"
  },
  darija: {
    sourceCode: "en",
    targetCode: "ar",
    name: "Moroccan Darija"
  },
  arabic: {
    sourceCode: "en",
    targetCode: "ar",
    name: "Modern Standard Arabic"
  },
  french: {
    sourceCode: "en",
    targetCode: "fr",
    name: "French"
  },
  spanish: {
    sourceCode: "en",
    targetCode: "es",
    name: "Spanish"
  }
};

// Array of free translation provider APIs that can be used as fallback
const TRANSLATION_PROVIDERS = [
  {
    name: "LibreTranslate",
    type: "post-json",
    url: "https://libretranslate.de/translate"
  },
  {
    name: "Argos OpenTech",
    type: "post-json",
    url: "https://translate.argosopentech.com/translate"
  },
  {
    name: "MyMemory",
    type: "get-json",
    url: "https://api.mymemory.translated.net/get"
  }
];

// Returns the appropriate API endpoint URL based on the selected provider (OpenAI or OpenRouter)
function getAiEndpoint() {
  if (settings.provider === "openai") {
    return "https://api.openai.com/v1/chat/completions";
  }

  return "https://openrouter.ai/api/v1/chat/completions";
}

// Generates the required headers for API requests with authentication and provider info
function getAiHeaders() {
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${settings.apiKey}`
  };

  if (settings.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://darija-side-translator.local";
    headers["X-Title"] = "Darija Side Translator";
  }

  return headers;
}

// Loads translator settings from browser storage and updates the UI
async function loadSettings() {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  settings = { ...defaultSettings, ...(result?.[SETTINGS_KEY] || {}) };
  providerNameEl.value = settings.provider || defaultSettings.provider;
  apiKeyEl.value = settings.apiKey || "";
  modelNameEl.value = settings.model || defaultSettings.model;
  targetLanguageEl.value = settings.targetLanguage || defaultSettings.targetLanguage;
}

// Saves the current translator settings to browser storage
async function saveSettings() {
  settings = {
    provider: providerNameEl.value || defaultSettings.provider,
    apiKey: apiKeyEl.value.trim(),
    model: modelNameEl.value.trim() || defaultSettings.model,
    targetLanguage: targetLanguageEl.value || defaultSettings.targetLanguage
  };

  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  setStatus("Settings saved.");
}

// Displays a status message to the user in the sidepanel
// Shows in red if isError is true, otherwise uses default text color
function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#b91c1c" : "inherit";
}

// Fetches data from a URL with a timeout to prevent hanging requests
// Aborts the request if it takes longer than the specified timeout
async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

// Formats the request parameters for a specific translation provider
// Handles both POST-based and GET-based translation APIs
function getProviderRequest(provider, text) {
  const langConfig = LANGUAGE_CONFIG[settings.targetLanguage] || LANGUAGE_CONFIG.darija;
  
  if (provider.type === "post-json") {
    return {
      url: provider.url,
      options: {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          q: text,
          source: langConfig.sourceCode,
          target: langConfig.targetCode,
          format: "text"
        })
      }
    };
  }

  const params = new URLSearchParams({
    q: text,
    langpair: `${langConfig.sourceCode}|${langConfig.targetCode}`
  });

  return {
    url: `${provider.url}?${params.toString()}`,
    options: { method: "GET" }
  };
}

// Extracts the translated text from the API response
// Handles different response formats depending on the provider
function parseTranslatedText(provider, data) {
  if (provider.type === "post-json") {
    return data?.translatedText || "";
  }

  return data?.responseData?.translatedText || "";
}

// Attempts to translate text using multiple fallback translation providers
// Tries each provider in order and returns the first successful translation
async function translateWithFallbackProviders(text) {
  const errors = [];

  for (const provider of TRANSLATION_PROVIDERS) {
    try {
      const request = getProviderRequest(provider, text);
      const response = await fetchWithTimeout(request.url, request.options);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      const translatedText = parseTranslatedText(provider, data).trim();

      if (!translatedText) {
        throw new Error("Empty translation response");
      }

      return translatedText;
    } catch (error) {
      errors.push(`${provider.name}: ${error.message}`);
    }
  }

  throw new Error(`Fallback providers failed. ${errors.join(" | ")}`);
}

// Main translation function that decides whether to use AI or fallback providers
// Uses AI model if available and configured, otherwise falls back to free providers
async function translateToDarija(text) {
  if (settings.provider === "fallback") {
    return translateWithFallbackProviders(text);
  }

  if (settings.apiKey) {
    try {
      return await translateWithAiModel(text);
    } catch (error) {
      if (error?.statusCode === 429 || error?.statusCode === 402) {
        setStatus("AI quota exceeded. Using fallback translator...", true);
        return translateWithFallbackProviders(text);
      }
      throw error;
    }
  }

  throw new Error("Missing API key. Add your provider key in AI Darija settings or choose fallback provider.");
}

// Translates text using an AI model (OpenAI or OpenRouter)
// Includes system prompt to ensure translation to the selected language
async function translateWithAiModel(text) {
  const langConfig = LANGUAGE_CONFIG[settings.targetLanguage] || LANGUAGE_CONFIG.darija;
  
  const systemPrompts = {
    english: "You are a translator. Return ONLY the text in English without any explanation, commentary, or additional text.",
    darija: "You are a translator. Translate English to Moroccan Darija ONLY. Return ONLY the translated text without any explanation, commentary, or additional text.",
    arabic: "You are a translator. Translate English to Modern Standard Arabic ONLY. Return ONLY the translated text without any explanation, commentary, or additional text.",
    french: "You are a translator. Translate English to French ONLY. Return ONLY the translated text without any explanation, commentary, or additional text.",
    spanish: "You are a translator. Translate English to Spanish ONLY. Return ONLY the translated text without any explanation, commentary, or additional text."
  };

  const response = await fetchWithTimeout(getAiEndpoint(), {
    method: "POST",
    headers: getAiHeaders(),
    body: JSON.stringify({
      model: settings.model,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: systemPrompts[settings.targetLanguage] || systemPrompts.darija
        },
        {
          role: "user",
          content: text
        }
      ]
    })
  });

  if (!response.ok) {
    const body = await response.text();
    const error = new Error(
      response.status === 429
        ? "AI quota exceeded. Update billing/quota or switch to fallback provider."
        : `AI provider failed (HTTP ${response.status})`
    );
    error.statusCode = response.status;
    error.rawBody = body;
    throw error;
  }

  const data = await response.json();
  const translated = data?.choices?.[0]?.message?.content?.trim();

  if (!translated) {
    throw new Error("AI provider returned an empty response.");
  }

  return translated;
}

// Handles the translation button click
// Validates input, calls translateToDarija, and displays the result
async function performTranslation() {
  const text = sourceTextEl.value.trim();

  if (!text) {
    resultTextEl.value = "";
    setStatus("No source text to translate.", true);
    return;
  }

  setStatus("Translating...");
  translateBtn.disabled = true;

  try {
    const translated = await translateToDarija(text);
    resultTextEl.value = translated;
    setStatus("Translated successfully.");
  } catch (error) {
    resultTextEl.value = "";
    setStatus(`Error: ${error.message}`, true);
  } finally {
    translateBtn.disabled = false;
  }
}

// Applies text received from content script to the source text field
// Automatically triggers translation after applying the text
function applyIncomingSelection(selectedText) {
  if (!selectedText || typeof selectedText !== "string") {
    return;
  }

  sourceTextEl.value = selectedText;
  performTranslation();
}

loadSettings().then(() => {
  chrome.runtime.sendMessage({ type: "GET_LAST_SELECTION" }, (response) => {
    if (chrome.runtime.lastError) {
      setStatus(chrome.runtime.lastError.message, true);
      return;
    }

    if (response?.text) {
      applyIncomingSelection(response.text);
    }
  });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "SELECTION_UPDATED" && typeof message.text === "string") {
    applyIncomingSelection(message.text);
  }
});

translateBtn.addEventListener("click", performTranslation);
targetLanguageEl.addEventListener("change", () => {
  settings.targetLanguage = targetLanguageEl.value;
  chrome.storage.local.set({ [SETTINGS_KEY]: settings });
});
saveSettingsBtn.addEventListener("click", () => {
  saveSettings().catch((error) => {
    setStatus(`Settings error: ${error.message}`, true);
  });
});
clearBtn.addEventListener("click", () => {
  sourceTextEl.value = "";
  resultTextEl.value = "";
  setStatus("");
});
