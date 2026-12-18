const loginScreen = document.querySelector("#loginScreen");
const app = document.querySelector("#app");
const viewContainer = document.querySelector("#viewContainer");
const modal = document.querySelector("#modal");
const modalForm = document.querySelector("#modalForm");
const toast = document.querySelector("#toast");

window.addEventListener("error", (event) => {
  if (event.filename && event.filename.includes("app.js")) {
    const loginError = document.querySelector("#loginError");
    if (loginError) {
      loginError.textContent = `Error de JavaScript: ${event.message}`;
    }
  }
});

const configured = window.SUPABASE_URL &&
  window.SUPABASE_ANON_KEY &&
  !window.SUPABASE_URL.includes("TU-PROYECTO") &&
  !window.SUPABASE_ANON_KEY.includes("TU_CLAVE");

const supabaseClient = configured && window.supabase && typeof window.supabase.createClient === "function"
  ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY)
  : null;

let currentView = "dashboard";
let selectedProjectId = null;
let selectedMachineId = null;
let financeMonths = 3;
let cache = {
  machines: [],
  filterChanges: [],
  repairs: [],
  projects: [],
  projectPayments: [],
  transactions: [],
  inventory: [],
  pending: []
};

const titles = {
  dashboard: ["Panel general", "Resumen"],
  machines: ["Maquinaria", "Máquinas"],
  filters: ["Maquinaria", "Cambio de filtros"],
  repairs: ["Maquinaria", "Reparaciones"],
  projects: ["Operaciones", "Obras"],
  finance: ["Administración", "Finanzas"],
  inventory: ["Almacén", "Inventario"],
  pending: ["Operaciones", "Pendientes"]
};

const money = (value) => new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 2
}).format(Number(value || 0));

const dateFormat = (value) => {
  if (!value) return "Sin fecha";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", year: "numeric" }).format(date);
};

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2800);
}

document.querySelector("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = document.querySelector("#loginError");
  error.textContent = "";

  if (!supabaseClient) {
    error.textContent = "No se pudo cargar el cliente de Supabase. Actualiza la página o verifica tu conexión.";
    return;
  }

  const email = document.querySelector("#loginEmail").value.trim();
  const password = document.querySelector("#loginPassword").value;
  const submit = event.currentTarget.querySelector("button");
  submit.disabled = true;
  submit.textContent = "Verificando...";

  try {
    const signInPromise = supabaseClient.auth.signInWithPassword({ email, password });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("La conexión con Supabase tardó demasiado.")), 15000)
    );
    const result = await Promise.race([signInPromise, timeoutPromise]);
    const authError = result.error;
    submit.disabled = false;
    submit.textContent = "Ingresar";

    if (authError) {
      const message = authError.message || String(authError);
      if (message.includes("Invalid login credentials")) {
        error.textContent = "Correo o contraseña incorrectos.";
      } else if (message.includes("Email not confirmed")) {
        error.textContent = "El correo no está confirmado. Confirma el usuario en Supabase.";
      } else {
        error.textContent = message;
      }
      return;
    }

    if (!result.data?.session) {
      error.textContent = "Supabase no devolvió una sesión activa.";
      return;
    }

    await startSession();
  } catch (loginError) {
    submit.disabled = false;
    submit.textContent = "Ingresar";
    if (loginError.name === "AbortError") {
      document.querySelector("#loginError").textContent =
        "La conexión con Supabase tardó demasiado.";
    } else {
      document.querySelector("#loginError").textContent =
        "No se pudo conectar con Supabase. Revisa la URL y la clave pública.";
    }
  }
});

document.querySelector("#logoutButton").addEventListener("click", async () => {
  if (supabaseClient) await supabaseClient.auth.signOut();
  app.hidden = true;
  loginScreen.hidden = false;
});

if (supabaseClient) {
  supabaseClient.auth.getSession().then(({ data }) => {
    if (data.session) startSession();
  });
  supabaseClient.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
      app.hidden = true;
      loginScreen.hidden = false;
    }
  });
}

async function startSession() {
  loginScreen.hidden = true;
  app.hidden = false;
  navigate(currentView);

  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (user?.email) {
      const parts = user.email.split("@")[0].split(/[._-]/).filter(Boolean);
      document.querySelector("#userInitials").textContent =
        (parts.map((part) => part[0]).join("").slice(0, 2) || "IM").toUpperCase();
    }
  } catch (error) {
    showToast("No se pudo cargar la información del usuario.");
  }

  try {
    await loadAll();
  } catch (error) {
    showToast("No se pudo cargar la información de Supabase.");
  }
}

async function loadAll() {
  if (!supabaseClient) return;

  const requests = [
    ["machines", "machines", "name"],
    ["filterChanges", "filter_changes", "change_date"],
    ["repairs", "repairs", "created_at"],
    ["projects", "projects", "created_at"],
    ["projectPayments", "project_payments", "payment_date"],
    ["transactions", "transactions", "transaction_date"],
    ["inventory", "inventory", "name"],
    ["pending", "pending_tasks", "created_at"]
  ];

  const results = await Promise.all(requests.map(([, table, order]) =>
    supabaseClient.from(table).select("*").order(order, { ascending: false })
  ));

  let firstError = null;
  results.forEach((result, index) => {
    if (result.error) firstError ||= result.error;
    else cache[requests[index][0]] = result.data || [];
  });

  if (firstError) showToast(`Supabase: ${firstError.message}`);
  updatePendingBadge();
}

