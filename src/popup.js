const STORAGE_KEYS = {
  records: "ufaRecords",
  learned: "ufaLearnedMappings",
  settings: "ufaSettings"
};

const DEFAULT_SETTINGS = { autoFill: true, learnFromManualInput: true, showButton: true };
const DEFAULT_RECORDS = [
  { keywords: "first name, firstname, given name, fname", value: "" },
  { keywords: "last name, lastname, surname, family name, lname", value: "" },
  { keywords: "full name, applicant name, your name", value: "" },
  { keywords: "email, email address, e-mail, work email", value: "" },
  { keywords: "phone, phone number, mobile, telephone, cell", value: "" },
  { keywords: "address, street address, mailing address, home address", value: "" },
  { keywords: "city, town", value: "" },
  { keywords: "state, province, region", value: "" },
  { keywords: "postal, postal code, zip, zip code, postcode", value: "" },
  { keywords: "country, nation, country of residence", value: "" },
  { keywords: "linkedin, linkedin url, linkedin profile url", value: "" },
  { keywords: "website, portfolio, personal website, portfolio url", value: "" },
  { keywords: "github, github url, github profile", value: "" },
  { keywords: "pay expectation, salary expectation, desired salary, compensation", value: "" },
  { keywords: "comments, cover letter, additional information, notes", value: "" },
  { keywords: "years of experience, experience, yoe", value: "" },
  { keywords: "current company, employer, organization", value: "" },
  { keywords: "current title, job title, current position, role", value: "" }
];

let records = [];
let settings = DEFAULT_SETTINGS;

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function loadState() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.records, STORAGE_KEYS.settings]);
  records = data[STORAGE_KEYS.records] || DEFAULT_RECORDS;
  settings = { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEYS.settings] || {}) };
}

async function saveRecords() {
  await chrome.storage.local.set({ [STORAGE_KEYS.records]: records });
}

async function saveSettings() {
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: settings });
}

function renderSettings() {
  Object.keys(DEFAULT_SETTINGS).forEach((key) => {
    const input = document.getElementById(key);
    input.checked = Boolean(settings[key]);
    input.addEventListener("change", async () => {
      settings[key] = input.checked;
      await saveSettings();
    });
  });
}

function renderRecords() {
  const root = document.getElementById("records");
  root.innerHTML = "";
  records.forEach((record, index) => {
    const item = document.createElement("div");
    item.className = "record";
    const keywords = document.createElement("strong");
    keywords.textContent = record.keywords || "(no keywords)";
    const value = document.createElement("small");
    value.textContent = record.value || "(empty value - fill this before it can autofill)";
    const actions = document.createElement("div");
    actions.className = "record-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "secondary";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => {
      document.getElementById("keywords").value = record.keywords;
      document.getElementById("value").value = record.value;
      records.splice(index, 1);
      saveRecords().then(renderRecords);
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "Delete";
    remove.addEventListener("click", async () => {
      records.splice(index, 1);
      await saveRecords();
      renderRecords();
    });
    actions.append(edit, remove);
    item.append(keywords, value, actions);
    root.appendChild(item);
  });
}

async function sendToActiveTab(message) {
  const tab = await getActiveTab();
  if (!tab?.id) throw new Error("No active tab found.");
  return chrome.tabs.sendMessage(tab.id, message);
}

function setScanOutput(value) {
  document.getElementById("scanOutput").textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

document.getElementById("recordForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const keywords = document.getElementById("keywords").value.trim();
  const value = document.getElementById("value").value;
  if (!keywords) return;
  records.unshift({ keywords, value });
  await saveRecords();
  event.target.reset();
  renderRecords();
});

document.getElementById("runAutofill").addEventListener("click", async () => {
  try {
    const result = await sendToActiveTab({ type: "UFA_RUN" });
    setScanOutput(result);
  } catch (error) {
    setScanOutput(`Could not run autofill on this tab: ${error.message}`);
  }
});

document.getElementById("scanFields").addEventListener("click", async () => {
  try {
    const result = await sendToActiveTab({ type: "UFA_SCAN" });
    setScanOutput(result);
  } catch (error) {
    setScanOutput(`Could not scan this tab: ${error.message}`);
  }
});

document.getElementById("exportData").addEventListener("click", async () => {
  const data = await chrome.storage.local.get([STORAGE_KEYS.records, STORAGE_KEYS.learned, STORAGE_KEYS.settings]);
  setScanOutput(data);
});

loadState().then(() => {
  renderSettings();
  renderRecords();
});
