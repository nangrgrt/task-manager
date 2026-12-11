from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
import os
from pathlib import Path
import sqlite3
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "tasks.db"
SCHEMA_PATH = BASE_DIR / "schema.sql"
STATIC_DIR = BASE_DIR / "static"
ENV_PATH = BASE_DIR / ".env"

ALLOWED_PRIORITIES = ("Низкий", "Средний", "Высокий")
ALLOWED_STATUSES = ("Новая", "В работе", "Выполнена")


def load_app_password() -> str:
    if ENV_PATH.exists():
        for raw_line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            if key.strip() == "APP_PASSWORD":
                cleaned = val.strip().strip('"').strip("'")
                if cleaned:
                    return cleaned
    env_val = os.environ.get("APP_PASSWORD", "").strip()
    if env_val:
        return env_val
    raise RuntimeError("Не задан APP_PASSWORD в файле .env")


APP_PASSWORD = load_app_password()


class PasswordCheck(BaseModel):
    password: str


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
    with get_connection() as conn:
        conn.executescript(schema_sql)
        conn.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    init_db()
    yield


app = FastAPI(title="Менеджер задач API", lifespan=lifespan)


def validate_due_date(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Укажите срок выполнения задачи")
    try:
        parsed = date.fromisoformat(cleaned)
    except ValueError as exc:
        raise ValueError("Некорректная дата. Используйте формат ГГГГ-ММ-ДД") from exc
    if parsed.year < 1900 or parsed.year > 2100:
        raise ValueError("Год срока выполнения должен быть в диапазоне от 1900 до 2100")
    return parsed.isoformat()


class TaskCreate(BaseModel):
    title: str
    description: str = ""
    due_date: str
    priority: Literal["Низкий", "Средний", "Высокий"] = "Средний"
    status: Literal["Новая", "В работе", "Выполнена"] = "Новая"

    @field_validator("title")
    @classmethod
    def check_title(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Название задачи не может быть пустым")
        if len(cleaned) > 120:
            raise ValueError("Название задачи не должно превышать 120 символов")
        return cleaned

    @field_validator("description")
    @classmethod
    def check_description(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) > 1000:
            raise ValueError("Описание не должно превышать 1000 символов")
        return cleaned

    @field_validator("due_date")
    @classmethod
    def check_due_date(cls, v: str) -> str:
        return validate_due_date(v)


class TaskUpdate(TaskCreate):
    pass


class TaskOut(BaseModel):
    id: int
    title: str
    description: str
    due_date: str
    priority: str
    status: str
    created_at: str


@app.post("/api/auth/verify")
def verify_password(payload: PasswordCheck) -> dict[str, bool]:
    if payload.password != APP_PASSWORD:
        raise HTTPException(status_code=401, detail="Неверный пароль")
    return {"ok": True}


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


def build_tasks_query(
    status: Optional[str],
    priority: Optional[str],
    q: Optional[str],
) -> tuple[str, list[str], Optional[str]]:
    filters_map: dict[str, str] = {}

    if status and status != "Все":
        if status not in ALLOWED_STATUSES:
            raise HTTPException(status_code=400, detail="Недопустимый статус для фильтрации")
        filters_map["status = ?"] = status

    if priority and priority != "Все":
        if priority not in ALLOWED_PRIORITIES:
            raise HTTPException(status_code=400, detail="Недопустимый приоритет для фильтрации")
        filters_map["priority = ?"] = priority

    query_parts = ["SELECT id, title, description, due_date, priority, status, created_at FROM tasks"]
    params: list[str] = []

    if filters_map:
        query_parts.append("WHERE " + " AND ".join(filters_map.keys()))
        params.extend(filters_map.values())

    query_parts.append("ORDER BY due_date ASC, id DESC")
    sql_query = " ".join(query_parts)

    search_term = q.strip().casefold() if q and q.strip() else None
    return sql_query, params, search_term


@app.get("/api/tasks", response_model=list[TaskOut])
def list_tasks(
    status: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
) -> list[TaskOut]:
    sql_query, params, search_term = build_tasks_query(status, priority, q)

    with get_connection() as conn:
        rows = conn.execute(sql_query, params).fetchall()

    result: list[TaskOut] = []
    for row in rows:
        item = TaskOut(**dict(row))
        if search_term and search_term not in item.title.casefold():
            continue
        result.append(item)
    return result


@app.post("/api/tasks", response_model=TaskOut, status_code=201)
def create_task(payload: TaskCreate) -> TaskOut:
    created_at = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO tasks (title, description, due_date, priority, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                payload.title,
                payload.description,
                payload.due_date,
                payload.priority,
                payload.status,
                created_at,
            ),
        )
        conn.commit()
        task_id = cursor.lastrowid
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return TaskOut(**dict(row))


@app.put("/api/tasks/{task_id}", response_model=TaskOut)
def update_task(task_id: int, payload: TaskUpdate) -> TaskOut:
    with get_connection() as conn:
        existing = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Задача не найдена")

        conn.execute(
            """
            UPDATE tasks
            SET title = ?, description = ?, due_date = ?, priority = ?, status = ?
            WHERE id = ?
            """,
            (
                payload.title,
                payload.description,
                payload.due_date,
                payload.priority,
                payload.status,
                task_id,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return TaskOut(**dict(row))


@app.delete("/api/tasks/{task_id}")
def delete_task(task_id: int) -> dict[str, str]:
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
        conn.commit()
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Задача не найдена")
    return {"message": "Задача удалена"}


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")