function updatePendingBadge() {
  const count = cache.pending.filter((item) => item.status !== "completed").length;
  const badge = document.querySelector("#pendingBadge");
  badge.textContent = count;
  badge.hidden = count === 0;
}

document.querySelector("#mainNav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (button) {
    navigate(button.dataset.view);
    closeMobileMenu();
  }
});
document.querySelector(".brand").addEventListener("click", () => {
  navigate("dashboard");
  closeMobileMenu();
});
document.querySelector("#notificationButton").addEventListener("click", () => {
  navigate("pending");
  closeMobileMenu();
});

const mobileMenuButton = document.querySelector("#mobileMenuButton");
const mobileMenuBackdrop = document.querySelector("#mobileMenuBackdrop");
const sidebar = document.querySelector(".sidebar");

function openMobileMenu() {
  sidebar.classList.add("open");
  mobileMenuBackdrop.hidden = false;
  mobileMenuButton.setAttribute("aria-expanded", "true");
  mobileMenuButton.setAttribute("aria-label", "Cerrar menú");
}

function closeMobileMenu() {
  sidebar.classList.remove("open");
  mobileMenuBackdrop.hidden = true;
  mobileMenuButton.setAttribute("aria-expanded", "false");
  mobileMenuButton.setAttribute("aria-label", "Abrir menú");
}

mobileMenuButton.addEventListener("click", () => {
  sidebar.classList.contains("open") ? closeMobileMenu() : openMobileMenu();
});
mobileMenuBackdrop.addEventListener("click", closeMobileMenu);

function navigate(view) {
  currentView = view;
  selectedProjectId = view === "projects" ? selectedProjectId : null;
  if (view !== "machines") selectedMachineId = null;
  document.querySelectorAll(".nav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.view === view);
  });
  document.querySelector("#headerEyebrow").textContent = titles[view][0];
  document.querySelector("#headerTitle").textContent = titles[view][1];

  const renderers = {
    dashboard: renderDashboard,
    machines: renderMachines,
    filters: renderFilters,
    repairs: renderRepairs,
    projects: renderProjects,
    finance: renderFinance,
    inventory: renderInventory,
    pending: renderPending
  };
  renderers[view]();
}

function emptyRow(colspan, text = "No hay registros disponibles.") {
  return `<tr class="empty-row"><td colspan="${colspan}">${text}</td></tr>`;
}

function periodLabel(months) {
  return months === 1 ? "Último mes" : `Últimos ${months} meses`;
}

function getPeriodTransactions(months) {
  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setMonth(cutoff.getMonth() - months);

  return cache.transactions.filter((item) => {
    if (!item.transaction_date) return false;
    const transactionDate = new Date(`${String(item.transaction_date).slice(0, 10)}T12:00:00`);
    return transactionDate >= cutoff;
  });
}

