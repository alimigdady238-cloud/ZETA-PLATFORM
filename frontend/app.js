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
  const resolvedUrl = cleanUrl.startsWith("/videos/")
    ? `${API_BASE}${cleanUrl}`
    : cleanUrl;

  const isMp4 =
    resolvedUrl.toLowerCase().includes(".mp4") ||
    resolvedUrl.includes("/videos/");

  if (isMp4 && videoEl && frameEl) {
    frameEl.src = "";
    frameEl.classList.add("hidden");
    videoEl.classList.remove("hidden");
    videoEl.src = resolvedUrl;
    videoEl.load();
    return;
  }

  if (videoEl && frameEl) {
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.classList.add("hidden");
    frameEl.classList.remove("hidden");
    frameEl.src = normalizeEmbedUrl(resolvedUrl);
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
      btn.className = "lesson-btn";
      btn.textContent = lesson.title;
      btn.addEventListener("click", () => selectLesson(lesson));
      unitBox.appendChild(btn);
    });

    lessonsContainer.appendChild(unitBox);
  });
}

function renderCourses() {
  if (!gridEl) return;
  gridEl.innerHTML = "";

  if (!coursesCache.length) {
    gridEl.innerHTML = "<p>لا توجد مساقات متاحة حالياً.</p>";
    return;
  }

  coursesCache.forEach((course) => {
    const card = document.createElement("div");
    card.className = "course-card";

    const h3 = document.createElement("h3");
    h3.textContent = course.title;

    const p = document.createElement("p");
    p.textContent = course.description || "";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "ابدأ المساق";
    btn.addEventListener("click", () => {
      activeCourse = course;
      activeCourseId = course.id;
      renderUnitsAndLessons(course);
      const firstLesson = getAllLessons(course)[0];
      if (firstLesson) selectLesson(firstLesson);
      loadProgress();
    });

    card.append(h3, p, btn);
    gridEl.appendChild(card);
  });

  syncCourseSelect();

  const target =
    coursesCache.find((c) => c.id === activeCourseId) || coursesCache[0];
  if (target && !activeCourse) {
    activeCourse = target;
    activeCourseId = target.id;
    renderUnitsAndLessons(target);
    const firstLesson = getAllLessons(target)[0];
    if (firstLesson) selectLesson(firstLesson);
  }
}

function renderQuiz(quiz) {
  if (!quizQuestionEl || !quizOptionsEl) return;
  if (resultEl) resultEl.textContent = "";
  quizOptionsEl.innerHTML = "";

  if (!quiz) {
    quizQuestionEl.textContent = "لا يوجد كويز لهذا الدرس.";
    return;
  }

  quizQuestionEl.textContent = quiz.question || "";
  (quiz.options || []).forEach((opt, idx) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "quiz-option";
    input.value = opt;
    if (idx === 0) input.checked = true;
    label.append(input, document.createTextNode(` ${opt}`));
    quizOptionsEl.appendChild(label);
  });

  if (window.MathJax?.typesetPromise) {
    window.MathJax.typesetPromise([lessonsContainer, quizQuestionEl, quizOptionsEl]).catch(() => {});
  }
}

