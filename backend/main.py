import hashlib
import hmac
import os
from pathlib import Path
import sqlite3
from typing import Optional
import uuid

from fastapi import FastAPI, File, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from pydantic import BaseModel

app = FastAPI(title="Zeta Platform API")

ALLOWED_ORIGINS = [
    "https://zeta-platform.alimigdady238.workers.dev",
    "https://zeta-platform.pages.dev",
    "http://127.0.0.1:5500",
    "http://localhost:5500",
    "http://127.0.0.1:8000",
    "http://localhost:8000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"^https://([a-z0-9-]+\.)?zeta-platform\.pages\.dev$\vert{}^https://([a-z0-9-]+\.)?alimigdady238\.workers\.dev$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "platform.db"
VIDEOS_DIR = BASE_DIR / "videos"
VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
IMAGES_DIR = BASE_DIR / "images"
IMAGES_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/videos", StaticFiles(directory=str(VIDEOS_DIR)), name="videos")
app.mount("/images", StaticFiles(directory=str(IMAGES_DIR)), name="images")

ALLOWED_VIDEO_EXT = {".mp4", ".webm", ".mov"}
ALLOWED_IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}

INSTRUCTOR_CODE = os.getenv("ZETA_INSTRUCTOR_CODE", "ZETA-PROF-2026")

GOOGLE_CLIENT_ID = os.getenv(
    "GOOGLE_CLIENT_ID",
    "144916429331-0k59shvingb3fbjanm31ielha80g5dpq.apps.googleusercontent.com",
)


def get_db_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str, salt_hex: Optional[str] = None) -> str:
    salt_bytes = bytes.fromhex(salt_hex) if salt_hex else os.urandom(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt_bytes,
        100_000,
    ).hex()
    return f"{salt_bytes.hex()}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt_hex, expected_digest = stored_hash.split("$", 1)
        computed = hash_password(password, salt_hex).split("$", 1)[1]
    except ValueError:
        return False
    return hmac.compare_digest(computed, expected_digest)


def save_upload_file(file: UploadFile, target_dir: Path, allowed_ext: set[str]) -> str:
    ext = Path(file.filename or "").suffix.lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail="صيغة الملف غير مدعومة.")
    filename = f"{uuid.uuid4().hex}{ext}"
    dest = target_dir / filename
    with dest.open("wb") as buffer:
        buffer.write(file.file.read())
    return filename