function renderDashboard() {
  const periodTransactions = getPeriodTransactions(financeMonths);
  const income = periodTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
  const expense = periodTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
  const pendingRepairs = cache.repairs.filter((item) => item.status === "pending").length;
  const urgentTasks = cache.pending.filter((item) => item.priority === "urgent" && item.status !== "completed").length;
  const normalTasks = cache.pending.filter((item) => item.priority !== "urgent" && item.status !== "completed").length;
  const latestFilters = [...cache.filterChanges].sort((a, b) => String(b.change_date).localeCompare(String(a.change_date))).slice(0, 5);
  const machineName = (id) => cache.machines.find((machine) => machine.id === id)?.name || "Maquinaria";

  viewContainer.innerHTML = `
    <div class="period-toolbar">
      <span class="period-label">Período financiero</span>
      <select id="dashboardPeriod" class="period-select" aria-label="Seleccionar período financiero">
        <option value="1" ${financeMonths === 1 ? "selected" : ""}>Último mes</option>
        <option value="3" ${financeMonths === 3 ? "selected" : ""}>Últimos 3 meses</option>
        <option value="6" ${financeMonths === 6 ? "selected" : ""}>Últimos 6 meses</option>
      </select>
    </div>
    <div class="stats-grid">
      ${statCard("orange", "↗", `Resultado · ${periodLabel(financeMonths)}`, money(income - expense))}
      ${statCard("blue", "⌁", "Reparaciones pendientes", pendingRepairs)}
      ${statCard("green", "◇", "Obras activas", cache.projects.filter((item) => item.status !== "cerrado").length)}
      ${statCard("red", "!", "Pendientes urgentes", urgentTasks)}
    </div>
    <div class="content-grid">
      <section class="panel">
        <header class="panel-header">
          <h2>Últimos cambios de filtros</h2>
          <button class="secondary-button" type="button" data-action="open-filter">Nuevo cambio</button>
        </header>
        <div class="table-wrap"><table>
          <thead><tr><th>Máquina</th><th>Filtro</th><th>Fecha</th><th>Costo</th></tr></thead>
          <tbody>${latestFilters.length ? latestFilters.map((item) => `
            <tr><td><span class="cell-main">${escapeHtml(machineName(item.machine_id))}</span></td>
            <td>${escapeHtml(item.filter_name)}</td><td>${dateFormat(item.change_date)}</td>
            <td class="money-negative">${money(item.cost)}</td></tr>`).join("") : emptyRow(4)}</tbody>
        </table></div>
      </section>
      <div class="dashboard-pending-column">
        <section class="panel">
          <header class="panel-header"><h2>Pendientes urgentes</h2></header>
          <div class="urgent-list">
            ${cache.pending.filter((item) => item.priority === "urgent" && item.status !== "completed").slice(0, 5).map((item) => `
              <div class="urgent-item"><span class="urgent-dot"></span><div><strong>${escapeHtml(item.title)}</strong><span>${item.due_date ? dateFormat(item.due_date) : "Sin fecha límite"}</span>${item.description ? `<p class="pending-description">${escapeHtml(item.description)}</p>` : ""}</div></div>
            `).join("") || `<div class="urgent-item"><span></span><div><strong>Sin pendientes urgentes</strong><span>Todo está al día</span></div></div>`}
          </div>
        </section>
        <section class="panel">
          <header class="panel-header"><h2>Pendientes normales <span class="normal-count">${normalTasks}</span></h2></header>
          <div class="urgent-list">
            ${cache.pending.filter((item) => item.priority !== "urgent" && item.status !== "completed").slice(0, 5).map((item) => `
              <div class="urgent-item"><span class="normal-dot"></span><div><strong>${escapeHtml(item.title)}</strong><span>${item.due_date ? dateFormat(item.due_date) : "Sin fecha límite"}</span>${item.description ? `<p class="pending-description">${escapeHtml(item.description)}</p>` : ""}</div></div>
            `).join("") || `<div class="urgent-item"><span></span><div><strong>Sin pendientes normales</strong><span>No hay actividades pendientes</span></div></div>`}
          </div>
        </section>
      </div>
    </div>`;

  viewContainer.querySelector("#dashboardPeriod")?.addEventListener("change", (event) => {
    financeMonths = Number(event.target.value);
    renderDashboard();
  });
  viewContainer.querySelector('[data-action="open-filter"]')?.addEventListener("click", () => openFilterModal());
}

function statCard(color, icon, label, value) {
  return `<article class="stat-card ${color}"><div><span class="stat-label">${label}</span><strong class="stat-value">${value}</strong></div><div class="stat-icon">${icon}</div></article>`;
}

function machineStatusLabel(status) {
  if (status === "in_use") return "En uso";
  if (status === "under_repair") return "NO disponible por reparación";
  return "Disponible";
}

function machineStatusClass(status) {
  if (status === "in_use") return "blue";
  if (status === "under_repair") return "red";
  return "green";
}

function renderMachines() {
  if (selectedMachineId) {
    renderMachineDetail(selectedMachineId);
    return;
  }

  viewContainer.innerHTML = `
    <div class="page-toolbar">
      <h2>Máquinas registradas</h2>
      <button class="small-button primary" type="button" data-action="add-machine">Nueva máquina</button>
    </div>
    <div class="machine-grid">${cache.machines.length ? cache.machines.map((machine) => {
      const status = machine.status || "available";
      return `<article class="machine-card">
        <div class="machine-card-top">
          <div class="machine-icon">♟</div>
          <span class="status ${machineStatusClass(status)}">${machineStatusLabel(status)}</span>
        </div>
        <h3>${escapeHtml(machine.name)}</h3>
        <p>Clave: ${escapeHtml(machine.code || "Sin clave")}</p>
        <button class="secondary-button machine-details-button" type="button" data-machine="${machine.id}">Detalles</button>
      </article>`;
    }).join("") : `<article class="machine-card machine-card-empty"><div class="machine-icon">♟</div><h3>No hay máquinas registradas</h3><p>Agrega una máquina para comenzar.</p></article>`}</div>`;

  viewContainer.querySelector('[data-action="add-machine"]').addEventListener("click", openMachineModal);
  viewContainer.querySelectorAll("[data-machine]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedMachineId = button.dataset.machine;
      renderMachineDetail(selectedMachineId);
    });
  });
}

