import { onCollection, upsertRecord, deleteRecord, patchRecord, getState, getDefaults, isFirebaseReady, dbMode } from "./store.js";

const state = {
  tab: "home",
  selectedDate: toISODate(new Date()),
  selectedProfessional: "all",
  selectedMonth: new Date(),
  modal: null,
  ...getState(),
};

const root = document.getElementById("viewRoot");
const modalRoot = document.getElementById("modalRoot");
const statusChip = document.getElementById("statusChip");
const fab = document.getElementById("fab");

const paymentLabels = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  debito: "Débito",
  credito: "Crédito",
};

const collectionLabels = {
  professionals: "Profissionais",
  clients: "Clientes",
  services: "Serviços",
  products: "Produtos",
  appointments: "Agenda",
  comandas: "Comandas",
};

bootstrap();

function bootstrap() {
  state.firebaseReady = isFirebaseReady();
  statusChip.textContent = state.firebaseReady ? "Firebase/Firestore pronto" : "Modo local ativo";
  bindNav();
  bindFab();
  bindKeyboard();
  subscribeCollections();
  render();
}

function subscribeCollections() {
  ["configs", "professionals", "clients", "services", "products", "appointments", "comandas"].forEach((name) => {
    onCollection(name, (value) => {
      state[name] = value;
      render();
    });
  });
}

function bindNav() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.dataset.tab;
      setActiveTab();
      render();
    });
  });
}

function bindFab() {
  fab.addEventListener("click", () => {
    if (state.tab === "agenda") return openAppointmentModal();
    if (state.tab === "comandas") return openOrderModal();
    if (state.tab === "config") return openQuickMenu();
    state.tab = "agenda";
    setActiveTab();
    render();
  });
}

function bindKeyboard() {
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeModal();
  });
}

function setActiveTab() {
  document.querySelectorAll(".nav-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.tab === state.tab));
}

function render() {
  root.innerHTML = pageByTab();
  renderModal();
  wirePage();
}

function pageByTab() {
  if (state.tab === "home") return homePage();
  if (state.tab === "agenda") return agendaPage();
  if (state.tab === "comandas") return comandasPage();
  if (state.tab === "financeiro") return financePage();
  return configPage();
}

function wirePage() {
  document.querySelectorAll("[data-action='toggle-accordion']").forEach((el) => {
    el.onclick = () => el.closest(".accordion").classList.toggle("open");
  });

  document.querySelectorAll("[data-action='open-agenda-config']").forEach((el) => el.onclick = () => openConfigModal("agenda"));
  document.querySelectorAll("[data-action='open-fees']").forEach((el) => el.onclick = () => openConfigModal("fees"));
  document.querySelectorAll("[data-action='open-professional']").forEach((el) => el.onclick = () => openCrudModal("professionals"));
  document.querySelectorAll("[data-action='open-client']").forEach((el) => el.onclick = () => openCrudModal("clients"));
  document.querySelectorAll("[data-action='open-product']").forEach((el) => el.onclick = () => openCrudModal("products"));
  document.querySelectorAll("[data-action='open-service']").forEach((el) => el.onclick = () => openCrudModal("services"));

  document.querySelectorAll("[data-action='edit-item']").forEach((el) => {
    el.onclick = () => openEdit(el.dataset.type, el.dataset.id);
  });
  document.querySelectorAll("[data-action='delete-item']").forEach((el) => {
    el.onclick = () => removeItem(el.dataset.type, el.dataset.id);
  });
  document.querySelectorAll("[data-action='new-appointment']").forEach((el) => {
    el.onclick = () => openAppointmentModal(null, {
      date: el.dataset.date || state.selectedDate,
      startTime: el.dataset.time || "09:00",
      professionalId: el.dataset.professional || state.professionals[0]?.id || "",
    });
  });
  document.querySelectorAll("[data-action='new-order']").forEach((el) => el.onclick = () => openOrderModal());
  document.querySelectorAll("[data-action='finalize-order']").forEach((el) => el.onclick = () => patchRecord("comandas", el.dataset.id, { status: "finalized" }));
  document.querySelectorAll("[data-action='cancel-order']").forEach((el) => el.onclick = () => patchRecord("comandas", el.dataset.id, { status: "cancelled" }));
  document.querySelectorAll("[data-action='open-appointment']").forEach((el) => el.onclick = () => openAppointmentModal(el.dataset.id));
  document.querySelectorAll("[data-action='set-tab']").forEach((el) => el.onclick = () => {
    state.tab = el.dataset.tab;
    setActiveTab();
    render();
  });

  document.querySelectorAll("[data-action='prev-month']").forEach((el) => el.onclick = () => {
    state.selectedMonth = new Date(state.selectedMonth.getFullYear(), state.selectedMonth.getMonth() - 1, 1);
    render();
  });
  document.querySelectorAll("[data-action='next-month']").forEach((el) => el.onclick = () => {
    state.selectedMonth = new Date(state.selectedMonth.getFullYear(), state.selectedMonth.getMonth() + 1, 1);
    render();
  });
  document.querySelectorAll("[data-action='pick-day']").forEach((el) => el.onclick = () => {
    state.selectedDate = el.dataset.date;
    render();
  });
  document.querySelectorAll("[data-action='select-professional']").forEach((el) => el.onchange = (e) => {
    state.selectedProfessional = e.target.value;
    render();
  });
  document.querySelectorAll("[data-action='prev-day']").forEach((el) => el.onclick = () => {
    state.selectedDate = shiftDate(state.selectedDate, -1);
    render();
  });
  document.querySelectorAll("[data-action='next-day']").forEach((el) => el.onclick = () => {
    state.selectedDate = shiftDate(state.selectedDate, 1);
    render();
  });

  document.querySelectorAll("[data-action='bubble-new']").forEach((el) => {
    el.onclick = () => openAppointmentModal(null, {
      date: state.selectedDate,
      startTime: el.dataset.time,
      professionalId: el.dataset.professional,
    });
  });
  document.querySelectorAll("[data-action='bubble-open']").forEach((el) => {
    el.onclick = () => openAppointmentModal(el.dataset.id);
  });
  document.querySelectorAll("[data-action='close-modal']").forEach((el) => el.onclick = closeModal);
  document.querySelectorAll("[data-action='save-config']").forEach((el) => el.onclick = saveConfigFromModal);

  const forms = ["crudForm", "appointmentForm", "orderForm", "configForm"];
  forms.forEach((id) => {
    const form = document.getElementById(id);
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (id === "crudForm") saveCrud(form);
      if (id === "appointmentForm") saveAppointment(form);
      if (id === "orderForm") saveOrder(form);
      if (id === "configForm") saveConfig(form);
    });
  });

  const deleteBtn = document.getElementById("deleteDirect");
  if (deleteBtn) deleteBtn.onclick = deleteCurrent;
}