def init_db() -> None:
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_name TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'student'
        )
        """
    )
    student_cols = [
        row["name"] for row in cur.execute("PRAGMA table_info(students)").fetchall()
    ]
    if "role" not in student_cols:
        cur.execute("ALTER TABLE students ADD COLUMN role TEXT NOT NULL DEFAULT 'student'")

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS progress (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_name TEXT NOT NULL,
            course_id TEXT NOT NULL,
            lesson_id TEXT,
            score INTEGER NOT NULL,
            total INTEGER NOT NULL
        )
        """
    )
    progress_cols = [
        row["name"] for row in cur.execute("PRAGMA table_info(progress)").fetchall()
    ]
    if "lesson_id" not in progress_cols:
        cur.execute("ALTER TABLE progress ADD COLUMN lesson_id TEXT")

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS instructors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            title TEXT NOT NULL,
            bio TEXT DEFAULT '',
            avatar_url TEXT DEFAULT '',
            courses_json TEXT DEFAULT ''
        )
        """
    )
    conn.commit()
    conn.close()


init_db()

courses = [
    {
        "id": "calc-1",
        "title": "تفاضل وتكامل 1",
        "description": "فيديوهات مرتبة حسب الوحدات + ملخصات PDF + كويزات قصيرة.",
        "units": [
            {
                "title": "الوحدة 1: النهايات والاتصال",
                "lessons": [
                    {
                        "id": "c1-u1-l1",
                        "title": "1.1 مفهوم النهاية",
                        "videoUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ",
                        "quiz": {
                            "question": r"ما قيمة $\lim_{x \to 2} (2x + 1)$؟",
                            "options": ["3", "5", "7"],
                            "answer": "5",
                        },
                    },
                    {
                        "id": "c1-u1-l2",
                        "title": "1.2 قوانين النهايات وحسابها",
                        "videoUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ",
                        "quiz": {
                            "question": r"إذا كان $\lim_{x \to 3} f(x) = 4$، فما قيمة $\lim_{x \to 3} [2f(x)]$؟",
                            "options": ["6", "8", "12"],
                            "answer": "8",
                        },
                    },
                ],
            },
            {
                "title": "الوحدة 2: المشتقات",
                "lessons": [
                    {
                        "id": "c1-u2-l1",
                        "title": "2.1 تعريف المشتقة",
                        "videoUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ",
                        "quiz": {
                            "question": r"ما مشتقة $x^2$ بالنسبة إلى $x$؟",
                            "options": [r"$x$", r"$2x$", r"$2$"],
                            "answer": r"$2x$",
                        },
                    },
                    {
                        "id": "c1-u2-l2",
                        "title": "2.2 قواعد الاشتقاق الأساسية",
                        "videoUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ",
                        "quiz": {
                            "question": r"ما مشتقة الثابت $c$ بالنسبة إلى $x$؟",
                            "options": [r"$c$", r"$1$", r"$0$"],
                            "answer": r"$0$",
                        },
                    },
                ],
            },
        ],
    },
    {
        "id": "linear-algebra",
        "title": "الجبر الخطي",
        "description": "شرح المصفوفات والفضاءات المتجهة مع أمثلة محلولة.",
        "units": [
            {
                "title": "الوحدة 1: المصفوفات والأنظمة الخطية",
                "lessons": [
                    {
                        "id": "la-u1-l1",
                        "title": "1.1 مقدمة في المصفوفات",
                        "videoUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ",
                        "quiz": {
                            "question": "ما رتبة مصفوفة فيها صفّان و3 أعمدة؟",
                            "options": [r"$3 \times 2$", r"$2 \times 3$", r"$6$"],
                            "answer": r"$2 \times 3$",
                        },
                    },
                    {
                        "id": "la-u1-l2",
                        "title": "1.2 طريقة جاوس للحذف",
                        "videoUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ",
                        "quiz": {
                            "question": "ما الهدف الأساسي من تحويل المصفوفة إلى الصيغة الدرجية؟",
                            "options": [
                                "حل النظام الخطي بسهولة",
                                "حساب المحدد فقط",
                                "تغيير عدد المتغيرات",
                            ],
                            "answer": "حل النظام الخطي بسهولة",
                        },
                    },
                ],
            }
        ],
    },
    {
        "id": "real-analysis",
        "title": "Real Analysis",
        "description": "محاضرات التحليل الحقيقي: المتتاليات، معيار كوشي، والكويزات.",
        "units": [
            {
                "title": "الوحدة 1: المتتاليات والكمال",
                "lessons": [
                    {
                        "id": "ra-u1-l1",
                        "title": "1.1 تقارب المتتاليات الحقيقية",
                        "videoUrl": "/videos/ra-u1-l1.mp4",
                        "quiz": {
                            "question": r"إذا كانت $(x_n)$ متتالية متقاربة في $\mathbb{R}$، فهل هي بالضرورة محدودة؟",
                            "options": ["نعم دائماً", "لا دائماً", "فقط إذا كانت رتيبة"],
                            "answer": "نعم دائماً",
                        },
                    },
                    {
                        "id": "ra-u1-l2",
                        "title": "1.2 معيار كوشي والاكتمال",
                        "videoUrl": "/videos/ra-u1-l2.mp4",
                        "quiz": {
                            "question": r"في $\mathbb{R}$، كل متتالية كوشي هي:",
                            "options": ["متقاربة", "متباعدة", "متناوبة"],
                            "answer": "متقاربة",
                        },
                    },
                ],
            }
        ],
    },
]


class AuthIn(BaseModel):
    student_name: str
    password: str
    role: str = "student"
    instructor_code: Optional[str] = None


class GoogleAuthIn(BaseModel):
    credential: str


class CourseCreateIn(BaseModel):
    id: str
    title: str
    description: str


class LessonCreateIn(BaseModel):
    course_id: str
    unit_title: str
    lesson_id: str
    title: str
    video_url: str
    question: str
    options: list[str]
    answer: str


class InstructorCreateIn(BaseModel):
    name: str
    title: str
    bio: str = ""
    avatar_url: str = ""
    course_ids: list[str] = []


class ProgressIn(BaseModel):
    student_name: str
    course_id: str
    lesson_id: Optional[str] = None
    score: int
    total: int


def require_instructor(actor_name: Optional[str]) -> None:
    name = (actor_name or "").strip()
    if not name:
        raise HTTPException(status_code=401, detail="يرجى تسجيل الدخول أولاً.")

    conn = get_db_connection()
    cur = conn.cursor()
    row = cur.execute(
        "SELECT role FROM students WHERE LOWER(TRIM(student_name)) = LOWER(TRIM(?))",
        (name,),
    ).fetchone()
    conn.close()

    if not row or row["role"] != "instructor":
        raise HTTPException(status_code=403, detail="هذه الصلاحية مخصصة للمدرسين فقط.")


@app.get("/")
def home():
    return {"message": "سيرفر Zeta Platform شغال بنجاح!"}


@app.get("/api/health")
def health():
    conn = get_db_connection()
    cur = conn.cursor()
    students_count = cur.execute("SELECT COUNT(*) AS c FROM students").fetchone()["c"]
    conn.close()
    return {
        "status": "ok",
        "students_count": students_count,
        "google_client_configured": bool(GOOGLE_CLIENT_ID),
    }


@app.post("/api/auth/register")
def register_student(data: AuthIn):
    name = data.student_name.strip()
    password = data.password.strip()
    requested_role = (data.role or "student").strip().lower()

    if len(name) < 2:
        raise HTTPException(status_code=400, detail="اسم المستخدم قصير جداً.")
    if len(password) < 4:
        raise HTTPException(status_code=400, detail="كلمة المرور يجب أن تكون 4 أحرف على الأقل.")

    role = "student"
    if requested_role == "instructor":
        if (data.instructor_code or "").strip() != INSTRUCTOR_CODE:
            raise HTTPException(status_code=403, detail="رمز المدرس غير صحيح.")
        role = "instructor"

    conn = get_db_connection()
    cur = conn.cursor()
    existing = cur.execute(
        "SELECT id FROM students WHERE LOWER(TRIM(student_name)) = LOWER(TRIM(?))",
        (name,),
    ).fetchone()
    if existing:
        conn.close()
        raise HTTPException(status_code=409, detail="هذا الاسم مسجل مسبقاً، استخدم تسجيل الدخول.")

    pw_hash = hash_password(password)
    cur.execute(
        "INSERT INTO students (student_name, password_hash, role) VALUES (?, ?, ?)",
        (name, pw_hash, role),
    )
    conn.commit()
    conn.close()
    return {"status": "registered", "student_name": name, "role": role}


@app.post("/api/auth/login")
def login_student(data: AuthIn):
    name = data.student_name.strip()
    password = data.password.strip()
    if not name or not password:
        raise HTTPException(status_code=400, detail="أدخل الاسم وكلمة المرور.")

    conn = get_db_connection()
    cur = conn.cursor()
    row = cur.execute(
        "SELECT student_name, password_hash, role FROM students WHERE LOWER(TRIM(student_name)) = LOWER(TRIM(?))",
        (name,),
    ).fetchone()
    conn.close()

    if not row or not verify_password(password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="الاسم أو كلمة المرور غير صحيحة.")

    role = row["role"] or "student"
    return {"status": "authenticated", "student_name": row["student_name"], "role": role}


@app.post("/api/auth/google")
def auth_google(data: GoogleAuthIn):
    token = (data.credential or "").strip()
    if not token:
        raise HTTPException(status_code=400, detail="رمز جوجل مفقود.")
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=500, detail="لم يتم ضبط GOOGLE_CLIENT_ID على السيرفر.")

    try:
        request = google_requests.Request()
        info = id_token.verify_oauth2_token(token, request, GOOGLE_CLIENT_ID)
    except Exception as exc:
        raise HTTPException(status_code=401, detail=f"فشل التحقق من رمز جوجل: {exc}")

    email = (info.get("email") or "").strip().lower()
    if not email or not info.get("email_verified"):
        raise HTTPException(status_code=400, detail="البريد الإلكتروني غير موثق.")

    conn = get_db_connection()
    cur = conn.cursor()
    row = cur.execute(
        "SELECT student_name, role FROM students WHERE LOWER(TRIM(student_name)) = ?",
        (email,),
    ).fetchone()
    if not row:
        cur.execute(
            "INSERT INTO students (student_name, password_hash, role) VALUES (?, ?, 'student')",
            (email, f"google_oauth${info.get('sub', '')}"),
        )
        conn.commit()
        role = "student"
    else:
        role = row["role"] or "student"
    conn.close()

    return {"status": "authenticated", "student_name": email, "role": role}


@app.post("/api/upload-video")
def upload_video(
    file: UploadFile = File(...),
    x_actor_name: Optional[str] = Header(default=None),
):
    require_instructor(x_actor_name)
    filename = save_upload_file(file, VIDEOS_DIR, ALLOWED_VIDEO_EXT)
    return {"url": f"/videos/{filename}"}


@app.post("/api/upload-avatar")
def upload_avatar(
    file: UploadFile = File(...),
    x_actor_name: Optional[str] = Header(default=None),
):
    require_instructor(x_actor_name)
    filename = save_upload_file(file, IMAGES_DIR, ALLOWED_IMAGE_EXT)
    return {"url": f"/images/{filename}"}


@app.get("/api/instructors")
def list_instructors():
    conn = get_db_connection()
    rows = conn.execute(
        "SELECT id, name, title, bio, avatar_url, courses_json FROM instructors ORDER BY id DESC"
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/instructors")
def create_instructor(
    data: InstructorCreateIn,
    x_actor_name: Optional[str] = Header(default=None),
):
    require_instructor(x_actor_name)
    if not data.name.strip() or not data.title.strip():
        raise HTTPException(status_code=400, detail="اسم المدرس وصفته مطلوبان.")

    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO instructors (name, title, bio, avatar_url, courses_json)
        VALUES (?, ?, ?, ?, ?)
        """,
        (
            data.name.strip(),
            data.title.strip(),
            data.bio.strip(),
            data.avatar_url.strip(),
            ",".join(data.course_ids),
        ),
    )
    conn.commit()
    new_id = cur.lastrowid
    conn.close()
    return {"status": "created", "id": new_id}