function renderMachineDetail(id) {
  const machine = cache.machines.find((item) => item.id === id);
  if (!machine) return renderMachines();

  const repairRecords = cache.repairs.filter((item) =>
    item.machine_id === id || item.machine === machine.name
  ).sort((a, b) => {
    const aDate = a.repair_date || a.created_at || "";
    const bDate = b.repair_date || b.created_at || "";
    return String(bDate).localeCompare(String(aDate));
  });
  const latestRepair = repairRecords[0];

  const filterRecords = cache.filterChanges
    .filter((item) => item.machine_id === id)
    .sort((a, b) => String(b.change_date).localeCompare(String(a.change_date)));
  const latestFilter = filterRecords[0];
  const status = machine.status || "available";

  viewContainer.innerHTML = `
    <button class="detail-back" type="button" data-back-machines>← Volver a máquinas</button>
    <div class="machine-detail-header">
      <div class="machine-detail-icon">♟</div>
      <div>
        <p class="header-eyebrow">Detalles de máquina</p>
        <h2>${escapeHtml(machine.name)}</h2>
      </div>
    </div>
    <div class="machine-detail-grid">
      <section class="panel detail-info-panel">
        <header class="panel-header"><h2>Información general</h2></header>
        <div class="detail-info-list">
          <div><span>Nombre</span><strong>${escapeHtml(machine.name)}</strong></div>
          <div><span>Clave o número</span><strong>${escapeHtml(machine.code || "Sin clave")}</strong></div>
          <div><span>Estado actual</span><span class="status ${machineStatusClass(status)}">${machineStatusLabel(status)}</span></div>
        </div>
      </section>
      <section class="panel detail-info-panel">
        <header class="panel-header"><h2>Estado de la máquina</h2></header>
        <div class="status-editor">
          <label>
            <span>Cambiar estado</span>
            <select id="machineStatus">
              <option value="available" ${status === "available" ? "selected" : ""}>Disponible</option>
              <option value="under_repair" ${status === "under_repair" ? "selected" : ""}>NO disponible por reparación</option>
              <option value="in_use" ${status === "in_use" ? "selected" : ""}>En uso</option>
            </select>
          </label>
        </div>
      </section>
      <section class="panel detail-info-panel">
        <header class="panel-header"><h2>Reparación más reciente</h2></header>
        <div class="detail-info-list">
          ${latestRepair ? `
            <div><span>Descripción</span><strong>${escapeHtml(latestRepair.description)}</strong></div>
            <div><span>Fecha</span><strong>${dateFormat(latestRepair.repair_date || latestRepair.created_at)}</strong></div>
            <div><span>Estado</span><span class="status ${latestRepair.status === "completed" ? "green" : "orange"}">${latestRepair.status === "completed" ? "Finalizada" : "Pendiente"}</span></div>
          ` : `<div><span>Historial</span><strong>Sin reparaciones registradas</strong></div>`}
        </div>
      </section>
      <section class="panel detail-info-panel">
        <header class="panel-header"><h2>Cambio de filtro más reciente</h2></header>
        <div class="detail-info-list">
          ${latestFilter ? `
            <div><span>Filtro</span><strong>${escapeHtml(latestFilter.filter_name)}</strong></div>
            <div><span>Fecha</span><strong>${dateFormat(latestFilter.change_date)}</strong></div>
            <div><span>Costo</span><strong class="money-negative">${money(latestFilter.cost)}</strong></div>
          ` : `<div><span>Historial</span><strong>Sin cambios de filtro registrados</strong></div>`}
        </div>
      </section>
    </div>`;

  viewContainer.querySelector("[data-back-machines]").addEventListener("click", () => {
    selectedMachineId = null;
    renderMachines();
  });
  viewContainer.querySelector("#machineStatus").addEventListener("change", (event) => updateMachineStatus(id, event.target.value));
}

function renderFilters() {
  const sorted = [...cache.filterChanges].sort((a, b) => String(b.change_date).localeCompare(String(a.change_date)));
  const machineName = (id) => cache.machines.find((machine) => machine.id === id)?.name || "Sin asignar";

  viewContainer.innerHTML = `
    <div class="page-toolbar">
      <h2>Historial de filtros</h2>
      <div class="panel-actions">
        <button class="secondary-button" type="button" data-action="add-machine">Nueva máquina</button>
        <button class="small-button primary" type="button" data-action="add-filter">Registrar cambio</button>
      </div>
    </div>
    <section class="panel">
      <div class="table-wrap"><table>
        <thead><tr><th>Máquina</th><th>Tipo de filtro</th><th>Fecha del cambio</th><th>Costo</th><th>Último cambio</th></tr></thead>
        <tbody>${sorted.length ? sorted.map((item) => {
          const latest = sorted.find((record) => record.machine_id === item.machine_id);
          return `<tr><td><span class="cell-main">${escapeHtml(machineName(item.machine_id))}</span></td>
            <td>${escapeHtml(item.filter_name)}</td><td>${dateFormat(item.change_date)}</td>
            <td class="money-negative">${money(item.cost)}</td>
            <td>${latest?.id === item.id ? '<span class="status green">Más reciente</span>' : '<span class="cell-muted">Cambio anterior</span>'}</td></tr>`;
        }).join("") : emptyRow(5)}</tbody>
      </table></div>
    </section>`;

  viewContainer.querySelector('[data-action="add-filter"]').addEventListener("click", openFilterModal);
  viewContainer.querySelector('[data-action="add-machine"]').addEventListener("click", openMachineModal);
}

