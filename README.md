# Universal Form Autofill Chrome Extension

A Manifest V3 Chrome extension that autofills forms from locally stored keyword/value rows. It is based on the provided Tampermonkey script, but adds persistent extension storage, popup-based editing, XPath learning, and table/header-aware field matching.

## Features

- Stores keyword/value rows with `chrome.storage.local`.
- Matches fields using labels, placeholders, ARIA attributes, names, IDs, nearby headings, table captions, row headers, column headers, and generated XPath strings.
- Learns per-site XPath mappings when fields are filled manually or successfully autofilled.
- Supports plain HTML forms and common React/Vue/Angular controlled inputs by using native value setters plus bubbling input/change events.
- Includes a popup for adding, editing, deleting, scanning, exporting, and manually triggering autofill.
- Adds an optional floating page button for one-click autofill.

## Install locally

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this repository folder.
5. Open the extension popup and add your real values for the keyword rows you want to use.

## Usage

1. Add a row such as `email, email address, work email` with the value to insert.
2. Open a form page.
3. The content script scans all `input`, `textarea`, and `select` elements.
4. The extension reads the field's XPath, label text, heading before the field, and any table header/caption/row text.
5. If a stored keyword or alias matches those signals, the stored value is inserted.

## Privacy

All configured rows and learned XPath mappings are stored locally in Chrome extension storage. No Google Sheet or remote API is required.
