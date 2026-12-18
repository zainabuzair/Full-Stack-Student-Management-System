const API_URL = "api.php";
let currentUser = null;
let currentPage = 1;
let currentSearch = "";
let searchTimer = null;

// ================= UTILITIES =================
function toggleLoader(show) {
    const loader = document.getElementById("loader");
    if (loader) loader.classList.toggle("hidden", !show);
}

function showToast(message, type = "success") {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.className = `toast ${type}`;
    setTimeout(() => toast.classList.add("hidden"), 3200);
}

async function apiRequest(action, method = "GET", body = null) {
    toggleLoader(true);
    try {
        const options = { method, headers: {} };
        if (body) {
            options.headers["Content-Type"] = "application/json";
            options.body = JSON.stringify(body);
        }
        const res = await fetch(`${API_URL}?action=${action}`, options);
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Request failed");
        return data;
    } catch (err) {
        showToast(err.message, "error");
        throw err;
    } finally {
        toggleLoader(false);
    }
}

// ================= AUTHENTICATION FLOW =================
function switchAuthTab(tab) {
    document.getElementById("tab-login").classList.toggle("active", tab === "login");
    document.getElementById("tab-register").classList.toggle("active", tab === "register");
    document.getElementById("login-form").classList.toggle("hidden", tab !== "login");
    document.getElementById("register-form").classList.toggle("hidden", tab !== "register");
}

const loginForm = document.getElementById("login-form");
if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = document.getElementById("login-email").value.trim();
        const password = document.getElementById("login-password").value;

        try {
            await apiRequest("login", "POST", { email, password });
            window.location.href = "dashboard.html";
        } catch (_) {}
    });
}

const registerForm = document.getElementById("register-form");
if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const full_name = document.getElementById("reg-name").value.trim();
        const email = document.getElementById("reg-email").value.trim();
        const role = document.getElementById("reg-role").value;
        const password = document.getElementById("reg-password").value;

        try {
            const res = await apiRequest("register", "POST", { full_name, email, role, password });
            showToast(res.message, "success");
            registerForm.reset();
            switchAuthTab("login");
        } catch (_) {}
    });
}

async function logout() {
    await apiRequest("logout", "POST");
    window.location.href = "index.html";
}

// ================= DASHBOARD INITIALIZATION =================
async function initDashboard() {
    if (!document.getElementById("students-table-body")) return;

    try {
        const authRes = await apiRequest("check_auth");
        currentUser = authRes.user;

        document.getElementById("user-name").textContent = currentUser.name;
        document.getElementById("user-role").textContent = currentUser.role;

        // Enforce Role-Based UI Restrictions (Hide Add button for standard User)
        if (currentUser.role !== "Admin") {
            document.querySelectorAll(".admin-only").forEach(el => el.classList.add("hidden"));
        }

        await Promise.all([loadDashboardStats(), loadStudents(1)]);
    } catch (_) {
        window.location.href = "index.html";
    }
}

async function loadDashboardStats() {
    const res = await apiRequest("stats");
    document.getElementById("stat-total").textContent = res.stats.total;
    document.getElementById("stat-active").textContent = res.stats.active;
    document.getElementById("stat-graduated").textContent = res.stats.graduated;
    document.getElementById("stat-courses").textContent = res.stats.courses;

    const recentList = document.getElementById("recent-list");
    recentList.innerHTML = res.recent.map(s => `
        <div class="recent-item">
            <strong>${escapeHTML(s.full_name)}</strong>
            <div class="muted-text">${escapeHTML(s.student_code)} • ${escapeHTML(s.course)}</div>
        </div>
    `).join("") || "<p class='muted-text'>No recent registrations.</p>";
}

// ================= STUDENTS CRUD, SEARCH & PAGINATION =================
async function loadStudents(page = 1, search = currentSearch) {
    currentPage = page;
    currentSearch = search;

    const query = `get_students&page=${page}&limit=5&search=${encodeURIComponent(search)}`;
    const res = await apiRequest(query);

    const tbody = document.getElementById("students-table-body");
    const isAdmin = currentUser && currentUser.role === "Admin";

    if (res.students.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;">No student records found.</td></tr>`;
    } else {
        tbody.innerHTML = res.students.map(s => `
            <tr>
                <td><strong>${escapeHTML(s.student_code)}</strong></td>
                <td>${escapeHTML(s.full_name)}</td>
                <td>${escapeHTML(s.email)}</td>
                <td>${escapeHTML(s.course)}</td>
                <td><span class="badge badge-${s.status}">${s.status}</span></td>
                <td class="action-btns">
                    <button class="btn btn-secondary btn-sm" onclick="viewStudent(${s.id})">View</button>
                    ${isAdmin ? `
                        <button class="btn btn-primary btn-sm" onclick="editStudent(${s.id})">Edit</button>
                        <button class="btn btn-danger btn-sm" onclick="deleteStudent(${s.id})">Delete</button>
                    ` : ""}
                </td>
            </tr>
        `).join("");
    }

    document.getElementById("record-count").textContent = `Total Records: ${res.pagination.total_records}`;
    renderPagination(res.pagination);
}