function renderRepairs() {
  viewContainer.innerHTML = `
    <div class="page-toolbar">
      <h2>Control de reparaciones</h2>
      <button class="small-button primary" type="button" data-action="add-repair">Registrar reparación</button>
    </div>
    <div class="filters-row">
      <div class="tabs">
        <button class="tab active" type="button" data-repair-tab="pending">Pendientes</button>
        <button class="tab" type="button" data-repair-tab="completed">Historial</button>
      </div>
    </div>
    <section class="panel"><div id="repairTable" class="table-wrap"></div></section>`;

  viewContainer.querySelector('[data-action="add-repair"]').addEventListener("click", openRepairModal);
  viewContainer.querySelectorAll("[data-repair-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      viewContainer.querySelectorAll("[data-repair-tab]").forEach((item) => item.classList.remove("active"));
      tab.classList.add("active");
      renderRepairTable(tab.dataset.repairTab);
    });
  });
  renderRepairTable("pending");
}

function renderRepairTable(status) {
  const records = cache.repairs.filter((item) => status === "pending" ? item.status === "pending" : item.status === "completed");
  document.querySelector("#repairTable").innerHTML = `<table>
    <thead><tr><th>Máquina</th><th>Descripción</th><th>${status === "pending" ? "Estado" : "Fecha"}</th><th>Costo</th><th></th></tr></thead>
    <tbody>${records.length ? records.map((item) => `<tr>
      <td><span class="cell-main">${escapeHtml(item.machine)}</span></td>
      <td>${escapeHtml(item.description)}</td>
      <td>${status === "pending" ? '<span class="status orange">Pendiente</span>' : dateFormat(item.repair_date)}</td>
      <td class="money-negative">${money(item.cost)}</td>
      <td>${status === "pending" ? `<button class="secondary-button" type="button" data-complete-repair="${item.id}">Completar</button>` : '<span class="status green">Finalizada</span>'}</td>
    </tr>`).join("") : emptyRow(5, status === "pending" ? "No hay reparaciones pendientes." : "Aún no hay reparaciones finalizadas.")}</tbody>
  </table>`;

  document.querySelector("#repairTable").querySelectorAll("[data-complete-repair]").forEach((button) => {
    button.addEventListener("click", () => completeRepair(button.dataset.completeRepair));
  });
}

async function completeRepair(id) {
  const repair = cache.repairs.find((item) => item.id === id);
  const { error } = await supabaseClient.from("repairs").update({
    status: "completed",
    repair_date: new Date().toISOString().slice(0, 10)
  }).eq("id", id);
  if (error) return showToast(error.message);
  if (repair?.machine_id) {
    await supabaseClient.from("machines").update({ status: "available" }).eq("id", repair.machine_id);
  } else if (repair?.machine) {
    const machine = cache.machines.find((item) => item.name === repair.machine);
    if (machine) await supabaseClient.from("machines").update({ status: "available" }).eq("id", machine.id);
  }
  showToast("Reparación completada.");
  await loadAll();
  renderRepairs();
}

function renderProjects() {
  if (selectedProjectId) {
    renderProjectDetail(selectedProjectId);
    return;
  }

  viewContainer.innerHTML = `
    <div class="page-toolbar">
      <h2>Registro de obras</h2>
      <button class="small-button primary" type="button" data-action="add-project">Nueva obra</button>
    </div>
    <section class="panel"><div class="table-wrap"><table>
      <thead><tr><th>Obra</th><th>Cliente</th><th>Ubicación</th><th>Contrato</th><th>Estado</th><th></th></tr></thead>
      <tbody>${cache.projects.length ? cache.projects.map((item) => {
        const payments = cache.projectPayments.filter((payment) => payment.project_id === item.id).reduce((sum, payment) => sum + Number(payment.amount), 0);
        const percent = item.contract_amount ? Math.min(100, Math.round(payments / item.contract_amount * 100)) : 0;
        return `<tr><td><span class="cell-main">${escapeHtml(item.name)}</span><div class="cell-muted">${percent}% cobrado</div></td>
          <td>${escapeHtml(item.client || "Sin cliente")}</td><td>${escapeHtml(item.location || "Sin ubicación")}</td>
          <td class="money-positive">${money(item.contract_amount)}</td>
          <td><span class="status ${item.status === "cerrado" ? "blue" : "green"}">${escapeHtml(item.status)}</span></td>
          <td><button class="secondary-button" type="button" data-project="${item.id}">Ver detalles</button></td></tr>`;
      }).join("") : emptyRow(6)}</tbody>
    </table></div></section>`;

  viewContainer.querySelector('[data-action="add-project"]').addEventListener("click", openProjectModal);
  viewContainer.querySelectorAll("[data-project]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedProjectId = button.dataset.project;
      renderProjectDetail(selectedProjectId);
    });
  });
}

