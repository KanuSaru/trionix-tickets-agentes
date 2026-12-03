// Trionix Tickets frontend: uses the API with fetch, without reloading the page.

// ═══════════ State ═══════════
let tickets = [];
let agents = [];
let activeAgents = []; // for the assignment <select>
let stats = {}; // { [agentId]: { open, resolved } }
const openComments = new Set(); // tickets whose comments section is expanded

// ═══════════ API client ═══════════
class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** Makes the request and returns the JSON. If the API answers with an error, throws ApiError with its message. */
async function api(route, { method = "GET", body } = {}) {
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(route, options);
  } catch {
    throw new ApiError("Couldn't reach the server.", 0);
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? `Unexpected error (${res.status})`, res.status);
  return data;
}

// ═══════════ UI helpers ═══════════
const $ = (sel) => document.querySelector(sel);

const esc = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const initials = (name) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");

const formatDate = (iso) =>
  new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

const ERROR_TITLES = {
  0: "No connection",
  400: "Invalid data",
  404: "Not found",
  409: "Can't be done",
};

/** Shows a readable toast (never the raw JSON). */
function toast(message, kind = "ok", title) {
  const div = document.createElement("div");
  div.className = `toast ${kind}`;
  div.innerHTML = `${title ? `<strong>${esc(title)}</strong>` : ""}${esc(message)}`;
  $("#toasts").append(div);
  setTimeout(() => div.remove(), kind === "error" ? 6500 : 3500);
}

function toastError(err) {
  toast(err.message, "error", ERROR_TITLES[err.status] ?? "Server error");
}

/** Runs an action with the button disabled meanwhile, showing readable errors. */
async function withButton(button, action) {
  if (button) button.disabled = true;
  try {
    await action();
  } catch (err) {
    toastError(err);
  } finally {
    if (button) button.disabled = false;
  }
}

// ═══════════ Loading data ═══════════
async function loadTickets() {
  const params = new URLSearchParams();
  const q = $("#filter-q").value.trim();
  if (q) params.set("q", q);
  if ($("#filter-status").value) params.set("status", $("#filter-status").value);
  if ($("#filter-priority").value) params.set("priority", $("#filter-priority").value);

  tickets = await api(`/api/tickets${params.size ? `?${params}` : ""}`);
  renderTickets();
}

async function loadAgents() {
  const params = new URLSearchParams();
  if ($("#filter-specialty").value) params.set("specialty", $("#filter-specialty").value);
  if ($("#filter-active").value) params.set("active", $("#filter-active").value);

  const [list, statsList, allActive] = await Promise.all([
    api(`/api/agents${params.size ? `?${params}` : ""}`),
    api("/api/agents/stats"),
    api("/api/agents?active=true"), // for the assignment <select>
  ]);

  agents = list;
  activeAgents = allActive;
  stats = Object.fromEntries(statsList.map((s) => [s._id, s]));
  renderAgents();
  renderTickets(); // the assignment <select> depends on the active agents
}

async function refreshAll() {
  await Promise.all([loadTickets(), loadAgents()]);
}

// ═══════════ Render: tickets ═══════════
function renderTickets() {
  const list = $("#ticket-list");
  $("#tickets-summary").textContent =
    `${tickets.length} ticket${tickets.length === 1 ? "" : "s"} · ` +
    `${tickets.filter((t) => t.status === "open").length} open`;

  if (!tickets.length) {
    list.innerHTML = `<div class="empty">No matching tickets. Create one with the form.</div>`;
    return;
  }
  list.innerHTML = tickets.map(ticketCard).join("");
}

