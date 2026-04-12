import {
  ensureSettings,
  initFirebase,
  listenCollection,
  listenDoc,
  removeDoc,
  saveDoc,
  saveSettings,
  SETTINGS_DEFAULTS,
} from "./db.js";

const state = {
  tab: "home",
  month: startOfMonth(new Date()),
  selectedDate: isoDate(new Date()),
  selectedProfessional: "all",
  modal: null,
  status: "Conectando ao Firebase...",
  error: null,
  settings: structuredClone(SETTINGS_DEFAULTS),
  professionals: [],
  clients: [],
  services: [],
  products: [],
  appointments: [],
  comandas: [],
};

const root = document.getElementById("viewRoot");
const modalRoot = document.getElementById("modalRoot");
const firebaseChip = document.getElementById("firebaseChip");
const kpiGrid = document.getElementById("kpiGrid");
const fab = document.getElementById("fab");

const paymentLabels = { pix: "Pix", dinheiro: "Dinheiro", debito: "Débito", credito: "Crédito" };
const collectionLabels = { professionals: "Profissionais", clients: "Clientes", products: "Produtos", services: "Serviços" };
const statusLabels = { scheduled: "Agendado", done: "Realizado", absent: "Ausente", cancelled: "Cancelado", open: "Em aberto", finalized: "Finalizada" };

let db = null;

bootstrap();

function bootstrap() {
  bindGlobalEvents();
  try {
    db = initFirebase();
    state.status = "Firebase conectado";
    ensureSettings(db).catch((error) => { state.error = error.message; render(); });
    subscribe();
    render();
  } catch (error) {
    state.error = error.message;
    state.status = "Configuração Firebase ausente";
    render();
  }
}

function subscribe() {
  listenDoc(db, "settings/main", (data) => {
    if (data) state.settings = normalizeSettings(data);
    render();
  });
  ["professionals", "clients", "services", "products", "appointments", "comandas"].forEach((name) => {
    listenCollection(db, name, (rows) => {
      state[name] = Array.isArray(rows) ? rows : [];
      render();
    });
  });
}

function bindGlobalEvents() {
  document.addEventListener("click", handleClick);
  document.addEventListener("change", handleChange);
  document.addEventListener("submit", handleSubmit);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
  fab.addEventListener("click", () => {
    if (state.tab === "agenda") return openAppointmentModal(null, { date: state.selectedDate, professionalId: state.professionals[0]?.id || "" });
    if (state.tab === "comandas") return openOrderModal();
    if (state.tab === "config") return openQuickModal();
    state.tab = "agenda";
    render();
  });
}

function handleClick(event) {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  const action = el.dataset.action;
  const tab = el.dataset.tab;

  if (action === "set-tab") { state.tab = tab; render(); return; }
  if (action === "close-modal") { closeModal(); return; }
  if (action === "toggle-accordion") { el.closest(".accordion")?.classList.toggle("open"); return; }
  if (action === "prev-month") { state.month = addMonths(state.month, -1); render(); return; }
  if (action === "next-month") { state.month = addMonths(state.month, 1); render(); return; }
  if (action === "pick-day") { state.selectedDate = el.dataset.date; render(); return; }
  if (action === "prev-day") { state.selectedDate = addDays(state.selectedDate, -1); render(); return; }
  if (action === "next-day") { state.selectedDate = addDays(state.selectedDate, 1); render(); return; }
  if (action === "open-agenda-config") { openConfigModal("agenda"); return; }
  if (action === "open-fees") { openConfigModal("fees"); return; }
  if (action === "open-professional") { openCrudModal("professionals"); return; }
  if (action === "open-client") { openCrudModal("clients"); return; }
  if (action === "open-product") { openCrudModal("products"); return; }
  if (action === "open-service") { openCrudModal("services"); return; }
  if (action === "new-appointment") { openAppointmentModal(null, { date: state.selectedDate, professionalId: state.professionals[0]?.id || "" }); return; }
  if (action === "new-order") { openOrderModal(); return; }
  if (action === "open-appointment") { openAppointmentModal(el.dataset.id); return; }
  if (action === "open-order") { openOrderModal(el.dataset.id); return; }
  if (action === "edit-item") { openEdit(el.dataset.type, el.dataset.id); return; }
  if (action === "delete-item") { removeCurrent(el.dataset.type, el.dataset.id); return; }
  if (action === "delete-current") { removeCurrent(); return; }
  if (action === "finalize-order") { patchOrder(el.dataset.id, "finalized"); return; }
  if (action === "cancel-order") { patchOrder(el.dataset.id, "cancelled"); return; }
  if (action === "bubble-open") { openAppointmentModal(el.dataset.id); return; }
  if (action === "bubble-new") { openAppointmentModal(null, { date: el.dataset.date || state.selectedDate, startTime: el.dataset.time, professionalId: el.dataset.professional }); return; }
  if (action === "range") { const days = Number(el.dataset.days || 30); state.rangeDays = days; render(); return; }
}

function handleChange(event) {
  const el = event.target;
  if (el.matches("[data-action='select-professional']")) { state.selectedProfessional = el.value; render(); }
}

function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  if (form.id === "configForm") return saveConfig(form);
  if (form.id === "crudForm") return saveCrud(form);
  if (form.id === "appointmentForm") return saveAppointment(form);
  if (form.id === "orderForm") return saveOrder(form);
}

function render() {
  firebaseChip.textContent = state.error ? "Firebase com atenção" : state.status;
  kpiGrid.innerHTML = renderKPIs();
  document.querySelectorAll(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === state.tab));
  root.innerHTML = pageMarkup();
  renderModal();
  wireInlineButtons();
}

function wireInlineButtons() {
  document.querySelectorAll("[data-action='toggle-accordion']").forEach((el) => el.type = "button");
}

