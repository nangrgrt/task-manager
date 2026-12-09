CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL,
    priority TEXT NOT NULL CHECK (priority IN ('Низкий', 'Средний', 'Высокий')),
    status TEXT NOT NULL DEFAULT 'Новая' CHECK (status IN ('Новая', 'В работе', 'Выполнена')),
    created_at TEXT NOT NULL
);