function ticketCard(t) {
  const agentHtml = t.agent
    ? `<span class="avatar">${esc(initials(t.agent.name))}</span>
       <span>Handled by <b>${esc(t.agent.name)}</b> · ${esc(t.agent.specialty)}</span>`
    : `<span class="none">Unassigned</span>`;

  const options = activeAgents
    .map(
      (a) =>
        `<option value="${a._id}" ${t.agent && t.agent._id === a._id ? "selected" : ""}>
          ${esc(a.name)} (${esc(a.specialty)})
        </option>`
    )
    .join("");

  const comments = t.comments.length
    ? `<ul>${t.comments
        .map((c) => `<li><div class="meta">${esc(c.author)} · ${formatDate(c.date)}</div>${esc(c.text)}</li>`)
        .join("")}</ul>`
    : `<p class="summary">No comments yet.</p>`;

  return `
  <article class="ticket ${t.status}" data-id="${t._id}">
    <div class="ticket-header">
      <div>
        <h3>${esc(t.subject)}</h3>
        <p class="customer">${esc(t.customer)} · ${formatDate(t.createdAt)}</p>
      </div>
      <div class="badges">
        <span class="badge ${t.priority}">${t.priority}</span>
        <span class="badge ${t.status}">${t.status}</span>
      </div>
    </div>

    <div class="assigned-agent">${agentHtml}</div>

    <details class="comments" ${openComments.has(t._id) ? "open" : ""}>
      <summary>Comments (${t.comments.length})</summary>
      ${comments}
      <form class="comment-form" data-id="${t._id}">
        <input name="author" placeholder="Author" required minlength="2" />
        <input name="text" placeholder="Write a comment…" required minlength="3" />
        <button class="btn" type="submit">Comment</button>
      </form>
    </details>

    <div class="actions">
      <div class="assign">
        <select aria-label="Agent to assign" ${activeAgents.length ? "" : "disabled"}>
          <option value="">${activeAgents.length ? "Choose an active agent…" : "No active agents"}</option>
          ${options}
        </select>
        <button class="btn" data-action="assign">Assign</button>
      </div>
      ${
        t.status === "open"
          ? `<button class="btn primary" data-action="resolve">Mark resolved</button>`
          : `<button class="btn" data-action="reopen">Reopen</button>`
      }
      <button class="btn danger" data-action="delete">Delete</button>
    </div>
  </article>`;
}

// ═══════════ Render: agents ═══════════
function renderAgents() {
  const list = $("#agent-list");
  $("#agents-summary").textContent = `${agents.length} agent${agents.length === 1 ? "" : "s"}`;

  if (!agents.length) {
    list.innerHTML = `<div class="empty">No agents. Register one with the form.</div>`;
    return;
  }

  list.innerHTML = agents
    .map((a) => {
      const s = stats[a._id] ?? { open: 0, resolved: 0 };
      return `
      <article class="agent ${a.active ? "" : "inactive"}" data-id="${a._id}">
        <span class="avatar">${esc(initials(a.name))}</span>
        <div>
          <h3>${esc(a.name)}
            <span class="badge specialty">${esc(a.specialty)}</span>
            ${a.active ? "" : `<span class="badge inactive">inactive</span>`}
          </h3>
          <p class="email">${esc(a.email)}</p>
          <p class="counts"><b>${s.open}</b> open · <b>${s.resolved}</b> resolved</p>
        </div>
        <div class="buttons">
          <button class="btn" data-action="view-tickets">View tickets</button>
          <button class="btn" data-action="toggle-active">${a.active ? "Deactivate" : "Activate"}</button>
          <button class="btn danger" data-action="delete-agent">Delete</button>
        </div>
      </article>`;
    })
    .join("");
}

async function showAgentTickets(id) {
  const agent = agents.find((a) => a._id === id);
  const list = await api(`/api/agents/${id}/tickets`);
  const panel = $("#agent-tickets");
  panel.hidden = false;
  panel.innerHTML = `
    <div class="heading">
      <h2>Tickets for ${esc(agent?.name ?? "agent")}</h2>
      <button class="btn link" data-action="close-detail">Close</button>
    </div>
    ${
      list.length
        ? `<ul>${list
            .map(
              (t) => `<li><b>${esc(t.subject)}</b> — ${esc(t.customer)}
                <span class="badge ${t.priority}">${t.priority}</span>
                <span class="badge ${t.status}">${t.status}</span></li>`
            )
            .join("")}</ul>`
        : `<p class="summary">No tickets assigned.</p>`
    }`;
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ═══════════ Events: create forms ═══════════
$("#ticket-form").addEventListener("submit", async (e) => {
  e.preventDefault(); // don't reload the page
  const form = e.currentTarget;
  const msg = form.querySelector(".form-msg");
  const data = Object.fromEntries(new FormData(form));

  await withButton(form.querySelector("button"), async () => {
    msg.className = "form-msg";
    msg.textContent = "";
    try {
      const created = await api("/api/tickets", { method: "POST", body: data });
      form.reset();
      toast(`Ticket "${created.subject}" created.`);
      await loadTickets();
    } catch (err) {
      msg.textContent = err.message; // a readable error next to the form
    }
  });
});

$("#agent-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const msg = form.querySelector(".form-msg");
  const fd = new FormData(form);
  const data = {
    name: fd.get("name"),
    email: fd.get("email"),
    specialty: fd.get("specialty"),
    active: fd.get("active") === "on",
  };

  await withButton(form.querySelector("button"), async () => {
    msg.textContent = "";
    try {
      const created = await api("/api/agents", { method: "POST", body: data });
      form.reset();
      toast(`Agent ${created.name} registered.`);
      await loadAgents();
    } catch (err) {
      msg.textContent = err.message; // e.g. "An agent with the email … already exists"
    }
  });
});

