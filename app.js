import { onCollection, upsertRecord, deleteRecord, patchRecord, getFirebaseState, getConfigDefaults, cloneDeep } from "./store.js";

const state = {
  tab: "home",
  selectedDate: localISODate(new Date()),
  selectedProfessional: "all",
  selectedMonth: new Date(),
  modal: null,
  configs: getConfigDefaults(),
  professionals: [],
  clients: [],
  services: [],
  products: [],
  appointments: [],
  comandas: [],
  firebaseReady: getFirebaseState(),
};

const root = document.getElementById("viewRoot");
const modalRoot = document.getElementById("modalRoot");
const status = document.getElementById("firebaseStatus");
const fab = document.getElementById("fabButton");

const COLLECTION_LABEL = {
  professionals: "Profissionais",
  clients: "Clientes",
  services: "Serviços",
  products: "Produtos",
  appointments: "Agenda",
  comandas: "Comandas",
};

const paymentLabels = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  debito: "Débito",
  credito: "Crédito",
};

bootstrap();

function bootstrap() {
  bindNav();
  bindFab();
  bindGlobalShortcuts();
  subscribeAll();
  updateStatus();
  render();
}

function subscribeAll() {
  onCollection("configs", (value) => {
    state.configs = mergeConfigs(getConfigDefaults(), value || {});
    render();
  });
  ["professionals", "clients", "services", "products", "appointments", "comandas"].forEach((name) => {
    onCollection(name, (value) => {
      state[name] = Array.isArray(value) ? value : [];
      render();
    });
  });
}

function mergeConfigs(base, extra) {
  return {
    agenda: { ...base.agenda, ...(extra?.agenda || {}) },
    fees: { ...base.fees, ...(extra?.fees || {}) },
  };
}

function bindNav() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setTab(btn.dataset.tab);
    });
  });
}

function bindFab() {
  fab.addEventListener("click", () => {
    if (state.tab === "agenda") openAppointmentModal();
    else if (state.tab === "comandas") openOrderModal();
    else if (state.tab === "config") openQuickConfigMenu();
    else setTab("agenda");
  });
}

function bindGlobalShortcuts() {
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
  });
}

function updateStatus() {
  status.textContent = state.firebaseReady ? "Firebase + Firestore ativo" : "Modo local demonstrativo";
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === tab));
  render();
}

function render() {
  updateStatus();
  root.innerHTML = "";
  if (state.tab === "home") root.appendChild(renderHome());
  if (state.tab === "agenda") root.appendChild(renderAgenda());
  if (state.tab === "comandas") root.appendChild(renderComandas());
  if (state.tab === "financeiro") root.appendChild(renderFinance());
  if (state.tab === "config") root.appendChild(renderConfig());
  renderModal();
  wireCommonActions();
}

function wireCommonActions() {
  document.querySelectorAll("[data-action='open-professional']").forEach((el) => el.onclick = () => openCrudModal("professionals"));
  document.querySelectorAll("[data-action='open-client']").forEach((el) => el.onclick = () => openCrudModal("clients"));
  document.querySelectorAll("[data-action='open-service']").forEach((el) => el.onclick = () => openCrudModal("services"));
  document.querySelectorAll("[data-action='open-product']").forEach((el) => el.onclick = () => openCrudModal("products"));
  document.querySelectorAll("[data-action='open-fees']").forEach((el) => el.onclick = () => openConfigModal("fees"));
  document.querySelectorAll("[data-action='open-agenda-config']").forEach((el) => el.onclick = () => openConfigModal("agenda"));
  document.querySelectorAll("[data-action='new-appointment']").forEach((el) => el.onclick = () => openAppointmentModal(null, {
    date: el.dataset.date || state.selectedDate,
    startTime: el.dataset.time || '09:00',
    professionalId: el.dataset.professional || state.professionals[0]?.id || '',
  }));
  document.querySelectorAll("[data-action='new-order']").forEach((el) => el.onclick = () => openOrderModal());
  document.querySelectorAll("[data-action='edit-item']").forEach((el) => el.onclick = () => openEditByAction(el.dataset.type, el.dataset.id));
  document.querySelectorAll("[data-action='delete-item']").forEach((el) => el.onclick = () => confirmDelete(el.dataset.type, el.dataset.id));
  document.querySelectorAll("[data-action='set-tab']").forEach((el) => el.onclick = () => setTab(el.dataset.tab));
  document.querySelectorAll("[data-action='toggle-accordion']").forEach((el) => el.onclick = () => toggleAccordion(el.closest(".accordion")));
  document.querySelectorAll("[data-action='prev-month']").forEach((el) => el.onclick = () => shiftMonth(-1));
  document.querySelectorAll("[data-action='next-month']").forEach((el) => el.onclick = () => shiftMonth(1));
  document.querySelectorAll("[data-action='prev-day']").forEach((el) => el.onclick = () => shiftDay(-1));
  document.querySelectorAll("[data-action='next-day']").forEach((el) => el.onclick = () => shiftDay(1));
  document.querySelectorAll("[data-action='pick-day']").forEach((el) => el.onclick = () => {
    state.selectedDate = el.dataset.date;
    render();
  });
  document.querySelectorAll("[data-action='select-professional']").forEach((el) => el.onchange = (e) => {
    state.selectedProfessional = e.target.value;
    render();
  });
  document.querySelectorAll("[data-action='bubble-click']").forEach((el) => el.onclick = () => openAppointmentModal(el.dataset.id));
  document.querySelectorAll("[data-action='finalize-order']").forEach((el) => el.onclick = () => finalizeOrder(el.dataset.id));
  document.querySelectorAll("[data-action='cancel-order']").forEach((el) => el.onclick = () => cancelOrder(el.dataset.id));
  document.querySelectorAll("[data-action='close-modal']").forEach((el) => el.onclick = closeModal);
}

function toggleAccordion(node) {
  node.classList.toggle("open");
}

function shiftMonth(delta) {
  const d = new Date(state.selectedMonth);
  d.setMonth(d.getMonth() + delta);
  state.selectedMonth = d;
  render();
}

function shiftDay(delta) {
  const d = new Date(state.selectedDate + "T12:00:00");
  d.setDate(d.getDate() + delta);
  state.selectedDate = localISODate(d);
  render();
}

function openQuickConfigMenu() {
  state.modal = {
    type: "quick-menu",
    title: "Atalhos de configuração",
    subtitle: "Acesse os blocos principais de cadastro e parâmetros.",
  };
  render();
}

function openConfigModal(section) {
  state.modal = {
    type: "config",
    section,
    title: section === "agenda" ? "Configurar Agenda" : "Configurar Taxas",
    subtitle: section === "agenda"
      ? "Horário de início, término, intervalo e encaixes."
      : "Taxas de pagamento, repasse ao cliente e parcelamento.",
    data: cloneDeep(state.configs[section] || {}),
  };
  render();
}