function openQuickMenu() {
  state.modal = { type: "quick" };
  render();
}

function openCrudModal(entity, item = null) {
  state.modal = { type: "crud", entity, item };
  render();
}

function openEdit(entity, id) {
  if (entity === "appointments") return openAppointmentModal(id);
  if (entity === "comandas") return openOrderModal(id);
  openCrudModal(entity, getById(entity, id));
}

function openConfigModal(section) {
  state.modal = { type: "config", section, data: structuredClone(state.configs?.[section] || getDefaults()[section]) };
  render();
}

function openAppointmentModal(id = null, preset = {}) {
  state.modal = { type: "appointment", item: id ? getById("appointments", id) : null, preset };
  render();
}

function openOrderModal(id = null) {
  state.modal = { type: "order", item: id ? getById("comandas", id) : null };
  render();
}

function closeModal() {
  state.modal = null;
  render();
}

function renderModal() {
  modalRoot.innerHTML = "";
  if (!state.modal) return;

  const back = document.createElement("div");
  back.className = "modal-backdrop";
  back.innerHTML = modalHTML();
  back.addEventListener("click", (e) => {
    if (e.target === back) closeModal();
  });
  modalRoot.appendChild(back);
  wirePage();
}

function modalHTML() {
  if (state.modal.type === "quick") {
    return `
      <div class="modal card">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">Ações rápidas</h3>
            <p class="modal-sub">Acesse os blocos principais sem sair da tela.</p>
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
      </div>
    `;
  }

  if (state.modal.type === "config") {
    const section = state.modal.section;
    return `
      <div class="modal card">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">${section === "agenda" ? "Configurar Agenda" : "Configurar Taxas"}</h3>
            <p class="modal-sub">${section === "agenda" ? "Horário de início, término, intervalo e encaixes." : "Pix, dinheiro, débito, crédito e parcelamento."}</p>
          </div>
          <button class="ghost-btn" data-action="close-modal">Fechar</button>
        </div>
        <div class="modal-body">
          <form id="configForm" class="grid-2">
            ${section === "agenda" ? agendaFields(state.modal.data) : feeFields(state.modal.data)}
            <div class="toolbar" style="grid-column:1/-1">
              <button class="pill-btn" type="submit">Salvar</button>
              <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  if (state.modal.type === "crud") {
    const { entity, item } = state.modal;
    return `
      <div class="modal card">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">${item ? "Editar " : "Novo "}${collectionLabels[entity]}</h3>
            <p class="modal-sub">Cadastro simples, editável e fácil de manter.</p>
          </div>
          <button class="ghost-btn" data-action="close-modal">Fechar</button>
        </div>
        <div class="modal-body">
          <form id="crudForm">
            ${crudFields(entity, item || {})}
            <div class="toolbar" style="margin-top:14px">
              <button class="pill-btn" type="submit">Salvar</button>
              ${item ? `<button class="danger-btn" id="deleteDirect" type="button">Remover</button>` : ""}
              <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  if (state.modal.type === "appointment") {
    const item = state.modal.item || emptyAppointment(state.modal.preset);
    return `
      <div class="modal card">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">${state.modal.item ? "Editar agendamento" : "Novo agendamento"}</h3>
            <p class="modal-sub">Evita conflitos, aceita encaixe e suporta vários profissionais.</p>
          </div>
          <button class="ghost-btn" data-action="close-modal">Fechar</button>
        </div>
        <div class="modal-body">
          <form id="appointmentForm">
            ${appointmentFields(item)}
            <div class="toolbar" style="margin-top:14px">
              <button class="pill-btn" type="submit">Salvar agendamento</button>
              ${state.modal.item ? `<button class="danger-btn" id="deleteDirect" type="button">Remover</button>` : ""}
              <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  if (state.modal.type === "order") {
    const item = state.modal.item || emptyOrder();
    return `
      <div class="modal card">
        <div class="modal-head">
          <div>
            <h3 class="modal-title">${state.modal.item ? "Editar comanda" : "Nova comanda"}</h3>
            <p class="modal-sub">Adicione serviço, produto, pagamento e finalize depois.</p>
          </div>
          <button class="ghost-btn" data-action="close-modal">Fechar</button>
        </div>
        <div class="modal-body">
          <form id="orderForm">
            ${orderFields(item)}
            <div class="toolbar" style="margin-top:14px">
              <button class="pill-btn" type="submit">Salvar comanda</button>
              ${state.modal.item ? `<button class="danger-btn" id="deleteDirect" type="button">Remover</button>` : ""}
              <button class="ghost-btn" type="button" data-action="close-modal">Cancelar</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  return "";
}

async function deleteCurrent() {
  const modal = state.modal;
  if (!modal) return;
  if (modal.type === "crud" && modal.item) await deleteRecord(modal.entity, modal.item.id);
  if (modal.type === "appointment" && modal.item) await deleteRecord("appointments", modal.item.id);
  if (modal.type === "order" && modal.item) await deleteRecord("comandas", modal.item.id);
  closeModal();
}

async function removeItem(entity, id) {
  if (!confirm("Deseja remover este item?")) return;
  await deleteRecord(entity, id);
}

async function saveCrud(form) {
  const entity = state.modal.entity;
  const item = state.modal.item || {};
  const payload = payloadCrud(entity, form, item);
  await upsertRecord(entity, item.id, payload);
  closeModal();
}

async function saveConfig(form) {
  const section = state.modal.section;
  const current = structuredClone(state.configs || getDefaults());
  if (section === "agenda") {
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
  await upsertRecord("configs", "main", current);
  closeModal();
}

async function saveAppointment(form) {
  const item = state.modal.item || {};
  const payload = {
    date: form.date.value,
    startTime: form.startTime.value,
    endTime: form.endTime.value,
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
    createdAt: item.createdAt || new Date().toISOString(),
  };

  const service = state.services.find((s) => s.id === payload.serviceId);
  payload.endTime = addMinutes(payload.startTime, service?.durationMinutes || 60);

  if (!payload.professionalId || !payload.serviceId) {
    alert("Escolha um profissional e um serviço.");
    return;
  }

  const conflict = hasConflict(payload, item.id);
  if (conflict && !payload.fitIn) {
    const ok = confirm("Conflito de horário com o mesmo profissional. Deseja salvar mesmo assim?");
    if (!ok) return;
  }

  await upsertRecord("appointments", item.id, payload);
  closeModal();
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
    createdAt: item.createdAt || new Date().toISOString(),
  };
  await upsertRecord("comandas", item.id, payload);
  closeModal();
}

function hasConflict(payload, currentId = null) {
  const start = toMinutes(payload.startTime);
  const end = toMinutes(payload.endTime);
  return state.appointments.some((item) => {
    if (item.id === currentId) return false;
    if (item.status === "cancelled") return false;
    if (item.professionalId !== payload.professionalId) return false;
    if (item.date !== payload.date) return false;
    const itemStart = toMinutes(item.startTime);
    const itemEnd = toMinutes(item.endTime || item.startTime);
    return start < itemEnd && end > itemStart;
  });
}

function homePage() {
  const upcoming = sortedUpcoming().slice(0, 3);
  const recent = [...state.appointments].sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || "")).slice(0, 3);
  const list = upcoming.length ? upcoming : recent;
  return pageShell("Início", "Resumo elegante e atalhos rápidos.", `
    <div class="hero-grid">
      ${kpiCard("Agendamentos hoje", todaysAppointments().length, "Horários do dia.", "span-4")}
      ${kpiCard("Comandas abertas", state.comandas.filter((c) => c.status === "open").length, "Acompanhamento em tempo real.", "span-4")}
      ${kpiCard("Profissionais", state.professionals.length, "Equipe cadastrada.", "span-4")}
      <section class="card strong pad span-12">
        <div class="section-head">
          <div>
            <h2>Próximos agendamentos</h2>
            <p>Mostra os próximos 3; se não houver, exibe os últimos realizados.</p>
          </div>
          <button class="small-btn" data-action="set-tab" data-tab="agenda">Abrir agenda</button>
        </div>
        <div class="hr"></div>
        ${renderAppointmentList(list)}
      </section>
    </div>
  `);
}

