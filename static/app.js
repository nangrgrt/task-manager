const form = document.getElementById("task-form");
const taskIdInput = document.getElementById("task-id");
const titleInput = document.getElementById("title");
const dueDateInput = document.getElementById("due-date");
const priorityInput = document.getElementById("priority");
const statusInput = document.getElementById("status");
const descriptionInput = document.getElementById("description");

const formTitle = document.getElementById("form-title");
const submitBtn = document.getElementById("submit-btn");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const globalErrorEl = document.getElementById("form-global-error");

const errTitle = document.getElementById("err-title");
const errDueDate = document.getElementById("err-due-date");
const errDescription = document.getElementById("err-description");

const searchInput = document.getElementById("search-input");
const filterStatus = document.getElementById("filter-status");
const filterPriority = document.getElementById("filter-priority");

const viewKanbanBtn = document.getElementById("view-kanban-btn");
const viewListBtn = document.getElementById("view-list-btn");
const kanbanBoardEl = document.getElementById("kanban-board");
const tasksListEl = document.getElementById("tasks-list");
const dragHintEl = document.getElementById("drag-hint");

const STATUSES = ["Новая", "В работе", "Выполнена"];
let currentTasks = [];
let draggedTaskId = null;

function clearErrors() {
  errTitle.textContent = "";
  errDueDate.textContent = "";
  errDescription.textContent = "";
  globalErrorEl.textContent = "";
  globalErrorEl.classList.add("hidden");
}

function showGlobalError(message) {
  globalErrorEl.textContent = message;
  globalErrorEl.classList.remove("hidden");
}

function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  if (y < 1900 || y > 2100) {
    return false;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function validateClientForm() {
  clearErrors();
  let ok = true;

  const title = titleInput.value.trim();
  const dueDate = dueDateInput.value.trim();
  const description = descriptionInput.value.trim();

  if (!title) {
    errTitle.textContent = "Введите название задачи.";
    ok = false;
  } else if (title.length > 120) {
    errTitle.textContent = "Название не длиннее 120 символов.";
    ok = false;
  }

  if (!dueDate) {
    errDueDate.textContent = "Выберите срок выполнения.";
    ok = false;
  } else if (!isValidDateString(dueDate)) {
    errDueDate.textContent = "Введите корректную дату.";
    ok = false;
  }

  if (description.length > 1000) {
    errDescription.textContent = "Описание не длиннее 1000 символов.";
    ok = false;
  }

  return ok;
}

function resetForm() {
  taskIdInput.value = "";
  form.reset();
  priorityInput.value = "Средний";
  statusInput.value = "Новая";
  formTitle.textContent = "Новая задача";
  submitBtn.textContent = "Сохранить задачу";
  cancelEditBtn.classList.add("hidden");
  clearErrors();
}

function startEdit(task) {
  taskIdInput.value = String(task.id);
  titleInput.value = task.title;
  dueDateInput.value = task.due_date;
  priorityInput.value = task.priority;
  statusInput.value = task.status;
  descriptionInput.value = task.description || "";

  formTitle.textContent = `Редактирование задачи #${task.id}`;
  submitBtn.textContent = "Обновить задачу";
  cancelEditBtn.classList.remove("hidden");
  clearErrors();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function buildTaskCardHtml(task, draggable = false) {
  return `
    <div class="task-item" ${draggable ? `draggable="true" data-task-id="${task.id}"` : ""}>
      <div class="task-top">
        <h3 class="task-title">${escapeHtml(task.title)}</h3>
        ${draggable ? "" : `<span class="badge">${escapeHtml(task.status)}</span>`}
      </div>
      ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ""}
      <div class="task-meta">
        <span><strong>Срок:</strong> ${escapeHtml(task.due_date)}</span>
        <span><strong>Приоритет:</strong> ${escapeHtml(task.priority)}</span>
      </div>
      <div class="task-actions">
        <button type="button" class="btn btn-edit" data-action="edit" data-id="${task.id}">Редактировать</button>
        <button type="button" class="btn btn-delete" data-action="delete" data-id="${task.id}">Удалить</button>
      </div>
    </div>
  `;
}

function attachCardActions(container) {
  container.querySelectorAll("button[data-action='edit']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.id);
      const found = currentTasks.find((t) => t.id === id);
      if (found) startEdit(found);
    });
  });

  container.querySelectorAll("button[data-action='delete']").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const found = currentTasks.find((t) => t.id === id);
      const label = found ? `«${found.title}»` : `#${id}`;
      const confirmed = window.confirm(`Вы уверены, что хотите удалить задачу ${label}?`);
      if (!confirmed) return;

      const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
      if (res.ok) {
        if (Number(taskIdInput.value) === id) {
          resetForm();
        }
        await fetchTasks();
      } else {
        showGlobalError("Не удалось удалить задачу.");
      }
    });
  });
}