function openCrudModal(type, item = null) {
  state.modal = {
    type: "crud",
    entity: type,
    item,
    title: item ? `Editar ${COLLECTION_LABEL[type]}` : `Novo ${COLLECTION_LABEL[type]}`,
    subtitle: item ? "Edite, salve ou remova este registro." : "Cadastre um novo registro com layout limpo.",
  };
  render();
}

function openAppointmentModal(id = null, preset = {}) {
  const item = id ? state.appointments.find((a) => a.id === id) : null;
  state.modal = {
    type: "appointment",
    item,
    preset,
    title: item ? "Editar agendamento" : "Novo agendamento",
    subtitle: "Escolha cliente, profissional, serviço e a regra da ocupação.",
  };
  render();
}

function openOrderModal(id = null) {
  const item = id ? state.comandas.find((o) => o.id === id) : null;
  state.modal = {
    type: "order",
    item,
    title: item ? "Editar comanda" : "Nova comanda",
    subtitle: "Inclua serviço, produto, pagamento e taxa de forma prática.",
  };
  render();
}

async function openEditByAction(type, id) {
  const item = findItem(type, id);
  if (type === "appointments") return openAppointmentModal(id);
  if (type === "comandas") return openOrderModal(id);
  return openCrudModal(type, item);
}

async function confirmDelete(type, id) {
  const label = type === "appointments" ? "agendamento" : type === "comandas" ? "comanda" : "registro";
  if (!confirm(`Remover este ${label}?`)) return;
  await deleteRecord(type, id);
}

async function finalizeOrder(id) {
  await patchRecord("comandas", id, { status: "finalized" });
}

async function cancelOrder(id) {
  await patchRecord("comandas", id, { status: "cancelled" });
}

function closeModal() {
  state.modal = null;
  render();
}

function renderModal() {
  modalRoot.innerHTML = "";
  if (!state.modal) return;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeModal();
  });

  const modal = document.createElement("div");
  modal.className = "modal";
  modal.innerHTML = modalTemplate();
  backdrop.appendChild(modal);
  modalRoot.appendChild(backdrop);
  wireModalActions(modal);
}

function modalTemplate() {
  const modal = state.modal;
  if (modal.type === "quick-menu") {
    return `
      <div class="modal-head">
        <div>
          <h3 class="modal-title">${modal.title}</h3>
          <p class="modal-sub">${modal.subtitle}</p>
        </div>
        <button class="ghost-btn" data-action="close-modal">Fechar</button>
      </div>
      <div class="modal-body">
        <div class="grid-2">
          <button class="pill-btn" data-action="set-tab" data-tab="config">Abrir Config</button>
          <button class="soft-btn" data-action="set-tab" data-tab="agenda">Ir para Agenda</button>
          <button class="soft-btn" data-action="new-appointment">Novo Agendamento</button>
          <button class="soft-btn" data-action="new-order">Nova Comanda</button>
        </div>
      </div>
    `;
  }

  if (modal.type === "config") {
    return `
      <div class="modal-head">
        <div>
          <h3 class="modal-title">${modal.title}</h3>
          <p class="modal-sub">${modal.subtitle}</p>
        </div>
        <button class="ghost-btn" data-action="close-modal">Fechar</button>
      </div>
      <div class="modal-body">
        <form id="configForm" class="tabs-wrap">
          ${modal.section === "agenda" ? agendaConfigFields(modal.data) : feeConfigFields(modal.data)}
          <div class="toolbar">
            <button class="pill-btn" type="submit">Salvar configuração</button>
            <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
          </div>
        </form>
      </div>
    `;
  }

  if (modal.type === "crud") {
    const { entity, item } = modal;
    return `
      <div class="modal-head">
        <div>
          <h3 class="modal-title">${modal.title}</h3>
          <p class="modal-sub">${modal.subtitle}</p>
        </div>
        <button class="ghost-btn" data-action="close-modal">Fechar</button>
      </div>
      <div class="modal-body">
        <form id="crudForm" class="tabs-wrap">
          ${crudFields(entity, item)}
          <div class="toolbar">
            <button class="pill-btn" type="submit">Salvar</button>
            ${item ? `<button class="danger-btn" type="button" id="deleteDirect">Remover</button>` : ""}
            <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
          </div>
        </form>
      </div>
    `;
  }

  if (modal.type === "appointment") {
    const appointment = modal.item || buildEmptyAppointment(modal.preset);
    return `
      <div class="modal-head">
        <div>
          <h3 class="modal-title">${modal.title}</h3>
          <p class="modal-sub">${modal.subtitle}</p>
        </div>
        <button class="ghost-btn" data-action="close-modal">Fechar</button>
      </div>
      <div class="modal-body">
        <form id="appointmentForm" class="tabs-wrap">
          ${appointmentFields(appointment)}
          <div class="toolbar">
            <button class="pill-btn" type="submit">Salvar agendamento</button>
            ${modal.item ? `<button class="danger-btn" type="button" id="deleteDirect">Cancelar/agendar remover</button>` : ""}
            <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
          </div>
        </form>
      </div>
    `;
  }

  if (modal.type === "order") {
    const order = modal.item || buildEmptyOrder();
    return `
      <div class="modal-head">
        <div>
          <h3 class="modal-title">${modal.title}</h3>
          <p class="modal-sub">${modal.subtitle}</p>
        </div>
        <button class="ghost-btn" data-action="close-modal">Fechar</button>
      </div>
      <div class="modal-body">
        <form id="orderForm" class="tabs-wrap">
          ${orderFields(order)}
          <div class="toolbar">
            <button class="pill-btn" type="submit">Salvar comanda</button>
            ${modal.item ? `<button class="danger-btn" type="button" id="deleteDirect">Remover</button>` : ""}
            <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
          </div>
        </form>
      </div>
    `;
  }

  return "";
}

function wireModalActions(modalEl) {
  modalEl.querySelectorAll("[data-action='close-modal']").forEach((el) => el.onclick = closeModal);
  const configForm = modalEl.querySelector("#configForm");
  if (configForm) configForm.addEventListener("submit", saveConfig);
  const crudForm = modalEl.querySelector("#crudForm");
  if (crudForm) crudForm.addEventListener("submit", saveCrud);
  const appointmentForm = modalEl.querySelector("#appointmentForm");
  if (appointmentForm) appointmentForm.addEventListener("submit", saveAppointment);
  const orderForm = modalEl.querySelector("#orderForm");
  if (orderForm) orderForm.addEventListener("submit", saveOrder);
  const deleteDirect = modalEl.querySelector("#deleteDirect");
  if (deleteDirect) deleteDirect.addEventListener("click", deleteCurrent);
  modalEl.querySelectorAll("[data-action='set-tab']").forEach((el) => el.onclick = () => {
    closeModal();
    setTab(el.dataset.tab);
  });
  modalEl.querySelectorAll("[data-action='new-appointment']").forEach((el) => el.onclick = () => {
    closeModal();
    openAppointmentModal();
  });
  modalEl.querySelectorAll("[data-action='new-order']").forEach((el) => el.onclick = () => {
    closeModal();
    openOrderModal();
  });
}