function renderProjectDetail(id) {
  const project = cache.projects.find((item) => item.id === id);
  if (!project) return renderProjects();
  const payments = cache.projectPayments.filter((item) => item.project_id === id);
  const totalPaid = payments.reduce((sum, item) => sum + Number(item.amount), 0);
  const balance = Number(project.contract_amount) - totalPaid;

  viewContainer.innerHTML = `
    <button class="detail-back" type="button" data-back-project>← Volver a obras</button>
    <div class="page-toolbar"><div><h2>${escapeHtml(project.name)}</h2><span class="cell-muted">${escapeHtml(project.location || "Sin ubicación")} · ${escapeHtml(project.client || "Sin cliente")}</span></div>
      <button class="small-button primary" type="button" data-action="add-payment">Registrar pago</button>
    </div>
    <div class="finance-summary">
      <article class="finance-card blue"><span>Total del contrato</span><strong>${money(project.contract_amount)}</strong></article>
      <article class="finance-card green"><span>Pagado</span><strong>${money(totalPaid)}</strong></article>
      <article class="finance-card red"><span>Saldo pendiente</span><strong>${money(balance)}</strong></article>
    </div>
    <section class="panel"><header class="panel-header"><h2>Control de pagos</h2></header>
      <div class="table-wrap"><table><thead><tr><th>Concepto</th><th>Fecha</th><th>Importe</th></tr></thead>
      <tbody>${payments.length ? payments.map((item) => `<tr><td><span class="cell-main">${escapeHtml(item.concept)}</span></td><td>${dateFormat(item.payment_date)}</td><td class="money-positive">${money(item.amount)}</td></tr>`).join("") : emptyRow(3)}</tbody></table></div>
    </section>`;

  viewContainer.querySelector("[data-back-project]").addEventListener("click", () => {
    selectedProjectId = null;
    renderProjects();
  });
  viewContainer.querySelector('[data-action="add-payment"]').addEventListener("click", () => openPaymentModal(id));
}

function renderFinance() {
  const periodTransactions = getPeriodTransactions(financeMonths);
  const income = periodTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + Number(item.amount), 0);
  const expenses = periodTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + Number(item.amount), 0);
  const result = income - expenses;

  viewContainer.innerHTML = `
    <div class="page-toolbar">
      <div>
        <h2>Costos y ganancias</h2>
        <span class="cell-muted">${periodLabel(financeMonths)}</span>
      </div>
      <div class="panel-actions">
        <select id="financePeriod" class="period-select" aria-label="Seleccionar período financiero">
          <option value="1" ${financeMonths === 1 ? "selected" : ""}>Último mes</option>
          <option value="3" ${financeMonths === 3 ? "selected" : ""}>Últimos 3 meses</option>
          <option value="6" ${financeMonths === 6 ? "selected" : ""}>Últimos 6 meses</option>
        </select>
        <button class="small-button primary" type="button" data-action="add-transaction">Agregar movimiento</button>
      </div>
    </div>
    <div class="finance-summary">
      <article class="finance-card green"><span>Ganancias</span><strong>${money(income)}</strong></article>
      <article class="finance-card red"><span>Costos</span><strong>${money(expenses)}</strong></article>
      <article class="finance-card blue"><span>Resultado neto</span><strong>${money(result)}</strong></article>
    </div>
    <section class="panel"><header class="panel-header"><h2>Movimientos</h2></header>
      <div class="table-wrap"><table><thead><tr><th>Concepto</th><th>Tipo</th><th>Fecha</th><th>Importe</th></tr></thead>
      <tbody>${periodTransactions.length ? periodTransactions.map((item) => `<tr>
        <td><span class="cell-main">${escapeHtml(item.concept)}</span></td>
        <td><span class="status ${item.type === "income" ? "green" : "red"}">${item.type === "income" ? "Ganancia" : "Costo"}</span></td>
        <td>${dateFormat(item.transaction_date)}</td>
        <td class="${item.type === "income" ? "money-positive" : "money-negative"}">${item.type === "income" ? "+" : "-"}${money(item.amount)}</td>
      </tr>`).join("") : emptyRow(4)}</tbody></table></div>
    </section>`;

  viewContainer.querySelector("#financePeriod")?.addEventListener("change", (event) => {
    financeMonths = Number(event.target.value);
    renderFinance();
  });
  viewContainer.querySelector('[data-action="add-transaction"]').addEventListener("click", openTransactionModal);
}

function renderInventory() {
  viewContainer.innerHTML = `
    <div class="page-toolbar"><h2>Stock de filtros y herramientas</h2><button class="small-button primary" type="button" data-action="add-inventory">Agregar artículo</button></div>
    <div class="inventory-grid">${cache.inventory.length ? cache.inventory.map((item) => `
      <article class="inventory-card">
        <div class="inventory-icon">${item.category === "Filtro" ? "◫" : "⌁"}</div>
        <h3>${escapeHtml(item.name)}</h3>
        <p>${escapeHtml(item.category)} · Mínimo: ${item.minimum} ${escapeHtml(item.unit)}</p>
        <div class="stock-number">${item.quantity} <small>${escapeHtml(item.unit)}</small></div>
      </article>`).join("") : `<article class="inventory-card"><div class="inventory-icon">▤</div><h3>Sin artículos</h3><p>Agrega filtros o herramientas al inventario.</p></article>`}</div>`;

  viewContainer.querySelector('[data-action="add-inventory"]').addEventListener("click", openInventoryModal);
}

