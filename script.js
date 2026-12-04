/* ==========================================================================
   CCMB — Center for Computational Medicine & Bioinformatics
   Site behavior: navigation, faculty data fetch (via Google Apps Script),
   local photo resolution, search/filter.
   ========================================================================== */

// ---- Configuration ---------------------------------------------------

// Deployed Apps Script Web App URL (see google app script files/Code.gs).
// doGet(e) returns JSON when called with ?action=data
const APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbzD2xL86hZvEDq3gpINAh7LPcprSas2HqrVHj15HVAH4OT_WzDfk5ShoHeUA_MIHoSR/exec";

// Faculty headshots live in img/faculty/ and are named by uniqname — the
// part of the faculty member's email before "@" — e.g. jsmith@umich.edu
// -> img/faculty/jsmith.jpg. To add a photo, save a square JPG (about
// 500x500) under that name. No code change or sheet column is needed; if
// the file is missing, the card shows the person's initials instead.
const LOCAL_PHOTO_DIR = "img/faculty/";
const PHOTO_EXT = ".jpg";

// ---- State -------------------------------------------------------------

let allFaculty = [];
let facultyLoaded = false;
let facultyLoading = false;

// ---- Navigation ----------------------------------------------------------

function showPage(pageId) {
  document.querySelectorAll(".page").forEach((el) => el.classList.remove("active"));
  const target = document.getElementById(pageId);
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.toggle("active", link.dataset.page === pageId);
  });

  const navLinks = document.getElementById("navLinks");
  const navToggle = document.getElementById("navToggle");
  if (navLinks && navLinks.classList.contains("open")) {
    navLinks.classList.remove("open");
    navToggle.setAttribute("aria-expanded", "false");
  }

  if (pageId === "faculty" && !facultyLoaded) {
    loadFaculty();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function initNav() {
  // Event delegation (rather than binding listeners to each [data-page]
  // element individually) so links added later — like the home page
  // faculty teaser, which renders after an async fetch — work without
  // needing their own setup call.
  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-page]");
    if (!link) return;
    e.preventDefault();
    showPage(link.dataset.page);
  });

  const navToggle = document.getElementById("navToggle");
  const navLinks = document.getElementById("navLinks");
  navToggle.addEventListener("click", () => {
    const open = navLinks.classList.toggle("open");
    navToggle.setAttribute("aria-expanded", String(open));
  });
}

// ---- Image fallback ------------------------------------------------------

// Attached via onerror="handleImgError(this)" on <img> tags. Hides the
// broken image and reveals the sibling .fallback-avatar (initials badge).
function handleImgError(imgEl) {
  imgEl.style.display = "none";
  const wrap = imgEl.parentElement;
  const fallback = wrap ? wrap.querySelector(".fallback-avatar") : null;
  if (fallback) fallback.hidden = false;
}

function initials(first, last) {
  const a = (first || "").trim().charAt(0);
  const b = (last || "").trim().charAt(0);
  return (a + b).toUpperCase() || "?";
}

// Build a faculty member's photo path from their email uniqname.
function resolveLocalPhoto(person) {
  const email = (person.email || "").trim().toLowerCase();
  const uniqname = email.split("@")[0];
  if (!uniqname) return null;
  return LOCAL_PHOTO_DIR + encodeURIComponent(uniqname) + PHOTO_EXT;
}

// ---- Faculty data --------------------------------------------------------