async function deleteCurrent() {
  if (!state.modal) return;
  const current = state.modal;
  if (current.type === "crud" && current.item) {
    await deleteRecord(current.entity, current.item.id);
    closeModal();
  }
  if (current.type === "appointment" && current.item) {
    await deleteRecord("appointments", current.item.id);
    closeModal();
  }
  if (current.type === "order" && current.item) {
    await deleteRecord("comandas", current.item.id);
    closeModal();
  }
}

async function saveConfig(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const section = state.modal.section;
  if (section === "agenda") {
    const data = {
      startHour: form.startHour.value,
      endHour: form.endHour.value,
      intervalMinutes: Number(form.intervalMinutes.value),
      showLunchBlock: form.showLunchBlock.checked,
      lunchStart: form.lunchStart.value,
      lunchEnd: form.lunchEnd.value,
    };
    await upsertRecord("configs", "agenda", { agenda: data, fees: state.configs.fees });
  } else {
    const data = {
      pix: feeBlock(form, "pix"),
      dinheiro: feeBlock(form, "dinheiro"),
      debito: feeBlock(form, "debito"),
      credito: feeBlock(form, "credito"),
    };
    await upsertRecord("configs", "fees", { agenda: state.configs.agenda, fees: data });
  }
  closeModal();
}

function feeBlock(form, key) {
  return {
    rate: Number(form[`${key}_rate`].value),
    passedToClient: form[`${key}_pass`].value === "cliente",
    installments: Number(form[`${key}_installments`].value),
    installmentRate: Number(form[`${key}_installmentRate`].value),
  };
}

async function saveCrud(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const entity = state.modal.entity;
  const item = state.modal.item || {};
  const payload = crudPayload(entity, form, item);
  await upsertRecord(entity, item.id, payload);
  closeModal();
}

async function saveAppointment(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const item = state.modal.item || {};
  const payload = appointmentPayload(form, item);
  if (!payload) return;
  const service = state.services.find((s) => s.id === payload.serviceId);
  payload.endTime = addMinutes(payload.startTime, service?.durationMinutes || 60);
  payload.date = payload.date || state.selectedDate;

  const conflict = hasConflict(payload, item.id);
  if (conflict && !payload.fitIn) {
    const ok = confirm("Este horário conflita com outro agendamento do mesmo profissional. Deseja salvar mesmo assim?");
    if (!ok) return;
  }

  await upsertRecord("appointments", item.id, payload);
  closeModal();
}

async function saveOrder(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const item = state.modal.item || {};
  const payload = orderPayload(form, item);
  await upsertRecord("comandas", item.id, payload);
  closeModal();
}

function crudPayload(entity, form, item) {
  if (entity === "professionals") {
    return {
      name: form.name.value,
      phone: form.phone.value,
      birthDate: form.birthDate.value,
      commissionPercent: Number(form.commissionPercent.value),
      createdAt: item.createdAt || new Date().toISOString(),
    };
  }
  if (entity === "clients") {
    return {
      name: form.name.value,
      phone: form.phone.value,
      birthDate: form.birthDate.value,
      preferences: form.preferences.value,
      createdAt: item.createdAt || new Date().toISOString(),
    };
  }
  if (entity === "services") {
    return {
      name: form.name.value,
      durationMinutes: Number(form.durationMinutes.value),
      price: Number(form.price.value),
      createdAt: item.createdAt || new Date().toISOString(),
    };
  }
  if (entity === "products") {
    return {
      name: form.name.value,
      quantity: Number(form.quantity.value),
      buyPrice: Number(form.buyPrice.value),
      salePrice: Number(form.salePrice.value),
      commissionValue: Number(form.commissionValue.value),
      createdAt: item.createdAt || new Date().toISOString(),
    };
  }
  return {};
}

function appointmentPayload(form, item) {
  const professionalId = form.professionalId.value;
  const serviceId = form.serviceId.value;
  const clientId = form.clientMode.value === "cadastro" ? form.clientId.value : "";
  const guestName = form.clientMode.value === "semCadastro" ? form.guestName.value.trim() : "";
  if (!professionalId || !serviceId) {
    alert("Escolha um profissional e um serviço.");
    return null;
  }
  if (form.clientMode.value === "semCadastro" && !guestName) {
    alert("Informe o nome do cliente sem cadastro.");
    return null;
  }
  return {
    date: form.date.value,
    startTime: form.startTime.value,
    endTime: form.endTime.value,
    professionalId,
    serviceId,
    clientId,
    guestName,
    productId: form.productId.value,
    status: form.status.value,
    fitIn: form.fitIn.checked,
    paymentMethod: form.paymentMethod.value,
    installments: Number(form.installments.value),
    feePayer: form.feePayer.value,
    notes: form.notes.value,
    createdAt: item.createdAt || new Date().toISOString(),
  };
}

function orderPayload(form, item) {
  return {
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
    createdAt: item.createdAt || new Date().toISOString(),
  };
}

function buildEmptyAppointment(preset = {}) {
  const service = state.services[0];
  return {
    date: preset.date || state.selectedDate,
    startTime: preset.startTime || "09:00",
    endTime: addMinutes(preset.startTime || "09:00", service?.durationMinutes || 60),
    professionalId: preset.professionalId || state.professionals[0]?.id || "",
    clientId: "",
    guestName: "",
    serviceId: service?.id || "",
    productId: "",
    status: "scheduled",
    fitIn: !!preset.fitIn,
    paymentMethod: "pix",
    installments: 1,
    feePayer: "empresa",
    notes: "",
  };
}

function buildEmptyOrder() {
  return {
    date: state.selectedDate,
    professionalId: state.professionals[0]?.id || "",
    clientId: state.clients[0]?.id || "",
    guestName: "",
    serviceId: state.services[0]?.id || "",
    productId: state.products[0]?.id || "",
    productQty: 1,
    status: "open",
    paymentMethod: "pix",
    installments: 1,
    feePayer: "empresa",
    notes: "",
  };
}