async function loadCourses() {
  try {
    const res = await fetch(`${API_BASE}/api/courses`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    coursesCache = Array.isArray(data) ? data : [];
    renderCourses();
    loadProgress();
  } catch (err) {
    if (gridEl) {
      gridEl.innerHTML = `<p>تعذر تحميل المساقات: ${err.message}</p>`;
    }
  }
}

async function loadProgress() {
  if (!historyEl) return;
  try {
    const query = currentStudentFilter
      ? `?student_name=${encodeURIComponent(currentStudentFilter)}`
      : "";
    const res = await fetch(`${API_BASE}/api/progress${query}`);
    if (!res.ok) return;
    const rows = await res.json();

    historyEl.innerHTML = "";
    rows.forEach((r) => {
      const li = document.createElement("li");
      li.textContent = `${r.student_name} — ${r.course_id}: ${r.score}/${r.total}`;
      historyEl.appendChild(li);
    });

    const totalScore = rows.reduce((acc, r) => acc + (Number(r.score) || 0), 0);
    const totalMax = rows.reduce((acc, r) => acc + (Number(r.total) || 0), 0);
    const pct = totalMax > 0 ? Math.round((totalScore / totalMax) * 100) : 0;
    if (progressLabelEl) progressLabelEl.textContent = `نسبة الإنجاز: ${pct}%`;
    if (progressBarFillEl) progressBarFillEl.style.width = `${pct}%`;
    if (activeFilterBadgeEl) {
      activeFilterBadgeEl.textContent = currentStudentFilter || "الجميع";
    }
  } catch {
    // تجاهل خطأ الشبكة المؤقت عند التحديث
  }
}

function updateAuthUI() {
  if (loggedInStudent) {
    if (googleRetryTimer) {
      clearTimeout(googleRetryTimer);
      googleRetryTimer = null;
    }
    authViewEl?.classList.add("hidden");
    platformViewEl?.classList.remove("hidden");
    logoutBtn?.classList.remove("hidden");
    const roleLabel = loggedInRole === "instructor" ? "مدرس" : "طالب";
    if (sessionBadgeEl) sessionBadgeEl.textContent = `${roleLabel}: ${loggedInStudent}`;

    if (loggedInRole === "instructor") {
      toggleInstructorBtn?.classList.remove("hidden");
    } else {
      toggleInstructorBtn?.classList.add("hidden");
      instructorPanelEl?.classList.add("hidden");
    }

    currentStudentFilter = loggedInStudent;
    loadCourses();
  } else {
    platformViewEl?.classList.add("hidden");
    instructorPanelEl?.classList.add("hidden");
    authViewEl?.classList.remove("hidden");
    logoutBtn?.classList.add("hidden");
    toggleInstructorBtn?.classList.add("hidden");
    if (sessionBadgeEl) sessionBadgeEl.textContent = "غير مسجل دخول";
    initGoogleSignIn();
  }
}

submitBtn?.addEventListener("click", async () => {
  const quiz = activeLesson?.quiz;
  if (!quiz || !loggedInStudent) return;
  const selected = document.querySelector('input[name="quiz-option"]:checked')?.value;
  if (!selected) return;

  const isCorrect = selected === quiz.answer;
  const score = isCorrect ? 1 : 0;
  const total = 1;
  if (resultEl) {
    resultEl.textContent = isCorrect
      ? "إجابة صحيحة! تم حفظ التقدم."
      : "إجابة غير صحيحة، تم تسجيل المحاولة.";
  }

  await fetch(`${API_BASE}/api/progress`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      student_name: loggedInStudent,
      course_id: activeCourseId,
      lesson_id: activeLesson.id,
      score,
      total,
    }),
  });
  loadProgress();
});

filterBtn?.addEventListener("click", () => {
  currentStudentFilter = loggedInStudent;
  loadProgress();
});

resetBtn?.addEventListener("click", () => {
  currentStudentFilter = "";
  loadProgress();
});

logoutBtn?.addEventListener("click", () => {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(ROLE_KEY);
  loggedInStudent = "";
  loggedInRole = "student";
  currentStudentFilter = "";
  activeCourse = null;
  updateAuthUI();
});

authFormEl?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (authErrorEl) authErrorEl.textContent = "";
  const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
  const payload = {
    student_name: authNameEl?.value || "",
    password: authPasswordEl?.value || "",
    role: authRoleEl?.value || "student",
    instructor_code: authInstructorCodeEl?.value || "",
  };

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      if (authErrorEl) authErrorEl.textContent = data.detail || "فشل الدخول.";
      return;
    }
    loggedInStudent = data.student_name;
    loggedInRole = data.role || "student";
    localStorage.setItem(SESSION_KEY, loggedInStudent);
    localStorage.setItem(ROLE_KEY, loggedInRole);
    updateAuthUI();
  } catch {
    if (authErrorEl) authErrorEl.textContent = "تعذر الاتصال بالسيرفر.";
  }
});

