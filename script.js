/* =====================================================================
   SCRIPT.JS — the "brain" of the app.
   HTML = structure (the nouns), CSS = appearance, JS = behavior (the verbs).

   ---------------------------------------------------------------------
   DATA MODEL
   In Java you might model a task as a class:
       class Task { int id; String text; boolean completed; }
   JavaScript doesn't require a class — a plain object works the same way:
       { id: 1, text: "Buy milk", completed: false }
   Our full list of tasks is just an ARRAY of these objects, similar to
   an ArrayList<Task> in Java or a dynamically-grown array in C.
===================================================================== */

const STORAGE_KEY = "todo.tasks.v1";

// tasks: our in-memory array (like a global ArrayList<Task> in Java).
// We load it from localStorage on startup so tasks survive a refresh.
let tasks = loadTasks();

// currentFilter: "all" | "active" | "completed" — like an enum in Java.
let currentFilter = "all";

// currentSearch: the lowercase text currently typed in the search box.
let currentSearch = "";

// editingId: which task (if any) is currently being edited inline.
// null means "nothing is being edited" — similar to using a null
// pointer/reference in C/Java to mean "no selection".
let editingId = null;

/* ---------------------------------------------------------------------
   DOM REFERENCES
   document.getElementById is like looking up a widget by name.
   We grab all the elements we'll need once, up front, instead of
   re-searching the page every time (that would be slow, similar to
   re-scanning an array instead of caching a reference to it).
------------------------------------------------------------------- */
const taskForm      = document.getElementById("taskForm");
const taskInput      = document.getElementById("taskInput");
const taskList       = document.getElementById("taskList");
const emptyState     = document.getElementById("emptyState");
const searchInput    = document.getElementById("searchInput");
const filterButtons  = document.querySelectorAll(".filter-btn");
const clearBtn       = document.getElementById("clearCompleted");
const totalCountEl   = document.getElementById("totalCount");
const completedCountEl = document.getElementById("completedCount");
const progressBar    = document.getElementById("progressBar");
const themeToggle    = document.getElementById("themeToggle");

/* =====================================================================
   LOCAL STORAGE HELPERS
   localStorage only stores STRINGS (like writing text to a file in C).
   So we convert our array of objects to a JSON string to save it
   (JSON.stringify — similar to serializing an object), and parse it
   back into real objects when we load it (JSON.parse — deserializing).
===================================================================== */
function loadTasks() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return []; // first time visiting — no saved data yet
  try {
    return JSON.parse(raw);
  } catch (e) {
    // If the saved data is ever corrupted, fail safely with an empty list
    // instead of crashing the whole page.
    console.error("Could not parse saved tasks:", e);
    return [];
  }
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

/* =====================================================================
   RENDER
   This is the most important function. It reads the current state
   (tasks + filter + search) and rebuilds the visible list to match.
   This "state -> re-render" pattern is the core idea behind most
   modern UI frameworks (React, etc.) — you don't manually patch the
   screen, you just describe what it SHOULD look like given the data,
   and call render() again whenever the data changes.
===================================================================== */
function render() {
  // 1) Work out which tasks should be visible right now.
  const visibleTasks = tasks.filter((task) => {
    const matchesFilter =
      currentFilter === "all" ? true :
      currentFilter === "active" ? !task.completed :
      task.completed; // currentFilter === "completed"

    const matchesSearch = task.text.toLowerCase().includes(currentSearch);

    return matchesFilter && matchesSearch;
  });

  // 2) Clear the <ul> and rebuild it from scratch.
  // (innerHTML = "" is like freeing/clearing a list before refilling it.)
  taskList.innerHTML = "";

  visibleTasks.forEach((task) => {
    taskList.appendChild(buildTaskElement(task));
  });

  // 3) Show/hide the "no tasks" message.
  emptyState.style.display = visibleTasks.length === 0 ? "block" : "none";

  // 4) Update the counts and progress bar.
  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed).length;
  totalCountEl.textContent = `${total} total`;
  completedCountEl.textContent = `${completed} completed`;
  progressBar.style.width = total === 0 ? "0%" : `${(completed / total) * 100}%`;
}

/* Builds one <li> element for a single task object.
   Returning a DOM element from a function is similar to a Java method
   returning a JPanel/Component you then add to a container. */