function hasConflict(payload, currentId = null) {
  const targetProfessional = payload.professionalId;
  const targetStart = toMinutes(payload.date, payload.startTime);
  const targetEnd = toMinutes(payload.date, payload.endTime);
  return state.appointments.some((appointment) => {
    if (appointment.id === currentId) return false;
    if (appointment.status === "cancelled") return false;
    if (appointment.professionalId !== targetProfessional) return false;
    if (appointment.date !== payload.date) return false;
    const start = toMinutes(appointment.date, appointment.startTime);
    const end = toMinutes(appointment.date, appointment.endTime || appointment.startTime);
    return targetStart < end && targetEnd > start;
  });
}

function renderHome() {
  const next = upcomingAppointments().slice(0, 3);
  const recent = [...state.appointments].sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "")).slice(0, 3);
  const list = next.length ? next : recent;
  return pageShell("Início", "Resumo elegante e atalhos rápidos.", `
    <div class="hero-grid">
      ${kpiCard("Agendamentos hoje", todaysAppointments().length, "Horários em andamento ou já realizados.", "span-4")}
      ${kpiCard("Comandas abertas", state.comandas.filter((c) => c.status === "open").length, "Controle em tempo real.", "span-4")}
      ${kpiCard("Profissionais", state.professionals.length, "Equipe cadastrada e pronta.", "span-4")}
      <section class="card strong pad span-12">
        <div class="section-title">
          <div>
            <h2>Próximos agendamentos</h2>
            <p>Mostra os próximos 3; se não houver, exibe os últimos realizados.</p>
          </div>
          <button class="small-btn" data-action="set-tab" data-tab="agenda">Abrir agenda</button>
        </div>
        <div class="hr"></div>
        ${renderAppointmentList(list, true)}
      </section>
    </div>
  `);
}