@app.get("/api/courses")
def get_courses():
    return courses


@app.post("/api/courses")
def create_course(data: CourseCreateIn, x_actor_name: Optional[str] = Header(default=None)):
    require_instructor(x_actor_name)
    course_id = data.id.strip()
    if not course_id or not data.title.strip():
        raise HTTPException(status_code=400, detail="معرف المساق وعنوانه مطلوبان.")
    if any(c["id"] == course_id for c in courses):
        raise HTTPException(status_code=409, detail="يوجد مساق بنفس هذا المعرف.")

    new_course = {
        "id": course_id,
        "title": data.title.strip(),
        "description": data.description.strip() or "مساق تعليمي جديد.",
        "units": [],
    }
    courses.append(new_course)
    return {"status": "created", "course": new_course}


@app.post("/api/lessons")
def add_lesson(data: LessonCreateIn, x_actor_name: Optional[str] = Header(default=None)):
    require_instructor(x_actor_name)
    course = next((c for c in courses if c["id"] == data.course_id.strip()), None)
    if not course:
        raise HTTPException(status_code=404, detail="المساق غير موجود.")

    clean_options = [o.strip() for o in data.options if o.strip()]
    if len(clean_options) < 2:
        raise HTTPException(status_code=400, detail="أدخل خيارين على الأقل للكويز.")

    unit_title = data.unit_title.strip() or "الوحدة 1"
    unit = next((u for u in course["units"] if u["title"] == unit_title), None)
    if not unit:
        unit = {"title": unit_title, "lessons": []}
        course["units"].append(unit)

    lesson = {
        "id": data.lesson_id.strip(),
        "title": data.title.strip(),
        "videoUrl": data.video_url.strip(),
        "quiz": {
            "question": data.question.strip(),
            "options": clean_options,
            "answer": data.answer.strip() or clean_options[0],
        },
    }
    unit["lessons"].append(lesson)
    return {"status": "added", "lesson": lesson}


