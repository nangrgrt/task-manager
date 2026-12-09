# Менеджер задач

Веб-приложение для создания, редактирования, фильтрации, поиска и отслеживания личных задач с сохранением данных в SQLite.

## Технологический стек
- **Фронтенд:** HTML5, CSS3, JavaScript (Fetch API)
- **Бэкенд:** Python, FastAPI, Uvicorn
- **База данных:** SQLite

## Структура проекта
- `app/main.py` — REST API и валидация данных на сервере
- `static/index.html`, `static/styles.css`, `static/app.js` — пользовательский интерфейс и клиентская валидация
- `schema.sql` — скрипт создания структуры таблицы `tasks`
- `requirements.txt` — зависимости Python

## Установка и запуск
1. Откройте терминал в папке `task-manager`.
2. Создайте и активируйте виртуальное окружение:
   - Windows:
     ```bash
     python -m venv .venv
     .venv\Scripts\activate
     ```
3. Установите зависимости:
   ```bash
   pip install -r requirements.txt