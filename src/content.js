(() => {
  "use strict";

  const STORAGE_KEYS = {
    records: "ufaRecords",
    learned: "ufaLearnedMappings",
    settings: "ufaSettings"
  };

  const DEFAULT_SETTINGS = { autoFill: true, learnFromManualInput: true, showButton: true };
  const DEFAULT_RECORDS = [
    { keywords: "first name, firstname, given name, fname, forename", value: "" },
    { keywords: "last name, lastname, surname, family name, lname", value: "" },
    { keywords: "preferred name, nickname, goes by", value: "" },
    { keywords: "full name, applicant name, your name, name", value: "" },
    { keywords: "email, email address, e-mail, user email, work email", value: "" },
    { keywords: "phone, phone number, mobile, telephone, tel, cell, mobile number", value: "" },
    { keywords: "address, street, street address, mailing address, home address", value: "" },
    { keywords: "city, town, city name", value: "" },
    { keywords: "state, province, region, state province", value: "" },
    { keywords: "postal, postal code, zip, zip code, postcode, pincode", value: "" },
    { keywords: "country, nation, country of residence", value: "" },
    { keywords: "linkedin profile url, linkedin, linkedin url, linkedin profile", value: "" },
    { keywords: "website, url, portfolio, personal website, portfolio url", value: "" },
    { keywords: "github, github url, github profile", value: "" },
    { keywords: "pay expectation, salary, expected salary, compensation, desired salary", value: "" },
    { keywords: "comments, cover letter, message, note, additional information", value: "" },
    { keywords: "where did you hear about us, hear about, source, referred by", value: "" },
    { keywords: "resume, cv, curriculum vitae, resume text", value: "" },
    { keywords: "years of experience, experience, years experience, yoe", value: "" },
    { keywords: "current company, employer, current employer, company, organization", value: "" },
    { keywords: "current title, job title, current position, position, role", value: "" },
    { keywords: "start date, available from, earliest start, when can you start", value: "" }
  ];

  const ALIASES = {
    "first name": ["firstname", "first", "given name", "fname", "forename"],
    "last name": ["lastname", "last", "surname", "family name", "lname"],
    "email": ["email address", "e-mail", "mail", "work email"],
    "phone": ["phone number", "mobile", "telephone", "tel", "cell", "contact number"],
    "postal": ["zip", "postcode", "postal code", "zip code"],
    "linkedin profile url": ["linkedin", "linkedin url", "linkedin profile"],
    "pay expectation": ["salary", "expected salary", "compensation", "desired salary"],
    "comments": ["cover letter", "message", "additional info", "additional information", "notes"],
    "years of experience": ["experience", "years experience", "yoe"]
  };

  const SKIP_TYPES = new Set(["hidden", "submit", "button", "reset", "file", "image", "password"]);
  const SKIP_NAMES = new Set(["g-recaptcha-response", "MAX_FILE_SIZE"]);

  let settings = DEFAULT_SETTINGS;
  let records = DEFAULT_RECORDS;
  let learnedMappings = {};
  let autoRunTimer = null;

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[_\-.\/\\()*:;!?]+/g, " ")
      .replace(/\b(required|optional|please|enter|select)\b/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function splitKeywords(row) {
    return String(row.keywords || "")
      .split(/[,|;]/)
      .map(normalize)
      .filter(Boolean);
  }

  function buildKeywordSet(row) {
    const keys = splitKeywords(row);
    const expanded = new Set(keys);
    keys.forEach((key) => (ALIASES[key] || []).forEach((alias) => expanded.add(normalize(alias))));
    return [...expanded];
  }

  function getXPath(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return "";
    if (element.id) return `//*[@id="${element.id.replace(/"/g, '\\"')}"]`;
    const segments = [];
    let current = element;
    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.documentElement) {
      const tag = current.nodeName.toLowerCase();
      let index = 1;
      let sibling = current.previousElementSibling;
      while (sibling) {
        if (sibling.nodeName.toLowerCase() === tag) index += 1;
        sibling = sibling.previousElementSibling;
      }
      segments.unshift(`${tag}[${index}]`);
      current = current.parentElement;
    }
    return `/html/${segments.join("/")}`;
  }

  function textOf(node) {
    if (!node) return "";
    const clone = node.cloneNode(true);
    clone.querySelectorAll("input, select, textarea, button, script, style, svg, .asterisk, .required").forEach((child) => child.remove());
    return (clone.innerText || clone.textContent || "").replace(/\s+/g, " ").trim();
  }

  function addIfText(target, value) {
    const clean = normalize(value);
    if (clean && clean.length > 1) target.push(clean);
  }

  function getTableSignals(field) {
    const signals = [];
    const cell = field.closest("td, th");
    const row = field.closest("tr");
    const table = field.closest("table");

    if (table) {
      addIfText(signals, table.caption?.innerText || "");
      table.querySelectorAll("thead th, thead td").forEach((header) => addIfText(signals, textOf(header)));
    }

    if (row) {
      row.querySelectorAll("th").forEach((header) => addIfText(signals, textOf(header)));
      let previousCell = cell?.previousElementSibling;
      while (previousCell) {
        if (/^(td|th)$/i.test(previousCell.tagName)) addIfText(signals, textOf(previousCell));
        previousCell = previousCell.previousElementSibling;
      }
    }

    if (cell && table) {
      const cellIndex = [...cell.parentElement.children].indexOf(cell);
      table.querySelectorAll("tr").forEach((tableRow) => {
        const header = tableRow.children[cellIndex];
        if (header && /^(th|td)$/i.test(header.tagName) && !header.contains(field)) addIfText(signals, textOf(header));
      });
    }

    return signals;
  }

  function getHeadingBefore(field) {
    const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6, legend, caption, [role='heading']")]
      .filter((node) => node.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING);
    return headings.length ? textOf(headings[headings.length - 1]) : "";
  }

  function getSignals(field) {
    const raw = [];
    if (field.id) {
      document.querySelectorAll("label").forEach((label) => {
        if (label.htmlFor === field.id) raw.push(textOf(label));
      });
    }

    const labelledBy = field.getAttribute("aria-labelledby");
    if (labelledBy) {
      labelledBy.split(/\s+/).forEach((id) => raw.push(textOf(document.getElementById(id))));
    }

    ["aria-label", "placeholder", "id", "name", "autocomplete", "data-field", "data-name", "data-label", "title"].forEach((attr) => {
      const value = attr in field ? field[attr] : field.getAttribute(attr);
      if (value) raw.push(value);
    });

    const wrappingLabel = field.closest("label");
    if (wrappingLabel) raw.push(textOf(wrappingLabel));

    const container = field.closest(".form-group, .form-field, .form-item, .field, .question, .input-wrapper, .field-wrapper, fieldset, li, td, tr, [class*='field'], [class*='question']") || field.parentElement;
    if (container) {
      container.querySelectorAll("label, legend, h1, h2, h3, h4, h5, h6, [class*='label'], [class*='title'], [class*='question']").forEach((label) => {
        if (!label.contains(field) && (label.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING)) raw.push(textOf(label));
      });
    }

    let previous = field.previousElementSibling;
    for (let i = 0; previous && i < 3; i += 1) {
      if (!previous.querySelector("input, select, textarea")) raw.push(textOf(previous));
      previous = previous.previousElementSibling;
    }

    raw.push(getHeadingBefore(field));
    raw.push(...getTableSignals(field));
    raw.push(getXPath(field));

    return [...new Set(raw.map(normalize).filter((signal) => signal.length > 1))];
  }

  function shouldSkip(field) {
    if (SKIP_TYPES.has(field.type)) return true;
    if (field.name && SKIP_NAMES.has(field.name)) return true;
    if (field.disabled || field.readOnly) return true;
    if (field.getAttribute("aria-hidden") === "true") return true;
    if (String(field.className || "").includes("g-recaptcha-response")) return true;
    return false;
  }

  function signalsMatch(signals, row) {
    const keywordSet = buildKeywordSet(row);
    return signals.some((signal) => keywordSet.some((keyword) => {
      if (signal === keyword || signal.includes(keyword)) return true;
      if (keyword.includes(signal) && signal.length > 3) return true;
      const words = keyword.split(/\s+/).filter((word) => word.length > 2);
      if (words.length > 1 && words.every((word) => signal.includes(word))) return true;
      if (keyword.length <= 6 && new RegExp(`\\b${escapeRegex(keyword)}\\b`, "i").test(signal)) return true;
      return false;
    }));
  }

  function findRecordForField(field, signals) {
    const hostLearned = learnedMappings[location.hostname] || {};
    const xpath = getXPath(field);
    const learnedKey = hostLearned[xpath];
    if (learnedKey) {
      const learnedRecord = records.find((record) => splitKeywords(record).includes(normalize(learnedKey)) || normalize(record.keywords).includes(normalize(learnedKey)));
      if (learnedRecord && learnedRecord.value !== "") return learnedRecord;
    }
    return records.find((record) => record.value !== "" && signalsMatch(signals, record));
  }

  function fire(field, eventName) {
    field.dispatchEvent(new Event(eventName, { bubbles: true }));
  }

  function mark(field) {
    field.classList.add("ufa-filled");
    setTimeout(() => field.classList.remove("ufa-filled"), 2500);
  }

  function fillField(field, value) {
    const stringValue = String(value);
    if (field.type === "checkbox") {
      const checked = /^(true|yes|1|on|checked)$/i.test(stringValue.trim());
      if (field.checked !== checked) {
        field.checked = checked;
        fire(field, "change");
        mark(field);
      }
      return true;
    }

    if (field.type === "radio") {
      const radios = document.querySelectorAll(`input[type="radio"][name="${CSS.escape(field.name)}"]`);
      let found = false;
      radios.forEach((radio) => {
        const label = normalize(radio.labels?.[0]?.innerText || radio.nextElementSibling?.innerText || radio.value);
        if (normalize(radio.value) === normalize(stringValue) || label.includes(normalize(stringValue))) {
          radio.checked = true;
          fire(radio, "change");
          mark(radio);
          found = true;
        }
      });
      return found;
    }

    if (field.tagName === "SELECT") {
      const option = [...field.options].find((candidate) => {
        const text = normalize(candidate.text);
        const valueText = normalize(candidate.value);
        const desired = normalize(stringValue);
        return valueText === desired || text === desired || text.includes(desired);
      });
      if (!option) return false;
      field.value = option.value;
      fire(field, "input");
      fire(field, "change");
      mark(field);
      return true;
    }

    const prototype = field.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) setter.call(field, stringValue);
    else field.value = stringValue;
    fire(field, "focus");
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: stringValue }));
    fire(field, "change");
    fire(field, "blur");
    mark(field);
    return true;
  }

  async function readStorage() {
    const data = await chrome.storage.local.get([STORAGE_KEYS.records, STORAGE_KEYS.learned, STORAGE_KEYS.settings]);
    records = data[STORAGE_KEYS.records] || DEFAULT_RECORDS;
    learnedMappings = data[STORAGE_KEYS.learned] || {};
    settings = { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEYS.settings] || {}) };
  }

  async function writeLearnedMapping(field, keyword) {
    if (!keyword) return;
    const xpath = getXPath(field);
    const host = location.hostname;
    const next = { ...learnedMappings, [host]: { ...(learnedMappings[host] || {}), [xpath]: keyword } };
    learnedMappings = next;
    await chrome.storage.local.set({ [STORAGE_KEYS.learned]: next });
  }

  function bestKeywordForSignals(signals) {
    const record = records.find((candidate) => signalsMatch(signals, candidate));
    return record ? splitKeywords(record)[0] : signals[0];
  }

  function observeManualLearning() {
    document.addEventListener("change", async (event) => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
      if (!settings.learnFromManualInput || shouldSkip(field) || !field.value) return;
      const signals = getSignals(field);
      const keyword = bestKeywordForSignals(signals);
      await writeLearnedMapping(field, keyword);
      console.info("[UFA] Learned mapping", { host: location.hostname, xpath: getXPath(field), keyword, signals });
    }, true);
  }

  async function run(manual = false) {
    await readStorage();
    const fields = [...document.querySelectorAll("input, textarea, select")].filter((field) => !shouldSkip(field));
    let filled = 0;
    for (const field of fields) {
      const signals = getSignals(field);
      const record = findRecordForField(field, signals);
      console.debug("[UFA] Field scan", { field, xpath: getXPath(field), signals, matched: record?.keywords });
      if (record && fillField(field, record.value)) {
        filled += 1;
        await writeLearnedMapping(field, splitKeywords(record)[0]);
      }
    }
    if (manual) showToast(filled ? `Filled ${filled} field(s).` : "No matching fields found. Add keywords/values from the extension popup.");
    return filled;
  }

  function injectPanel() {
    if (!settings.showButton || document.getElementById("ufa-panel")) return;
    const panel = document.createElement("div");
    panel.id = "ufa-panel";
    const toast = document.createElement("div");
    toast.id = "ufa-toast";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Autofill";
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Filling…";
      await run(true);
      button.disabled = false;
      button.textContent = "Autofill";
    });
    panel.append(toast, button);
    document.documentElement.appendChild(panel);
  }

  function showToast(message) {
    const toast = document.getElementById("ufa-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3500);
  }

  function scheduleAutoRun() {
    clearTimeout(autoRunTimer);
    autoRunTimer = setTimeout(() => {
      if (settings.autoFill) run(false);
    }, 900);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "UFA_RUN") {
      run(true).then((filled) => sendResponse({ ok: true, filled })).catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === "UFA_SCAN") {
      const fields = [...document.querySelectorAll("input, textarea, select")].filter((field) => !shouldSkip(field));
      sendResponse({ ok: true, fields: fields.map((field) => ({ xpath: getXPath(field), signals: getSignals(field), tag: field.tagName, type: field.type || "" })) });
    }
    return false;
  });

  (async function init() {
    await readStorage();
    injectPanel();
    observeManualLearning();
    if (settings.autoFill) scheduleAutoRun();
    new MutationObserver(scheduleAutoRun).observe(document.documentElement, { childList: true, subtree: true });
  })();
})();