function renderPagination({ current_page, total_pages }) {
    const container = document.getElementById("pagination-controls");
    if (total_pages <= 1) {
        container.innerHTML = "";
        return;
    }

    let buttons = "";
    for (let i = 1; i <= total_pages; i++) {
        buttons += `<button class="page-btn ${i === current_page ? "active" : ""}" onclick="loadStudents(${i})">${i}</button>`;
    }
    container.innerHTML = buttons;
}

function handleSearch(val) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        loadStudents(1, val.trim());
    }, 300);
}

// ================= MODAL OPERATIONS =================
function openStudentModal() {
    document.getElementById("student-form").reset();
    document.getElementById("student-id").value = "";
    document.getElementById("modal-title").textContent = "Add New Student";
    document.getElementById("student-modal").classList.remove("hidden");
}

function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
}

async function editStudent(id) {
    const res = await apiRequest(`get_student&id=${id}`);
    const s = res.student;

    document.getElementById("student-id").value = s.id;
    document.getElementById("student-code").value = s.student_code;
    document.getElementById("student-name").value = s.full_name;
    document.getElementById("student-email").value = s.email;
    document.getElementById("student-phone").value = s.phone;
    document.getElementById("student-course").value = s.course;
    document.getElementById("student-dob").value = s.dob;
    document.getElementById("student-gender").value = s.gender;
    document.getElementById("student-status").value = s.status;
    document.getElementById("student-address").value = s.address || "";

    document.getElementById("modal-title").textContent = "Edit Student";
    document.getElementById("student-modal").classList.remove("hidden");
}

async function viewStudent(id) {
    const res = await apiRequest(`get_student&id=${id}`);
    const s = res.student;

    document.getElementById("view-details-body").innerHTML = `
        <div class="detail-box"><small>Student ID</small><strong>${escapeHTML(s.student_code)}</strong></div>
        <div class="detail-box"><small>Full Name</small><strong>${escapeHTML(s.full_name)}</strong></div>
        <div class="detail-box"><small>Email</small><strong>${escapeHTML(s.email)}</strong></div>
        <div class="detail-box"><small>Phone</small><strong>${escapeHTML(s.phone)}</strong></div>
        <div class="detail-box"><small>Course</small><strong>${escapeHTML(s.course)}</strong></div>
        <div class="detail-box"><small>Status</small><strong>${escapeHTML(s.status)}</strong></div>
        <div class="detail-box"><small>Gender</small><strong>${escapeHTML(s.gender)}</strong></div>
        <div class="detail-box"><small>Date of Birth</small><strong>${escapeHTML(s.dob)}</strong></div>
        <div class="detail-box" style="grid-column: 1 / -1;"><small>Address</small><strong>${escapeHTML(s.address || "N/A")}</strong></div>
    `;
    document.getElementById("view-modal").classList.remove("hidden");
}

const studentForm = document.getElementById("student-form");
if (studentForm) {
    studentForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const id = document.getElementById("student-id").value;
        const payload = {
            id,
            student_code: document.getElementById("student-code").value.trim(),
            full_name: document.getElementById("student-name").value.trim(),
            email: document.getElementById("student-email").value.trim(),
            phone: document.getElementById("student-phone").value.trim(),
            course: document.getElementById("student-course").value.trim(),
            dob: document.getElementById("student-dob").value,
            gender: document.getElementById("student-gender").value,
            status: document.getElementById("student-status").value,
            address: document.getElementById("student-address").value.trim()
        };

        const action = id ? "update_student" : "add_student";
        try {
            const res = await apiRequest(action, "POST", payload);
            showToast(res.message, "success");
            closeModal("student-modal");
            await Promise.all([loadDashboardStats(), loadStudents(currentPage)]);
        } catch (_) {}
    });
}

async function deleteStudent(id) {
    if (!confirm("Are you sure you want to permanently delete this student record?")) return;
    try {
        const res = await apiRequest("delete_student", "POST", { id });
        showToast(res.message, "success");
        await Promise.all([loadDashboardStats(), loadStudents(1)]);
    } catch (_) {}
}

// ================= NAVIGATION & SECURITY HELPERS =================
function showSection(section, el) {
    document.querySelectorAll(".nav-item").forEach(item => item.classList.remove("active"));
    if (el) el.classList.add("active");

    const showStats = section === "dashboard";
    document.getElementById("stats-section").classList.toggle("hidden", !showStats);
    document.getElementById("recent-section").classList.toggle("hidden", !showStats);
    document.getElementById("page-title").textContent = showStats ? "Dashboard Overview" : "Student Directory";
}

function toggleSidebar() {
    document.getElementById("sidebar").classList.toggle("open");
}

function escapeHTML(str) {
    if (!str) return "";
    return String(str).replace(/[&<>"']/g, m => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[m]));
}

// Boot Dashboard if on dashboard.html
document.addEventListener("DOMContentLoaded", initDashboard);