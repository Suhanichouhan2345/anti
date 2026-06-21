# AI Coding Interview Assistant

An advanced, modern, and highly feature-rich Google Chrome Extension designed to seamlessly assist during online coding tests, competitive programming, and interviews.

It scans the active coding platform/webpage, detects the problem statement, monitors compiler/runtime/logical errors, reads code directly from popular editors (like Monaco and CodeMirror), and shows optimal corrected solutions inside a fully custom, transparent glassmorphism overlay.

---

## 🚀 Core Features

1. **Overlay UI**: Glassmorphic, modern dark-themed panel. It is completely draggable, resizable, and sits on top without breaking or shifting the page's original DOM content.
2. **Dynamic DOM Scanning**: Instantly reads the problem description, currently written code, and active console/compiler error messages.
3. **AI Code Fixing**: Uses Google Gemini API (1.5 Flash or Pro) for line-by-line debugging, space/time complexity computation, and edge-case handling.
4. **Voice Explanation (Bonus)**: Implements standard web speech synthesis so you can *listen* to the code analysis and explanation quietly without reading a wall of text.
5. **One-Click Insert**: Replaces standard active code blocks or textareas automatically with corrected code, or falls back to quick clipboard copy.
6. **Robust Keyboard Shortcuts**: Fully customizable global commands to quickly scan, fix, or toggle overlay states.

---

## 🛠️ Installation Guide (Chrome Developer Mode)

Since this is an unpacked developer extension, follow these quick steps to load it into Google Chrome:

### Step 1: Download or Clone Project Files
Ensure all the extension files are saved together in a dedicated directory (e.g., `ex-code`).
The folder structure should look like this:
```text
ex-code/
├── manifest.json
├── background.js
├── content.js
├── content.css
├── popup.html
├── popup.css
├── popup.js
├── README.md
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

### Step 2: Open Extensions Page in Chrome
1. Open Google Chrome.
2. Click on the three dots menu at the top-right corner.
3. Hover over **Extensions** and select **Manage Extensions**, or simply type `chrome://extensions/` in the URL bar and press **Enter**.

### Step 3: Enable Developer Mode
Locate the **Developer mode** toggle switch in the top-right corner of the Extensions page and turn it **ON**.

### Step 4: Load Unpacked Extension
1. Click the **Load unpacked** button that appears in the top-left corner.
2. In the folder selection dialog, navigate to and select the `ex-code` directory containing all your extension files.
3. Click **Select Folder**.

🎉 *The extension is now installed and active!*

---

## ⚙️ Configuration & Usage

### 1. Set Up your Gemini API Key
Before using the assistant, you need to provide a Gemini API Key:
1. Click the **Extensions puzzle icon** in the Chrome toolbar.
2. Click on **AI Coding Interview Assistant**.
3. Enter your **Gemini API Key** (you can generate one for free inside Google AI Studio).
4. Select your preferred model (e.g., `Gemini 1.5 Flash` for quick responses).
5. Click **Save Configuration**.

### 2. Standard Usage Workflow
1. Navigate to any coding platform (LeetCode, HackerRank, GeeksforGeeks, etc.).
2. Press `Ctrl + Shift + S` (or click the **Scan Page** button in the overlay) to automatically capture the problem statement, editor code, and compile errors.
3. Press `Ctrl + Shift + F` (or click **Fix Code** in the overlay) to run AI diagnostics.
4. Review the corrected code, line-by-line explanation, and complexities.
5. Click **Insert Code** to write the fix back into the page editor, or click the **Speak (🔊)** button to listen to the explanation.
6. Hide or reveal the overlay at any time using `Ctrl + Shift + H`.

---

## 🎹 Keyboard Shortcuts Reference

| Command | Default Shortcut (Windows) | Mac Shortcut | Description |
| :--- | :--- | :--- | :--- |
| **Scan Question** | `Ctrl + Shift + S` | `Cmd + Shift + S` | Auto-detect question, code, and errors |
| **Fix Code** | `Ctrl + Shift + F` | `Cmd + Shift + F` | Execute Gemini AI troubleshooting |
| **Hide/Show Overlay** | `Ctrl + Shift + H` | `Cmd + Shift + H` | Toggle visibility of glassmorphic overlay |

---

## ⚠️ Disclaimer
*This extension is intended solely for educational purposes, offline practice, and diagnostic debugging. Using browser extensions or external assistance during official interviews, online assessments, or academic tests may violate platform terms of service, honor codes, or company policies. Use responsibly.*