// ═══════════ Events: ticket actions (delegation) ═══════════
$("#ticket-list").addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  const card = button.closest(".ticket");
  const id = card.dataset.id;
  const ticket = tickets.find((t) => t._id === id);

  await withButton(button, async () => {
    switch (button.dataset.action) {
      case "assign": {
        const agentId = card.querySelector(".assign select").value;
        if (!agentId) return toast("Choose an agent from the list.", "error", "No agent chosen");
        const updated = await api(`/api/tickets/${id}/assign`, { method: "POST", body: { agentId } });
        toast(`Assigned to ${updated.agent.name}.`);
        break;
      }
      case "resolve":
        await api(`/api/tickets/${id}`, { method: "PUT", body: { status: "resolved" } });
        toast("Ticket marked as resolved.");
        break;
      case "reopen":
        await api(`/api/tickets/${id}`, { method: "PUT", body: { status: "open" } });
        toast("Ticket reopened.");
        break;
      case "delete":
        if (!confirm(`Delete the ticket "${ticket?.subject}"?`)) return;
        await api(`/api/tickets/${id}`, { method: "DELETE" });
        toast("Ticket deleted.");
        break;
    }
    await refreshAll();
  });
});

// Add a comment
$("#ticket-list").addEventListener("submit", async (e) => {
  const form = e.target.closest(".comment-form");
  if (!form) return;
  e.preventDefault();
  const id = form.dataset.id;
  const data = Object.fromEntries(new FormData(form));

  await withButton(form.querySelector("button"), async () => {
    const updated = await api(`/api/tickets/${id}/comments`, { method: "POST", body: data });
    openComments.add(id);
    tickets = tickets.map((t) => (t._id === id ? updated : t));
    renderTickets();
    toast("Comment added.");
  });
});

// Remember which comment sections are open between renders
$("#ticket-list").addEventListener(
  "toggle",
  (e) => {
    if (!e.target.matches("details.comments")) return;
    const id = e.target.closest(".ticket").dataset.id;
    e.target.open ? openComments.add(id) : openComments.delete(id);
  },
  true
);

// ═══════════ Events: agent actions ═══════════
$("#agent-list").addEventListener("click", async (e) => {
  const button = e.target.closest("button[data-action]");
  if (!button) return;
  const id = button.closest(".agent").dataset.id;
  const agent = agents.find((a) => a._id === id);

  await withButton(button, async () => {
    switch (button.dataset.action) {
      case "view-tickets":
        await showAgentTickets(id);
        return;
      case "toggle-active":
        await api(`/api/agents/${id}`, { method: "PUT", body: { active: !agent.active } });
        toast(`${agent.name} is now ${agent.active ? "inactive" : "active"}.`);
        break;
      case "delete-agent":
        if (!confirm(`Delete the agent ${agent.name}?`)) return;
        await api(`/api/agents/${id}`, { method: "DELETE" }); // may answer 409
        toast(`Agent ${agent.name} deleted.`);
        $("#agent-tickets").hidden = true;
        break;
    }
    await refreshAll();
  });
});

$("#agent-tickets").addEventListener("click", (e) => {
  if (e.target.closest('[data-action="close-detail"]')) $("#agent-tickets").hidden = true;
});

// ═══════════ Filters ═══════════
let searchTimer;
$("#filter-q").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadTickets().catch(toastError), 300);
});
for (const sel of ["#filter-status", "#filter-priority"]) {
  $(sel).addEventListener("change", () => loadTickets().catch(toastError));
}
for (const sel of ["#filter-specialty", "#filter-active"]) {
  $(sel).addEventListener("change", () => loadAgents().catch(toastError));
}

// ═══════════ Tabs ═══════════
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => {
      const isActive = t === tab;
      t.classList.toggle("active", isActive);
      t.setAttribute("aria-selected", isActive);
      $(`#view-${t.dataset.view}`).hidden = !isActive;
    });
  });
});

// ═══════════ Start ═══════════
refreshAll().catch(toastError);