tabLoginEl?.addEventListener("click", () => setAuthMode("login"));
tabRegisterEl?.addEventListener("click", () => setAuthMode("register"));
authRoleEl?.addEventListener("change", syncRoleInputs);

toggleInstructorBtn?.addEventListener("click", () => {
  instructorPanelEl?.classList.toggle("hidden");
});

createCourseFormEl?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const formData = new FormData(createCourseFormEl);
  const res = await fetch(`${API_BASE}/api/courses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Actor-Name": loggedInStudent,
    },
    body: JSON.stringify({
      id: String(formData.get("id") || "").trim(),
      title: String(formData.get("title") || "").trim(),
      description: String(formData.get("description") || "").trim(),
    }),
  });
  const data = await res.json();
  if (instructorMsgEl) instructorMsgEl.textContent = data.detail || "تمت إضافة المساق.";
  if (res.ok) {
    createCourseFormEl.reset();
    loadCourses();
  }
});

addLessonFormEl?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const formData = new FormData(addLessonFormEl);
  const optionsRaw = String(formData.get("options") || "");
  const options = optionsRaw.split(",").map((s) => s.trim()).filter(Boolean);
  const res = await fetch(`${API_BASE}/api/lessons`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Actor-Name": loggedInStudent,
    },
    body: JSON.stringify({
      course_id: String(lessonCourseSelectEl?.value || activeCourseId),
      unit_title: String(formData.get("unit_title") || "الوحدة 1").trim(),
      lesson_id: String(formData.get("lesson_id") || "").trim(),
      title: String(formData.get("title") || "").trim(),
      video_url: String(formData.get("video_url") || "").trim(),
      question: String(formData.get("question") || "").trim(),
      options,
      answer: String(formData.get("answer") || options[0] || "").trim(),
    }),
  });
  const data = await res.json();
  if (instructorMsgEl) instructorMsgEl.textContent = data.detail || "تمت إضافة الدرس.";
  if (res.ok) {
    addLessonFormEl.reset();
    loadCourses();
  }
});

function initGoogleSignIn(attempt = 0) {
  if (loggedInStudent) return;
  const container = document.getElementById("google-signin-btn");
  if (!container || !GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.startsWith("PUT_")) return;

  if (!window.google?.accounts?.id) {
    if (attempt >= 40) return;
    if (googleRetryTimer) clearTimeout(googleRetryTimer);
    googleRetryTimer = setTimeout(() => initGoogleSignIn(attempt + 1), 250);
    return;
  }

  if (!googleInitialized) {
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async (response) => {
        if (!response?.credential) {
          if (authErrorEl) authErrorEl.textContent = "لم يتم استلام رمز من جوجل.";
          return;
        }
        try {
          const res = await fetch(`${API_BASE}/api/auth/google`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential: response.credential }),
          });
          const data = await res.json();
          if (!res.ok) {
            if (authErrorEl) authErrorEl.textContent = data.detail || "فشل دخول جوجل.";
            return;
          }
          loggedInStudent = data.student_name;
          loggedInRole = data.role || "student";
          localStorage.setItem(SESSION_KEY, loggedInStudent);
          localStorage.setItem(ROLE_KEY, loggedInRole);
          if (authErrorEl) authErrorEl.textContent = "";
          updateAuthUI();
        } catch {
          if (authErrorEl) authErrorEl.textContent = "تعذر الاتصال بالسيرفر أثناء دخول جوجل.";
        }
      },
    });
    googleInitialized = true;
  }

  container.innerHTML = "";
  window.google.accounts.id.renderButton(container, {
    theme: "outline",
    size: "large",
    text: "signin_with",
    width: 320,
  });
}

syncRoleInputs();
updateAuthUI();
window.addEventListener("load", () => initGoogleSignIn(0));