@app.post("/api/progress")
def save_progress(data: ProgressIn):
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO progress (student_name, course_id, lesson_id, score, total) VALUES (?, ?, ?, ?, ?)",
        (data.student_name.strip(), data.course_id, data.lesson_id, data.score, data.total),
    )
    conn.commit()
    count = cur.execute("SELECT COUNT(*) AS c FROM progress").fetchone()["c"]
    conn.close()
    return {
        "status": "saved",
        "records_count": count,
        "latest": data.model_dump(),
    }


@app.get("/api/progress")
def list_progress(student_name: Optional[str] = Query(default=None)):
    conn = get_db_connection()
    cur = conn.cursor()
    if student_name and student_name.strip():
        rows = cur.execute(
            """
            SELECT id, student_name, course_id, lesson_id, score, total
            FROM progress
            WHERE LOWER(TRIM(student_name)) = LOWER(TRIM(?))
            ORDER BY id DESC
            """,
            (student_name.strip(),),
        ).fetchall()
    else:
        rows = cur.execute(
            """
            SELECT id, student_name, course_id, lesson_id, score, total
            FROM progress
            ORDER BY id DESC
            """
        ).fetchall()
    conn.close()
    return [
        {
            "id": r["id"],
            "student_name": r["student_name"],
            "course_id": r["course_id"],
            "lesson_id": r["lesson_id"],
            "score": r["score"],
            "total": r["total"],
        }
        for r in rows
    ] 