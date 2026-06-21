/**
 * content.js
 * Injected script for the AI Coding Interview Assistant Chrome Extension.
 * Handles the floating Glassmorphism UI, scanning questions/code/errors,
 * and communicating with background.js for AI processing.
 */

(function () {
    // Prevent duplicate injections
    if (window.AICodingAssistantLoaded) return;
    window.AICodingAssistantLoaded = true;

    // State Variables
    let isOverlayVisible = true; // Visible by default to avoid catch-22 in-page trigger issues
    let detectedQuestion = "";
    let detectedCode = "";
    let detectedError = "";
    let detectedLanguage = "Java"; // Default to Java to match user preference!
    let correctedCode = "";
    let explanationText = "";
    let glassTheme = "light"; // Default to Light Glass (white transparent) as requested!
    let isDragging = false;
    let dragStartX, dragStartY;
    let overlayStartX, overlayStartY;

    // Constants
    const OVERLAY_ID = "ai-assistant-overlay";

    // Load theme preference and initialize overlay UI safely when DOM body is ready
    const initOverlay = () => {
        try {
            if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
                chrome.storage.local.get(["extensionGlassTheme"], (data) => {
                    if (data && data.extensionGlassTheme) {
                        glassTheme = data.extensionGlassTheme;
                    }
                    createOverlay();
                });
            } else {
                createOverlay();
            }
        } catch (err) {
            console.warn("AI Assistant: Storage API unavailable, falling back to default theme.", err);
            createOverlay();
        }
    };

    if (document.body) {
        initOverlay();
    } else {
        document.addEventListener("DOMContentLoaded", initOverlay);
    }

    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scan-question') {
            scanQuestionAndCode();
        } else if (request.action === 'fix-code') {
            fixCodeWithAI();
        } else if (request.action === 'toggle-overlay') {
            toggleOverlay();
        }
    });

    // Also support direct in-page keyboard shortcuts just in case background commands fail
    // We register the listener in the CAPTURING phase (using true as the third argument)
    // to prevent Monaco/CodeMirror editor event propagation stops (e.stopPropagation()) from blocking our shortcuts.
    window.addEventListener('keydown', (e) => {
        const isCmdOrCtrl = e.ctrlKey || e.metaKey; // Support both Windows/Linux (Ctrl) and macOS (Cmd)
        if (isCmdOrCtrl && e.shiftKey) {
            const key = e.key ? e.key.toLowerCase() : "";
            const code = e.code ? e.code : "";
            
            if (key === 's' || code === 'KeyS') {
                e.preventDefault();
                e.stopPropagation();
                scanQuestionAndCode();
            } else if (key === 'f' || code === 'KeyF') {
                e.preventDefault();
                e.stopPropagation();
                fixCodeWithAI();
            } else if (key === 'h' || code === 'KeyH') {
                e.preventDefault();
                e.stopPropagation();
                toggleOverlay();
            }
        }
    }, true);

    /**
     * Creates and injects the floating glassmorphism overlay into the page.
     */
    function createOverlay() {
        const oldOverlay = document.getElementById(OVERLAY_ID);
        if (oldOverlay) {
            oldOverlay.remove();
        }

        const overlay = document.createElement("div");
        overlay.id = OVERLAY_ID;
        overlay.className = glassTheme === "dark" ? "ai-theme-dark" : "ai-theme-light"; // Dynamic theme initialization

        overlay.innerHTML = `
            <div id="ai-assistant-header">
                <div class="ai-header-title">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: #8b5cf6;"><path d="M12 2a10 10 0 1 0 10 10H12V2z"></path><path d="M12 2a10 10 0 0 1 10 10h-10V2z" style="opacity: 0.5;"></path><circle cx="12" cy="12" r="3"></circle></svg>
                    AI Coding Assistant
                </div>
                <div class="ai-header-actions">
                    <button id="ai-btn-theme" title="Toggle Glass Theme">${glassTheme === "dark" ? "☀️" : "🌙"}</button>
                    <button id="ai-btn-minimize" title="Minimize">−</button>
                    <button id="ai-btn-close" title="Close">×</button>
                </div>
            </div>
            <div id="ai-assistant-content">
                <div class="ai-section">
                    <div class="ai-section-title">Status / Quick Controls</div>
                    <div style="display: flex; gap: 8px; margin-bottom: 12px; align-items: center; justify-content: space-between;">
                        <div style="display: flex; gap: 8px;">
                            <button id="ai-scan-btn" class="ai-button">Scan Page</button>
                            <button id="ai-fix-btn" class="ai-button ai-button-secondary">Fix Code</button>
                        </div>
                        <select id="ai-lang-select">
                            <option value="Java">Java</option>
                            <option value="Python">Python</option>
                            <option value="C++">C++</option>
                            <option value="JavaScript">JavaScript</option>
                            <option value="Go">Go</option>
                            <option value="Auto-detect">Auto-detect</option>
                        </select>
                    </div>
                    <div id="ai-status-text" style="color: var(--glass-text-secondary); font-size: 12px;">Press 'Scan' to start.</div>
                </div>

                <div class="ai-section" id="ai-fix-section" style="display: none;">
                    <div class="ai-section-title" style="display: flex; justify-content: space-between; align-items: center;">
                        <span>Assistant Output</span>
                        <div class="ai-action-bar" style="margin: 0; padding: 0;">
                            <button id="ai-copy-btn" class="ai-button ai-button-secondary" style="padding: 4px 8px; font-size: 11px;">Copy Code</button>
                            <button id="ai-insert-btn" class="ai-button" style="padding: 4px 8px; font-size: 11px;">Insert Code</button>
                        </div>
                    </div>
                    <div id="ai-code-display" class="ai-markdown-content" style="margin-top: 10px;">Loading...</div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // Bind overlay controls
        setupDragging(overlay);
        setupButtons(overlay);
    }

    /**
     * Configures the dragging ability of the overlay.
     */
    function setupDragging(overlay) {
        const header = overlay.querySelector("#ai-assistant-header");
        if (!header) return;
        
        header.addEventListener("mousedown", (e) => {
            if (e.target.tagName === 'BUTTON') return;
            isDragging = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            
            const rect = overlay.getBoundingClientRect();
            overlayStartX = rect.left;
            overlayStartY = rect.top;
            
            header.style.cursor = "grabbing";
            e.preventDefault();
        });
    }

    // Register global drag move/up handlers exactly once at module scope to prevent duplicate registration memory leaks
    document.addEventListener("mousemove", (e) => {
        if (!isDragging) return;
        const overlay = document.getElementById(OVERLAY_ID);
        if (!overlay) return;
        const deltaX = e.clientX - dragStartX;
        const deltaY = e.clientY - dragStartY;
        
        overlay.style.left = `${overlayStartX + deltaX}px`;
        overlay.style.top = `${overlayStartY + deltaY}px`;
        overlay.style.right = 'auto'; // Remove right constraint once moved
        overlay.style.bottom = 'auto';
    });

    document.addEventListener("mouseup", () => {
        if (isDragging) {
            isDragging = false;
            const overlay = document.getElementById(OVERLAY_ID);
            const header = overlay ? overlay.querySelector("#ai-assistant-header") : null;
            if (header) {
                header.style.cursor = "grab";
            }
        }
    });

    /**
     * Binds click events to the overlay UI buttons.
     */
    function setupButtons(overlay) {
        const themeBtn = overlay.querySelector("#ai-btn-theme");
        if (themeBtn) {
            themeBtn.addEventListener("click", () => {
                if (glassTheme === "dark") {
                    glassTheme = "light";
                    overlay.classList.remove("ai-theme-dark");
                    overlay.classList.add("ai-theme-light");
                    themeBtn.innerText = "🌙";
                    updateStatus("Switched to Light Glass theme.");
                } else {
                    glassTheme = "dark";
                    overlay.classList.remove("ai-theme-light");
                    overlay.classList.add("ai-theme-dark");
                    themeBtn.innerText = "☀️";
                    updateStatus("Switched to Dark Glass theme.");
                }
                try {
                    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
                        chrome.storage.local.set({ extensionGlassTheme: glassTheme });
                    }
                } catch (e) {
                    console.warn("AI Assistant theme save skipped:", e);
                }
                
                // Re-render active AI response to instantly swap light/dark syntax highlight color styling
                if (explanationText || correctedCode) {
                    parseAndRenderAIResponse(explanationText || correctedCode);
                }
            });
        }

        const closeBtn = overlay.querySelector("#ai-btn-close");
        if (closeBtn) {
            closeBtn.addEventListener("click", () => {
                overlay.classList.add("ai-hidden");
                isOverlayVisible = false;
            });
        }

        const minimizeBtn = overlay.querySelector("#ai-btn-minimize");
        if (minimizeBtn) {
            minimizeBtn.addEventListener("click", () => {
                const content = overlay.querySelector("#ai-assistant-content");
                if (content) {
                    if (content.style.display === "none") {
                        content.style.display = "block";
                        minimizeBtn.innerText = "−";
                        overlay.style.height = "auto";
                    } else {
                        content.style.display = "none";
                        minimizeBtn.innerText = "□";
                        overlay.style.height = "auto";
                    }
                }
            });
        }

        const scanBtn = overlay.querySelector("#ai-scan-btn");
        if (scanBtn) {
            scanBtn.addEventListener("click", scanQuestionAndCode);
        }

        const fixBtn = overlay.querySelector("#ai-fix-btn");
        if (fixBtn) {
            fixBtn.addEventListener("click", fixCodeWithAI);
        }
        
        const copyBtn = overlay.querySelector("#ai-copy-btn");
        if (copyBtn) {
            copyBtn.addEventListener("click", () => {
                navigator.clipboard.writeText(correctedCode);
                showToast("Copied to clipboard!");
            });
        }

        const insertBtn = overlay.querySelector("#ai-insert-btn");
        if (insertBtn) {
            insertBtn.addEventListener("click", insertCodeIntoEditor);
        }
        
        const langSelect = overlay.querySelector("#ai-lang-select");
        if (langSelect) {
            langSelect.value = detectedLanguage;
            langSelect.addEventListener("change", (e) => {
                detectedLanguage = e.target.value;
                updateStatus(`Target language set to: ${detectedLanguage}`);
            });
        }
    }

    /**
     * Scans the active webpage for:
     * 1. The problem description (by checking common container elements/tags)
     * 2. User-written code (Monaco, CodeMirror, Textarea)
     * 3. Displayed error outputs
     */
    function scanQuestionAndCode() {
        showOverlay();
        updateStatus("Scanning webpage content...");

        // 1. Detect Programming Language (only if set to Auto-detect to respect manual selection)
        if (detectedLanguage === "Auto-detect") {
            detectLanguageHeuristic();
        }

        // Update the dropdown value to show the active language
        const langSelect = document.getElementById("ai-lang-select");
        if (langSelect) {
            langSelect.value = detectedLanguage;
        }

        // 2. Extract Question text
        // Try common container selectors (Leetcode, HackerRank, GeeksforGeeks, general code platforms)
        const selectors = [
            '[class*="question-content"]',
            '[class*="problem-description"]',
            '.problem-statement',
            '#problem-statement',
            '[data-track-layout="problem-description"]',
            '.description__24sQ', // Leetcode description
            'article',
            '.problem-detail-description'
        ];

        detectedQuestion = "";
        for (const sel of selectors) {
            try {
                const el = document.querySelector(sel);
                if (el) {
                    detectedQuestion = el.innerText;
                    break;
                }
            } catch (e) {
                console.warn("Error querying question selector:", sel, e);
            }
        }

        if (!detectedQuestion) {
            try {
                // Fallback: Read the main page content headings and surrounding paragraphs
                const h1 = document.querySelector('h1, h2');
                detectedQuestion = h1 ? h1.innerText + "\n" : "";
                const contentEls = document.querySelectorAll('p, li');
                let count = 0;
                for (const el of contentEls) {
                    if (count > 20) break;
                    detectedQuestion += el.innerText + "\n";
                    count++;
                }
            } catch (e) {
                console.warn("Error querying question fallback selectors:", e);
            }
        }

        // 3. Extract User Code
        detectedCode = "";
        // Check for Monaco Editor
        try {
            const monacoEl = document.querySelector('.monaco-editor');
            if (monacoEl && window.monaco) {
                // If the site exposes monaco globally
                const models = window.monaco.editor.getModels();
                if (models.length > 0) {
                    detectedCode = models[0].getValue();
                }
            }
        } catch (e) {
            console.warn("Error querying Monaco editor:", e);
        }
        
        if (!detectedCode) {
            try {
                // Fallback for Monaco/CodeMirror DOM scraping
                const lineContainer = document.querySelector('.view-lines, .CodeMirror-code, .ace_content, [class*="editor-scrollable"], .lines-content');
                if (lineContainer && lineContainer.innerText && lineContainer.innerText.trim().length > 10) {
                    detectedCode = lineContainer.innerText;
                }
            } catch (e) {
                console.warn("Error querying editor lineContainer:", e);
            }
        }

        if (!detectedCode) {
            try {
                // Fallback to textareas or code tags
                const textareas = document.querySelectorAll('textarea');
                for (const ta of textareas) {
                    if (ta.value && ta.value.length > 30) {
                        detectedCode = ta.value;
                        break;
                    }
                }
            } catch (e) {
                console.warn("Error querying textareas:", e);
            }
        }

        // 4. Extract compiler or runner errors from the DOM
        detectedError = "";
        const errorSelectors = [
            '.compiler-error',
            '.error-message',
            '[class*="error"]',
            '.test-fail',
            '.console-error',
            '.output-error',
            '.feedback-incorrect'
        ];
        
        for (const sel of errorSelectors) {
            try {
                const el = document.querySelector(sel);
                if (el && el.innerText && el.innerText.trim().length > 5) {
                    detectedError = el.innerText.trim();
                    break;
                }
            } catch (e) {
                console.warn("Error querying error selector:", sel, e);
            }
        }

        // Update UI with short summary
        let statusMsg = `Scan complete. Question: ${detectedQuestion ? 'Found' : 'Not Found'} | Code: ${detectedCode ? 'Found' : 'Not Found'} | Language: ${detectedLanguage}`;
        if (detectedError) {
            statusMsg += ` | Errors: ${detectedError}`;
        } else {
            statusMsg += ` | No visible DOM errors. Ready to Fix (Ctrl+Shift+F).`;
        }
        updateStatus(statusMsg);

        // Auto-scroll to show content
        const overlayContent = document.getElementById("ai-assistant-content");
        overlayContent.scrollTop = 0;
    }

    /**
     * Highly robust language detection that checks:
     * 1. Keywords in the user's editor code (most reliable indicator)
     * 2. Platform-specific language dropdown selectors
     * 3. Smarter page body text scanning
     */
    function detectLanguageHeuristic() {
        try {
            // Priority 1: Scan user code for language-specific keywords/syntax
            if (detectedCode && detectedCode.trim().length > 0) {
                const code = detectedCode.trim();
                
                // Java keywords
                if (code.includes("public class ") || 
                    code.includes("System.out.print") || 
                    code.includes("public static void main") ||
                    code.includes("import java.") || 
                    (code.includes("class Solution") && code.includes("public ") && code.includes("{"))) {
                    detectedLanguage = "Java";
                    return;
                }
                
                // C++ keywords
                if (code.includes("#include") || 
                    code.includes("std::") || 
                    code.includes("cout <<") || 
                    code.includes("vector<") ||
                    code.includes("::")) {
                    detectedLanguage = "C++";
                    return;
                }
                
                // Python keywords
                if (code.includes("def ") && 
                    (code.includes("self:") || code.includes("self,") || code.includes("self.") || code.includes("import sys") || !code.includes("{"))) {
                    if (!code.includes("function ") && !code.includes("const ") && !code.includes("let ")) {
                        detectedLanguage = "Python";
                        return;
                    }
                }
                
                // JavaScript/TypeScript keywords
                if (code.includes("function ") || 
                    code.includes("const ") || 
                    code.includes("let ") || 
                    code.includes("console.log") ||
                    code.includes("module.exports")) {
                    detectedLanguage = "JavaScript";
                    return;
                }
            }

            // Priority 2: Check common coding platforms' language dropdown selectors in the DOM
            // LeetCode language button (usually displays active language)
            const leetcodeLangBtn = document.querySelector('button[id^="headlessui-listbox-button"]');
            if (leetcodeLangBtn && leetcodeLangBtn.innerText) {
                const text = leetcodeLangBtn.innerText.trim();
                if (isValidLanguage(text)) {
                    detectedLanguage = mapLanguageName(text);
                    return;
                }
            }

            // LeetCode old layout or other platforms
            const langSelectors = [
                '[class*="language-select"]',
                '[class*="lang-select"]',
                '.compiler-language',
                '.select-language',
                '#lang-select',
                '.language-picker'
            ];
            for (const selector of langSelectors) {
                const el = document.querySelector(selector);
                if (el) {
                    const text = el.innerText || el.value || "";
                    if (isValidLanguage(text)) {
                        detectedLanguage = mapLanguageName(text);
                        return;
                    }
                }
            }

            // Priority 3: Smart page body text scanning
            if (document.body) {
                // Get text, but exclude the assistant overlay's own text to prevent self-detection feedback loops!
                let text = "";
                const overlay = document.getElementById(OVERLAY_ID);
                if (overlay) {
                    const clone = document.body.cloneNode(true);
                    const clonedOverlay = clone.querySelector(`#${OVERLAY_ID}`);
                    if (clonedOverlay) clonedOverlay.remove();
                    text = clone.innerText ? clone.innerText.toLowerCase() : "";
                } else {
                    text = document.body.innerText ? document.body.innerText.toLowerCase() : "";
                }

                // Check for Java first, but be smarter. On Java pages, you'll see Java, public, class, void, static
                // Instead of relying on a lack of "javascript", we check for strong java signals
                if (text.includes("public static void main") || 
                    text.includes("system.out") || 
                    (text.includes("java") && text.includes("class") && (text.includes("public") || text.includes("private")))) {
                    detectedLanguage = "Java";
                    return;
                }

                if (text.includes("c++") || text.includes("cpp") || text.includes("g++") || text.includes("std::")) {
                    detectedLanguage = "C++";
                    return;
                }

                if (text.includes("python") || text.includes(".py ") || text.includes("python3")) {
                    detectedLanguage = "Python";
                    return;
                }

                if (text.includes("javascript") || text.includes("node.js") || text.includes(" js ")) {
                    detectedLanguage = "JavaScript";
                    return;
                }

                if (text.includes("golang") || text.includes("go language")) {
                    detectedLanguage = "Go";
                    return;
                }
            }

            // Fallback default: Let's default to "Java" as per user's preference!
            detectedLanguage = "Java";
        } catch (e) {
            console.warn("Language detection failed:", e);
            detectedLanguage = "Java";
        }
    }

    function isValidLanguage(text) {
        const t = text.toLowerCase();
        return t.includes("java") || t.includes("c++") || t.includes("cpp") || t.includes("python") || t.includes("javascript") || t.includes("go");
    }

    function mapLanguageName(text) {
        const t = text.toLowerCase();
        if (t.includes("javascript") || t.includes("js")) return "JavaScript";
        if (t.includes("java")) return "Java"; // Checked after javascript to avoid false positives
        if (t.includes("c++") || t.includes("cpp")) return "C++";
        if (t.includes("python")) return "Python";
        if (t.includes("go")) return "Go";
        return "Java"; // Default
    }

    /**
     * Sends collected data (question, code, error) to Gemini/AI via background.js.
     * Optionally performs a screen capture for OCR context if requested or necessary.
     */
    async function fixCodeWithAI() {
        showOverlay();
        updateStatus("Calling AI for Code Fix...");

        const overlay = document.getElementById(OVERLAY_ID);
        const fixSection = overlay ? overlay.querySelector("#ai-fix-section") : null;
        const codeDisplay = overlay ? overlay.querySelector("#ai-code-display") : null;
        
        if (fixSection) fixSection.style.display = "block";
        if (codeDisplay) codeDisplay.innerHTML = `<div class="ai-loader"></div> Preparing helpful advice...`;

        // Attempt screenshot for Vision/OCR context to enhance OCR feature
        let screenshotDataUrl = null;
        try {
            updateStatus("Capturing visual context (OCR)...");
            const response = await sendMessagePromise({ action: 'capture_screen' });
            if (response && response.dataUrl) {
                screenshotDataUrl = response.dataUrl;
            }
        } catch (e) {
            console.log("Visual capture skipped or failed:", e);
        }

        updateStatus("Analyzing problem statement and code...");

        const langName = detectedLanguage === "Auto-detect" ? "Java" : detectedLanguage;
        const langLower = langName.toLowerCase() === "c++" ? "cpp" : langName.toLowerCase();

        // Construct robust instruction prompt matching the exact user layout constraints
        const prompt = `
            You are an AI Coding Interview Assistant.
            
            Your job:
            * Read the coding question from the page.
            * Automatically understand the required programming language: ${langName}.
            * Detect syntax, logic, runtime, or compilation errors in [USER CODE].
            * Give ONLY concise fixes and corrected code.
            
            Rules:
            * NEVER return JSON.
            * NEVER give long explanations.
            * NEVER include:
              - detailed_explanation
              - complexity
              - edge_cases
              - analysis
              - markdown tables
            * Keep responses short, clean, and human-like.
            * If only a small mistake exists, ONLY show:
              - The error line (briefly show the bad line).
              - The corrected line in a markdown code block.
              - The corrected code in a markdown code block.
              
              Format exactly like this example:
              Syntax error:
              \`\`\`${langLower}
              nums1[k] = nums1[i;
              \`\`\`
              
              Correct:
              \`\`\`${langLower}
              nums1[k] = nums1[i];
              \`\`\`
            * If the user's code is incomplete or wrong, generate the full optimized solution in a proper markdown code block.
            * Preserve the same programming language (${langName}) unless user requests another.
            * Return code inside proper markdown code blocks only.
            * Do not add unnecessary comments.
            * Do not explain every line.
            
            Context details:
            Language: ${langName}
            [PROBLEM DESCRIPTION]
            ${detectedQuestion || "Not fully detected."}
            [USER CODE]
            ${detectedCode || "No user code written yet."}
            [DETECTED ERROR]
            ${detectedError || "None detected explicitly."}
            
            Return ONLY the clean text output matching these rules. Do not wrap it in JSON or add introductory conversational bloat.
        `;

        try {
            const aiResponse = await sendMessagePromise({
                action: 'call_ai_api',
                prompt: prompt,
                image: screenshotDataUrl,
                provider: 'gemini'
            });

            if (!aiResponse.success) {
                throw new Error(aiResponse.error || "Failed to reach AI service.");
            }

            parseAndRenderAIResponse(aiResponse.data);
            updateStatus("Advice ready!");
        } catch (err) {
            updateStatus("AI call failed.");
            document.getElementById("ai-code-display").innerText = "Error: " + err.message + "\n\nPlease ensure your API Key is correctly configured in the extension settings.";
        }
    }

    /**
     * Parses the AI output and displays ONLY the correct code.
     */
    function parseAndRenderAIResponse(rawText) {
        explanationText = rawText; // Save the raw text so we can re-render on theme toggle!
        
        // 1. Resiliently locate all markdown code blocks inside the text
        const codeBlockRegex = /```(?:[a-zA-Z0-9+#-]+)?\n([\s\S]*?)\n```/g;
        let match;
        const codeBlocks = [];
        
        while ((match = codeBlockRegex.exec(rawText)) !== null) {
            codeBlocks.push(match[1].trim());
        }

        // The "correctedCode" to copy/insert is the last code block in the response.
        // If no code blocks were found, default to the entire response text.
        if (codeBlocks.length > 0) {
            correctedCode = codeBlocks[codeBlocks.length - 1];
        } else {
            correctedCode = rawText;
        }

        // 2. Render the rawText as clean HTML with beautiful code blocks
        // Escape HTML characters to prevent breaking layout
        let htmlContent = rawText
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");

        // Format markdown code blocks into styled pre blocks with theme-aware syntax highlighting
        htmlContent = htmlContent.replace(/```(?:[a-zA-Z0-9+#-]+)?\n([\s\S]*?)\n```/g, (m, code) => {
            // Apply lightweight syntax highlighting on already-escaped code
            let highlighted = code;
            
            // Check active theme
            const isDark = glassTheme === "dark";
            
            // Colors depending on active glass theme
            const colorKeyword = isDark ? "#c084fc" : "#7c3aed"; // Purple vs Violet
            const colorType = isDark ? "#38bdf8" : "#0284c7";    // Sky blue vs Medium blue
            const colorComment = isDark ? "#4ade80" : "#16a34a"; // Light green vs Medium green
            const colorString = isDark ? "#fb923c" : "#ea580c";  // Light orange vs Dark orange
            const colorNumber = isDark ? "#f472b6" : "#db2777";  // Pink vs Deep pink

            // Keywords
            const keywords = /\b(public|private|protected|class|interface|extends|implements|static|void|int|double|float|long|short|byte|char|boolean|return|new|if|else|for|while|do|switch|case|break|continue|try|catch|finally|throw|throws|import|package|super|this|final|volatile|transient|synchronized|instanceof)\b/g;
            highlighted = highlighted.replace(keywords, `<span style="color: ${colorKeyword}; font-weight: bold;">$1</span>`);
            
            // Common Java/C++ Types & built-ins
            const types = /\b(String|System|out|print|println|Math|List|ArrayList|Map|HashMap|Set|HashSet|Queue|Stack|Vector|Integer|Double|Float|Long|Boolean|Character|Object|Exception|Override)\b/g;
            highlighted = highlighted.replace(types, `<span style="color: ${colorType};">$1</span>`);
            
            // Comments
            highlighted = highlighted.replace(/(\/\/.*)/g, `<span style="color: ${colorComment}; font-style: italic;">$1</span>`);
            highlighted = highlighted.replace(/(\/\*[\s\S]*?\*\/)/g, `<span style="color: ${colorComment}; font-style: italic;">$1</span>`);
            
            // Strings (handling &quot;)
            highlighted = highlighted.replace(/(&quot;[\s\S]*?&quot;)/g, `<span style="color: ${colorString};">$1</span>`);
            highlighted = highlighted.replace(/(&apos;[\s\S]*?&apos;)/g, `<span style="color: ${colorString};">$1</span>`);
            
            // Numbers
            highlighted = highlighted.replace(/\b(\d+)\b/g, `<span style="color: ${colorNumber};">$1</span>`);

            return `<pre class="ai-code-block">${highlighted}</pre>`;
        });

        // Format inline code blocks (backticks)
        const isDark = glassTheme === "dark";
        const inlineCodeColor = isDark ? "#c084fc" : "#7c3aed";
        const inlineCodeBg = isDark ? "rgba(192,132,252,0.1)" : "rgba(124,58,237,0.06)";
        htmlContent = htmlContent.replace(/`([^`]+)`/g, `<code style="color: ${inlineCodeColor}; background: ${inlineCodeBg}; padding: 2px 6px; border-radius: 4px; font-family: monospace; font-size: 11px;">$1</code>`);

        // Convert double newlines to paragraph spacing, single to break tags
        htmlContent = htmlContent
            .split('\n\n')
            .map(para => `<p style="margin-bottom: 10px; line-height: 1.6; text-align: left;">${para.replace(/\n/g, '<br>')}</p>`)
            .join('');

        // Set innerHTML
        document.getElementById("ai-code-display").innerHTML = htmlContent;
    }

    /**
     * Helper to extract code if AI failed to return JSON and returned Markdown instead.
     */
    function extractCodeFallback(text) {
        const regex = /```(?:\w+)?\n([\s\S]+?)\n```/g;
        const match = regex.exec(text);
        return match ? match[1] : text;
    }

    /**
     * Inserts the corrected code back into the page's editor.
     * Tries to find the active code area and update it.
     */
    function insertCodeIntoEditor() {
        if (!correctedCode) {
            showToast("No corrected code to insert.");
            return;
        }

        // Try standard Textarea insertion
        const textareas = document.querySelectorAll('textarea');
        let inserted = false;
        
        for (const ta of textareas) {
            // Target active or visible code textareas
            if (ta.offsetWidth > 0 && ta.offsetHeight > 0) {
                ta.focus();
                ta.value = correctedCode;
                // Trigger change events for frameworks like React/Angular
                ta.dispatchEvent(new Event('input', { bubbles: true }));
                ta.dispatchEvent(new Event('change', { bubbles: true }));
                inserted = true;
                break;
            }
        }

        if (inserted) {
            showToast("Code inserted successfully!");
        } else {
            // Fallback copy to clipboard and notify
            navigator.clipboard.writeText(correctedCode);
            showToast("Direct insert failed. Code copied to clipboard instead!");
        }
    }

    // Helper: Wrap messaging in promise with robust reload handling
    function sendMessagePromise(message) {
        return new Promise((resolve, reject) => {
            try {
                chrome.runtime.sendMessage(message, (response) => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                    } else {
                        resolve(response);
                    }
                });
            } catch (err) {
                if (err.message && err.message.includes("Extension context invalidated")) {
                    reject(new Error("Extension context invalidated. Please refresh the page to sync the assistant."));
                } else {
                    reject(err);
                }
            }
        });
    }

    function toggleOverlay() {
        const overlay = document.getElementById(OVERLAY_ID);
        if (overlay) {
            if (overlay.classList.contains("ai-hidden")) {
                overlay.classList.remove("ai-hidden");
                isOverlayVisible = true;
            } else {
                overlay.classList.add("ai-hidden");
                isOverlayVisible = false;
            }
        }
    }

    function showOverlay() {
        const overlay = document.getElementById(OVERLAY_ID);
        if (overlay && overlay.classList.contains("ai-hidden")) {
            overlay.classList.remove("ai-hidden");
            isOverlayVisible = true;
        }
    }

    function updateStatus(text) {
        const statusEl = document.getElementById("ai-status-text");
        if (statusEl) {
            statusEl.innerText = text;
        }
    }

    // Simple custom Toast notifications to be injection-friendly
    function showToast(message) {
        const toast = document.createElement("div");
        toast.style.position = "fixed";
        toast.style.bottom = "20px";
        toast.style.right = "20px";
        toast.style.background = "rgba(139, 92, 246, 0.9)";
        toast.style.color = "white";
        toast.style.padding = "10px 20px";
        toast.style.borderRadius = "8px";
        toast.style.fontFamily = "sans-serif";
        toast.style.fontSize = "13px";
        toast.style.zIndex = "2147483647";
        toast.style.boxShadow = "0 4px 12px rgba(0,0,0,0.2)";
        toast.style.backdropFilter = "blur(4px)";
        toast.style.transition = "opacity 0.3s";
        toast.innerText = message;

        document.body.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = "0";
            setTimeout(() => toast.remove(), 300);
        }, 2500);
    }

})();
