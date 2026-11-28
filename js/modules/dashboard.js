(() => {
    'use strict';

    // =========================================================
    // IKON (SVG KONSTAN)
    // =========================================================
    const svg = (paths, size = 18) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

    const ICON = {
        bill: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h4"/>'),
        box: svg('<path d="M21 8l-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8"/>'),
        calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
        ruler: svg('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
        whatsapp: svg('<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-5.2A8.5 8.5 0 1 1 21 11.5z"/>', 15),
        plus: svg('<path d="M12 5v14M5 12h14"/>', 16),
        arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 16)
    };

    const Dashboard = {
        render() {
            const kpiHead = (icon, label) => `
                <div class="dsh-kpi-head">
                    <i class="dsh-kpi-icon">${icon}</i>
                    <span>${label}</span>
                </div>
            `;

            const tab = (key, id, label, countId, selected) => `
                <button type="button"
                    class="dsh-tab${selected ? ' is-on' : ''}"
                    role="tab"
                    id="${id}"
                    aria-selected="${selected ? 'true' : 'false'}"
                    aria-controls="${id.replace('dashTab', 'dashPanel')}"
                    tabindex="${selected ? '0' : '-1'}"
                    data-dsh-tab="${key}">
                    ${label}<em id="${countId}">—</em>
                </button>
            `;

            return `
                <section class="dsh">

                    <div class="dsh-head">
                        <div>
                            <span class="dsh-eyebrow" id="dashboardDate">Memuat tanggal...</span>
                            <p>Ringkasan pekerjaan dan hal yang perlu ditindaklanjuti.</p>
                        </div>

                        <div class="dsh-actions" aria-label="Aksi cepat">
                            <button type="button" class="dsh-btn" data-dashboard-module="schedule">
                                ${ICON.calendar}Tambah Jadwal
                            </button>
                            <button type="button" class="dsh-btn primary" data-dashboard-module="receipts">
                                ${ICON.plus}Buat Transaksi
                            </button>
                        </div>
                    </div>

                    <!-- KPI -->
                    <div class="dsh-kpis">

                        <article class="dsh-kpi is-bill">
                            ${kpiHead(ICON.bill, 'Sisa Tagihan')}
                            <strong id="dashOutstanding">—</strong>
                            <small id="dashOutstandingNote">Menghitung pembayaran...</small>
                            <button type="button" class="dsh-kpi-link" data-dashboard-module="receipts">
                                Lihat tagihan ${ICON.arrow}
                            </button>
                        </article>

                        <article class="dsh-kpi is-order">
                            ${kpiHead(ICON.box, 'Pesanan Belum Selesai')}
                            <strong id="dashActiveProduction">—</strong>
                            <small>Belum diatur, menunggu, atau sedang diproduksi</small>
                        </article>

                        <article class="dsh-kpi is-late">
                            ${kpiHead(ICON.calendar, 'Jadwal Lewat')}
                            <strong id="dashOverdue">—</strong>
                            <small id="dashOverdueNote">Perlu dijadwalkan ulang</small>
                        </article>

                        <article class="dsh-kpi is-draft">
                            ${kpiHead(ICON.ruler, 'Pengukuran Draf')}
                            <strong id="dashDraftMeasurements">—</strong>
                            <small>Perlu dilengkapi atau ditinjau</small>
                        </article>

                    </div>

                    <div class="dsh-grid">

                        <!-- PERLU TINDAKAN -->
                        <section class="dsh-card">
                            <div class="dsh-card-head">
                                <div>
                                    <h2>Perlu Tindakan</h2>
                                    <p id="dashPanelHint">Diurutkan dari sisa tagihan terbesar.</p>
                                </div>
                            </div>

                            <div class="dsh-tabs" role="tablist" aria-label="Perlu tindakan">
                                ${tab('billing', 'dashTabBilling', 'Tagihan', 'dashCountBilling', true)}
                                ${tab('late', 'dashTabLate', 'Jadwal Lewat', 'dashCountLate', false)}
                                ${tab('draft', 'dashTabDraft', 'Pengukuran Draf', 'dashCountDraft', false)}
                            </div>

                            <div class="dsh-tabpanel" id="dashPanelBilling" role="tabpanel"
                                aria-labelledby="dashTabBilling">
                                <p class="dsh-loading">Memuat tagihan...</p>
                            </div>

                            <div class="dsh-tabpanel" id="dashPanelLate" role="tabpanel"
                                aria-labelledby="dashTabLate" hidden>
                                <p class="dsh-loading">Memuat jadwal...</p>
                            </div>

                            <div class="dsh-tabpanel" id="dashPanelDraft" role="tabpanel"
                                aria-labelledby="dashTabDraft" hidden>
                                <p class="dsh-loading">Memuat data ukur...</p>
                            </div>
                        </section>

                        <div class="dsh-col">

                            <!-- TAHAP PEKERJAAN -->
                            <section class="dsh-card">
                                <div class="dsh-card-head">
                                    <div>
                                        <h2>Tahap Pekerjaan</h2>
                                        <p id="dashStagesHint">Menghitung progres...</p>
                                    </div>
                                </div>

                                <div id="dashStages">
                                    <p class="dsh-loading">Menghubungkan progres pekerjaan...</p>
                                </div>
                            </section>

                            <!-- JADWAL LEWAT -->
                            <section class="dsh-card" id="dashLateCard" hidden>
                                <div class="dsh-card-head">
                                    <div>
                                        <h2>Jadwal Lewat</h2>
                                        <p>Belum diperbarui statusnya.</p>
                                    </div>
                                    <em class="dsh-chip is-red" id="dashLateChip">0</em>
                                </div>

                                <div id="dashLateList"></div>

                                <button type="button" class="dsh-btn full" data-dashboard-module="schedule">
                                    Jadwalkan ulang
                                </button>
                            </section>

                        </div>
                    </div>

                    <p id="dashMessage" class="dsh-message" role="status" aria-live="polite"></p>
                </section>
            `;
        },

        async init() {
            const $ = id => document.getElementById(id);
            const setText = (id, value) => {
                const element = $(id);
                if (element) element.textContent = value;
            };
            const client = window.gmSupabase || window.supabaseClient;
            const message = $('dashMessage');
            const root = document.querySelector('.dsh');

            const todayISO = () => {
                const date = new Date();
                const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
                return localDate.toISOString().slice(0, 10);
            };
            const today = todayISO();

            const formatDate = value => {
                if (!value) return '—';
                const raw = String(value).slice(0, 10);
                const date = new Date(raw + 'T00:00:00');
                if (Number.isNaN(date.getTime())) return '—';
                return date.toLocaleDateString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                });
            };

            const formatMoney = value => new Intl.NumberFormat('id-ID', {
                style: 'currency',
                currency: 'IDR',
                maximumFractionDigits: 0
            }).format(Number(value) || 0);

            const daysLate = value => {
                const raw = String(value || '').slice(0, 10);
                const date = new Date(raw + 'T00:00:00');
                const now = new Date(today + 'T00:00:00');
                if (Number.isNaN(date.getTime())) return 0;
                return Math.max(0, Math.round((now - date) / 86400000));
            };

            const REFUND_TYPES = [
                'refund',
                'refund_payment',
                'pengembalian_dana'
            ];

            const paymentFlow = payment => {
                const type = String(payment?.payment_type || '')
                    .trim()
                    .toLowerCase();

                const amount = Math.abs(Number(payment?.amount) || 0);

                return REFUND_TYPES.includes(type) ? -amount : amount;
            };

            const statusLabel = value => ({
                paid: 'Lunas',
                partial: 'Belum lunas (DP)',
                unpaid: 'Belum dibayar',
                waiting: 'Menunggu produksi',
                in_production: 'Proses produksi',
                ready_for_installation: 'Siap dipasang',
                completed: 'Selesai',
                cancelled: 'Dibatalkan',
                scheduled: 'Terjadwal',
                confirmed: 'Dikonfirmasi',
                in_progress: 'Sedang dikerjakan',
                rescheduled: 'Dijadwalkan ulang',
                draft: 'Draf'
            })[String(value || '').toLowerCase()] || value || '—';

            const workTypeLabel = value => ({
                survey: 'Survei',
                measurement: 'Pengukuran',
                installation: 'Pemasangan',
                service: 'Servis',
                curtain_laundry: 'Laundry gorden'
            })[value] || value || 'Pekerjaan';

            // ---------- pembantu DOM ----------
            const el = (tag, className = '', text = '') => {
                const node = document.createElement(tag);
                if (className) node.className = className;
                if (text !== '') node.textContent = text;
                return node;
            };

            const initials = name => {
                const words = String(name || '')
                    .replace(/[()]/g, '')
                    .split(/\s+/)
                    .filter(word => word && !/^(kak|bapak|ibu|bu|pak)$/i.test(word));
                if (!words.length) return '?';
                return (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase();
            };

            const tone = name => {
                let hash = 0;
                for (const char of String(name || '')) {
                    hash = (hash * 31 + char.charCodeAt(0)) % 997;
                }
                return hash % 4;
            };

            const waLink = (number, text) => {
                let digits = String(number || '').replace(/\D/g, '');
                if (digits.length < 9) return null;
                if (digits.startsWith('0')) digits = '62' + digits.slice(1);
                return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(text);
            };

            setText('dashboardDate', new Date().toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric'
            }));

            // ---------- akses modul ----------
            const allowedModules = Array.isArray(window.gmModuleAccess)
                ? new Set(window.gmModuleAccess)
                : null;

            const isDenied = key => !!allowedModules && !allowedModules.has(key);

            const applyAccess = () => {
                root?.querySelectorAll('[data-dashboard-module]').forEach(button => {
                    const denied = isDenied(button.dataset.dashboardModule);

                    if (button.classList.contains('dsh-stage')) {
                        button.disabled = denied;
                        if (denied) {
                            button.title = 'Akses modul ini belum diberikan oleh Owner.';
                        }
                    } else {
                        button.hidden = denied;
                    }
                });
            };

            // ---------- tab ----------
            const TAB_HINTS = {
                billing: 'Diurutkan dari sisa tagihan terbesar.',
                late: 'Diurutkan dari yang paling lama terlewat.',
                draft: 'Pengukuran terbaru ditampilkan lebih dulu.'
            };

            const PANEL_IDS = {
                billing: 'dashPanelBilling',
                late: 'dashPanelLate',
                draft: 'dashPanelDraft'
            };

            const selectTab = (key, focus = false) => {
                root?.querySelectorAll('[data-dsh-tab]').forEach(button => {
                    const selected = button.dataset.dshTab === key;
                    button.classList.toggle('is-on', selected);
                    button.setAttribute('aria-selected', selected ? 'true' : 'false');
                    button.tabIndex = selected ? 0 : -1;
                    if (selected && focus) button.focus();
                });

                Object.entries(PANEL_IDS).forEach(([panelKey, panelId]) => {
                    const panel = $(panelId);
                    if (panel) panel.hidden = panelKey !== key;
                });

                setText('dashPanelHint', TAB_HINTS[key]);
            };

            root?.addEventListener('click', event => {
                const tabButton = event.target.closest('[data-dsh-tab]');

                if (tabButton && root.contains(tabButton)) {
                    selectTab(tabButton.dataset.dshTab);
                    return;
                }

                const button = event.target.closest('[data-dashboard-module]');

                if (!button || button.disabled || isDenied(button.dataset.dashboardModule)) {
                    return;
                }

                const moduleButton = document.querySelector(
                    '.gm-nav-button[data-module="' + button.dataset.dashboardModule + '"]'
                );

                if (moduleButton && !moduleButton.hidden) moduleButton.click();
            });

            root?.addEventListener('keydown', event => {
                const tabButton = event.target.closest('[data-dsh-tab]');

                if (!tabButton || !['ArrowRight', 'ArrowLeft'].includes(event.key)) return;

                const keys = Object.keys(PANEL_IDS);
                const index = keys.indexOf(tabButton.dataset.dshTab);
                const next = event.key === 'ArrowRight'
                    ? (index + 1) % keys.length
                    : (index - 1 + keys.length) % keys.length;

                event.preventDefault();
                selectTab(keys[next], true);
            });

            // ---------- tampilan daftar ----------
            const renderMessageBox = (container, text, isError) => {
                container.replaceChildren(
                    el('p', 'dsh-empty' + (isError ? ' is-error' : ''), text)
                );
            };

            const renderPanel = (id, { columns, rows, emptyText, errorText, footer }) => {
                const container = $(id);
                if (!container) return;

                if (errorText) {
                    renderMessageBox(container, errorText, true);
                    return;
                }

                if (!rows.length) {
                    renderMessageBox(container, emptyText, false);
                    return;
                }

                const table = el('div', 'dsh-table');
                const head = el('div', 'dsh-trh');
                columns.forEach(label => head.appendChild(el('span', '', label)));
                table.appendChild(head);

                rows.forEach(item => {
                    const row = el('div', 'dsh-row');

                    const who = el('div', 'dsh-who');
                    who.appendChild(
                        el('span', 'dsh-av dsh-tone-' + tone(item.title), initials(item.title))
                    );
                    const info = el('div', 'dsh-info');
                    info.append(el('b', '', item.title), el('small', '', item.sub));
                    who.appendChild(info);

                    const value = el('div', 'dsh-val');
                    value.append(
                        el('strong', item.due ? 'is-due' : '', item.value),
                        el('small', '', item.valueNote)
                    );

                    const badgeCell = el('div', 'dsh-badge-cell');
                    badgeCell.appendChild(
                        el('span', 'dsh-badge is-' + (item.tone || 'gold'), item.badge)
                    );

                    const actionCell = el('div', 'dsh-act-cell');
                    const action = item.action;

                    if (action.href) {
                        const link = el('a', 'dsh-act is-wa');
                        link.href = action.href;
                        link.target = '_blank';
                        link.rel = 'noopener noreferrer';
                        link.setAttribute('aria-label', action.aria);
                        link.innerHTML = ICON.whatsapp;
                        link.appendChild(document.createTextNode(action.label));
                        actionCell.appendChild(link);
                    } else {
                        const button = el('button', 'dsh-act', action.label);
                        button.type = 'button';
                        button.dataset.dashboardModule = action.module;
                        button.setAttribute('aria-label', action.aria);
                        actionCell.appendChild(button);
                    }

                    row.append(who, value, badgeCell, actionCell);
                    table.appendChild(row);
                });

                const foot = el('div', 'dsh-foot');
                foot.appendChild(el('span', '', footer.text));
                const more = el('button', 'dsh-link', footer.label);
                more.type = 'button';
                more.dataset.dashboardModule = footer.module;
                more.insertAdjacentHTML('beforeend', ICON.arrow);
                foot.appendChild(more);

                container.replaceChildren(table, foot);
            };

            const renderStages = (stages, total, errorText) => {
                const container = $('dashStages');
                if (!container) return;

                if (errorText) {
                    setText('dashStagesHint', 'Progres belum lengkap');
                    renderMessageBox(container, errorText, true);
                    return;
                }

                if (!total) {
                    setText('dashStagesHint', 'Semua pekerjaan sudah rampung');
                    renderMessageBox(container, 'Belum ada pekerjaan aktif untuk ditampilkan.', false);
                    return;
                }

                setText(
                    'dashStagesHint',
                    total.toLocaleString('id-ID') + ' transaksi belum rampung'
                );

                const bar = el('div', 'dsh-bar');
                bar.setAttribute('aria-hidden', 'true');
                stages.filter(stage => stage.count > 0).forEach(stage => {
                    const part = el('i');
                    part.style.flex = String(stage.count);
                    part.style.background = stage.color;
                    bar.appendChild(part);
                });

                const list = el('div', 'dsh-stage-list');
                stages.forEach(stage => {
                    const item = el('button', 'dsh-stage');
                    item.type = 'button';
                    item.dataset.dashboardModule = stage.module;

                    const label = el('span', 'dsh-stage-name');
                    const dot = el('i');
                    dot.style.background = stage.color;
                    label.append(dot, document.createTextNode(stage.label));

                    item.append(label, el('b', '', stage.count.toLocaleString('id-ID')));
                    list.appendChild(item);
                });

                container.replaceChildren(bar, list);
            };

            const renderLateCard = (items, total) => {
                const card = $('dashLateCard');
                const list = $('dashLateList');
                if (!card || !list) return;

                card.hidden = !items.length;
                setText('dashLateChip', String(total));
                list.replaceChildren();

                items.forEach(item => {
                    const row = el('div', 'dsh-late');
                    row.appendChild(el('span', 'dsh-dot'));
                    const copy = el('div');
                    copy.append(el('b', '', item.title), el('small', '', item.detail));
                    row.appendChild(copy);
                    list.appendChild(row);
                });
            };

            const resetMetrics = () => {
                [
                    'dashOutstanding',
                    'dashOutstandingNote',
                    'dashActiveProduction',
                    'dashOverdue',
                    'dashDraftMeasurements',
                    'dashCountBilling',
                    'dashCountLate',
                    'dashCountDraft'
                ].forEach(id => setText(id, '—'));
            };

            const showOfflineErrors = text => {
                renderPanel('dashPanelBilling', { errorText: text });
                renderPanel('dashPanelLate', { errorText: text });
                renderPanel('dashPanelDraft', { errorText: text });
                renderStages([], 0, text);
                renderLateCard([], 0);
            };

            applyAccess();

            if (!client) {
                resetMetrics();
                if (message) message.textContent =
                    'Koneksi Supabase belum tersedia. Periksa config.js dan proses login.';
                showOfflineErrors('Data tidak dapat dimuat tanpa koneksi Supabase.');
                applyAccess();
                return;
            }

            try {
                const [
                    customersResult,
                    salesResult,
                    upcomingResult,
                    overdueResult,
                    measurementsResult,
                    productionResult
                ] = await Promise.all([
                    client.from('customers')
                        .select('id,full_name,phone,whatsapp')
                        .order('full_name', { ascending: true })
                        .limit(5000),

                    client.from('sales')
                        .select('id,sale_number,sale_date,customer_id,total,payment_status,cancelled_at')
                        .order('sale_date', { ascending: false })
                        .limit(1000),

                    client.from('work_schedules')
                        .select('id,schedule_number,customer_id,work_type,scheduled_date,scheduled_time,status')
                        .gte('scheduled_date', today)
                        .order('scheduled_date', { ascending: true })
                        .order('scheduled_time', { ascending: true })
                        .limit(50),

                    client.from('work_schedules')
                        .select('id,schedule_number,customer_id,work_type,scheduled_date,scheduled_time,status', { count: 'exact' })
                        .lt('scheduled_date', today)
                        .in('status', ['scheduled', 'confirmed', 'in_progress', 'rescheduled'])
                        .order('scheduled_date', { ascending: true })
                        .limit(20),

                    client.from('measurements')
                        .select('id,schedule_id,measurement_number,measured_at,status')
                        .eq('status', 'draft')
                        .order('measured_at', { ascending: false })
                        .limit(100),

                    client.from('production_orders')
                        .select('sale_id,status,updated_at')
                        .order('updated_at', { ascending: false })
                        .limit(2000)
                ]);

                const customers = customersResult.data || [];
                const sales = salesResult.data || [];
                const upcomingSchedules = upcomingResult.data || [];
                const overdueSchedules = overdueResult.data || [];
                const draftMeasurements = measurementsResult.data || [];
                const productionOrders = productionResult.data || [];
                const customerMap = new Map(
                    customers.map(customer => [String(customer.id), customer])
                );

                const saleIds = sales.map(sale => sale.id).filter(Boolean);
                const measurementScheduleIds = [...new Set(
                    draftMeasurements.map(item => item.schedule_id).filter(Boolean)
                )];

                const [paymentsResult, measurementSchedulesResult, saleSchedulesResult] = await Promise.all([
                    saleIds.length
                        ? client.from('payments')
                            .select('sale_id,amount,payment_date,payment_type')
                            .in('sale_id', saleIds)
                            .limit(10000)
                        : Promise.resolve({ data: [], error: null }),

                    measurementScheduleIds.length
                        ? client.from('work_schedules')
                            .select('id,customer_id,schedule_number')
                            .in('id', measurementScheduleIds)
                        : Promise.resolve({ data: [], error: null }),

                    saleIds.length
                        ? client.from('work_schedules')
                            .select('id,sale_id,work_type,scheduled_date,status')
                            .in('sale_id', saleIds)
                            .order('scheduled_date', { ascending: false })
                            .limit(5000)
                        : Promise.resolve({ data: [], error: null })
                ]);

                const saleSchedules = saleSchedulesResult.data || [];
                const saleScheduleIds = [...new Set(saleSchedules.map(item => item.id).filter(Boolean))];
                const linkedMeasurementsResult = saleScheduleIds.length && !saleSchedulesResult.error
                    ? await client.from('measurements')
                        .select('id,schedule_id,status,measured_at')
                        .in('schedule_id', saleScheduleIds)
                        .order('measured_at', { ascending: false })
                        .limit(5000)
                    : { data: [], error: saleSchedulesResult.error || null };

                const payments = paymentsResult.data || [];
                const measurementSchedules = measurementSchedulesResult.data || [];
                const linkedMeasurements = linkedMeasurementsResult.data || [];

                const schedulesBySale = new Map();
                saleSchedules.forEach(schedule => {
                    const key = String(schedule.sale_id);
                    if (!schedulesBySale.has(key)) schedulesBySale.set(key, []);
                    schedulesBySale.get(key).push(schedule);
                });

                const measurementsBySchedule = new Map();
                linkedMeasurements.forEach(measurement => {
                    const key = String(measurement.schedule_id);
                    if (!measurementsBySchedule.has(key)) measurementsBySchedule.set(key, []);
                    measurementsBySchedule.get(key).push(measurement);
                });

                const measurementScheduleMap = new Map(
                    measurementSchedules.map(schedule => [String(schedule.id), schedule])
                );

                const paymentsBySale = new Map();
                payments.forEach(payment => {
                    const key = String(payment.sale_id);
                    paymentsBySale.set(
                        key,
                        (paymentsBySale.get(key) || 0) + paymentFlow(payment)
                    );
                });

                const activeSales = sales.filter(sale => !sale.cancelled_at);

                const productionBySale = new Map();
                productionOrders.forEach(order => {
                    if (!productionBySale.has(String(order.sale_id))) {
                        productionBySale.set(String(order.sale_id), order);
                    }
                });

                const activeProductionStatuses = [
                    'waiting',
                    'in_production',
                    'ready_for_installation'
                ];

                const productionItems = activeSales
                    .map(sale => ({ sale, order: productionBySale.get(String(sale.id)) }))
                    .filter(item =>
                        !item.order || activeProductionStatuses.includes(item.order.status)
                    );

                const outstandingItems = activeSales
                    .map(sale => {
                        const total = Number(sale.total || 0);
                        const paid = paymentsBySale.get(String(sale.id)) || 0;

                        return { sale, balance: Math.max(0, total - paid) };
                    })
                    .filter(item => item.balance > 0)
                    .sort((a, b) => b.balance - a.balance);

                const todaySchedules = upcomingSchedules.filter(schedule =>
                    schedule.scheduled_date === today &&
                    !['completed', 'cancelled'].includes(schedule.status)
                );

                const overdueActive = overdueSchedules.filter(schedule =>
                    !['completed', 'cancelled'].includes(schedule.status)
                );
                const overdueTotal = overdueResult.count ?? overdueActive.length;

                const billingFailed = salesResult.error || paymentsResult.error;
                const scheduleError = upcomingResult.error || overdueResult.error;

                // =================================================
                // KPI
                // =================================================
                const outstandingTotal = outstandingItems.reduce(
                    (sum, item) => sum + item.balance,
                    0
                );

                setText('dashOutstanding',
                    billingFailed ? '—' : formatMoney(outstandingTotal));
                setText('dashOutstandingNote',
                    billingFailed
                        ? 'Data pembayaran belum dapat dihitung'
                        : outstandingItems.length.toLocaleString('id-ID') + ' transaksi belum lunas');

                setText('dashActiveProduction',
                    salesResult.error || productionResult.error
                        ? '—'
                        : productionItems.length.toLocaleString('id-ID'));

                setText('dashOverdue',
                    overdueResult.error ? '—' : Number(overdueTotal).toLocaleString('id-ID'));
                setText('dashOverdueNote',
                    upcomingResult.error
                        ? 'Perlu dijadwalkan ulang'
                        : todaySchedules.length.toLocaleString('id-ID') +
                            ' jadwal hari ini · perlu dijadwalkan ulang');

                setText('dashDraftMeasurements',
                    measurementsResult.error ? '—' : draftMeasurements.length.toLocaleString('id-ID'));

                setText('dashCountBilling', billingFailed ? '—' : String(outstandingItems.length));
                setText('dashCountLate', overdueResult.error ? '—' : String(overdueTotal));
                setText('dashCountDraft', measurementsResult.error ? '—' : String(draftMeasurements.length));

                // =================================================
                // TAB: TAGIHAN
                // =================================================
                const billingRows = outstandingItems.slice(0, 5).map(item => {
                    const sale = item.sale;
                    const customer = customerMap.get(String(sale.customer_id));
                    const name = customer?.full_name || 'Pelanggan tidak diketahui';
                    const number = sale.sale_number || 'Transaksi';

                    const link = waLink(
                        customer?.whatsapp || customer?.phone,
                        'Halo ' + name + ', kami dari Gorden Malang. ' +
                        'Mengingatkan sisa pembayaran transaksi ' + number +
                        ' sebesar ' + formatMoney(item.balance) + '. Terima kasih.'
                    );

                    return {
                        title: name,
                        sub: number,
                        value: formatMoney(item.balance),
                        valueNote: 'dari total ' + formatMoney(sale.total),
                        due: true,
                        badge: statusLabel(sale.payment_status),
                        tone: 'gold',
                        action: link
                            ? { label: 'Tagih', href: link, aria: 'Tagih ' + name + ' lewat WhatsApp' }
                            : { label: 'Buka', module: 'receipts', aria: 'Buka transaksi ' + number }
                    };
                });

                renderPanel('dashPanelBilling', {
                    columns: ['Pelanggan', 'Sisa tagihan', 'Status', ''],
                    rows: billingRows,
                    emptyText: 'Tidak ada sisa tagihan.',
                    errorText: salesResult.error
                        ? 'Data transaksi tidak dapat dimuat: ' + salesResult.error.message
                        : paymentsResult.error
                            ? 'Data pembayaran tidak dapat dimuat: ' + paymentsResult.error.message
                            : '',
                    footer: {
                        text: 'Menampilkan ' + billingRows.length + ' dari ' +
                            outstandingItems.length + ' tagihan',
                        label: 'Lihat semua tagihan',
                        module: 'receipts'
                    }
                });

                // =================================================
                // TAB: JADWAL LEWAT
                // =================================================
                const lateRows = overdueActive.slice(0, 5).map(schedule => {
                    const customer = customerMap.get(String(schedule.customer_id));
                    const name = customer?.full_name || 'Pelanggan belum diketahui';
                    const days = daysLate(schedule.scheduled_date);

                    return {
                        title: name,
                        sub: schedule.schedule_number || 'Jadwal',
                        value: days.toLocaleString('id-ID') + ' hari',
                        valueNote: 'Jadwal ' + formatDate(schedule.scheduled_date),
                        due: true,
                        badge: workTypeLabel(schedule.work_type),
                        tone: 'red',
                        action: {
                            label: 'Jadwalkan ulang',
                            module: 'schedule',
                            aria: 'Jadwalkan ulang ' + name
                        }
                    };
                });

                renderPanel('dashPanelLate', {
                    columns: ['Pelanggan', 'Terlambat', 'Pekerjaan', ''],
                    rows: lateRows,
                    emptyText: 'Tidak ada jadwal yang terlewat.',
                    errorText: scheduleError
                        ? 'Jadwal tidak dapat dimuat: ' + scheduleError.message
                        : '',
                    footer: {
                        text: 'Menampilkan ' + lateRows.length + ' dari ' +
                            Number(overdueTotal).toLocaleString('id-ID') + ' jadwal terlewat',
                        label: 'Buka jadwal',
                        module: 'schedule'
                    }
                });

                renderLateCard(
                    scheduleError
                        ? []
                        : overdueActive.slice(0, 4).map(schedule => {
                            const customer = customerMap.get(String(schedule.customer_id));
                            return {
                                title: customer?.full_name || 'Pelanggan belum diketahui',
                                detail: workTypeLabel(schedule.work_type) + ' · ' +
                                    daysLate(schedule.scheduled_date) + ' hari lewat'
                            };
                        }),
                    overdueTotal
                );

                // =================================================
                // TAB: PENGUKURAN DRAF
                // =================================================
                const draftRows = draftMeasurements.slice(0, 5).map(measurement => {
                    const schedule = measurementScheduleMap.get(String(measurement.schedule_id));
                    const customer = schedule
                        ? customerMap.get(String(schedule.customer_id))
                        : null;
                    const name = customer?.full_name || 'Pelanggan tidak diketahui';

                    return {
                        title: name,
                        sub: (measurement.measurement_number || 'Pengukuran tanpa nomor') +
                            (schedule?.schedule_number ? ' · ' + schedule.schedule_number : ''),
                        value: formatDate(measurement.measured_at),
                        valueNote: 'Tanggal ukur',
                        due: false,
                        badge: statusLabel(measurement.status),
                        tone: 'gold',
                        action: {
                            label: 'Lengkapi',
                            module: 'measurement',
                            aria: 'Lengkapi pengukuran ' + name
                        }
                    };
                });

                renderPanel('dashPanelDraft', {
                    columns: ['Pelanggan', 'Tanggal', 'Status', ''],
                    rows: draftRows,
                    emptyText: 'Tidak ada pengukuran draf.',
                    errorText: measurementsResult.error
                        ? 'Data pengukuran tidak dapat dimuat: ' + measurementsResult.error.message
                        : measurementScheduleIds.length && measurementSchedulesResult.error
                            ? 'Jadwal pelanggan pengukuran tidak dapat dimuat: ' + measurementSchedulesResult.error.message
                            : '',
                    footer: {
                        text: 'Menampilkan ' + draftRows.length + ' dari ' +
                            draftMeasurements.length + ' draf',
                        label: 'Buka pengukuran',
                        module: 'measurement'
                    }
                });

                // =================================================
                // TAHAP PEKERJAAN
                // Tahap = langkah pertama yang belum selesai.
                // =================================================
                const stages = [
                    { key: 'measurement', label: 'Pengukuran', module: 'measurement', color: '#1F3F8F', count: 0 },
                    { key: 'production', label: 'Produksi', module: 'production', color: '#B08A4B', count: 0 },
                    { key: 'installation', label: 'Pemasangan', module: 'schedule', color: '#16643F', count: 0 },
                    { key: 'payment', label: 'Pelunasan', module: 'receipts', color: '#8A1F55', count: 0 }
                ];
                const stageByKey = new Map(stages.map(stage => [stage.key, stage]));

                activeSales.forEach(sale => {
                    const schedulesOfSale = schedulesBySale.get(String(sale.id)) || [];
                    const measureSchedules = schedulesOfSale.filter(item =>
                        ['measurement', 'survey'].includes(item.work_type) &&
                        item.status !== 'cancelled'
                    );
                    const measuredRows = measureSchedules
                        .flatMap(item => measurementsBySchedule.get(String(item.id)) || [])
                        .filter(item => item.status !== 'cancelled');

                    const order = productionBySale.get(String(sale.id));
                    const installed = schedulesOfSale.some(item =>
                        item.work_type === 'installation' && item.status === 'completed'
                    );
                    const produced = installed ||
                        ['ready_for_installation', 'completed'].includes(order?.status);
                    const measured = produced ||
                        measuredRows.some(item => item.status === 'completed');

                    const total = Number(sale.total || 0);
                    const paid = paymentsBySale.get(String(sale.id)) || 0;

                    let key = null;
                    if (!measured) key = 'measurement';
                    else if (!produced) key = 'production';
                    else if (!installed) key = 'installation';
                    else if (total - paid > 0) key = 'payment';

                    if (key) stageByKey.get(key).count += 1;
                });

                const stageTotal = stages.reduce((sum, stage) => sum + stage.count, 0);
                const flowError = salesResult.error || paymentsResult.error ||
                    productionResult.error || saleSchedulesResult.error ||
                    linkedMeasurementsResult.error;

                renderStages(
                    stages,
                    stageTotal,
                    flowError
                        ? 'Progres belum lengkap karena sebagian data terkait tidak dapat dimuat. Periksa izin akses Supabase untuk transaksi, jadwal, pengukuran, produksi, dan pembayaran.'
                        : ''
                );

                applyAccess();

                const issues = [
                    customersResult.error && 'pelanggan',
                    salesResult.error && 'transaksi',
                    paymentsResult.error && 'pembayaran',
                    scheduleError && 'jadwal',
                    (measurementsResult.error || measurementSchedulesResult.error) && 'pengukuran',
                    productionResult.error && 'produksi',
                    (saleSchedulesResult.error || linkedMeasurementsResult.error) && 'tahap pekerjaan'
                ].filter(Boolean);

                if (message) {
                    message.textContent = issues.length
                        ? 'Sebagian ringkasan belum dapat dimuat (' + issues.join(', ') + '). Periksa izin akses Supabase untuk tabel terkait.'
                        : '';
                }

                [
                    customersResult,
                    salesResult,
                    paymentsResult,
                    upcomingResult,
                    overdueResult,
                    measurementsResult,
                    productionResult,
                    measurementSchedulesResult,
                    saleSchedulesResult,
                    linkedMeasurementsResult
                ].forEach(result => {
                    if (result?.error) console.warn('Dashboard section:', result.error);
                });

            } catch (error) {
                console.error('Dashboard error:', error);
                resetMetrics();
                if (message) message.textContent =
                    'Dashboard gagal dimuat: ' + (error.message || 'Periksa koneksi Supabase.');
                showOfflineErrors('Data belum dapat dimuat.');
                applyAccess();
            }
        }
    };

    window.GMDashboard = Dashboard;
})();