function renderPending() {
  const sorted = [...cache.pending].sort((a, b) => (a.priority === "urgent" ? -1 : 1) - (b.priority === "urgent" ? -1 : 1));
  viewContainer.innerHTML = `
    <div class="page-toolbar"><h2>Listado de pendientes</h2><button class="small-button primary" type="button" data-action="add-pending">Nuevo pendiente</button></div>
    <section class="panel"><div class="table-wrap"><table>
      <thead><tr><th>Actividad</th><th>Prioridad</th><th>Fecha límite</th><th>Estado</th><th></th></tr></thead>
      <tbody>${sorted.length ? sorted.map((item) => `<tr>
        <td><span class="cell-main">${escapeHtml(item.title)}</span><div class="cell-muted">${escapeHtml(item.description || "")}</div></td>
        <td><span class="status ${item.priority === "urgent" ? "red" : "blue"}">${item.priority === "urgent" ? "Urgente" : "Normal"}</span></td>
        <td>${dateFormat(item.due_date)}</td>
        <td><span class="status ${item.status === "completed" ? "green" : "orange"}">${item.status === "completed" ? "Completado" : "Pendiente"}</span></td>
        <td>${item.status !== "completed" ? `<button class="secondary-button" type="button" data-complete-pending="${item.id}">Completar</button>` : ""}</td>
      </tr>`).join("") : emptyRow(5)}</tbody>
    </table></div></section>`;

  viewContainer.querySelector('[data-action="add-pending"]').addEventListener("click", openPendingModal);
  viewContainer.querySelectorAll("[data-complete-pending]").forEach((button) => {
    button.addEventListener("click", () => completePending(button.dataset.completePending));
  });
}

async function completePending(id) {
  const { error } = await supabaseClient.from("pending_tasks").update({ status: "completed" }).eq("id", id);
  if (error) return showToast(error.message);
  showToast("Pendiente completado.");
  await loadAll();
  renderPending();
}

function openModal(title, eyebrow, fields, onSubmit) {
  document.querySelector("#modalTitle").textContent = title;
  document.querySelector("#modalEyebrow").textContent = eyebrow;
  modalForm.innerHTML = `<div class="${fields.length > 3 ? "form-grid" : ""}">${fields.join("")}</div>
    <div class="modal-actions"><button class="secondary-button" type="button" data-close-modal>Cancelar</button><button class="small-button primary" type="submit">Guardar</button></div>`;
  modal.hidden = false;
  modalForm.onsubmit = async (event) => {
    event.preventDefault();
    await onSubmit(event);
  };
  modalForm.querySelector("[data-close-modal]").addEventListener("click", closeModal);
  modalForm.querySelector("input, select, textarea")?.focus();
}

function closeModal() {
  modal.hidden = true;
  modalForm.onsubmit = null;
  modalForm.innerHTML = "";
}
document.querySelector("#closeModal").addEventListener("click", closeModal);
modal.addEventListener("click", (event) => {
  if (event.target === modal) closeModal();
});

function field(name, label, type = "text", value = "", extra = "") {
  if (type === "select") return "";
  return `<label><span>${label}</span><input name="${name}" type="${type}" value="${escapeAttribute(value)}" ${extra} /></label>`;
}

function selectField(name, label, options, extra = "") {
  return `<label><span>${label}</span><select name="${name}" ${extra}>${options.map(([value, text]) =>
    `<option value="${escapeAttribute(value)}">${escapeHtml(text)}</option>`).join("")}</select></label>`;
}

function textareaField(name, label, value = "", extra = "") {
  return `<label><span>${label}</span><textarea name="${name}" ${extra}>${escapeHtml(value)}</textarea></label>`;
}

async function updateMachineStatus(id, status) {
  const { error } = await supabaseClient.from("machines").update({ status }).eq("id", id);
  if (error) return showToast(error.message);
  const machine = cache.machines.find((item) => item.id === id);
  if (machine) machine.status = status;
  showToast("Estado de la máquina actualizado.");
  renderMachineDetail(id);
}

function openMachineModal() {
  openModal("Nueva máquina", "Maquinaria", [
    field("name", "Nombre de la máquina", "text", "", "required"),
    field("code", "Clave o número", "text"),
    selectField("status", "Estado", [
      ["available", "Disponible"],
      ["under_repair", "NO disponible por reparación"],
      ["in_use", "En uso"]
    ])
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const { error } = await supabaseClient.from("machines").insert(data);
    if (error) return showToast(error.message);
    closeModal();
    showToast("Máquina registrada.");
    await loadAll();
    renderMachines();
  });
}

function openFilterModal() {
  if (!cache.machines.length) {
    openMachineModal();
    showToast("Primero registra una máquina.");
    return;
  }
  openModal("Cambio de filtro", "Nuevo registro", [
    selectField("machine_id", "Máquina", cache.machines.map((item) => [item.id, item.name]), "required"),
    field("filter_name", "Tipo de filtro", "text", "", "required"),
    field("change_date", "Fecha", "date", new Date().toISOString().slice(0, 10), "required"),
    field("cost", "Costo", "number", "", 'required min="0" step="0.01"')
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.cost = Number(data.cost);
    const { error } = await supabaseClient.from("filter_changes").insert(data);
    if (error) return showToast(error.message);
    closeModal();
    showToast("Cambio de filtro registrado.");
    await loadAll();
    navigate("filters");
  });
}