async function loadFaculty() {
  if (facultyLoading || facultyLoaded) return;
  facultyLoading = true;

  const statusEl = document.getElementById("facultyStatus");
  const gridEl = document.getElementById("facultyGrid");

  try {
    const res = await fetch(`${APPS_SCRIPT_URL}?action=data`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Request failed: ${res.status}`);
    const data = await res.json();

    data.sort((a, b) => {
      const nameA = (a.lastName || "").toLowerCase();
      const nameB = (b.lastName || "").toLowerCase();
      return nameA < nameB ? -1 : nameA > nameB ? 1 : 0;
    });

    allFaculty = data;
    facultyLoaded = true;
    statusEl.hidden = true;
    populateDeptFilter();
    renderFaculty(allFaculty);
    renderHomeTeaser(allFaculty);
  } catch (err) {
    console.error("Failed to load faculty directory:", err);
    statusEl.hidden = false;
    statusEl.textContent =
      "Couldn't load the faculty directory. Check that the Apps Script Web App is deployed and accessible, then refresh.";
  } finally {
    facultyLoading = false;
  }
}

// Newest CCMB-affiliated faculty (Winter 2025–2026), featured on the home
// page. Keyed by email — the one reliably unique field — in the order
// they should appear.
const NEW_FACULTY_EMAILS = [
  "crburge@umich.edu", // Christian Burgess
  "jiankang@umich.edu", // Jian Kang
  "tewaria@umich.edu", // Ambuj Tewari
  "saulerms@umich.edu", // Maor Sauler
];

// Home page spotlight grid: the newest faculty, by name, linking into the
// full directory.
function renderHomeTeaser(list) {
  const teaserEl = document.getElementById("homeFacultyTeaser");
  if (!teaserEl) return;

  const byEmail = new Map(list.map((p) => [(p.email || "").trim().toLowerCase(), p]));
  const sample = NEW_FACULTY_EMAILS.map((email) => byEmail.get(email)).filter(Boolean);
  if (!sample.length) return;

  teaserEl.innerHTML = sample
    .map((person) => {
      const name = `${person.firstName} ${person.lastName}`.trim();
      const photo = resolveLocalPhoto(person);
      const initialsText = initials(person.firstName, person.lastName);
      const primaryDept = splitDepartments(person.department)[0] || "";
      const imgTag = photo
        ? `<img src="${photo}" alt="${escapeHtml(name)}" loading="lazy" onerror="handleImgError(this)">`
        : "";
      return `
        <a href="#" data-page="faculty" class="teaser-thumb-named" title="${escapeHtml(name)}">
          <span class="teaser-thumb">
            ${imgTag}
            <span class="fallback-avatar" data-initials="${initialsText}" ${photo ? "hidden" : ""}></span>
          </span>
          <span class="teaser-name">${escapeHtml(name)}</span>
          ${primaryDept ? `<span class="teaser-dept">${escapeHtml(primaryDept)}</span>` : ""}
        </a>`;
    })
    .join("");
}

function renderFaculty(list) {
  const gridEl = document.getElementById("facultyGrid");
  if (!gridEl) return;

  if (!list.length) {
    gridEl.innerHTML = `<div class="no-results">No faculty match your search.</div>`;
    return;
  }

  gridEl.innerHTML = list
    .map((person) => {
      const name = `${person.firstName} ${person.lastName}`.trim();
      const photo = resolveLocalPhoto(person);
      const initialsText = initials(person.firstName, person.lastName);
      const email = person.email || "";
      const website = person.website && person.website !== "#" ? person.website : "";

      const imgTag = photo
        ? `<img src="${photo}" alt="${escapeHtml(name)}" loading="lazy" onerror="handleImgError(this)">`
        : "";

      // Name, department, and action links are always visible (not
      // hover-gated) so the directory works the same on touch devices
      // as with a mouse. Hover only does a subtle photo zoom.
      return `
        <div class="faculty-card">
          <div class="photo-wrap">
            ${imgTag}
            <div class="fallback-avatar" data-initials="${initialsText}" ${photo ? "hidden" : ""}></div>
          </div>
          <div class="faculty-info">
            <div class="f-name">${escapeHtml(name)}</div>
            <div class="f-dept">${escapeHtml(person.department || "")}</div>
            <div class="f-links">
              ${email ? `<a href="mailto:${escapeHtml(email)}" title="Email ${escapeHtml(name)}">Email</a>` : ""}
              ${website ? `<a href="${escapeHtml(website)}" target="_blank" rel="noopener" title="${escapeHtml(name)}'s website">Website</a>` : ""}
            </div>
          </div>
        </div>`;
    })
    .join("");
}

// Faculty "department" values are semicolon-separated (a person can list
// several appointments, e.g. "MM Human Genetics Department; MM Internal
// Medicine - Genetic Medicine"). Split those into individual tokens for
// the filter dropdown.
function splitDepartments(deptField) {
  return (deptField || "")
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);
}

function populateDeptFilter() {
  const select = document.getElementById("deptFilter");
  if (!select) return;

  const depts = new Set();
  allFaculty.forEach((person) => {
    splitDepartments(person.department).forEach((d) => depts.add(d));
  });

  const sorted = Array.from(depts).sort((a, b) => a.localeCompare(b));
  select.innerHTML =
    `<option value="">All Departments</option>` +
    sorted.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
}

function filterFaculty() {
  const term = document.getElementById("facultySearch").value.toLowerCase().trim();
  const words = term.split(/\s+/).filter(Boolean);

  const deptSelect = document.getElementById("deptFilter");
  const selectedDept = deptSelect ? deptSelect.value : "";

  const filtered = allFaculty.filter((person) => {
    if (selectedDept && !splitDepartments(person.department).includes(selectedDept)) {
      return false;
    }

    if (!words.length) return true;

    const haystack = [
      person.firstName,
      person.lastName,
      person.department,
      person.keyword,
    ]
      .join(" ")
      .toLowerCase();
    return words.every((w) => haystack.includes(w));
  });

  renderFaculty(filtered);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ---- Init ------------------------------------------------------------

document.addEventListener("DOMContentLoaded", () => {
  initNav();

  // Images in the static HTML (e.g. leadership photos) can fail before
  // this script loads, when handleImgError doesn't exist yet. Catch those.
  document.querySelectorAll("img[onerror]").forEach((img) => {
    if (img.complete && img.naturalWidth === 0) handleImgError(img);
  });

  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  const searchEl = document.getElementById("facultySearch");
  if (searchEl) searchEl.addEventListener("input", filterFaculty);

  const deptFilterEl = document.getElementById("deptFilter");
  if (deptFilterEl) deptFilterEl.addEventListener("change", filterFaculty);

  // Kick off the faculty fetch on load (not just when the Faculty tab is
  // clicked) so the home page's faculty photo teaser has data to render.
  loadFaculty();
});