function pageMarkup() {
  if (state.error) {
    return `<section class="page active"><div class="state-banner"><strong>Falha na conexão Firebase.</strong><br>${escapeHtml(state.error)}<br><br>Preencha <code>firebase-config.js</code> com os dados do seu projeto e garanta que o Firestore esteja habilitado.</div></section>`;
  }
  if (state.tab === "home") return homePage();
  if (state.tab === "agenda") return agendaPage();
  if (state.tab === "comandas") return comandasPage();
  if (state.tab === "financeiro") return financePage();
  return configPage();
}

function homePage() {
  const items = upcomingAppointments().slice(0, 3);
  const list = items.length ? items : recentAppointments().slice(0, 3);
  return pageShell("Início", "Resumo da operação com foco em agendamentos e fluxo premium.", `
    <section class="card pad strong span-12">
      <div class="section-head">
        <div><h2>Próximos agendamentos</h2><p>Mostra os próximos 3; se não houver, exibe os últimos realizados.</p></div>
        <button class="small-btn" data-action="set-tab" data-tab="agenda">Abrir agenda</button>
      </div>
      <div class="hr"></div>
      ${renderAppointments(list)}
    </section>
  `);
}

function agendaPage() {
  const list = state.selectedProfessional === "all" ? state.professionals : state.professionals.filter((p) => p.id === state.selectedProfessional);
  const dayAppointments = appointmentsForDate(state.selectedDate);
  return pageShell("Agenda", "Horários em balões únicos, com conflito por profissional e encaixe fora do expediente.", `
    <div class="hero-grid">
      <section class="card pad span-5">
        <div class="calendar">
          <div class="calendar-head">
            <button class="small-btn" data-action="prev-month">◀</button>
            <div><strong>${monthLabel(state.month)}</strong><p class="hero-sub">Mini calendário</p></div>
            <button class="small-btn" data-action="next-month">▶</button>
          </div>
          ${calendarGrid()}
        </div>
      </section>

      <section class="card pad span-7">
        <div class="section-head">
          <div><h2>Horários disponíveis</h2><p>Verde = disponível, laranja = ocupado, vermelho = ausente, roxo = encaixe.</p></div>
          <div class="toolbar">
            <select class="input" style="width:220px" data-action="select-professional">
              <option value="all" ${state.selectedProfessional === "all" ? "selected" : ""}>Todos os profissionais</option>
              ${state.professionals.map((p) => `<option value="${p.id}" ${state.selectedProfessional === p.id ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
            </select>
            <button class="pill-btn" data-action="new-appointment">Marcar horário</button>
          </div>
        </div>
        <div class="hr"></div>
        <div class="timeline">
          ${list.length ? list.map((professional) => professionalTimeline(professional, dayAppointments)).join("") : `<div class="empty">Cadastre profissionais para visualizar a agenda.</div>`}
        </div>
      </section>
    </div>
  `);
}

function comandasPage() {
  const list = [...state.comandas].sort((a, b) => compareDates(b.updatedAt, a.updatedAt));
  return pageShell("Comandas", "Editar, remover, cancelar e finalizar comanda, com seleção de pagamento e parcelamento.", `
    <section class="card strong pad span-12">
      <div class="section-head">
        <div><h2>Lista de comandas</h2><p>Fluxo rápido para serviços, produtos, taxas e pagamento.</p></div>
        <button class="pill-btn" data-action="new-order">Nova comanda</button>
      </div>
      <div class="hr"></div>
      ${renderOrders(list)}
    </section>
  `);
}

function financePage() {
  const range = financeRange(state.rangeDays || 30);
  const appointments = state.appointments.filter((item) => between(item.date, range.start, range.end));
  const orders = state.comandas.filter((item) => between(item.date, range.start, range.end));
  const gross = totalRevenue(appointments, orders);
  const commission = totalCommission(appointments, orders);
  const fees = totalFees(appointments, orders);
  const profit = gross - commission - fees;
  const split = breakdownByProfessional(appointments, orders);
  return pageShell("Financeiro", "Bruto, líquido, comissão por profissional e filtros de intervalo.", `
    <div class="hero-grid">
      <section class="card pad span-12">
        <div class="section-head">
          <div><h2>Período de análise</h2><p>Filtro por intervalo para leitura rápida do resultado.</p></div>
          <div class="toolbar">
            <button class="small-btn" data-action="range" data-days="7">7 dias</button>
            <button class="small-btn" data-action="range" data-days="30">30 dias</button>
            <button class="small-btn" data-action="range" data-days="90">90 dias</button>
          </div>
        </div>
        <div class="hr"></div>
        <div class="grid-4">
          ${kpiMini("Valor bruto", money(gross), "Total transacionado.")}
          ${kpiMini("Comissões", money(commission), "Repasse à equipe.")}
          ${kpiMini("Taxas", money(fees), "Custos de pagamento.")}
          ${kpiMini("Líquido", money(profit), "Lucro da empresa.")}
        </div>
      </section>

      <section class="card strong pad span-12">
        <div class="section-head"><div><h2>Comissão por profissional</h2><p>Resumo rápido da receita individual.</p></div></div>
        <div class="hr"></div>
        <div class="grid-3">
          ${split.map((row) => `<div class="item"><div><h3>${escapeHtml(row.name)}</h3><p>${row.count} lançamentos no período</p></div><div style="text-align:right"><strong>${money(row.commission)}</strong><p>${money(row.revenue)} em receita</p></div></div>`).join("") || `<div class="empty">Sem movimento nesse período.</div>`}
        </div>
      </section>
    </div>
  `);
}

function configPage() {
  return pageShell("Config", "Blocos minimizados para agenda, taxas e cadastros.", `
    <div class="tabs-wrap">
      ${accordion("Agenda", "Configura início, término, intervalo e encaixe.", `<div class="toolbar"><button class="pill-btn" data-action="open-agenda-config">Editar agenda</button></div>`)}
      ${accordion("Taxas", "Pix, dinheiro, débito, crédito e parcelamento.", `<div class="toolbar"><button class="pill-btn" data-action="open-fees">Editar taxas</button></div>`)}
      ${accordion("Cadastrar Profissionais", "Nome, telefone, nascimento e comissão.", `<div class="toolbar"><button class="pill-btn" data-action="open-professional">Adicionar profissional</button></div>${entityList("professionals")}`)}
      ${accordion("Cadastrar Clientes", "Nome, telefone, nascimento e preferências.", `<div class="toolbar"><button class="pill-btn" data-action="open-client">Adicionar cliente</button></div>${entityList("clients")}`)}
      ${accordion("Cadastrar Produtos", "Quantidade, compra, venda e comissão.", `<div class="toolbar"><button class="pill-btn" data-action="open-product">Adicionar produto</button></div>${entityList("products")}`)}
      ${accordion("Cadastrar Serviços", "Duração e preço do serviço.", `<div class="toolbar"><button class="pill-btn" data-action="open-service">Adicionar serviço</button></div>${entityList("services")}`)}
    </div>
  `);
}

function pageShell(title, subtitle, content) {
  return `
    <section class="page active">
      <div class="section-head">
        <div><h2>${title}</h2><p>${subtitle}</p></div>
        <div class="stats-inline">
          <span class="badge">${state.status}</span>
          <span class="badge">${money(totalRevenue(state.appointments, state.comandas))}</span>
        </div>
      </div>
      ${content}
    </section>
  `;
}

function renderKPIs() {
  const upcoming = upcomingAppointments().length;
  const openOrders = state.comandas.filter((c) => c.status === "open").length;
  const activePros = state.professionals.length;
  const gross = totalRevenue(state.appointments, state.comandas);
  return `
    ${kpiMini("Agendamentos", String(upcoming), "Próximos horários.")}
    ${kpiMini("Comandas abertas", String(openOrders), "Em atendimento.")}
    ${kpiMini("Profissionais", String(activePros), "Equipe cadastrada.")}
    ${kpiMini("Faturamento", money(gross), "Valor bruto geral.")}
  `;
}

function kpiMini(label, value, note) {
  return `<article class="kpi"><div class="label">${label}</div><div class="value">${value}</div><div class="note">${note}</div></article>`;
}

function accordion(title, desc, inner) {
  return `
    <section class="accordion open">
      <button type="button" class="accordion-head" data-action="toggle-accordion"><div style="text-align:left"><strong>${title}</strong><div style="color:var(--muted);font-size:.88rem">${desc}</div></div><span class="badge">Abrir</span></button>
      <div class="accordion-body">${inner}</div>
    </section>
  `;
}

function entityList(entity) {
  const rows = state[entity] || [];
  if (!rows.length) return `<div class="empty">Nenhum item cadastrado ainda.</div>`;
  const textMap = {
    professionals: (x) => `${x.name} · ${x.commissionPercent ?? 0}%`,
    clients: (x) => `${x.name} · ${x.phone || "sem telefone"}`,
    products: (x) => `${x.name} · estoque ${x.quantity ?? 0}`,
    services: (x) => `${x.name} · ${x.durationMinutes ?? 0} min`,
  };
  return `<div class="list">${rows.map((row) => `<div class="item"><div><h3>${escapeHtml(textMap[entity](row))}</h3><p>${escapeHtml(row.preferences || row.birthDate || row.salePrice || "")}</p></div><div class="item-actions"><button class="small-btn" data-action="edit-item" data-type="${entity}" data-id="${row.id}">Editar</button><button class="small-btn" data-action="delete-item" data-type="${entity}" data-id="${row.id}">Remover</button></div></div>`).join("")}</div>`;
}

function renderAppointments(list) {
  if (!list.length) return `<div class="empty">Sem agendamentos para exibir.</div>`;
  return `<div class="list">${list.map((item) => appointmentCard(item)).join("")}</div>`;
}

function appointmentCard(item) {
  const service = byId("services", item.serviceId);
  const professional = byId("professionals", item.professionalId);
  const client = byId("clients", item.clientId);
  return `
    <div class="item">
      <div>
        <h3>${rangeLabel(item)}</h3>
        <p>${escapeHtml(service?.name || "Serviço")} · ${escapeHtml(professional?.name || "Profissional")} · ${escapeHtml(client?.name || item.guestName || "Cliente")}</p>
        <div class="stats-inline" style="margin-top:10px">
          <span class="badge ${statusClass(item)}">${statusBadge(item)}</span>
          <span class="badge">${escapeHtml(paymentLabels[item.paymentMethod] || "Pagamento")}</span>
          ${item.fitIn ? `<span class="badge purple">Encaixe</span>` : ""}
        </div>
      </div>
      <div class="item-actions">
        <button class="small-btn" data-action="open-appointment" data-id="${item.id}">Editar</button>
        <button class="small-btn" data-action="delete-item" data-type="appointments" data-id="${item.id}">Remover</button>
      </div>
    </div>
  `;
}

function renderOrders(list) {
  if (!list.length) return `<div class="empty">Sem comandas no momento.</div>`;
  return `<div class="list">${list.map((item) => orderCard(item)).join("")}</div>`;
}

function orderCard(item) {
  const service = byId("services", item.serviceId);
  const product = byId("products", item.productId);
  const professional = byId("professionals", item.professionalId);
  const client = byId("clients", item.clientId);
  return `
    <div class="item">
      <div>
        <h3>${escapeHtml(item.date)} · ${escapeHtml(service?.name || "Comanda")}</h3>
        <p>${escapeHtml(professional?.name || "Profissional")} · ${escapeHtml(client?.name || item.guestName || "Cliente")}</p>
        <div class="stats-inline" style="margin-top:10px">
          <span class="badge ${orderStatusClass(item.status)}">${orderStatusLabel(item.status)}</span>
          <span class="badge">${escapeHtml(paymentLabels[item.paymentMethod] || "Pagamento")}</span>
          ${product ? `<span class="badge">${escapeHtml(product.name)} x${item.productQty || 1}</span>` : ""}
        </div>
      </div>
      <div class="item-actions">
        <button class="small-btn" data-action="edit-item" data-type="comandas" data-id="${item.id}">Editar</button>
        <button class="small-btn" data-action="finalize-order" data-id="${item.id}">Finalizar</button>
        <button class="small-btn" data-action="cancel-order" data-id="${item.id}">Cancelar</button>
        <button class="small-btn" data-action="delete-item" data-type="comandas" data-id="${item.id}">Remover</button>
      </div>
    </div>
  `;
}

function professionalTimeline(professional, dayAppointments) {
  const blocks = timeBlocksFor(professional, dayAppointments);
  return `
    <section class="card pad strong">
      <div class="section-head">
        <div><h2>${escapeHtml(professional.name)}</h2><p>${escapeHtml(professional.phone || "")} · comissão ${professional.commissionPercent ?? 0}%</p></div>
        <span class="badge">Profissional</span>
      </div>
      <div class="hr"></div>
      <div class="timeline">
        ${blocks.map((block) => `
          <div class="bubble ${block.kind}">
            <strong>${escapeHtml(block.label)}</strong>
            <small>${escapeHtml(block.subtitle)}</small>
            <div style="margin-top:10px">
              ${block.action === "new" ? `<button class="small-btn" data-action="bubble-new" data-date="${state.selectedDate}" data-time="${block.time}" data-professional="${professional.id}">Marcar</button>` : `<button class="small-btn" data-action="bubble-open" data-id="${block.id}">Abrir</button>`}
            </div>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

function timeBlocksFor(professional, dayAppointments) {
  const cfg = state.settings.agenda;
  const start = minutes(cfg.startHour);
  const end = minutes(cfg.endHour);
  const step = Number(cfg.intervalMinutes || 30);
  const occupied = dayAppointments.filter((a) => a.professionalId === professional.id && a.status !== "cancelled");
  const blocks = [];
  for (let current = start; current < end; current += step) {
    const time = timeFromMinutes(current);
    const appt = occupied.find((a) => a.startTime === time);
    if (appt) {
      blocks.push({
        id: appt.id,
        kind: appt.status === "absent" ? "absent" : appt.fitIn ? "fitin" : "busy",
        label: rangeLabel(appt),
        subtitle: `${serviceName(appt.serviceId)} · ${clientName(appt)}`,
        action: "open",
      });
      const endMin = minutes(appt.endTime || appt.startTime);
      current = Math.max(current + step, endMin - step);
      continue;
    }
    blocks.push({
      time,
      kind: isLunch(time, cfg) ? "fitin" : "available",
      label: `${time} ~ ${timeFromMinutes(Math.min(current + step, end))}`,
      subtitle: isLunch(time, cfg) ? "Bloco especial / encaixe" : "Horário disponível",
      action: "new",
    });
  }
  return blocks;
}

function calendarGrid() {
  const y = state.month.getFullYear();
  const m = state.month.getMonth();
  const first = new Date(y, m, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const start = new Date(y, m, 1 - startOffset);
  const today = isoDate(new Date());
  const week = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => `<div class="dow">${d}</div>`).join("");
  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = isoDate(d);
    const cls = ["day", iso === state.selectedDate ? "active" : "", d.getMonth() !== m ? "out" : "", iso === today ? "today" : ""].filter(Boolean).join(" ");
    cells.push(`<button type="button" class="${cls}" data-action="pick-day" data-date="${iso}"><span>${d.getDate()}</span></button>`);
  }
  return `<div class="calendar-grid">${week}${cells.join("")}</div>`;
}

function renderModal() {
  modalRoot.innerHTML = state.modal ? modalMarkup(state.modal) : "";
}

function modalMarkup(modal) {
  if (modal.type === "quick") {
    return wrapModal(`
      <div class="modal-head"><div><h3 class="modal-title">Ações rápidas</h3><p class="modal-sub">Acesso direto aos blocos principais.</p></div><button class="ghost-btn" data-action="close-modal">Fechar</button></div>
      <div class="modal-body"><div class="grid-2"><button class="pill-btn" data-action="set-tab" data-tab="config">Abrir Config</button><button class="soft-btn" data-action="set-tab" data-tab="agenda">Ir para Agenda</button><button class="soft-btn" data-action="new-appointment">Novo Agendamento</button><button class="soft-btn" data-action="new-order">Nova Comanda</button></div></div>
    `);
  }

  if (modal.type === "config") {
    const section = modal.section;
    return wrapModal(`
      <div class="modal-head"><div><h3 class="modal-title">${section === "agenda" ? "Configurar Agenda" : "Configurar Taxas"}</h3><p class="modal-sub">Blocos de configuração central do sistema.</p></div><button class="ghost-btn" data-action="close-modal">Fechar</button></div>
      <div class="modal-body"><form id="configForm">${section === "agenda" ? agendaForm(modal.data) : feesForm(modal.data)}<div class="toolbar" style="margin-top:14px"><button class="pill-btn" type="submit">Salvar</button><button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button></div></form></div>
    `);
  }

  if (modal.type === "crud") {
    const item = modal.item || {};
    return wrapModal(`
      <div class="modal-head"><div><h3 class="modal-title">${item.id ? "Editar" : "Novo"} ${collectionLabels[modal.entity]}</h3><p class="modal-sub">Cadastro simples, rápido e editável.</p></div><button class="ghost-btn" data-action="close-modal">Fechar</button></div>
      <div class="modal-body"><form id="crudForm">${crudForm(modal.entity, item)}<div class="toolbar" style="margin-top:14px"><button class="pill-btn" type="submit">Salvar</button>${item.id ? `<button class="danger-btn" type="button" data-action="delete-current">Remover</button>` : ""}<button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button></div></form></div>
    `);
  }

  if (modal.type === "appointment") {
    const item = modal.item || emptyAppointment(modal.preset || {});
    return wrapModal(`
      <div class="modal-head"><div><h3 class="modal-title">${modal.item ? "Editar agendamento" : "Novo agendamento"}</h3><p class="modal-sub">Evita conflitos e permite encaixe fora do horário.</p></div><button class="ghost-btn" data-action="close-modal">Fechar</button></div>
      <div class="modal-body"><form id="appointmentForm">${appointmentForm(item)}<div class="toolbar" style="margin-top:14px"><button class="pill-btn" type="submit">Salvar agendamento</button>${modal.item ? `<button class="danger-btn" type="button" data-action="delete-current">Remover</button>` : ""}<button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button></div></form></div>
    `);
  }

  if (modal.type === "order") {
    const item = modal.item || emptyOrder();
    return wrapModal(`
      <div class="modal-head"><div><h3 class="modal-title">${modal.item ? "Editar comanda" : "Nova comanda"}</h3><p class="modal-sub">Serviço, produto, pagamento, taxas e parcelamento.</p></div><button class="ghost-btn" data-action="close-modal">Fechar</button></div>
      <div class="modal-body"><form id="orderForm">${orderForm(item)}<div class="toolbar" style="margin-top:14px"><button class="pill-btn" type="submit">Salvar comanda</button>${modal.item ? `<button class="danger-btn" type="button" data-action="delete-current">Remover</button>` : ""}<button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button></div></form></div>
    `);
  }

  return "";
}

function wrapModal(inner) {
  return `<div class="modal-backdrop"><div class="modal card">${inner}</div></div>`;
}

function openQuickModal() { state.modal = { type: "quick" }; render(); }
function openConfigModal(section) { state.modal = { type: "config", section, data: structuredClone(state.settings) }; render(); }
function openCrudModal(entity, item = null) { state.modal = { type: "crud", entity, item }; render(); }
function openAppointmentModal(id = null, preset = {}) { state.modal = { type: "appointment", item: id ? byId("appointments", id) : null, preset }; render(); }
function openOrderModal(id = null) { state.modal = { type: "order", item: id ? byId("comandas", id) : null }; render(); }
function openEdit(entity, id) { if (entity === "appointments") return openAppointmentModal(id); if (entity === "comandas") return openOrderModal(id); return openCrudModal(entity, byId(entity, id)); }
function closeModal() { state.modal = null; render(); }

async function saveConfig(form) {
  const current = structuredClone(state.settings);
  if (state.modal.section === "agenda") {
    current.agenda = {
      startHour: form.startHour.value,
      endHour: form.endHour.value,
      intervalMinutes: Number(form.intervalMinutes.value),
      showLunchBlock: form.showLunchBlock.value === "true",
      lunchStart: form.lunchStart.value,
      lunchEnd: form.lunchEnd.value,
    };
  } else {
    current.fees = {
      pix: feeBlock(form, "pix"),
      dinheiro: feeBlock(form, "dinheiro"),
      debito: feeBlock(form, "debito"),
      credito: feeBlock(form, "credito"),
    };
  }
  await saveSettings(db, current);
  state.modal = null;
}

async function saveCrud(form) {
  const entity = state.modal.entity;
  const item = state.modal.item || {};
  const data = crudPayload(entity, form, item);
  await saveDoc(db, entity, item.id, data);
  state.modal = null;
}

async function saveAppointment(form) {
  const item = state.modal.item || {};
  const service = byId("services", form.serviceId.value);
  const payload = {
    date: form.date.value,
    startTime: form.startTime.value,
    endTime: addMinutes(form.startTime.value, service?.durationMinutes || 60),
    professionalId: form.professionalId.value,
    clientId: form.clientMode.value === "cadastro" ? form.clientId.value : "",
    guestName: form.clientMode.value === "semCadastro" ? form.guestName.value.trim() : "",
    serviceId: form.serviceId.value,
    productId: form.productId.value,
    status: form.status.value,
    fitIn: form.fitIn.checked,
    paymentMethod: form.paymentMethod.value,
    installments: Number(form.installments.value),
    feePayer: form.feePayer.value,
    notes: form.notes.value,
  };
  if (!payload.professionalId || !payload.serviceId) return alert("Escolha um profissional e um serviço.");
  if (payload.clientId === "" && !payload.guestName && form.clientMode.value === "semCadastro") return alert("Informe o nome do cliente sem cadastro.");
  if (hasConflict(payload, item.id) && !payload.fitIn) {
    const ok = confirm("Existe conflito de horário com o mesmo profissional. Deseja salvar mesmo assim?");
    if (!ok) return;
  }
  await saveDoc(db, "appointments", item.id, payload);
  state.modal = null;
}

async function saveOrder(form) {
  const item = state.modal.item || {};
  const payload = {
    date: form.date.value,
    professionalId: form.professionalId.value,
    clientId: form.clientId.value,
    guestName: form.guestName.value.trim(),
    serviceId: form.serviceId.value,
    productId: form.productId.value,
    productQty: Number(form.productQty.value),
    status: form.status.value,
    paymentMethod: form.paymentMethod.value,
    installments: Number(form.installments.value),
    feePayer: form.feePayer.value,
    notes: form.notes.value,
  };
  await saveDoc(db, "comandas", item.id, payload);
  state.modal = null;
}

async function removeCurrent() {
  const modal = state.modal;
  if (!modal) return;
  if (!confirm("Remover este item?")) return;
  if (modal.type === "crud" && modal.item) await removeDoc(db, modal.entity, modal.item.id);
  if (modal.type === "appointment" && modal.item) await removeDoc(db, "appointments", modal.item.id);
  if (modal.type === "order" && modal.item) await removeDoc(db, "comandas", modal.item.id);
  state.modal = null;
}

async function patchOrder(id, status) {
  const row = byId("comandas", id);
  if (!row) return;
  await saveDoc(db, "comandas", id, { ...row, status });
}

function crudForm(entity, item) {
  if (entity === "professionals") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${attr(item.name)}"></div>
      <div class="field"><label>Telefone</label><input class="input" name="phone" value="${attr(item.phone)}"></div>
      <div class="field"><label>Data de nascimento</label><input class="input" name="birthDate" type="date" value="${attr(item.birthDate)}"></div>
      <div class="field"><label>Comissão (%)</label><input class="input" name="commissionPercent" type="number" min="0" max="100" step="0.01" value="${item.commissionPercent ?? 0}"></div>
    </div>`;
  if (entity === "clients") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${attr(item.name)}"></div>
      <div class="field"><label>Telefone</label><input class="input" name="phone" value="${attr(item.phone)}"></div>
      <div class="field"><label>Data de nascimento</label><input class="input" name="birthDate" type="date" value="${attr(item.birthDate)}"></div>
      <div class="field full"><label>Preferências</label><textarea class="input" name="preferences">${escapeHtml(item.preferences || "")}</textarea></div>
    </div>`;
  if (entity === "products") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${attr(item.name)}"></div>
      <div class="field"><label>Quantidade</label><input class="input" name="quantity" type="number" min="0" step="1" value="${item.quantity ?? 0}"></div>
      <div class="field"><label>Valor de compra</label><input class="input" name="buyPrice" type="number" min="0" step="0.01" value="${item.buyPrice ?? 0}"></div>
      <div class="field"><label>Valor de venda</label><input class="input" name="salePrice" type="number" min="0" step="0.01" value="${item.salePrice ?? 0}"></div>
      <div class="field"><label>Comissão (R$)</label><input class="input" name="commissionValue" type="number" min="0" step="0.01" value="${item.commissionValue ?? 0}"></div>
    </div>`;
  if (entity === "services") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${attr(item.name)}"></div>
      <div class="field"><label>Duração (min)</label><input class="input" name="durationMinutes" type="number" min="5" step="5" value="${item.durationMinutes ?? 30}"></div>
      <div class="field"><label>Preço</label><input class="input" name="price" type="number" min="0" step="0.01" value="${item.price ?? 0}"></div>
    </div>`;
  return `<div class="empty">Modelo indisponível.</div>`;
}

function appointmentForm(item) {
  return `
    <div class="form-grid">
      <div class="field"><label>Data</label><input class="input" name="date" type="date" value="${attr(item.date || state.selectedDate)}"></div>
      <div class="field"><label>Horário inicial</label><input class="input" name="startTime" type="time" value="${attr(item.startTime || "09:00")}"></div>
      <div class="field"><label>Horário final</label><input class="input" name="endTime" type="time" value="${attr(item.endTime || "10:00")}"></div>
      <div class="field"><label>Profissional</label>${selectField("professionalId", state.professionals, item.professionalId, true)}</div>
      <div class="field"><label>Modo do cliente</label><select class="input" name="clientMode"><option value="cadastro" ${item.guestName ? "" : "selected"}>Cliente cadastrado</option><option value="semCadastro" ${item.guestName ? "selected" : ""}>Cliente sem cadastro</option></select></div>
      <div class="field"><label>Cliente cadastrado</label>${selectField("clientId", state.clients, item.clientId, false)}</div>
      <div class="field full"><label>Nome do cliente sem cadastro</label><input class="input" name="guestName" value="${attr(item.guestName || "")}" placeholder="Atendimento avulso"></div>
      <div class="field"><label>Serviço</label>${selectField("serviceId", state.services, item.serviceId, true)}</div>
      <div class="field"><label>Produto</label>${selectField("productId", [{id:"", name:"Sem produto"}, ...state.products], item.productId || "", false)}</div>
      <div class="field"><label>Status</label>${statusSelect(item.status || "scheduled")}</div>
      <div class="field"><label>Forma de pagamento</label>${paymentSelect(item.paymentMethod || "pix")}</div>
      <div class="field"><label>Parcelas</label><input class="input" name="installments" type="number" min="1" step="1" value="${item.installments ?? 1}"></div>
      <div class="field"><label>Taxa assume</label><select class="input" name="feePayer"><option value="cliente" ${item.feePayer === "cliente" ? "selected" : ""}>Cliente</option><option value="empresa" ${item.feePayer !== "cliente" ? "selected" : ""}>Empresa</option></select></div>
      <div class="field"><label>Encaixe fora do expediente</label><label class="badge" style="justify-content:flex-start"><input type="checkbox" name="fitIn" ${item.fitIn ? "checked" : ""}> Ativar encaixe</label></div>
      <div class="field full"><label>Observações</label><textarea class="input" name="notes">${escapeHtml(item.notes || "")}</textarea></div>
    </div>`;
}

function orderForm(item) {
  return `
    <div class="form-grid">
      <div class="field"><label>Data</label><input class="input" name="date" type="date" value="${attr(item.date || state.selectedDate)}"></div>
      <div class="field"><label>Profissional</label>${selectField("professionalId", state.professionals, item.professionalId, true)}</div>
      <div class="field"><label>Cliente</label>${selectField("clientId", state.clients, item.clientId, false)}</div>
      <div class="field"><label>Cliente avulso</label><input class="input" name="guestName" value="${attr(item.guestName || "")}" placeholder="Opcional"></div>
      <div class="field"><label>Serviço</label>${selectField("serviceId", state.services, item.serviceId, true)}</div>
      <div class="field"><label>Produto</label>${selectField("productId", [{id:"", name:"Sem produto"}, ...state.products], item.productId || "", false)}</div>
      <div class="field"><label>Qtd. produto</label><input class="input" name="productQty" type="number" min="1" step="1" value="${item.productQty ?? 1}"></div>
      <div class="field"><label>Status</label>${orderStatusSelect(item.status || "open")}</div>
      <div class="field"><label>Pagamento</label>${paymentSelect(item.paymentMethod || "pix")}</div>
      <div class="field"><label>Parcelas</label><input class="input" name="installments" type="number" min="1" step="1" value="${item.installments ?? 1}"></div>
      <div class="field"><label>Taxa assume</label><select class="input" name="feePayer"><option value="cliente" ${item.feePayer === "cliente" ? "selected" : ""}>Cliente</option><option value="empresa" ${item.feePayer !== "cliente" ? "selected" : ""}>Empresa</option></select></div>
      <div class="field full"><label>Observações</label><textarea class="input" name="notes">${escapeHtml(item.notes || "")}</textarea></div>
    </div>`;
}

function agendaForm(data) {
  return `
    <div class="grid-2">
      <div class="field"><label>Início do expediente</label><input class="input" name="startHour" type="time" value="${data.agenda.startHour}"></div>
      <div class="field"><label>Término do expediente</label><input class="input" name="endHour" type="time" value="${data.agenda.endHour}"></div>
      <div class="field"><label>Intervalo entre horários (min)</label><input class="input" name="intervalMinutes" type="number" min="5" step="5" value="${data.agenda.intervalMinutes}"></div>
      <div class="field"><label>Ativar bloco de almoço</label><select class="input" name="showLunchBlock"><option value="true" ${data.agenda.showLunchBlock ? "selected" : ""}>Sim</option><option value="false" ${!data.agenda.showLunchBlock ? "selected" : ""}>Não</option></select></div>
      <div class="field"><label>Almoço começa</label><input class="input" name="lunchStart" type="time" value="${data.agenda.lunchStart}"></div>
      <div class="field"><label>Almoço termina</label><input class="input" name="lunchEnd" type="time" value="${data.agenda.lunchEnd}"></div>
    </div>`;
}

function feesForm(data) {
  return `<div class="grid-2">${feeBlock("pix", "Pix", data.fees.pix)}${feeBlock("dinheiro", "Dinheiro", data.fees.dinheiro)}${feeBlock("debito", "Débito", data.fees.debito)}${feeBlock("credito", "Crédito", data.fees.credito)}</div>`;
}

function feeBlock(key, label, item) {
  return `
    <section class="card pad strong">
      <div class="section-head"><div><h2 style="font-size:1rem">${label}</h2><p>Taxa, repasse e parcelamento.</p></div></div>
      <div class="hr"></div>
      <div class="form-grid">
        <div class="field"><label>Taxa (%)</label><input class="input" name="${key}_rate" type="number" step="0.01" value="${item.rate}"></div>
        <div class="field"><label>Quem assume</label><select class="input" name="${key}_pass"><option value="cliente" ${item.passedToClient ? "selected" : ""}>Cliente</option><option value="empresa" ${!item.passedToClient ? "selected" : ""}>Empresa</option></select></div>
        <div class="field"><label>Máx. parcelas</label><input class="input" name="${key}_installments" type="number" min="1" step="1" value="${item.installments}"></div>
        <div class="field"><label>Taxa por parcela (%)</label><input class="input" name="${key}_installmentRate" type="number" step="0.01" value="${item.installmentRate}"></div>
      </div>
    </section>`;
}

function selectField(name, list, selected, required = false) {
  return `<select class="input" name="${name}" ${required ? "required" : ""}><option value="">Selecione</option>${list.map((item) => `<option value="${item.id}" ${selected === item.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select>`;
}

function paymentSelect(selected) {
  return `<select class="input" name="paymentMethod">${Object.entries(paymentLabels).map(([key, label]) => `<option value="${key}" ${selected === key ? "selected" : ""}>${label}</option>`).join("")}</select>`;
}

function statusSelect(selected) {
  return `<select class="input" name="status">${["scheduled", "done", "absent", "cancelled"].map((key) => `<option value="${key}" ${selected === key ? "selected" : ""}>${statusLabels[key]}</option>`).join("")}</select>`;
}

function orderStatusSelect(selected) {
  return `<select class="input" name="status">${["open", "finalized", "cancelled"].map((key) => `<option value="${key}" ${selected === key ? "selected" : ""}>${statusLabels[key]}</option>`).join("")}</select>`;
}

function saveFormCommon(form) { return new FormData(form); }

function crudPayload(entity, form, item) {
  if (entity === "professionals") return { name: form.name.value, phone: form.phone.value, birthDate: form.birthDate.value, commissionPercent: Number(form.commissionPercent.value), updatedAt: nowISO(), createdAt: item.createdAt || nowISO() };
  if (entity === "clients") return { name: form.name.value, phone: form.phone.value, birthDate: form.birthDate.value, preferences: form.preferences.value, updatedAt: nowISO(), createdAt: item.createdAt || nowISO() };
  if (entity === "products") return { name: form.name.value, quantity: Number(form.quantity.value), buyPrice: Number(form.buyPrice.value), salePrice: Number(form.salePrice.value), commissionValue: Number(form.commissionValue.value), updatedAt: nowISO(), createdAt: item.createdAt || nowISO() };
  if (entity === "services") return { name: form.name.value, durationMinutes: Number(form.durationMinutes.value), price: Number(form.price.value), updatedAt: nowISO(), createdAt: item.createdAt || nowISO() };
  return {};
}

function feeBlockValue(form, key) {
  return { rate: Number(form[`${key}_rate`].value), passedToClient: form[`${key}_pass`].value === "cliente", installments: Number(form[`${key}_installments`].value), installmentRate: Number(form[`${key}_installmentRate`].value) };
}

function feeBlock(form, key) { return feeBlockValue(form, key); }

function normalizeSettings(data) {
  return {
    agenda: { ...SETTINGS_DEFAULTS.agenda, ...(data.agenda || {}) },
    fees: { ...SETTINGS_DEFAULTS.fees, ...(data.fees || {}) },
  };
}

function byId(entity, id) { return (state[entity] || []).find((item) => item.id === id); }
function serviceName(id) { return byId("services", id)?.name || "Serviço"; }
function clientName(item) { return byId("clients", item.clientId)?.name || item.guestName || "Cliente"; }
function upcomingAppointments() { const today = isoDate(new Date()); return [...state.appointments].filter((a) => a.status !== "cancelled" && a.date >= today).sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)); }
function recentAppointments() { return [...state.appointments].sort((a, b) => compareDates(b.updatedAt, a.updatedAt)); }
function appointmentsForDate(date) { return [...state.appointments].filter((a) => a.date === date); }
function financeRange(days) { const end = isoDate(new Date()); const start = new Date(); start.setDate(start.getDate() - (days - 1)); return { start: isoDate(start), end }; }
function between(date, start, end) { return date >= start && date <= end; }
function totalRevenue(appointments, orders) { return [...appointments, ...orders].reduce((sum, item) => sum + rowRevenue(item), 0); }
function totalCommission(appointments, orders) { return [...appointments, ...orders].reduce((sum, item) => sum + rowCommission(item), 0); }
function totalFees(appointments, orders) { return [...appointments, ...orders].reduce((sum, item) => sum + rowFee(item), 0); }
function breakdownByProfessional(appointments, orders) { const map = new Map(state.professionals.map((p) => [p.id, { name: p.name, revenue: 0, commission: 0, count: 0 }])); [...appointments, ...orders].forEach((item) => { const row = map.get(item.professionalId); if (!row) return; row.count += 1; row.revenue += rowRevenue(item); row.commission += rowCommission(item); }); return [...map.values()].sort((a, b) => b.revenue - a.revenue); }
function rowRevenue(item) { const service = byId("services", item.serviceId); const product = byId("products", item.productId); return (service?.price || 0) + ((product?.salePrice || 0) * (item.productQty || 1)); }
function rowCommission(item) { const service = byId("services", item.serviceId); const professional = byId("professionals", item.professionalId); const product = byId("products", item.productId); return (service?.price || 0) * ((professional?.commissionPercent || 0) / 100) + ((product?.commissionValue || 0) * (item.productQty || 1)); }
function rowFee(item) { const fee = state.settings.fees[item.paymentMethod] || SETTINGS_DEFAULTS.fees[item.paymentMethod]; const gross = rowRevenue(item); const rate = Number(fee.rate || 0) / 100; const installmentRate = Number(fee.installmentRate || 0) / 100; return gross * rate + gross * installmentRate * Math.max((item.installments || 1) - 1, 0); }
function hasConflict(payload, currentId = null) { const start = minutes(payload.startTime); const end = minutes(payload.endTime); return state.appointments.some((item) => { if (item.id === currentId) return false; if (item.status === "cancelled") return false; if (item.professionalId !== payload.professionalId) return false; if (item.date !== payload.date) return false; const s = minutes(item.startTime); const e = minutes(item.endTime || item.startTime); return start < e && end > s; }); }
function statusClass(item) { if (item.fitIn) return "purple"; if (item.status === "absent") return "red"; if (item.status === "done" || item.status === "scheduled") return "orange"; return "green"; }
function statusBadge(item) { if (item.fitIn) return "Encaixe"; return statusLabels[item.status] || "Disponível"; }
function orderStatusClass(status) { if (status === "finalized") return "green"; if (status === "cancelled") return "red"; return "orange"; }
function orderStatusLabel(status) { return statusLabels[status] || "Em aberto"; }
function rangeLabel(item) { return `${item.startTime} ~ ${item.endTime || item.startTime}`; }
function money(value) { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0)); }
function timeBlocksFor(professional, dayAppointments) { const cfg = state.settings.agenda; const start = minutes(cfg.startHour); const end = minutes(cfg.endHour); const step = Number(cfg.intervalMinutes || 30); const occupied = dayAppointments.filter((a) => a.professionalId === professional.id && a.status !== "cancelled"); const blocks = []; for (let current = start; current < end; current += step) { const time = timeFromMinutes(current); const appt = occupied.find((a) => a.startTime === time); if (appt) { blocks.push({ id: appt.id, kind: appt.status === "absent" ? "absent" : appt.fitIn ? "fitin" : "busy", label: rangeLabel(appt), subtitle: `${serviceName(appt.serviceId)} · ${clientName(appt)}`, action: "open" }); const endMin = minutes(appt.endTime || appt.startTime); current = Math.max(current + step, endMin - step); continue; } blocks.push({ time, kind: isLunch(time, cfg) ? "fitin" : "available", label: `${time} ~ ${timeFromMinutes(Math.min(current + step, end))}`, subtitle: isLunch(time, cfg) ? "Bloco especial / encaixe" : "Horário disponível", action: "new" }); } return blocks; }
function isLunch(time, cfg) { if (!cfg.showLunchBlock) return false; return time >= cfg.lunchStart && time < cfg.lunchEnd; }
function minutes(time) { const [h, m] = String(time || "00:00").split(":").map(Number); return h * 60 + (m || 0); }
function timeFromMinutes(total) { const h = Math.floor(total / 60); const m = total % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; }
function addMinutes(time, add) { return timeFromMinutes(minutes(time) + Number(add || 0)); }
function isoDate(date) { const d = new Date(date); const y = d.getFullYear(); const m = String(d.getMonth() + 1).padStart(2, "0"); const day = String(d.getDate()).padStart(2, "0"); return `${y}-${m}-${day}`; }
function startOfMonth(date) { return new Date(date.getFullYear(), date.getMonth(), 1); }
function addMonths(date, delta) { return new Date(date.getFullYear(), date.getMonth() + delta, 1); }
function addDays(dateString, delta) { const d = new Date(`${dateString}T12:00:00`); d.setDate(d.getDate() + delta); return isoDate(d); }
function compareDates(a, b) { const aa = String(a || ""); const bb = String(b || ""); return aa.localeCompare(bb); }
function monthLabel(date) { return date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); }
function escapeHtml(value) { return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;"); }
function attr(value) { return escapeHtml(value); }