function openRepairModal() {
  if (!cache.machines.length) {
    openMachineModal();
    showToast("Primero registra una máquina.");
    return;
  }
  openModal("Registrar reparación", "Reparaciones", [
    selectField("machine_id", "Máquina", cache.machines.map((item) => [item.id, item.name]), "required"),
    textareaField("description", "Descripción", "", "required"),
    field("cost", "Costo", "number", "", 'required min="0" step="0.01"'),
    selectField("status", "Estado", [["pending", "Pendiente"], ["completed", "Finalizada"]], "required")
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const machine = cache.machines.find((item) => item.id === data.machine_id);
    data.machine = machine?.name || "";
    data.cost = Number(data.cost);
    if (data.status === "completed") data.repair_date = new Date().toISOString().slice(0, 10);
    const { error } = await supabaseClient.from("repairs").insert(data);
    if (error) return showToast(error.message);
    if (data.status === "pending" && data.machine_id) {
      await supabaseClient.from("machines").update({ status: "under_repair" }).eq("id", data.machine_id);
    }
    closeModal();
    showToast("Reparación registrada.");
    await loadAll();
    renderRepairs();
  });
}

function openProjectModal() {
  openModal("Nueva obra", "Registro de obra", [
    field("name", "Nombre de la obra", "text", "", "required"),
    field("client", "Cliente", "text"),
    field("location", "Ubicación", "text"),
    field("contract_amount", "Monto del contrato", "number", "", 'required min="0" step="0.01"'),
    selectField("status", "Estado", [["activo", "Activo"], ["cerrado", "Cerrado"]])
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.contract_amount = Number(data.contract_amount);
    const { error } = await supabaseClient.from("projects").insert(data);
    if (error) return showToast(error.message);
    closeModal();
    showToast("Obra registrada.");
    await loadAll();
    renderProjects();
  });
}

function openPaymentModal(projectId) {
  openModal("Registrar pago", "Control de pagos", [
    field("concept", "Concepto", "text", "", "required"),
    field("amount", "Importe", "number", "", 'required min="0" step="0.01"'),
    field("payment_date", "Fecha", "date", new Date().toISOString().slice(0, 10), "required")
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.project_id = projectId;
    data.amount = Number(data.amount);
    const { error } = await supabaseClient.from("project_payments").insert(data);
    if (error) return showToast(error.message);
    closeModal();
    showToast("Pago registrado.");
    await loadAll();
    renderProjectDetail(projectId);
  });
}

function openTransactionModal() {
  openModal("Agregar movimiento", "Costos y ganancias", [
    selectField("type", "Tipo", [["income", "Ganancia"], ["expense", "Costo"]], "required"),
    field("concept", "Concepto", "text", "", "required"),
    field("amount", "Importe", "number", "", 'required min="0" step="0.01"'),
    field("transaction_date", "Fecha", "date", new Date().toISOString().slice(0, 10), "required")
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.amount = Number(data.amount);
    const { error } = await supabaseClient.from("transactions").insert(data);
    if (error) return showToast(error.message);
    closeModal();
    showToast("Movimiento registrado.");
    await loadAll();
    renderFinance();
  });
}

function openInventoryModal() {
  openModal("Agregar artículo", "Inventario", [
    field("name", "Nombre", "text", "", "required"),
    selectField("category", "Tipo", [["Filtro", "Filtro"], ["Herramienta", "Herramienta"]], "required"),
    field("quantity", "Cantidad", "number", "", 'required min="0" step="0.01"'),
    field("unit", "Unidad", "text", "pza", "required"),
    field("minimum", "Stock mínimo", "number", "0", 'required min="0" step="0.01"')
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.quantity = Number(data.quantity);
    data.minimum = Number(data.minimum);
    const { error } = await supabaseClient.from("inventory").insert(data);
    if (error) return showToast(error.message);
    closeModal();
    showToast("Artículo registrado.");
    await loadAll();
    renderInventory();
  });
}

function openPendingModal() {
  openModal("Nuevo pendiente", "Pendientes", [
    field("title", "Actividad", "text", "", "required"),
    selectField("priority", "Prioridad", [["urgent", "Urgente"], ["normal", "Normal"]], "required"),
    field("due_date", "Fecha límite", "date"),
    textareaField("description", "Descripción")
  ], async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.status = "pending";
    const { error } = await supabaseClient.from("pending_tasks").insert(data);
    if (error) return showToast(error.message);
    closeModal();
    showToast("Pendiente registrado.");
    await loadAll();
    renderPending();
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("'", "&#039;");
}

closeModal();

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !modal.hidden) closeModal();
  if (event.key === "Escape" && sidebar?.classList.contains("open")) closeMobileMenu();
});