function renderAgenda() {
  const dayAppointments = appointmentsForDate(state.selectedDate);
  const professionals = state.selectedProfessional === "all"
    ? state.professionals
    : state.professionals.filter((p) => p.id === state.selectedProfessional);

  return pageShell("Agenda", "Horários em balões únicos, com conflito inteligente por profissional.", `
    <div class="hero-grid">
      <section class="card pad span-5">
        <div class="calendar">
          <div class="calendar-head">
            <button class="small-btn" data-action="prev-month">◀</button>
            <div>
              <strong>${monthLabel(state.selectedMonth)}</strong>
              <p class="subtle" style="margin:4px 0 0">Mini calendário</p>
            </div>
            <button class="small-btn" data-action="next-month">▶</button>
          </div>
          ${renderCalendarGrid()}
        </div>
      </section>

      <section class="card pad span-7">
        <div class="section-title">
          <div>
            <h2>Horários disponíveis</h2>
            <p>Verde = disponível, laranja = ocupado, vermelho = ausência, roxo = encaixe.</p>
          </div>
          <div class="toolbar">
            <select class="input" style="width:210px" data-action="select-professional">
              <option value="all" ${state.selectedProfessional === "all" ? "selected" : ""}>Todos os profissionais</option>
              ${state.professionals.map((p) => `<option value="${p.id}" ${state.selectedProfessional === p.id ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
            </select>
            <button class="pill-btn" data-action="new-appointment">Marcar horário</button>
          </div>
        </div>
        <div class="hr"></div>
        <div class="timeline">
          ${professionals.length ? professionals.map((professional) => renderProfessionalTimeline(professional, dayAppointments)).join("") : `<div class="empty">Cadastre profissionais para visualizar a agenda.</div>`}
        </div>
      </section>
    </div>
  `);
}

function renderComandas() {
  const filtered = [...state.comandas].sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return pageShell("Comandas", "Controle de serviços, produtos, pagamento, edição e finalização.", `
    <div class="hero-grid">
      <section class="card strong pad span-12">
        <div class="section-title">
          <div>
            <h2>Lista de comandas</h2>
            <p>Editar, remover, cancelar ou finalizar com facilidade.</p>
          </div>
          <button class="pill-btn" data-action="new-order">Nova comanda</button>
        </div>
        <div class="hr"></div>
        ${renderOrderList(filtered)}
      </section>
    </div>
  `);
}

function renderFinance() {
  const range = currentFinanceRange();
  const scopeAppointments = state.appointments.filter((a) => inRange(a.date, range.start, range.end));
  const scopeOrders = state.comandas.filter((o) => inRange(o.date, range.start, range.end));
  const gross = moneyTotal(scopeAppointments, scopeOrders);
  const commissions = totalCommissions(scopeAppointments, scopeOrders);
  const fees = totalPaymentFees(scopeAppointments, scopeOrders);
  const net = gross - commissions - fees;
  const byProfessional = professionalFinanceBreakdown(scopeAppointments, scopeOrders);

  return pageShell("Financeiro", "Bruto, líquido, comissão por profissional e filtros de intervalo.", `
    <div class="hero-grid">
      <section class="card pad span-12">
        <div class="section-title">
          <div>
            <h2>Período de análise</h2>
            <p>Intervalo dinâmico para desempenho bruto e líquido.</p>
          </div>
          <div class="toolbar">
            <button class="small-btn" data-action="set-range" data-range="7">7 dias</button>
            <button class="small-btn" data-action="set-range" data-range="30">30 dias</button>
            <button class="small-btn" data-action="set-range" data-range="90">90 dias</button>
          </div>
        </div>
        <div class="hr"></div>
        <div class="grid-4">
          ${kpiCard("Valor bruto", formatBRL(gross), "Total transacionado.", "")}
          ${kpiCard("Comissões", formatBRL(commissions), "Total pago à equipe.", "")}
          ${kpiCard("Taxas", formatBRL(fees), "Custos de pagamento.", "")}
          ${kpiCard("Líquido da empresa", formatBRL(net), "Bruto menos comissões e taxas.", "")}
        </div>
      </section>

      <section class="card strong pad span-12">
        <div class="section-title">
          <div>
            <h2>Comissão por profissional</h2>
            <p>Mapa rápido de lucratividade e repasse.</p>
          </div>
        </div>
        <div class="hr"></div>
        <div class="grid-3">
          ${byProfessional.map((row) => `
            <div class="item">
              <div>
                <h3>${escapeHtml(row.name)}</h3>
                <p>${row.count} lançamentos no período</p>
              </div>
              <div style="text-align:right">
                <strong>${formatBRL(row.commission)}</strong>
                <p>${formatBRL(row.revenue)} em receita</p>
              </div>
            </div>
          `).join("") || `<div class="empty span-12">Sem movimento nesse intervalo.</div>`}
        </div>
      </section>
    </div>
  `);
}

function renderConfig() {
  return pageShell("Config", "Blocos minimizados e fáceis de evoluir.", `
    <div class="tabs-wrap">
      ${renderAccordion("Agenda", "Configura início, término, intervalos e encaixes.", `
        <div class="toolbar">
          <button class="pill-btn" data-action="open-agenda-config">Editar agenda</button>
        </div>
      `)}
      ${renderAccordion("Taxas", "Pix, dinheiro, débito, crédito e parcelamento.", `
        <div class="toolbar">
          <button class="pill-btn" data-action="open-fees">Editar taxas</button>
        </div>
      `)}
      ${renderAccordion("Cadastrar Profissionais", "Nome, telefone, nascimento e comissão.", `
        <div class="toolbar">
          <button class="pill-btn" data-action="open-professional">Adicionar profissional</button>
        </div>
        ${renderEntityMiniList("professionals")}
      `)}
      ${renderAccordion("Cadastrar Clientes", "Nome, telefone, nascimento e preferências.", `
        <div class="toolbar">
          <button class="pill-btn" data-action="open-client">Adicionar cliente</button>
        </div>
        ${renderEntityMiniList("clients")}
      `)}
      ${renderAccordion("Cadastrar Produtos", "Estoque, compra, venda e comissão.", `
        <div class="toolbar">
          <button class="pill-btn" data-action="open-product">Adicionar produto</button>
        </div>
        ${renderEntityMiniList("products")}
      `)}
      ${renderAccordion("Cadastrar Serviços", "Duração e preço do serviço.", `
        <div class="toolbar">
          <button class="pill-btn" data-action="open-service">Adicionar serviço</button>
        </div>
        ${renderEntityMiniList("services")}
      `)}
    </div>
  `);
}

function pageShell(title, subtitle, content) {
  return `
    <section class="page active">
      <div class="section-title">
        <div>
          <h2>${title}</h2>
          <p>${subtitle}</p>
        </div>
        <div class="stats-inline">
          <span class="badge">${state.firebaseReady ? "Firestore conectado" : "Demo local"}</span>
          <span class="badge">${formatBRL(moneyTotal(state.appointments, state.comandas))}</span>
        </div>
      </div>
      ${content}
    </section>
  `;
}

function kpiCard(label, value, note, spanClass) {
  return `
    <article class="card kpi ${spanClass}">
      <div class="label">${label}</div>
      <div class="value">${value}</div>
      <div class="note">${note}</div>
    </article>
  `;
}

function renderEntityMiniList(name) {
  const rows = state[name] || [];
  if (!rows.length) return `<div class="empty">Nenhum item cadastrado ainda.</div>`;
  const titles = {
    professionals: (x) => `${x.name} · ${x.commissionPercent ?? 0}%`,
    clients: (x) => `${x.name} · ${x.phone || "sem telefone"}`,
    products: (x) => `${x.name} · estoque ${x.quantity ?? 0}`,
    services: (x) => `${x.name} · ${x.durationMinutes ?? 0} min`,
  };
  return `
    <div class="list-mini">
      ${rows.map((row) => `
        <div class="row">
          <div>
            <strong>${escapeHtml(titles[name](row))}</strong>
            <div style="color:var(--muted);font-size:.88rem">${escapeHtml(row.preferences || row.birthDate || row.salePrice || "")}</div>
          </div>
          <div class="item-actions">
            <button class="small-btn" data-action="edit-item" data-type="${name}" data-id="${row.id}">Editar</button>
            <button class="small-btn" data-action="delete-item" data-type="${name}" data-id="${row.id}">Remover</button>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

function renderAccordion(title, desc, body) {
  return `
    <section class="accordion open">
      <button class="accordion-head" data-action="toggle-accordion">
        <div style="text-align:left">
          <strong>${title}</strong>
          <div style="color:var(--muted);font-size:.88rem">${desc}</div>
        </div>
        <span class="badge">Abrir</span>
      </button>
      <div class="accordion-body">
        ${body}
      </div>
    </section>
  `;
}

function agendaConfigFields(data) {
  return `
    <div class="form-grid">
      <div class="field"><label>Início do expediente</label><input class="input" name="startHour" type="time" value="${data.startHour || "09:00"}"></div>
      <div class="field"><label>Término do expediente</label><input class="input" name="endHour" type="time" value="${data.endHour || "19:00"}"></div>
      <div class="field"><label>Intervalo entre horários (min)</label><input class="input" name="intervalMinutes" type="number" min="5" step="5" value="${data.intervalMinutes || 30}"></div>
      <div class="field"><label>Ativar bloco de almoço</label>
        <select class="input" name="showLunchBlock"><option value="true" ${data.showLunchBlock ? "selected" : ""}>Sim</option><option value="false" ${!data.showLunchBlock ? "selected" : ""}>Não</option></select>
      </div>
      <div class="field"><label>Almoço começa</label><input class="input" name="lunchStart" type="time" value="${data.lunchStart || "12:00"}"></div>
      <div class="field"><label>Almoço termina</label><input class="input" name="lunchEnd" type="time" value="${data.lunchEnd || "13:00"}"></div>
    </div>
  `;
}

function feeConfigFields(data) {
  const block = (key, label) => {
    const item = data[key] || {};
    return `
      <section class="card pad strong">
        <div class="section-title"><div><h2 style="font-size:1rem">${label}</h2><p>Taxa, repasse e parcelamento</p></div></div>
        <div class="hr"></div>
        <div class="form-grid">
          <div class="field"><label>Taxa (%)</label><input class="input" name="${key}_rate" type="number" step="0.01" value="${item.rate ?? 0}"></div>
          <div class="field"><label>Quem assume</label>
            <select class="input" name="${key}_pass">
              <option value="cliente" ${item.passedToClient ? "selected" : ""}>Cliente</option>
              <option value="empresa" ${!item.passedToClient ? "selected" : ""}>Empresa</option>
            </select>
          </div>
          <div class="field"><label>Máx. parcelas</label><input class="input" name="${key}_installments" type="number" min="1" step="1" value="${item.installments ?? 1}"></div>
          <div class="field"><label>Taxa por parcela (%)</label><input class="input" name="${key}_installmentRate" type="number" step="0.01" value="${item.installmentRate ?? 0}"></div>
        </div>
      </section>
    `;
  };
  return `
    <div class="grid-2">
      ${block("pix", "Pix")}
      ${block("dinheiro", "Dinheiro")}
      ${block("debito", "Débito")}
      ${block("credito", "Crédito")}
    </div>
  `;
}

function crudFields(entity, item = {}) {
  if (entity === "professionals") {
    return `
      <div class="form-grid">
        <div class="field"><label>Nome</label><input class="input" name="name" value="${escapeAttr(item.name)}" required></div>
        <div class="field"><label>Telefone</label><input class="input" name="phone" value="${escapeAttr(item.phone)}"></div>
        <div class="field"><label>Data de nascimento</label><input class="input" name="birthDate" type="date" value="${escapeAttr(item.birthDate)}"></div>
        <div class="field"><label>Comissão (%)</label><input class="input" name="commissionPercent" type="number" min="0" max="100" step="0.01" value="${item.commissionPercent ?? 0}"></div>
      </div>
    `;
  }
  if (entity === "clients") {
    return `
      <div class="form-grid">
        <div class="field"><label>Nome</label><input class="input" name="name" value="${escapeAttr(item.name)}" required></div>
        <div class="field"><label>Telefone</label><input class="input" name="phone" value="${escapeAttr(item.phone)}"></div>
        <div class="field"><label>Data de nascimento</label><input class="input" name="birthDate" type="date" value="${escapeAttr(item.birthDate)}"></div>
        <div class="field full"><label>Preferências</label><textarea class="input" name="preferences">${escapeHtml(item.preferences || "")}</textarea></div>
      </div>
    `;
  }
  if (entity === "products") {
    return `
      <div class="form-grid">
        <div class="field"><label>Nome</label><input class="input" name="name" value="${escapeAttr(item.name)}" required></div>
        <div class="field"><label>Quantidade</label><input class="input" name="quantity" type="number" min="0" step="1" value="${item.quantity ?? 0}"></div>
        <div class="field"><label>Valor de compra</label><input class="input" name="buyPrice" type="number" min="0" step="0.01" value="${item.buyPrice ?? 0}"></div>
        <div class="field"><label>Valor de venda</label><input class="input" name="salePrice" type="number" min="0" step="0.01" value="${item.salePrice ?? 0}"></div>
        <div class="field"><label>Comissão (R$)</label><input class="input" name="commissionValue" type="number" min="0" step="0.01" value="${item.commissionValue ?? 0}"></div>
      </div>
    `;
  }
  if (entity === "services") {
    return `
      <div class="form-grid">
        <div class="field"><label>Nome</label><input class="input" name="name" value="${escapeAttr(item.name)}" required></div>
        <div class="field"><label>Duração (min)</label><input class="input" name="durationMinutes" type="number" min="5" step="5" value="${item.durationMinutes ?? 30}"></div>
        <div class="field"><label>Preço</label><input class="input" name="price" type="number" min="0" step="0.01" value="${item.price ?? 0}"></div>
      </div>
    `;
  }
  return `<div class="empty">Modelo ainda não definido.</div>`;
}

function appointmentFields(item) {
  return `
    <div class="form-grid">
      <div class="field"><label>Data</label><input class="input" name="date" type="date" value="${escapeAttr(item.date || state.selectedDate)}"></div>
      <div class="field"><label>Horário inicial</label><input class="input" name="startTime" type="time" value="${escapeAttr(item.startTime || "09:00")}"></div>
      <div class="field"><label>Horário final</label><input class="input" name="endTime" type="time" value="${escapeAttr(item.endTime || "10:00")}"></div>
      <div class="field"><label>Profissional</label>${selectField("professionalId", state.professionals, item.professionalId, true)}</div>
      <div class="field"><label>Modo do cliente</label>
        <select class="input" name="clientMode">
          <option value="cadastro" ${item.guestName ? "" : "selected"}>Cliente cadastrado</option>
          <option value="semCadastro" ${item.guestName ? "selected" : ""}>Cliente sem cadastro</option>
        </select>
      </div>
      <div class="field"><label>Cliente cadastrado</label>${selectField("clientId", state.clients, item.clientId, true)}</div>
      <div class="field full"><label>Nome do cliente sem cadastro</label><input class="input" name="guestName" value="${escapeAttr(item.guestName || "")}" placeholder="Ex.: Joana, atendimento avulso"></div>
      <div class="field"><label>Serviço</label>${selectField("serviceId", state.services, item.serviceId, true)}</div>
      <div class="field"><label>Produto</label>${selectField("productId", [{id:"", name:"Sem produto"}].concat(state.products), item.productId || "", false)}</div>
      <div class="field"><label>Status</label>
        <select class="input" name="status">
          ${optionStatus("scheduled", item.status)}
          ${optionStatus("done", item.status)}
          ${optionStatus("absent", item.status)}
          ${optionStatus("cancelled", item.status)}
        </select>
      </div>
      <div class="field"><label>Forma de pagamento</label>
        <select class="input" name="paymentMethod">
          ${Object.entries(paymentLabels).map(([k,v]) => `<option value="${k}" ${item.paymentMethod === k ? "selected" : ""}>${v}</option>`).join("")}
        </select>
      </div>
      <div class="field"><label>Parcelas</label><input class="input" name="installments" type="number" min="1" step="1" value="${item.installments ?? 1}"></div>
      <div class="field"><label>Taxa assume</label>
        <select class="input" name="feePayer"><option value="cliente" ${item.feePayer === "cliente" ? "selected" : ""}>Cliente</option><option value="empresa" ${item.feePayer !== "cliente" ? "selected" : ""}>Empresa</option></select>
      </div>
      <div class="field"><label>Encaixe fora do expediente</label><label class="badge" style="justify-content:flex-start"><input type="checkbox" name="fitIn" ${item.fitIn ? "checked" : ""}> Ativar encaixe</label></div>
      <div class="field full"><label>Observações</label><textarea class="input" name="notes">${escapeHtml(item.notes || "")}</textarea></div>
    </div>
  `;
}

function orderFields(item) {
  return `
    <div class="form-grid">
      <div class="field"><label>Data</label><input class="input" name="date" type="date" value="${escapeAttr(item.date || state.selectedDate)}"></div>
      <div class="field"><label>Profissional</label>${selectField("professionalId", state.professionals, item.professionalId, true)}</div>
      <div class="field"><label>Cliente</label>${selectField("clientId", state.clients, item.clientId, true)}</div>
      <div class="field"><label>Cliente avulso</label><input class="input" name="guestName" value="${escapeAttr(item.guestName || "")}" placeholder="Opcional"></div>
      <div class="field"><label>Serviço</label>${selectField("serviceId", state.services, item.serviceId, true)}</div>
      <div class="field"><label>Produto</label>${selectField("productId", [{id:"", name:"Sem produto"}].concat(state.products), item.productId || "", false)}</div>
      <div class="field"><label>Qtd. produto</label><input class="input" name="productQty" type="number" min="1" step="1" value="${item.productQty ?? 1}"></div>
      <div class="field"><label>Status</label>
        <select class="input" name="status">
          ${optionStatus("open", item.status)}
          ${optionStatus("finalized", item.status)}
          ${optionStatus("cancelled", item.status)}
        </select>
      </div>
      <div class="field"><label>Pagamento</label>
        <select class="input" name="paymentMethod">
          ${Object.entries(paymentLabels).map(([k,v]) => `<option value="${k}" ${item.paymentMethod === k ? "selected" : ""}>${v}</option>`).join("")}
        </select>
      </div>
      <div class="field"><label>Parcelas</label><input class="input" name="installments" type="number" min="1" step="1" value="${item.installments ?? 1}"></div>
      <div class="field"><label>Taxa assume</label>
        <select class="input" name="feePayer"><option value="cliente" ${item.feePayer === "cliente" ? "selected" : ""}>Cliente</option><option value="empresa" ${item.feePayer !== "cliente" ? "selected" : ""}>Empresa</option></select>
      </div>
      <div class="field full"><label>Observações</label><textarea class="input" name="notes">${escapeHtml(item.notes || "")}</textarea></div>
    </div>
  `;
}

function selectField(name, options, selected, required = false) {
  return `
    <select class="input" name="${name}" ${required ? "required" : ""}>
      <option value="">Selecione</option>
      ${options.map((item) => `<option value="${item.id}" ${selected === item.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}
    </select>
  `;
}

function optionStatus(value, current) {
  const label = {
    scheduled: "Agendado",
    done: "Realizado",
    absent: "Ausente",
    cancelled: "Cancelado",
    open: "Em aberto",
    finalized: "Finalizada",
  }[value];
  return `<option value="${value}" ${current === value ? "selected" : ""}>${label}</option>`;
}

function renderAppointmentList(list, allowEdit = false) {
  if (!list.length) return `<div class="empty">Sem agendamentos para exibir.</div>`;
  return `<div class="list">${list.map((item) => appointmentCard(item, allowEdit)).join("")}</div>`;
}

function appointmentCard(item, allowEdit = false) {
  const service = state.services.find((s) => s.id === item.serviceId);
  const professional = state.professionals.find((p) => p.id === item.professionalId);
  const client = state.clients.find((c) => c.id === item.clientId);
  return `
    <div class="item">
      <div>
        <h3>${escapeHtml(timeRange(item))}</h3>
        <p>${escapeHtml(service?.name || "Serviço")} · ${escapeHtml(professional?.name || "Profissional")} · ${escapeHtml(client?.name || item.guestName || "Cliente")}</p>
        <div class="stats-inline" style="margin-top:10px">
          <span class="badge ${statusClass(item.status, item.fitIn)}">${statusLabel(item.status, item.fitIn)}</span>
          <span class="badge">${paymentLabels[item.paymentMethod] || "Pagamento"}</span>
          ${item.feePayer ? `<span class="badge">${item.feePayer === "cliente" ? "Taxa: cliente" : "Taxa: empresa"}</span>` : ""}
        </div>
      </div>
      <div class="item-actions">
        ${allowEdit ? `<button class="small-btn" data-action="edit-item" data-type="appointments" data-id="${item.id}">Editar</button>` : ""}
        ${allowEdit ? `<button class="small-btn" data-action="delete-item" data-type="appointments" data-id="${item.id}">Remover</button>` : ""}
      </div>
    </div>
  `;
}

function renderOrderList(list) {
  if (!list.length) return `<div class="empty">Sem comandas no momento.</div>`;
  return `<div class="list">${list.map((item) => orderCard(item)).join("")}</div>`;
}

function orderCard(item) {
  const service = state.services.find((s) => s.id === item.serviceId);
  const product = state.products.find((p) => p.id === item.productId);
  const professional = state.professionals.find((p) => p.id === item.professionalId);
  const client = state.clients.find((c) => c.id === item.clientId);
  return `
    <div class="item">
      <div>
        <h3>${escapeHtml(item.date)} · ${escapeHtml(service?.name || "Comanda")}</h3>
        <p>${escapeHtml(professional?.name || "Profissional")} · ${escapeHtml(client?.name || item.guestName || "Cliente")}</p>
        <div class="stats-inline" style="margin-top:10px">
          <span class="badge ${orderStatusClass(item.status)}">${orderStatusLabel(item.status)}</span>
          <span class="badge">${paymentLabels[item.paymentMethod] || "Pagamento"}</span>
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

function renderProfessionalTimeline(professional, dayAppointments) {
  const entries = buildTimelineEntries(professional, dayAppointments);
  return `
    <section class="card pad strong">
      <div class="section-title">
        <div>
          <h2>${escapeHtml(professional.name)}</h2>
          <p>${escapeHtml(professional.phone || "")} · comissão ${professional.commissionPercent ?? 0}%</p>
        </div>
        <span class="badge">Profissional</span>
      </div>
      <div class="hr"></div>
      <div class="timeline">
        ${entries.map((entry) => `
          <div class="bubble ${entry.kind}">
            <strong>${escapeHtml(entry.label)}</strong>
            <small>${escapeHtml(entry.subtitle)}</small>
            ${entry.id ? `<div style="margin-top:10px"><button class="small-btn" data-action="bubble-click" data-id="${entry.id}">Abrir</button></div>` : `<div style="margin-top:10px"><button class="small-btn" data-action="new-appointment" data-date="${state.selectedDate}" data-time="${entry.startTime}" data-professional="${professional.id}">Marcar</button></div>`}
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

function buildTimelineEntries(professional, dayAppointments) {
  const cfg = state.configs.agenda;
  const start = timeToMinutes(cfg.startHour);
  const end = timeToMinutes(cfg.endHour);
  const interval = Number(cfg.intervalMinutes || 30);
  const map = new Map();

  for (const appointment of dayAppointments.filter((a) => a.professionalId === professional.id && a.status !== "cancelled")) {
    map.set(`${appointment.startTime}`, {
      id: appointment.id,
      kind: appointment.status === "absent" ? "absent" : appointment.fitIn ? "fitin" : "busy",
      label: `${timeRange(appointment)}`,
      subtitle: `${serviceName(appointment.serviceId)} · ${clientName(appointment)}${appointment.fitIn ? " · encaixe" : ""}`,
      startTime: appointment.startTime,
    });
  }

  for (let minute = start; minute < end; minute += interval) {
    const t = minutesToTime(minute);
    if (!map.has(t)) {
      map.set(t, {
        kind: isLunchBlock(t, cfg) ? "fitin" : "available",
        label: `${t} ~ ${minutesToTime(Math.min(minute + interval, end))}`,
        subtitle: isLunchBlock(t, cfg) ? "Bloco especial / encaixe" : "Horário disponível",
        startTime: t,
      });
    }
  }

  return [...map.values()].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

function appointmentsForDate(date) {
  return [...state.appointments].filter((a) => a.date === date);
}

function todaysAppointments() {
  return appointmentsForDate(localISODate(new Date()));
}

function upcomingAppointments() {
  const today = localISODate(new Date());
  return [...state.appointments]
    .filter((a) => a.status !== "cancelled" && a.date >= today)
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
}

function currentFinanceRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 29);
  return { start: localISODate(start), end: localISODate(end) };
}

function moneyTotal(appointments, comandas) {
  const appointmentTotal = appointments.reduce((sum, a) => {
    const service = state.services.find((s) => s.id === a.serviceId);
    const product = state.products.find((p) => p.id === a.productId);
    return sum + (service?.price || 0) + (product?.salePrice || 0);
  }, 0);
  const orderTotal = comandas.reduce((sum, o) => {
    const service = state.services.find((s) => s.id === o.serviceId);
    const product = state.products.find((p) => p.id === o.productId);
    return sum + (service?.price || 0) + (product?.salePrice || 0) * (o.productQty || 1);
  }, 0);
  return appointmentTotal + orderTotal;
}

function totalCommissions(appointments, comandas) {
  let total = 0;
  for (const a of appointments) {
    const service = state.services.find((s) => s.id === a.serviceId);
    const professional = state.professionals.find((p) => p.id === a.professionalId);
    total += ((service?.price || 0) * ((professional?.commissionPercent || 0) / 100));
    const product = state.products.find((p) => p.id === a.productId);
    total += product?.commissionValue || 0;
  }
  for (const o of comandas) {
    const service = state.services.find((s) => s.id === o.serviceId);
    const professional = state.professionals.find((p) => p.id === o.professionalId);
    total += ((service?.price || 0) * ((professional?.commissionPercent || 0) / 100));
    const product = state.products.find((p) => p.id === o.productId);
    total += (product?.commissionValue || 0) * (o.productQty || 1);
  }
  return total;
}

function totalPaymentFees(appointments, comandas) {
  const source = [...appointments, ...comandas];
  return source.reduce((sum, item) => {
    const payment = state.configs.fees[item.paymentMethod] || {};
    const gross = servicePlusProduct(item);
    const rate = Number(payment.rate || 0) / 100;
    const installmentRate = Number(payment.installmentRate || 0) / 100;
    const fee = (gross * rate) + (gross * installmentRate * Math.max((item.installments || 1) - 1, 0));
    return sum + fee;
  }, 0);
}

function servicePlusProduct(item) {
  const service = state.services.find((s) => s.id === item.serviceId);
  const product = state.products.find((p) => p.id === item.productId);
  return (service?.price || 0) + ((product?.salePrice || 0) * (item.productQty || 1));
}

function professionalFinanceBreakdown(appointments, comandas) {
  const map = new Map();
  for (const prof of state.professionals) map.set(prof.id, { name: prof.name, revenue: 0, commission: 0, count: 0 });
  const consume = (item) => {
    const prof = map.get(item.professionalId);
    if (!prof) return;
    prof.count += 1;
    const service = state.services.find((s) => s.id === item.serviceId);
    const product = state.products.find((p) => p.id === item.productId);
    const revenue = (service?.price || 0) + ((product?.salePrice || 0) * (item.productQty || 1));
    prof.revenue += revenue;
    prof.commission += (service?.price || 0) * ((state.professionals.find((p) => p.id === item.professionalId)?.commissionPercent || 0) / 100) + ((product?.commissionValue || 0) * (item.productQty || 1));
  };
  appointments.forEach(consume);
  comandas.forEach(consume);
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

function inRange(date, start, end) {
  return date >= start && date <= end;
}

function statusClass(status, fitIn = false) {
  if (fitIn) return "purple";
  if (status === "absent") return "red";
  if (status === "done" || status === "scheduled") return "orange";
  return "green";
}

function statusLabel(status, fitIn = false) {
  if (fitIn) return "Encaixe";
  if (status === "absent") return "Ausente";
  if (status === "done") return "Realizado";
  if (status === "scheduled") return "Ocupado";
  return "Disponível";
}

function orderStatusClass(status) {
  if (status === "finalized") return "green";
  if (status === "cancelled") return "red";
  return "orange";
}

function orderStatusLabel(status) {
  if (status === "finalized") return "Finalizada";
  if (status === "cancelled") return "Cancelada";
  return "Em aberto";
}

function timeRange(item) {
  return `${item.startTime || "--:--"} ~ ${item.endTime || "--:--"}`;
}

function serviceName(id) {
  return state.services.find((s) => s.id === id)?.name || "Serviço";
}

function clientName(item) {
  return state.clients.find((c) => c.id === item.clientId)?.name || item.guestName || "Cliente";
}

function isLunchBlock(time, cfg) {
  if (!cfg.showLunchBlock) return false;
  return time >= cfg.lunchStart && time < cfg.lunchEnd;
}

function renderCalendarGrid() {
  const month = state.selectedMonth;
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1);
  const startIndex = (firstDay.getDay() + 6) % 7;
  const start = new Date(year, monthIndex, 1 - startIndex);
  const today = localISODate(new Date());
  const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => `<div class="dow">${d}</div>`).join("");
  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = localISODate(d);
    const active = iso === state.selectedDate;
    const out = d.getMonth() !== monthIndex;
    const cls = ["day", active ? "active" : "", out ? "out" : "", iso === today ? "today" : ""].filter(Boolean).join(" ");
    cells.push(`<button class="${cls}" data-action="pick-day" data-date="${iso}"><span>${d.getDate()}</span></button>`);
  }
  return `<div class="calendar-grid">${days}${cells.join("")}</div>`;
}

function monthLabel(date) {
  return date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

function addMinutes(time, minutes) {
  return minutesToTime(timeToMinutes(time) + Number(minutes || 0));
}

function toMinutes(date, time) {
  return timeToMinutes(time);
}

function timeToMinutes(time) {
  const [h, m] = String(time || "00:00").split(":").map(Number);
  return (h * 60) + (m || 0);
}

function minutesToTime(minutes) {
  const h = Math.max(0, Math.floor(minutes / 60));
  const m = Math.max(0, minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function localISODate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatBRL(value) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
}

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

function openAppointmentModalFromBubble(dataset) {
  openAppointmentModal(null, {
    date: dataset.date || state.selectedDate,
    startTime: dataset.time || "09:00",
    professionalId: dataset.professional || state.professionals[0]?.id,
  });
}

function maybeWireBubbleCreation() {
  document.querySelectorAll("[data-action='new-appointment']").forEach((el) => {
    el.onclick = () => openAppointmentModal(null, {
      date: el.dataset.date || state.selectedDate,
      startTime: el.dataset.time || "09:00",
      professionalId: el.dataset.professional || state.professionals[0]?.id,
    });
  });
}

document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-action='new-appointment']");
  if (el && !el.dataset.bound) {
    el.dataset.bound = "1";
    el.onclick = () => openAppointmentModal(null, {
      date: el.dataset.date || state.selectedDate,
      startTime: el.dataset.time || "09:00",
      professionalId: el.dataset.professional || state.professionals[0]?.id,
    });
  }
});

function renderEmptyMsg(message) {
  return `<div class="empty">${escapeHtml(message)}</div>`;
}