function agendaPage() {
  const proList = state.selectedProfessional === "all" ? state.professionals : state.professionals.filter((p) => p.id === state.selectedProfessional);
  const dayAppointments = appointmentsForDate(state.selectedDate);
  return pageShell("Agenda", "Horários em balões únicos, com conflito inteligente por profissional.", `
    <div class="hero-grid">
      <section class="card pad span-5">
        <div class="calendar">
          <div class="calendar-head">
            <button class="small-btn" data-action="prev-month">◀</button>
            <div>
              <strong>${monthLabel(state.selectedMonth)}</strong>
              <p class="subtitle" style="margin:4px 0 0">Mini calendário</p>
            </div>
            <button class="small-btn" data-action="next-month">▶</button>
          </div>
          ${calendarGrid()}
        </div>
      </section>

      <section class="card pad span-7">
        <div class="section-head">
          <div>
            <h2>Horários disponíveis</h2>
            <p>Verde = disponível, laranja = ocupado, vermelho = ausente, roxo = encaixe.</p>
          </div>
          <div class="toolbar">
            <select class="input" style="width:220px" data-action="select-professional">
              <option value="all" ${state.selectedProfessional === "all" ? "selected" : ""}>Todos os profissionais</option>
              ${state.professionals.map((p) => `<option value="${p.id}" ${state.selectedProfessional === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
            </select>
            <button class="pill-btn" data-action="new-appointment">Marcar horário</button>
          </div>
        </div>
        <div class="hr"></div>
        <div class="timeline">
          ${proList.length ? proList.map((professional) => professionalTimeline(professional, dayAppointments)).join("") : `<div class="empty">Cadastre profissionais para visualizar a agenda.</div>`}
        </div>
      </section>
    </div>
  `);
}

function comandasPage() {
  const list = [...state.comandas].sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  return pageShell("Comandas", "Controle de serviços, produtos, pagamento, edição e finalização.", `
    <div class="hero-grid">
      <section class="card strong pad span-12">
        <div class="section-head">
          <div>
            <h2>Lista de comandas</h2>
            <p>Editar, remover, cancelar ou finalizar com facilidade.</p>
          </div>
          <button class="pill-btn" data-action="new-order">Nova comanda</button>
        </div>
        <div class="hr"></div>
        ${renderOrderList(list)}
      </section>
    </div>
  `);
}

function financePage() {
  const range = financeRange(30);
  const appts = state.appointments.filter((a) => between(a.date, range.start, range.end));
  const orders = state.comandas.filter((a) => between(a.date, range.start, range.end));
  const gross = totalRevenue(appts, orders);
  const commissions = totalCommissions(appts, orders);
  const fees = totalPaymentFees(appts, orders);
  const net = gross - commissions - fees;
  const breakdown = professionalBreakdown(appts, orders);

  return pageShell("Financeiro", "Bruto, líquido, comissão por profissional e filtros de intervalo.", `
    <div class="hero-grid">
      <section class="card pad span-12">
        <div class="section-head">
          <div>
            <h2>Período de análise</h2>
            <p>Filtro por intervalo para analisar resultado bruto e líquido.</p>
          </div>
          <div class="toolbar">
            <button class="small-btn" data-action="range" data-days="7">7 dias</button>
            <button class="small-btn" data-action="range" data-days="30">30 dias</button>
            <button class="small-btn" data-action="range" data-days="90">90 dias</button>
          </div>
        </div>
        <div class="hr"></div>
        <div class="grid-4">
          ${kpiCard("Valor bruto", brl(gross), "Total transacionado.", "")}
          ${kpiCard("Comissões", brl(commissions), "Repasse aos profissionais.", "")}
          ${kpiCard("Taxas", brl(fees), "Taxas de pagamento.", "")}
          ${kpiCard("Líquido da empresa", brl(net), "Bruto menos custos.", "")}
        </div>
      </section>

      <section class="card strong pad span-12">
        <div class="section-head">
          <div>
            <h2>Comissão por profissional</h2>
            <p>Resumo rápido da performance individual.</p>
          </div>
        </div>
        <div class="hr"></div>
        <div class="grid-3">
          ${breakdown.map((row) => `
            <div class="item">
              <div>
                <h3>${esc(row.name)}</h3>
                <p>${row.count} lançamentos no período</p>
              </div>
              <div style="text-align:right">
                <strong>${brl(row.commission)}</strong>
                <p>${brl(row.revenue)} em receita</p>
              </div>
            </div>
          `).join("") || `<div class="empty">Sem movimento nesse período.</div>`}
        </div>
      </section>
    </div>
  `);
}

function configPage() {
  return pageShell("Config", "Blocos minimizados e fáceis de evoluir.", `
    <div class="tabs-wrap">
      ${accordion("Agenda", "Configura início, término, intervalos e encaixes.", `
        <div class="toolbar"><button class="pill-btn" data-action="open-agenda-config">Editar agenda</button></div>
      `)}
      ${accordion("Taxas", "Pix, dinheiro, débito, crédito e parcelamento.", `
        <div class="toolbar"><button class="pill-btn" data-action="open-fees">Editar taxas</button></div>
      `)}
      ${accordion("Cadastrar Profissionais", "Nome, telefone, nascimento e comissão.", `
        <div class="toolbar"><button class="pill-btn" data-action="open-professional">Adicionar profissional</button></div>
        ${miniList("professionals")}
      `)}
      ${accordion("Cadastrar Clientes", "Nome, telefone, nascimento e preferências.", `
        <div class="toolbar"><button class="pill-btn" data-action="open-client">Adicionar cliente</button></div>
        ${miniList("clients")}
      `)}
      ${accordion("Cadastrar Produtos", "Estoque, compra, venda e comissão.", `
        <div class="toolbar"><button class="pill-btn" data-action="open-product">Adicionar produto</button></div>
        ${miniList("products")}
      `)}
      ${accordion("Cadastrar Serviços", "Duração e preço do serviço.", `
        <div class="toolbar"><button class="pill-btn" data-action="open-service">Adicionar serviço</button></div>
        ${miniList("services")}
      `)}
    </div>
  `);
}

function pageShell(title, subtitle, content) {
  return `
    <section class="page active">
      <div class="section-head">
        <div>
          <h2>${title}</h2>
          <p>${subtitle}</p>
        </div>
        <div class="stats-inline">
          <span class="badge">${state.firebaseReady ? "Firestore pronto" : "Demo local"}</span>
          <span class="badge">${brl(totalRevenue(state.appointments, state.comandas))}</span>
        </div>
      </div>
      ${content}
    </section>
  `;
}

function kpiCard(label, value, note) {
  return `
    <article class="card kpi">
      <div class="label">${label}</div>
      <div class="value">${value}</div>
      <div class="note">${note}</div>
    </article>
  `;
}

function accordion(title, desc, body) {
  return `
    <section class="accordion open">
      <button class="accordion-head" data-action="toggle-accordion">
        <div style="text-align:left">
          <strong>${title}</strong>
          <div style="color:var(--muted);font-size:.88rem">${desc}</div>
        </div>
        <span class="badge">Abrir</span>
      </button>
      <div class="accordion-body">${body}</div>
    </section>
  `;
}

function miniList(entity) {
  const rows = state[entity] || [];
  if (!rows.length) return `<div class="empty">Nenhum item cadastrado ainda.</div>`;
  const mapText = {
    professionals: (x) => `${x.name} · ${x.commissionPercent ?? 0}%`,
    clients: (x) => `${x.name} · ${x.phone || "sem telefone"}`,
    products: (x) => `${x.name} · estoque ${x.quantity ?? 0}`,
    services: (x) => `${x.name} · ${x.durationMinutes ?? 0} min`,
  };
  return `
    <div class="list">
      ${rows.map((row) => `
        <div class="item">
          <div>
            <h3>${esc(mapText[entity](row))}</h3>
            <p>${esc(row.preferences || row.birthDate || row.salePrice || "")}</p>
          </div>
          <div class="item-actions">
            <button class="small-btn" data-action="edit-item" data-type="${entity}" data-id="${row.id}">Editar</button>
            <button class="small-btn" data-action="delete-item" data-type="${entity}" data-id="${row.id}">Remover</button>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

function agendaFields(data) {
  return `
    <div class="form-grid">
      <div class="field"><label>Início do expediente</label><input class="input" name="startHour" type="time" value="${data.startHour || "09:00"}"></div>
      <div class="field"><label>Término do expediente</label><input class="input" name="endHour" type="time" value="${data.endHour || "19:00"}"></div>
      <div class="field"><label>Intervalo entre horários (min)</label><input class="input" name="intervalMinutes" type="number" min="5" step="5" value="${data.intervalMinutes || 30}"></div>
      <div class="field"><label>Ativar bloco de almoço</label>
        <select class="input" name="showLunchBlock">
          <option value="true" ${data.showLunchBlock ? "selected" : ""}>Sim</option>
          <option value="false" ${!data.showLunchBlock ? "selected" : ""}>Não</option>
        </select>
      </div>
      <div class="field"><label>Almoço começa</label><input class="input" name="lunchStart" type="time" value="${data.lunchStart || "12:00"}"></div>
      <div class="field"><label>Almoço termina</label><input class="input" name="lunchEnd" type="time" value="${data.lunchEnd || "13:00"}"></div>
    </div>
  `;
}

function feeFields(data) {
  const block = (key, label) => {
    const item = data[key] || {};
    return `
      <section class="card pad strong">
        <div class="section-head">
          <div><h2 style="font-size:1rem">${label}</h2><p>Taxa, repasse e parcelamento.</p></div>
        </div>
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

function crudFields(entity, item) {
  if (entity === "professionals") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${escAttr(item.name)}"></div>
      <div class="field"><label>Telefone</label><input class="input" name="phone" value="${escAttr(item.phone)}"></div>
      <div class="field"><label>Data de nascimento</label><input class="input" name="birthDate" type="date" value="${escAttr(item.birthDate)}"></div>
      <div class="field"><label>Comissão (%)</label><input class="input" name="commissionPercent" type="number" min="0" max="100" step="0.01" value="${item.commissionPercent ?? 0}"></div>
    </div>
  `;
  if (entity === "clients") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${escAttr(item.name)}"></div>
      <div class="field"><label>Telefone</label><input class="input" name="phone" value="${escAttr(item.phone)}"></div>
      <div class="field"><label>Data de nascimento</label><input class="input" name="birthDate" type="date" value="${escAttr(item.birthDate)}"></div>
      <div class="field full"><label>Preferências</label><textarea class="input" name="preferences">${esc(item.preferences || "")}</textarea></div>
    </div>
  `;
  if (entity === "products") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${escAttr(item.name)}"></div>
      <div class="field"><label>Quantidade</label><input class="input" name="quantity" type="number" min="0" step="1" value="${item.quantity ?? 0}"></div>
      <div class="field"><label>Valor de compra</label><input class="input" name="buyPrice" type="number" min="0" step="0.01" value="${item.buyPrice ?? 0}"></div>
      <div class="field"><label>Valor de venda</label><input class="input" name="salePrice" type="number" min="0" step="0.01" value="${item.salePrice ?? 0}"></div>
      <div class="field"><label>Comissão (R$)</label><input class="input" name="commissionValue" type="number" min="0" step="0.01" value="${item.commissionValue ?? 0}"></div>
    </div>
  `;
  if (entity === "services") return `
    <div class="form-grid">
      <div class="field"><label>Nome</label><input class="input" name="name" required value="${escAttr(item.name)}"></div>
      <div class="field"><label>Duração (min)</label><input class="input" name="durationMinutes" type="number" min="5" step="5" value="${item.durationMinutes ?? 30}"></div>
      <div class="field"><label>Preço</label><input class="input" name="price" type="number" min="0" step="0.01" value="${item.price ?? 0}"></div>
    </div>
  `;
  return `<div class="empty">Modelo ainda não definido.</div>`;
}

function appointmentFields(item) {
  return `
    <div class="form-grid">
      <div class="field"><label>Data</label><input class="input" name="date" type="date" value="${escAttr(item.date || state.selectedDate)}"></div>
      <div class="field"><label>Horário inicial</label><input class="input" name="startTime" type="time" value="${escAttr(item.startTime || "09:00")}"></div>
      <div class="field"><label>Horário final</label><input class="input" name="endTime" type="time" value="${escAttr(item.endTime || "10:00")}"></div>
      <div class="field"><label>Profissional</label>${selectField("professionalId", state.professionals, item.professionalId, true)}</div>
      <div class="field"><label>Modo do cliente</label>
        <select class="input" name="clientMode">
          <option value="cadastro" ${item.guestName ? "" : "selected"}>Cliente cadastrado</option>
          <option value="semCadastro" ${item.guestName ? "selected" : ""}>Cliente sem cadastro</option>
        </select>
      </div>
      <div class="field"><label>Cliente cadastrado</label>${selectField("clientId", state.clients, item.clientId, true)}</div>
      <div class="field full"><label>Nome do cliente sem cadastro</label><input class="input" name="guestName" value="${escAttr(item.guestName || "")}" placeholder="Atendimento avulso"></div>
      <div class="field"><label>Serviço</label>${selectField("serviceId", state.services, item.serviceId, true)}</div>
      <div class="field"><label>Produto</label>${selectField("productId", [{id:"", name:"Sem produto"}].concat(state.products), item.productId || "", false)}</div>
      <div class="field"><label>Status</label>
        <select class="input" name="status">
          ${optStatus("scheduled", item.status)}
          ${optStatus("done", item.status)}
          ${optStatus("absent", item.status)}
          ${optStatus("cancelled", item.status)}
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
      <div class="field"><label>Encaixe fora do expediente</label>
        <label class="badge" style="justify-content:flex-start"><input type="checkbox" name="fitIn" ${item.fitIn ? "checked" : ""}> Ativar encaixe</label>
      </div>
      <div class="field full"><label>Observações</label><textarea class="input" name="notes">${esc(item.notes || "")}</textarea></div>
    </div>
  `;
}

function orderFields(item) {
  return `
    <div class="form-grid">
      <div class="field"><label>Data</label><input class="input" name="date" type="date" value="${escAttr(item.date || state.selectedDate)}"></div>
      <div class="field"><label>Profissional</label>${selectField("professionalId", state.professionals, item.professionalId, true)}</div>
      <div class="field"><label>Cliente</label>${selectField("clientId", state.clients, item.clientId, true)}</div>
      <div class="field"><label>Cliente avulso</label><input class="input" name="guestName" value="${escAttr(item.guestName || "")}" placeholder="Opcional"></div>
      <div class="field"><label>Serviço</label>${selectField("serviceId", state.services, item.serviceId, true)}</div>
      <div class="field"><label>Produto</label>${selectField("productId", [{id:"", name:"Sem produto"}].concat(state.products), item.productId || "", false)}</div>
      <div class="field"><label>Qtd. produto</label><input class="input" name="productQty" type="number" min="1" step="1" value="${item.productQty ?? 1}"></div>
      <div class="field"><label>Status</label>
        <select class="input" name="status">
          ${optStatus("open", item.status)}
          ${optStatus("finalized", item.status)}
          ${optStatus("cancelled", item.status)}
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
      <div class="field full"><label>Observações</label><textarea class="input" name="notes">${esc(item.notes || "")}</textarea></div>
    </div>
  `;
}

function selectField(name, options, selected, required = false) {
  return `
    <select class="input" name="${name}" ${required ? "required" : ""}>
      <option value="">Selecione</option>
      ${options.map((item) => `<option value="${item.id}" ${selected === item.id ? "selected" : ""}>${esc(item.name)}</option>`).join("")}
    </select>
  `;
}

function optStatus(value, current) {
  const label = { scheduled: "Agendado", done: "Realizado", absent: "Ausente", cancelled: "Cancelado", open: "Em aberto", finalized: "Finalizada" }[value];
  return `<option value="${value}" ${current === value ? "selected" : ""}>${label}</option>`;
}

function renderAppointmentList(list) {
  if (!list.length) return `<div class="empty">Sem agendamentos para exibir.</div>`;
  return `<div class="list">${list.map((item) => appointmentCard(item)).join("")}</div>`;
}

function appointmentCard(item) {
  const service = state.services.find((s) => s.id === item.serviceId);
  const pro = state.professionals.find((p) => p.id === item.professionalId);
  const client = state.clients.find((c) => c.id === item.clientId);
  return `
    <div class="item">
      <div>
        <h3>${timeRange(item)}</h3>
        <p>${esc(service?.name || "Serviço")} · ${esc(pro?.name || "Profissional")} · ${esc(client?.name || item.guestName || "Cliente")}</p>
        <div class="stats-inline" style="margin-top:10px">
          <span class="badge ${statusClass(item.status, item.fitIn)}">${statusLabel(item.status, item.fitIn)}</span>
          <span class="badge">${paymentLabels[item.paymentMethod] || "Pagamento"}</span>
        </div>
      </div>
      <div class="item-actions">
        <button class="small-btn" data-action="open-appointment" data-id="${item.id}">Editar</button>
        <button class="small-btn" data-action="delete-item" data-type="appointments" data-id="${item.id}">Remover</button>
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
  const pro = state.professionals.find((p) => p.id === item.professionalId);
  const client = state.clients.find((c) => c.id === item.clientId);
  return `
    <div class="item">
      <div>
        <h3>${esc(item.date)} · ${esc(service?.name || "Comanda")}</h3>
        <p>${esc(pro?.name || "Profissional")} · ${esc(client?.name || item.guestName || "Cliente")}</p>
        <div class="stats-inline" style="margin-top:10px">
          <span class="badge ${orderStatusClass(item.status)}">${orderStatusLabel(item.status)}</span>
          <span class="badge">${paymentLabels[item.paymentMethod] || "Pagamento"}</span>
          ${product ? `<span class="badge">${esc(product.name)} x${item.productQty || 1}</span>` : ""}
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
  const blocks = buildBlocks(professional, dayAppointments);
  return `
    <section class="card pad strong">
      <div class="section-head">
        <div>
          <h2>${esc(professional.name)}</h2>
          <p>${esc(professional.phone || "")} · comissão ${professional.commissionPercent ?? 0}%</p>
        </div>
        <span class="badge">Profissional</span>
      </div>
      <div class="hr"></div>
      <div class="timeline">
        ${blocks.map((b) => `
          <div class="bubble ${b.kind}">
            <strong>${esc(b.label)}</strong>
            <small>${esc(b.subtitle)}</small>
            ${b.id ? `<div style="margin-top:10px"><button class="small-btn" data-action="${b.kind === "available" ? "bubble-new" : "bubble-open"}" data-id="${b.id || ""}" data-time="${b.startTime || ""}" data-professional="${professional.id}">${b.kind === "available" ? "Marcar" : "Abrir"}</button></div>` : `<div style="margin-top:10px"><button class="small-btn" data-action="bubble-new" data-time="${b.startTime}" data-professional="${professional.id}">Marcar</button></div>`}
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

function buildBlocks(professional, dayAppointments) {
  const cfg = state.configs?.agenda || getDefaults().agenda;
  const start = toMinutes(cfg.startHour);
  const end = toMinutes(cfg.endHour);
  const interval = Number(cfg.intervalMinutes || 30);
  const map = new Map();

  dayAppointments.filter((a) => a.professionalId === professional.id && a.status !== "cancelled").forEach((a) => {
    map.set(a.startTime, {
      id: a.id,
      startTime: a.startTime,
      kind: a.status === "absent" ? "absent" : a.fitIn ? "fitin" : "busy",
      label: `${timeRange(a)}`,
      subtitle: `${serviceName(a.serviceId)} · ${clientName(a)}`,
    });
  });

  for (let minute = start; minute < end; minute += interval) {
    const time = fromMinutes(minute);
    if (!map.has(time)) {
      map.set(time, {
        startTime: time,
        kind: isLunch(time, cfg) ? "fitin" : "available",
        label: `${time} ~ ${fromMinutes(Math.min(minute + interval, end))}`,
        subtitle: isLunch(time, cfg) ? "Bloco especial / encaixe" : "Horário disponível",
      });
    }
  }

  return [...map.values()].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
}

function renderCalendarGrid() {
  const month = state.selectedMonth;
  const y = month.getFullYear();
  const m = month.getMonth();
  const first = new Date(y, m, 1);
  const mondayIndex = (first.getDay() + 6) % 7;
  const start = new Date(y, m, 1 - mondayIndex);
  const today = toISODate(new Date());
  const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => `<div class="dow">${d}</div>`).join("");
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = toISODate(d);
    const out = d.getMonth() !== m;
    const cls = ["day", iso === state.selectedDate ? "active" : "", out ? "out" : "", iso === today ? "today" : ""].filter(Boolean).join(" ");
    cells.push(`<button class="${cls}" data-action="pick-day" data-date="${iso}"><span>${d.getDate()}</span></button>`);
  }
  return `<div class="calendar-grid">${days}${cells.join("")}</div>`;
}

function financeRange(days) {
  const end = toISODate(new Date());
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - (days - 1));
  return { start: toISODate(startDate), end };
}

function totalRevenue(appointments, comandas) {
  const a = appointments.reduce((sum, item) => sum + servicePlusProduct(item), 0);
  const c = comandas.reduce((sum, item) => sum + servicePlusProduct(item), 0);
  return a + c;
}

function totalCommissions(appointments, comandas) {
  const calc = (item) => {
    const service = state.services.find((s) => s.id === item.serviceId);
    const pro = state.professionals.find((p) => p.id === item.professionalId);
    const product = state.products.find((p) => p.id === item.productId);
    return ((service?.price || 0) * ((pro?.commissionPercent || 0) / 100)) + ((product?.commissionValue || 0) * (item.productQty || 1));
  };
  return [...appointments, ...comandas].reduce((sum, item) => sum + calc(item), 0);
}

function totalPaymentFees(appointments, comandas) {
  return [...appointments, ...comandas].reduce((sum, item) => {
    const fee = state.configs?.fees?.[item.paymentMethod] || getDefaults().fees[item.paymentMethod];
    const gross = servicePlusProduct(item);
    const rate = Number(fee.rate || 0) / 100;
    const installmentRate = Number(fee.installmentRate || 0) / 100;
    const tax = gross * rate + gross * installmentRate * Math.max((item.installments || 1) - 1, 0);
    return sum + tax;
  }, 0);
}

function professionalBreakdown(appointments, comandas) {
  const map = new Map(state.professionals.map((p) => [p.id, { name: p.name, revenue: 0, commission: 0, count: 0 }]));
  const add = (item) => {
    const row = map.get(item.professionalId);
    if (!row) return;
    row.count += 1;
    row.revenue += servicePlusProduct(item);
    const service = state.services.find((s) => s.id === item.serviceId);
    const product = state.products.find((p) => p.id === item.productId);
    row.commission += ((service?.price || 0) * ((state.professionals.find((p) => p.id === item.professionalId)?.commissionPercent || 0) / 100)) + ((product?.commissionValue || 0) * (item.productQty || 1));
  };
  appointments.forEach(add);
  comandas.forEach(add);
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

function servicePlusProduct(item) {
  const service = state.services.find((s) => s.id === item.serviceId);
  const product = state.products.find((p) => p.id === item.productId);
  return (service?.price || 0) + ((product?.salePrice || 0) * (item.productQty || 1));
}

function hasConflict(payload, currentId = null) {
  const start = toMinutes(payload.startTime);
  const end = toMinutes(payload.endTime);
  return state.appointments.some((item) => {
    if (item.id === currentId) return false;
    if (item.status === "cancelled") return false;
    if (item.professionalId !== payload.professionalId) return false;
    if (item.date !== payload.date) return false;
    const s = toMinutes(item.startTime);
    const e = toMinutes(item.endTime || item.startTime);
    return start < e && end > s;
  });
}

function appointmentsForDate(date) {
  return [...state.appointments].filter((a) => a.date === date);
}
function todaysAppointments() {
  return appointmentsForDate(toISODate(new Date()));
}
function sortedUpcoming() {
  const today = toISODate(new Date());
  return [...state.appointments].filter((a) => a.status !== "cancelled" && a.date >= today).sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
}
function monthLabel(date) {
  return date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}
function shiftDate(date, delta) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return toISODate(d);
}
function between(date, start, end) {
  return date >= start && date <= end;
}
function selectById(entity, id) {
  return (state[entity] || []).find((item) => item.id === id);
}
function getById(entity, id) {
  return selectById(entity, id);
}
function timeRange(item) {
  return `${item.startTime || "--:--"} ~ ${item.endTime || "--:--"}`;
}
function clientName(item) {
  return state.clients.find((c) => c.id === item.clientId)?.name || item.guestName || "Cliente";
}
function serviceName(id) {
  return state.services.find((s) => s.id === id)?.name || "Serviço";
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
function isLunch(time, cfg) {
  if (!cfg.showLunchBlock) return false;
  return time >= cfg.lunchStart && time < cfg.lunchEnd;
}
function toMinutes(time) {
  const [h, m] = String(time || "00:00").split(":").map(Number);
  return (h * 60) + (m || 0);
}
function fromMinutes(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
function addMinutes(time, minutes) {
  return fromMinutes(toMinutes(time) + Number(minutes || 0));
}
function brl(value) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
}
function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function escAttr(value) {
  return esc(value).replaceAll("'", "&#39;");
}
function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function emptyAppointment(preset = {}) {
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
    fitIn: false,
    paymentMethod: "pix",
    installments: 1,
    feePayer: "empresa",
    notes: "",
  };
}
function emptyOrder() {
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
function payloadCrud(entity, form, item) {
  if (entity === "professionals") {
    return { name: form.name.value, phone: form.phone.value, birthDate: form.birthDate.value, commissionPercent: Number(form.commissionPercent.value), createdAt: item.createdAt || new Date().toISOString() };
  }
  if (entity === "clients") {
    return { name: form.name.value, phone: form.phone.value, birthDate: form.birthDate.value, preferences: form.preferences.value, createdAt: item.createdAt || new Date().toISOString() };
  }
  if (entity === "products") {
    return { name: form.name.value, quantity: Number(form.quantity.value), buyPrice: Number(form.buyPrice.value), salePrice: Number(form.salePrice.value), commissionValue: Number(form.commissionValue.value), createdAt: item.createdAt || new Date().toISOString() };
  }
  if (entity === "services") {
    return { name: form.name.value, durationMinutes: Number(form.durationMinutes.value), price: Number(form.price.value), createdAt: item.createdAt || new Date().toISOString() };
  }
  return {};
}
function feeBlock(form, key) {
  return {
    rate: Number(form[`${key}_rate`].value),
    passedToClient: form[`${key}_pass`].value === "cliente",
    installments: Number(form[`${key}_installments`].value),
    installmentRate: Number(form[`${key}_installmentRate`].value),
  };
}
