/**
 * background.js
 * Service worker for AI Coding Interview Assistant
 * Handles keyboard commands, API calls, and screenshots to bypass CORS and CSP restrictions.
 */

// Listen for keyboard shortcuts safely to prevent connection errors
chrome.commands.onCommand.addListener((command) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!tabs[0]) return;
        
        const tabId = tabs[0].id;
        const tabUrl = tabs[0].url || "";

        // Skip sending messages to restricted pages or non-http/https pages where injection is blocked
        if (!tabUrl.startsWith('http://') && !tabUrl.startsWith('https://')) {
            return;
        }
        
        if (command === 'scan-question' || command === 'fix-code' || command === 'toggle-overlay') {
            // Use modern async/await Promise catch to completely suppress "Could not establish connection" errors
            (async () => {
                try {
                    await chrome.tabs.sendMessage(tabId, { action: command });
                } catch (err) {
                    console.log("AI Assistant: Connection suppressed for inactive tab:", err.message);
                }
            })();
        }
    });
});

// Handle messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_screen') {
        try {
            chrome.tabs.captureVisibleTab(null, { format: 'png' }, (dataUrl) => {
                if (chrome.runtime.lastError) {
                    console.warn("Screen capture warning:", chrome.runtime.lastError.message);
                    sendResponse({ dataUrl: null, error: chrome.runtime.lastError.message });
                } else {
                    sendResponse({ dataUrl: dataUrl });
                }
            });
        } catch (err) {
            console.error("Screen capture crash:", err);
            sendResponse({ dataUrl: null, error: err.message });
        }
        return true; // Keep the message channel open for async response
    }
    
    if (request.action === 'call_ai_api') {
        callAI(request.prompt, request.image, request.provider)
            .then(data => sendResponse({ success: true, data: data }))
            .catch(err => sendResponse({ success: false, error: err.message }));
        return true; // Async response
    }
});

/**
 * Calls the selected AI provider's API.
 * Currently configured to use Gemini API as the primary robust solution for Vision/Code.
 */
async function callAI(prompt, imageBase64, provider) {
    const data = await chrome.storage.local.get(['apiKey', 'aiModel']);
    const apiKey = data.apiKey;
    
    if (!apiKey) {
        throw new Error('API Key is missing. Please configure it in the extension settings.');
    }

    // Default to gemini if not specified
    let model = data.aiModel || 'gemini-2.5-flash';

    // Migrate deprecated models from previous sessions automatically
    if (model === 'gemini-1.5-flash') {
        model = 'gemini-2.5-flash';
        chrome.storage.local.set({ aiModel: 'gemini-2.5-flash' });
    } else if (model === 'gemini-1.5-pro') {
        model = 'gemini-2.5-pro';
        chrome.storage.local.set({ aiModel: 'gemini-2.5-pro' });
    }

    if (model.includes('gemini')) {
        return await callGeminiAPI(apiKey, model, prompt, imageBase64);
    } else {
        throw new Error(`Provider/Model ${model} not implemented yet in this demo.`);
    }
}

/**
 * Call Google Gemini API
 */
async function callGeminiAPI(apiKey, model, prompt, imageBase64) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    
    const parts = [{ text: prompt }];
    
    if (imageBase64) {
        // Remove the data URI prefix (e.g., "data:image/png;base64,")
        const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
        parts.push({
            inline_data: {
                mime_type: "image/png",
                data: base64Data
            }
        });
    }

    const requestBody = {
        contents: [{
            parts: parts
        }]
    };

    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
        const errData = await response.json();
        throw new Error(`Gemini API Error: ${errData.error?.message || response.statusText}`);
    }

    const data = await response.json();
    
    // Safety & Empty checks for Gemini API
    if (!data.candidates || data.candidates.length === 0) {
        if (data.promptFeedback && data.promptFeedback.blockReason) {
            throw new Error(`Gemini blocked request: ${data.promptFeedback.blockReason}`);
        }
        throw new Error("Gemini API returned an empty response. This might be due to safety filters.");
    }

    const candidate = data.candidates[0];
    if (candidate.finishReason && candidate.finishReason !== "STOP") {
        if (candidate.finishReason === "SAFETY") {
            throw new Error("Gemini API blocked the response due to safety/sensitive content filters.");
        } else if (candidate.finishReason === "RECITATION") {
            throw new Error("Gemini API blocked the response due to recitation checks.");
        } else {
            throw new Error(`Gemini API finish status: ${candidate.finishReason}`);
        }
    }

    const text = candidate.content && candidate.content.parts && candidate.content.parts[0] && candidate.content.parts[0].text;
    if (!text) {
        throw new Error("Gemini API returned a response with no text content.");
    }

    return text;
}
