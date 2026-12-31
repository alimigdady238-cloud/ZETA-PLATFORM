const API_BASE = "https://zeta-platform-api.onrender.com";
const SESSION_KEY = "math_platform_logged_student";
const ROLE_KEY = "math_platform_logged_role";
const PLATFORM_NAME = "Zeta Platform";
const GOOGLE_CLIENT_ID = "144916429331-0k59shvingb3fbjanm31ielha80g5dpq.apps.googleusercontent.com";

const authViewEl = document.getElementById("auth-view");
const platformViewEl = document.getElementById("platform-view");
const sessionBadgeEl = document.getElementById("student-session-badge");
const logoutBtn = document.getElementById("logout-btn");
const toggleInstructorBtn = document.getElementById("toggle-instructor-btn");
const brandNameEl = document.getElementById("platform-brand-name");

if (brandNameEl) brandNameEl.textContent = PLATFORM_NAME;
document.title = PLATFORM_NAME;

const tabLoginEl = document.getElementById("tab-login");
const tabRegisterEl = document.getElementById("tab-register");
const authTitleEl = document.getElementById("auth-title");
const authSubtitleEl = document.getElementById("auth-subtitle");
const authFormEl = document.getElementById("auth-form");
const authNameEl = document.getElementById("auth-name");
const authPasswordEl = document.getElementById("auth-password");
const registerRoleBoxEl = document.getElementById("register-role-box");
const authRoleEl = document.getElementById("auth-role");
const instructorCodeBoxEl = document.getElementById("instructor-code-box");
const authInstructorCodeEl = document.getElementById("auth-instructor-code");
const authSubmitEl = document.getElementById("auth-submit");
const authErrorEl = document.getElementById("auth-error");

const instructorPanelEl = document.getElementById("instructor-panel");
const createCourseFormEl = document.getElementById("create-course-form");
const addLessonFormEl = document.getElementById("add-lesson-form");
const lessonCourseSelectEl = document.getElementById("lesson-course-select");
const instructorMsgEl = document.getElementById("instructor-msg");

const gridEl = document.getElementById("courses-grid");
const videoEl = document.getElementById("lesson-video");
const frameEl = document.getElementById("lesson-frame");
const titleEl = document.getElementById("lesson-title");
const lessonsContainer = document.getElementById("lessons-container");
const historyEl = document.getElementById("progress-history");

const quizQuestionEl = document.getElementById("quiz-question");
const quizOptionsEl = document.getElementById("quiz-options");
const submitBtn = document.getElementById("submit-quiz");
const resultEl = document.getElementById("quiz-result");

const filterBtn = document.getElementById("filter-progress-btn");
const resetBtn = document.getElementById("reset-progress-btn");
const progressLabelEl = document.getElementById("progress-label");
const progressBarFillEl = document.getElementById("progress-bar-fill");
const activeFilterBadgeEl = document.getElementById("active-filter-badge");

let authMode = "login";
let loggedInStudent = (localStorage.getItem(SESSION_KEY) || "").trim();
let loggedInRole = (localStorage.getItem(ROLE_KEY) || "student").trim();
let currentStudentFilter = loggedInStudent;
let googleInitialized = false;
let googleRetryTimer = null;

let coursesCache = [];
let activeCourse = null;
let activeCourseId = "calc-1";
let activeLesson = null;

function normalizeEmbedUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu.be")) {
      const id = parsed.pathname.replace("/", "");
      return id ? `https://www.youtube.com/embed/${id}` : url;
    }
    if (parsed.hostname.includes("youtube.com") && parsed.searchParams.get("v")) {
      return `https://www.youtube.com/embed/${parsed.searchParams.get("v")}`;
    }
  } catch {
    return url;
  }
  return url;
}

function setLessonVideo(url) {
  const cleanUrl = (url || "").trim();
  const isMp4 =
    cleanUrl.toLowerCase().includes(".mp4") ||
    cleanUrl.includes("/videos/");

  if (isMp4 && videoEl && frameEl) {
    frameEl.src = "";
    frameEl.classList.add("hidden");
    videoEl.classList.remove("hidden");
    videoEl.src = cleanUrl;
    videoEl.load();
    return;
  }

  if (videoEl && frameEl) {
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.classList.add("hidden");
    frameEl.classList.remove("hidden");
    frameEl.src = normalizeEmbedUrl(cleanUrl);
  }
}

function syncRoleInputs() {
  const isRegister = authMode === "register";
  registerRoleBoxEl?.classList.toggle("hidden", !isRegister);
  const isInstructor = isRegister && authRoleEl?.value === "instructor";
  instructorCodeBoxEl?.classList.toggle("hidden", !isInstructor);
}

function setAuthMode(mode) {
  authMode = mode;
  if (authErrorEl) authErrorEl.textContent = "";

  if (mode === "register") {
    tabRegisterEl?.classList.add("active");
    tabLoginEl?.classList.remove("active");
    if (authTitleEl) authTitleEl.textContent = "إنشاء حساب جديد";
    if (authSubtitleEl) {
      authSubtitleEl.textContent = "اختر حساب طالب أو فعّل حساب مدرس باستخدام رمز التفعيل.";
    }
    if (authSubmitEl) authSubmitEl.textContent = "إنشاء الحساب والدخول";
  } else {
    tabLoginEl?.classList.add("active");
    tabRegisterEl?.classList.remove("active");
    if (authTitleEl) authTitleEl.textContent = "دخول إلى المنصة";
    if (authSubtitleEl) {
      authSubtitleEl.textContent = "سجّل دخولك لمتابعة دروسك، حفظ نتائج الكويزات، وعرض نسبة إنجازك.";
    }
    if (authSubmitEl) authSubmitEl.textContent = "دخول إلى المنصة";
  }
  syncRoleInputs();
}

function syncCourseSelect() {
  if (!lessonCourseSelectEl) return;
  lessonCourseSelectEl.innerHTML = "";
  coursesCache.forEach((course) => {
    const opt = document.createElement("option");
    opt.value = course.id;
    opt.textContent = course.title;
    lessonCourseSelectEl.appendChild(opt);
  });
}

function getAllLessons(course) {
  if (!course || !Array.isArray(course.units)) return [];
  return course.units.flatMap((u) => u.lessons || []);
}

function selectLesson(lesson) {
  activeLesson = lesson;
  if (!lesson) return;
  if (titleEl) titleEl.textContent = lesson.title || "درس";
  setLessonVideo(lesson.videoUrl || "");
  renderQuiz(lesson.quiz);
}

function renderUnitsAndLessons(course) {
  if (!lessonsContainer) return;
  lessonsContainer.innerHTML = "";
  if (!course || !Array.isArray(course.units)) return;

  course.units.forEach((unit) => {
    const unitBox = document.createElement("div");
    unitBox.className = "unit-block";

    const unitTitle = document.createElement("h4");
    unitTitle.textContent = unit.title || "وحدة";
    unitBox.appendChild(unitTitle);

    (unit.lessons || []).forEach((lesson) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className 