function buildTaskElement(task) {
  const li = document.createElement("li");
  li.className = "task-item" + (task.completed ? " completed" : "");
  li.dataset.id = task.id; // store the id on the element itself

  // --- checkbox circle ---
  const checkBtn = document.createElement("button");
  checkBtn.className = "task-check";
  checkBtn.setAttribute("aria-label", "Toggle complete");
  checkBtn.textContent = task.completed ? "✓" : "";
  checkBtn.addEventListener("click", () => toggleComplete(task.id));

  li.appendChild(checkBtn);

  // --- text OR edit input, depending on editingId ---
  if (editingId === task.id) {
    const editInput = document.createElement("input");
    editInput.type = "text";
    editInput.className = "task-edit-input";
    editInput.value = task.text;
    editInput.maxLength = 120;

    // Save when the user presses Enter or clicks away (blur)
    editInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") editInput.blur();
      if (e.key === "Escape") { editingId = null; render(); }
    });
    editInput.addEventListener("blur", () => saveEdit(task.id, editInput.value));

    li.appendChild(editInput);
    // Auto-focus so the user can start typing immediately.
    // setTimeout with 0 delay lets the browser finish inserting the
    // element into the page first, then focus it right after.
    setTimeout(() => editInput.focus(), 0);
  } else {
    const span = document.createElement("span");
    span.className = "task-text";
    span.textContent = task.text;
    // Double-click text as a shortcut to start editing
    span.addEventListener("dblclick", () => { editingId = task.id; render(); });
    li.appendChild(span);
  }

  // --- action buttons (edit / delete) ---
  const actions = document.createElement("div");
  actions.className = "task-actions";

  const editBtn = document.createElement("button");
  editBtn.className = "icon-btn edit";
  editBtn.textContent = "✏️";
  editBtn.setAttribute("aria-label", "Edit task");
  editBtn.addEventListener("click", () => { editingId = task.id; render(); });

  const deleteBtn = document.createElement("button");
  deleteBtn.className = "icon-btn delete";
  deleteBtn.textContent = "🗑️";
  deleteBtn.setAttribute("aria-label", "Delete task");
  deleteBtn.addEventListener("click", () => deleteTask(task.id));

  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  li.appendChild(actions);

  return li;
}

/* =====================================================================
   TASK ACTIONS
   Each function does ONE job: mutate the `tasks` array, save it,
   then re-render. This "change data -> save -> render" sequence
   repeats everywhere, which keeps the logic predictable.
===================================================================== */
function addTask(text) {
  const trimmed = text.trim();
  if (trimmed === "") return; // ignore empty/whitespace-only input

  tasks.push({
    id: Date.now(),       // Date.now() gives a unique-enough number, like an auto-increment ID
    text: trimmed,
    completed: false,
  });

  saveTasks();
  render();
}

function toggleComplete(id) {
  const task = tasks.find((t) => t.id === id);
  if (task) task.completed = !task.completed;
  saveTasks();
  render();
}

function deleteTask(id) {
  tasks = tasks.filter((t) => t.id !== id); // keep everything EXCEPT this id
  saveTasks();
  render();
}

function saveEdit(id, newText) {
  const trimmed = newText.trim();
  const task = tasks.find((t) => t.id === id);

  if (task) {
    // If the user cleared the text entirely, delete the task instead
    // of leaving a blank item behind.
    if (trimmed === "") {
      tasks = tasks.filter((t) => t.id !== id);
    } else {
      task.text = trimmed;
    }
  }

  editingId = null;
  saveTasks();
  render();
}

function clearCompleted() {
  tasks = tasks.filter((t) => !t.completed);
  saveTasks();
  render();
}

/* =====================================================================
   EVENT WIRING
   This section connects user actions (typing, clicking) to the
   functions above. addEventListener is the JS equivalent of
   registering a callback / ActionListener in Java.
===================================================================== */

// Adding a task: submitting the form (Enter key or clicking "Add")
taskForm.addEventListener("submit", (e) => {
  e.preventDefault(); // stop the page from reloading (default form behavior)
  addTask(taskInput.value);
  taskInput.value = "";
  taskInput.focus();
});

// Live search as you type
searchInput.addEventListener("input", (e) => {
  currentSearch = e.target.value.toLowerCase();
  render();
});

// Filter buttons (All / Active / Completed)
filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    currentFilter = btn.dataset.filter;

    // Update which button looks "active"
    filterButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    render();
  });
});

// Clear completed tasks
clearBtn.addEventListener("click", clearCompleted);

/* =====================================================================
   LIGHT / DARK MODE
   We store the preference in localStorage too, under its own key,
   so it persists independently of the task list.
===================================================================== */
const THEME_KEY = "todo.theme.v1";

function applyTheme(theme) {
  document.body.classList.toggle("dark", theme === "dark");
  themeToggle.textContent = theme === "dark" ? "☀️" : "🌙";
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  // If the user has never chosen, respect their OS-level preference.
  const systemPrefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved || (systemPrefersDark ? "dark" : "light"));
}

themeToggle.addEventListener("click", () => {
  const isDark = document.body.classList.contains("dark");
  const next = isDark ? "light" : "dark";
  applyTheme(next);
  localStorage.setItem(THEME_KEY, next);
});

/* =====================================================================
   STARTUP
   Everything above just DEFINES functions and variables — nothing
   actually happens until we call them here at the bottom, similar
   to how a C/Java program only runs starting from main().
===================================================================== */
initTheme();
render();