function renderKanban(tasks) {
  STATUSES.forEach((statusName) => {
    const colEl = document.getElementById(`col-${statusName}`);
    const countEl = document.getElementById(`count-${statusName}`);
    const colTasks = tasks.filter((t) => t.status === statusName);

    countEl.textContent = String(colTasks.length);

    if (!colTasks.length) {
      colEl.innerHTML = `<p class="empty-state">Нет задач</p>`;
    } else {
      colEl.innerHTML = colTasks.map((t) => buildTaskCardHtml(t, true)).join("");
      attachCardActions(colEl);

      colEl.querySelectorAll(".task-item[draggable='true']").forEach((card) => {
        card.addEventListener("dragstart", (e) => {
          draggedTaskId = Number(card.dataset.taskId);
          card.classList.add("dragging");
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(draggedTaskId));
        });

        card.addEventListener("dragend", () => {
          card.classList.remove("dragging");
          draggedTaskId = null;
          document.querySelectorAll(".kanban-column").forEach((c) => c.classList.remove("drag-over"));
        });
      });
    }
  });
}

function renderList(tasks) {
  if (!tasks.length) {
    tasksListEl.innerHTML = `<p class="empty-state">Задач пока нет или ничего не найдено по фильтрам.</p>`;
    return;
  }

  tasksListEl.innerHTML = tasks.map((t) => buildTaskCardHtml(t, false)).join("");
  attachCardActions(tasksListEl);
}

async function moveTaskToStatus(taskId, newStatus) {
  const task = currentTasks.find((t) => t.id === taskId);
  if (!task || task.status === newStatus) {
    return;
  }

  const response = await fetch(`/api/tasks/${taskId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: task.title,
      description: task.description || "",
      due_date: task.due_date,
      priority: task.priority,
      status: newStatus,
    }),
  });

  if (!response.ok) {
    showGlobalError("Не удалось обновить статус задачи.");
    return;
  }

  if (Number(taskIdInput.value) === taskId) {
    statusInput.value = newStatus;
  }

  await fetchTasks();
}

function setupKanbanDropZones() {
  document.querySelectorAll(".kanban-column").forEach((column) => {
    column.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      column.classList.add("drag-over");
    });

    column.addEventListener("dragleave", (e) => {
      if (!column.contains(e.relatedTarget)) {
        column.classList.remove("drag-over");
      }
    });

    column.addEventListener("drop", async (e) => {
      e.preventDefault();
      column.classList.remove("drag-over");
      const rawId = e.dataTransfer.getData("text/plain");
      const taskId = draggedTaskId ?? Number(rawId);
      const targetStatus = column.dataset.status;

      if (taskId && targetStatus) {
        await moveTaskToStatus(taskId, targetStatus);
      }
    });
  });
}

async function fetchTasks() {
  const params = new URLSearchParams();
  if (filterStatus.value !== "Все") {
    params.set("status", filterStatus.value);
  }
  if (filterPriority.value !== "Все") {
    params.set("priority", filterPriority.value);
  }
  if (searchInput.value.trim()) {
    params.set("q", searchInput.value.trim());
  }

  const queryStr = params.toString();
  const url = queryStr ? `/api/tasks?${queryStr}` : "/api/tasks";

  const response = await fetch(url);
  if (!response.ok) {
    tasksListEl.innerHTML = `<p class="empty-state">Ошибка загрузки задач.</p>`;
    return;
  }

  currentTasks = await response.json();
  renderKanban(currentTasks);
  renderList(currentTasks);
}

async function askPasswordUntilValid() {
  while (true) {
    const entered = window.prompt("Введите пароль для входа в менеджер задач:");
    if (entered === null) {
      window.alert("Для работы с приложением необходимо ввести пароль.");
      continue;
    }

    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: entered }),
    });

    if (res.ok) {
      return;
    }

    window.alert("Неверный пароль, попробуйте ещё раз.");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!validateClientForm()) {
    return;
  }

  const payload = {
    title: titleInput.value.trim(),
    description: descriptionInput.value.trim(),
    due_date: dueDateInput.value.trim(),
    priority: priorityInput.value,
    status: statusInput.value,
  };

  const editingId = taskIdInput.value;
  const url = editingId ? `/api/tasks/${editingId}` : "/api/tasks";
  const method = editingId ? "PUT" : "POST";

  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    if (Array.isArray(errData.detail) && errData.detail.length > 0) {
      const firstMsg = errData.detail[0].msg || "Ошибка проверки данных на сервере";
      showGlobalError(firstMsg.replace(/^Value error,\s*/i, ""));
    } else if (typeof errData.detail === "string") {
      showGlobalError(errData.detail);
    } else {
      showGlobalError("Ошибка сохранения задачи.");
    }
    return;
  }

  resetForm();
  await fetchTasks();
});

viewKanbanBtn.addEventListener("click", () => {
  viewKanbanBtn.classList.add("active");
  viewListBtn.classList.remove("active");
  kanbanBoardEl.classList.remove("hidden");
  dragHintEl.classList.remove("hidden");
  tasksListEl.classList.add("hidden");
});

viewListBtn.addEventListener("click", () => {
  viewListBtn.classList.add("active");
  viewKanbanBtn.classList.remove("active");
  tasksListEl.classList.remove("hidden");
  kanbanBoardEl.classList.add("hidden");
  dragHintEl.classList.add("hidden");
});

cancelEditBtn.addEventListener("click", resetForm);
searchInput.addEventListener("input", fetchTasks);
filterStatus.addEventListener("change", fetchTasks);
filterPriority.addEventListener("change", fetchTasks);

setupKanbanDropZones();
askPasswordUntilValid().then(fetchTasks);