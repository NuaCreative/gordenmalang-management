(() => {
    'use strict';

    // =========================================================
    // IKON (SVG KONSTAN)
    // =========================================================
    const svg = (paths, size = 18) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

    const ICON = {
        ruler: svg('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
        clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
        check: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>'),
        search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 16),
        plus: svg('<path d="M12 5v14M5 12h14"/>', 16),
        chevron: svg('<path d="M6 9l6 6 6-6"/>', 16),
        info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
        trash: svg('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>', 16),
        refresh: svg('<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>', 16),
        filter: svg('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>', 16),
        save: svg('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>', 16)
    };

    const LEGACY_ROOM_FIELDS = [
        'default_fabric_type',
        'default_fabric_code',
        'default_fabric_color',
        'default_rail_type',
        'default_rail_spec'
    ];

    const LEGACY_OPENING_FIELDS = [
        'fabric_type',
        'fabric_code',
        'fabric_color',
        'rail_type',
        'rail_spec'
    ];

    const Measurement = {
        schedules: [],
        measurements: [],
        customers: [],
        roomsByMeasurement: new Map(),
        openingsByMeasurement: new Map(),
        initialized: false,
        loading: false,
        editingMeasurementId: null,
        schemaReady: false,

        getClient() {
            return window.gmSupabase || window.supabaseClient || null;
        },

        escape(value) {
            return String(value ?? '').replace(/[&<>"']/g, char => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            })[char]);
        },

        today() {
            const now = new Date();
            return new Date(
                now.getTime() - now.getTimezoneOffset() * 60000
            ).toISOString().slice(0, 10);
        },

        dateKey(value) {
            if (!value) return '';
            const raw = String(value);
            if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);

            const date = new Date(raw);
            if (Number.isNaN(date.getTime())) return '';

            return new Date(
                date.getTime() - date.getTimezoneOffset() * 60000
            ).toISOString().slice(0, 10);
        },

        formatDate(value) {
            if (!value) return '-';

            const date = new Date(value);
            if (Number.isNaN(date.getTime())) return '-';

            return date.toLocaleDateString('id-ID', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            });
        },

        statusLabel(value) {
            return ({
                draft: 'Draf',
                completed: 'Selesai',
                cancelled: 'Dibatalkan'
            })[String(value || '').toLowerCase()] || value || '—';
        },

        categoryLabel(value) {
            return String(value || 'visit').toLowerCase() === 'online'
                ? 'Online'
                : 'Visit';
        },

        workTypeLabel(value) {
            return ({
                survey: 'Survei',
                measurement: 'Pengukuran',
                installation: 'Pemasangan',
                service: 'Servis',
                curtain_laundry: 'Laundry gorden'
            })[value] || value || 'Pekerjaan';
        },

        initials(name) {
            const words = String(name || '')
                .replace(/[()]/g, '')
                .split(/\s+/)
                .filter(word => word && !/^(kak|bapak|ibu|bu|pak)$/i.test(word));

            if (!words.length) return '?';

            return (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase();
        },

        tone(name) {
            let hash = 0;

            for (const char of String(name || '')) {
                hash = (hash * 31 + char.charCodeAt(0)) % 997;
            }

            return hash % 4;
        },

        pick(record, newKey, oldKey) {
            const value = record?.[newKey];

            if (value !== null && value !== undefined && value !== '') return value;

            return oldKey ? record?.[oldKey] ?? '' : '';
        },

        showMessage(message, isError = false) {
            const element = document.getElementById('measurementMessage');
            if (!element) return;

            element.textContent = message;
            element.className = isError
                ? 'msr-message is-error'
                : 'msr-message is-success';
        },

        customerLabel(customer) {
            return `${customer.full_name || ''} — ${customer.phone || customer.whatsapp || 'Tanpa nomor'}`;
        },

        openFormDrawer({ focusCustomer = false } = {}) {
            const drawer = document.getElementById('measurementFormDrawer');
            if (!drawer) return;
            drawer.open = true;
            this.syncFormDrawerState();
            if (focusCustomer) {
                requestAnimationFrame(() => {
                    document.getElementById('measurementCustomerSearch')?.focus();
                });
            }
        },

        closeFormDrawer() {
            const drawer = document.getElementById('measurementFormDrawer');
            if (!drawer) return;
            drawer.open = false;
            this.syncFormDrawerState();
        },

        syncFormDrawerState() {
            const drawer = document.getElementById('measurementFormDrawer');
            const label = document.getElementById('measurementDrawerToggleLabel');
            if (!drawer || !label) return;

            if (this.editingMeasurementId) {
                label.textContent = drawer.open ? 'Tutup Form Edit' : 'Lanjutkan Edit';
                return;
            }

            label.textContent = drawer.open
                ? 'Tutup Form Input'
                : 'Klik untuk Input Pengukuran Baru';
        },

        // =====================================================
        // TAMPILAN UTAMA
        // =====================================================
        render() {
            const stat = (cls, icon, label, id) => `
                <article class="msr-stat ${cls}">
                    <i class="msr-stat-icon">${icon}</i>
                    <div>
                        <span>${label}</span>
                        <strong id="${id}">—</strong>
                    </div>
                </article>
            `;

            const step = (number, title, text, active) => `
                <div class="msr-step${active ? ' is-on' : ''}">
                    <span class="msr-step-no">${number}</span>
                    <div>
                        <b>${title}</b>
                        <small>${text}</small>
                    </div>
                </div>
            `;

            return `
                <section class="msr measurement-module">

                    <div class="msr-head">
                        <p>Catat ukuran per ruangan, lalu tandai selesai dan simpan hasilnya sebagai PDF.</p>

                        <div class="msr-head-actions">
                            <button type="button"
                                    id="measurementOpenFormBtn"
                                    class="msr-btn primary">
                                ${ICON.plus}Tambah Pengukuran
                            </button>

                            <button type="button"
                                    id="measurementRefresh"
                                    class="msr-btn">
                                ${ICON.refresh}Muat ulang data
                            </button>
                        </div>
                    </div>

                    <div class="msr-stats" aria-label="Ringkasan pengukuran">
                        ${stat('', ICON.ruler, 'Total data ukur', 'measurementTotalCount')}
                        ${stat('is-draft', ICON.clock, 'Menunggu diselesaikan', 'measurementDraftCount')}
                        ${stat('is-done', ICON.check, 'Selesai', 'measurementCompletedCount')}
                    </div>

                    <div id="measurementMessage"
                         class="msr-message"
                         role="status"
                         aria-live="polite"></div>

                    <!-- TAMBAH PELANGGAN BARU -->
                    <section class="msr-card" id="measurementCustomerPanel" hidden>
                        <div class="msr-card-head">
                            <div>
                                <h2>Tambah Pelanggan Baru</h2>
                                <p>Pelanggan yang disimpan langsung bisa dipilih pada form pengukuran.</p>
                            </div>
                        </div>

                        <form id="measurementCustomerForm">
                            <div class="msr-grid2">
                                <label class="msr-f">
                                    <span>Nama Pelanggan *</span>
                                    <input type="text"
                                           name="full_name"
                                           placeholder="Masukkan nama pelanggan"
                                           maxlength="150"
                                           required>
                                </label>

                                <label class="msr-f">
                                    <span>Nomor Telepon / WhatsApp *</span>
                                    <input type="tel"
                                           name="phone"
                                           inputmode="tel"
                                           placeholder="Contoh: 081234567890"
                                           required>
                                </label>

                                <label class="msr-f msr-full">
                                    <span>Alamat Pelanggan *</span>
                                    <textarea name="address"
                                              rows="3"
                                              placeholder="Masukkan alamat lengkap pelanggan"
                                              required></textarea>
                                </label>
                            </div>

                            <div class="msr-actions">
                                <button type="submit"
                                        id="saveMeasurementCustomer"
                                        class="msr-btn primary">
                                    Simpan Pelanggan
                                </button>
                            </div>
                        </form>
                    </section>

                    <!-- FORM PENGUKURAN (COLLAPSIBLE / TERTUTUP DEFAULT) -->
                    <details class="msr-card msr-form-drawer" id="measurementFormDrawer">
                        <summary class="msr-drawer-summary">
                            <div class="msr-drawer-title">
                                <span class="msr-drawer-badge">${ICON.plus}</span>
                                <div>
                                    <h2 class="msr-form-main-title">Form Input Data Pengukuran & Ruangan</h2>
                                    <p>Klik bagian ini untuk membuka form pencatatan ukuran pelanggan.</p>
                                </div>
                            </div>

                            <span class="msr-drawer-pill">
                                <span id="measurementDrawerToggleLabel">Klik untuk Input Pengukuran Baru</span>
                                ${ICON.chevron}
                            </span>
                        </summary>

                        <div class="msr-drawer-body">
                            <div class="msr-steps msr-steps-inline" aria-label="Alur pengukuran">
                                ${step(1, 'Pilih pelanggan', 'Tentukan jadwal yang sesuai.', true)}
                                <i class="msr-line"></i>
                                ${step(2, 'Isi ukuran', 'Kelompokkan berdasarkan ruangan.', false)}
                                <i class="msr-line"></i>
                                ${step(3, 'Simpan hasil', 'Selesaikan dan buat PDF tabel.', false)}
                            </div>

                            <form id="measurementForm">

                                <!-- 1. DATA PENGUKURAN -->
                                <div class="msr-section-head">
                                    <span class="msr-num">1</span>
                                    <div class="msr-section-title">
                                        <h3 class="msr-form-title">Data Pengukuran</h3>
                                        <p>Pilih pelanggan dan tentukan metode.</p>
                                    </div>
                                    <button type="button" class="msr-link" data-action="msr-toggle-customer">
                                        ${ICON.plus}Pelanggan belum ada? Tambah baru
                                    </button>
                                </div>

                                <div class="msr-grid2">
                                    <label class="msr-f">
                                        <span>Pilih Pelanggan *</span>
                                        <div class="msr-input-icon">
                                            ${ICON.search}
                                            <input type="text"
                                                   id="measurementCustomerSearch"
                                                   name="customer_search"
                                                   list="measurementCustomerOptions"
                                                   placeholder="Ketik nama atau nomor telepon..."
                                                   autocomplete="off"
                                                   required>
                                        </div>

                                        <datalist id="measurementCustomerOptions"></datalist>

                                        <small class="msr-hint">
                                            Ketik nama atau nomor, lalu pilih hasil pelanggan yang sesuai.
                                        </small>
                                    </label>

                                    <label class="msr-f">
                                        <span>Tanggal Pengukuran *</span>
                                        <input type="date"
                                               name="measured_at"
                                               value="${this.today()}"
                                               required>
                                    </label>

                                    <label class="msr-f msr-full">
                                        <span>Metode Pengukuran *</span>
                                        <select name="measurement_category" required>
                                            <option value="visit">Visit (Kunjungan ke lokasi)</option>
                                            <option value="online">Online (Pengukuran online)</option>
                                        </select>
                                    </label>
                                </div>

                                <div id="measurementCustomerInfo" class="msr-info">
                                    <i class="msr-info-icon">${ICON.info}</i>
                                    <div class="msr-info-body">Pilih pelanggan untuk melihat informasi jadwalnya.</div>
                                </div>

                                <div class="msr-divider"></div>

                                <!-- 2. RUANGAN DAN UKURAN -->
                                <div class="msr-section-head">
                                    <span class="msr-num">2</span>
                                    <div class="msr-section-title">
                                        <h3>Ruangan dan Ukuran</h3>
                                        <p>Tambahkan satu kartu per ruangan, lalu isi setiap jendela atau pintu.</p>
                                    </div>
                                    <button type="button"
                                            id="addMeasurementRoom"
                                            class="msr-btn sm">
                                        ${ICON.plus}Tambah Ruangan
                                    </button>
                                </div>

                                <div id="measurementRooms" class="msr-rooms"></div>

                                <div class="msr-actions">
                                    <button type="button"
                                            id="closeMeasurementDrawerBtn"
                                            class="msr-btn">
                                        Tutup Form
                                    </button>

                                    <button type="button"
                                            id="cancelMeasurementEdit"
                                            class="msr-btn"
                                            hidden>
                                        Batal Edit
                                    </button>

                                    <button type="submit"
                                            id="saveMeasurement"
                                            class="msr-btn primary">
                                        ${ICON.save}Simpan sebagai Draf
                                    </button>
                                </div>
                            </form>
                        </div>
                    </details>

                    <!-- RIWAYAT -->
                    <section class="msr-card">
                        <div class="msr-card-head">
                            <div>
                                <h2>Riwayat Pengukuran</h2>
                                <p>Cari berdasarkan pelanggan, nomor, ruangan, kode gorden/vitrase, rel, atau filter waktu.</p>
                            </div>
                        </div>

                        <div class="msr-toolbar">
                            <label class="msr-search">
                                ${ICON.search}
                                <input type="search"
                                       id="measurementHistorySearch"
                                       placeholder="Cari nama, kode gorden, kode vitrase, rel, ruangan..."
                                       aria-label="Cari data pengukuran">
                            </label>

                            <button type="button"
                                    class="msr-filter-btn"
                                    data-action="msr-filter-toggle"
                                    aria-expanded="false"
                                    aria-controls="measurementFilterPanel">
                                ${ICON.filter}
                                <span>Filter</span>
                                <b class="msr-badge" hidden></b>
                            </button>
                        </div>

                        <div class="msr-filter-panel" id="measurementFilterPanel" hidden>
                            <label class="msr-f">
                                <span>Hari / Tanggal</span>
                                <input type="date"
                                       id="measurementDayFilter"
                                       aria-label="Filter tanggal pengukuran">
                            </label>

                            <label class="msr-f">
                                <span>Bulan</span>
                                <input type="month"
                                       id="measurementMonthFilter"
                                       aria-label="Filter bulan pengukuran">
                            </label>

                            <label class="msr-f">
                                <span>Periode Cepat</span>
                                <select id="measurementPeriodFilter"
                                        aria-label="Filter periode pengukuran">
                                    <option value="all">Semua waktu</option>
                                    <option value="today">Hari ini</option>
                                    <option value="this_month">Bulan ini</option>
                                    <option value="this_year">Tahun ini</option>
                                </select>
                            </label>

                            <label class="msr-f">
                                <span>Metode</span>
                                <select id="measurementCategoryFilter"
                                        aria-label="Filter metode pengukuran">
                                    <option value="all">Semua metode</option>
                                    <option value="visit">Visit</option>
                                    <option value="online">Online</option>
                                </select>
                            </label>

                            <label class="msr-f">
                                <span>Status</span>
                                <select id="measurementStatusFilter"
                                        aria-label="Filter status pengukuran">
                                    <option value="all">Semua status</option>
                                    <option value="draft">Draf</option>
                                    <option value="completed">Selesai</option>
                                    <option value="cancelled">Dibatalkan</option>
                                </select>
                            </label>

                            <button type="button" class="msr-reset" data-action="msr-filter-reset">
                                Atur ulang
                            </button>
                        </div>

                        <div class="msr-table-wrap">
                            <table class="msr-table">
                                <thead>
                                    <tr>
                                        <th>Nomor</th>
                                        <th>Pelanggan</th>
                                        <th>Jadwal</th>
                                        <th>Metode</th>
                                        <th>Status</th>
                                        <th class="msr-right">Aksi</th>
                                    </tr>
                                </thead>

                                <tbody id="measurementTableBody">
                                    <tr>
                                        <td colspan="6">Memuat data...</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                </section>
            `;
        },

        // =====================================================
        // INISIALISASI
        // =====================================================
        async init() {
            const client = this.getClient();

            if (!client) {
                this.showMessage('Supabase tidak ditemukan. Periksa konfigurasi aplikasi.', true);
                return;
            }

            if (this.loading) return;

            this.loading = true;
            this.bindEvents();

            const roomsContainer = document.getElementById('measurementRooms');

            if (roomsContainer && !roomsContainer.children.length) {
                this.addRoom();
            }

            const refreshButton = document.getElementById('measurementRefresh');
            if (refreshButton) refreshButton.disabled = true;

            try {
                const [
                    scheduleResult,
                    measurementResult,
                    customerResult,
                    roomsResult,
                    openingsResult
                ] = await Promise.all([
                    client.from('work_schedules')
                        .select(`
                            id,
                            schedule_number,
                            customer_id,
                            work_type,
                            scheduled_date,
                            status
                        `)
                        .order('scheduled_date', { ascending: false }),

                    client.from('measurements')
                        .select(`
                            id,
                            measurement_number,
                            schedule_id,
                            measured_at,
                            measurement_category,
                            status,
                            general_notes,
                            created_at
                        `)
                        .order('created_at', { ascending: false }),

                    client.from('customers')
                        .select(`
                            id,
                            customer_code,
                            full_name,
                            phone,
                            whatsapp,
                            address
                        `)
                        .order('full_name', { ascending: true }),

                    client.from('measurement_rooms')
                        .select('*'),

                    client.from('measurement_openings')
                        .select('*')
                ]);

                if (scheduleResult.error) throw scheduleResult.error;
                if (measurementResult.error) throw measurementResult.error;
                if (customerResult.error) throw customerResult.error;

                this.schedules = scheduleResult.data || [];
                this.measurements = measurementResult.data || [];
                this.customers = customerResult.data || [];

                this.indexDetails(
                    roomsResult.error ? [] : (roomsResult.data || []),
                    openingsResult.error ? [] : (openingsResult.data || [])
                );

                this.renderCustomerOptions();
                this.renderStats();
                this.renderTable();

                this.initialized = true;

            } catch (error) {
                console.error('Gagal memuat modul Pengukuran:', error);

                this.showMessage(
                    'Gagal memuat data: ' + (error.message || 'Periksa koneksi Supabase.'),
                    true
                );

            } finally {
                this.loading = false;

                if (refreshButton) refreshButton.disabled = false;
            }
        },

        indexDetails(rooms, openings) {
            this.roomsByMeasurement = new Map();
            this.openingsByMeasurement = new Map();

            const roomToMeasurement = new Map();

            rooms.forEach(room => {
                const key = String(room.measurement_id);
                roomToMeasurement.set(String(room.id), key);

                const list = this.roomsByMeasurement.get(key) || [];
                list.push(room);
                this.roomsByMeasurement.set(key, list);
            });

            openings.forEach(opening => {
                const key = roomToMeasurement.get(String(opening.room_id));
                if (!key) return;

                const list = this.openingsByMeasurement.get(key) || [];
                list.push(opening);
                this.openingsByMeasurement.set(key, list);
            });
        },

        async checkSchema(client) {
            if (this.schemaReady) return true;

            const [rooms, openings] = await Promise.all([
                client.from('measurement_rooms')
                    .select('default_curtain_code,default_vitrase_code,default_rail')
                    .limit(1),

                client.from('measurement_openings')
                    .select('curtain_code,vitrase_code,blinds_code,product_code,rail')
                    .limit(1)
            ]);

            if (rooms.error || openings.error) {
                console.warn('Kolom baru belum tersedia:', rooms.error || openings.error);
                return false;
            }

            this.schemaReady = true;
            return true;
        },

        // =====================================================
        // EVENT
        // =====================================================
        bindEvents() {
            const root = document.querySelector('.msr');

            if (!root || root.dataset.eventsBound === 'true') return;

            root.dataset.eventsBound = 'true';

            const drawer = document.getElementById('measurementFormDrawer');
            if (drawer) {
                drawer.addEventListener('toggle', () => {
                    this.syncFormDrawerState();
                });
            }

            root.addEventListener('click', event => {
                const button = event.target.closest('button');

                if (!button || !root.contains(button)) return;

                if (button.id === 'measurementOpenFormBtn') {
                    this.openFormDrawer({ focusCustomer: true });
                    document.getElementById('measurementFormDrawer')?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start'
                    });
                    return;
                }

                if (button.id === 'closeMeasurementDrawerBtn') {
                    this.closeFormDrawer();
                    return;
                }

                if (button.id === 'measurementRefresh') {
                    this.init();
                    return;
                }

                if (button.id === 'addMeasurementRoom') {
                    this.addRoom({ scroll: true });
                    return;
                }

                if (button.id === 'cancelMeasurementEdit') {
                    this.cancelEdit();
                    return;
                }

                if (button.dataset.action === 'msr-toggle-customer') {
                    const panel = document.getElementById('measurementCustomerPanel');

                    if (panel) {
                        panel.hidden = !panel.hidden;

                        if (!panel.hidden) {
                            panel.querySelector('input')?.focus();
                            panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                    }
                    return;
                }

                if (button.dataset.action === 'msr-filter-toggle') {
                    const panel = document.getElementById('measurementFilterPanel');

                    if (panel) {
                        panel.hidden = !panel.hidden;
                        button.setAttribute('aria-expanded', String(!panel.hidden));
                        button.classList.toggle('is-open', !panel.hidden);
                    }
                    return;
                }

                if (button.dataset.action === 'msr-filter-reset') {
                    const day = document.getElementById('measurementDayFilter');
                    const month = document.getElementById('measurementMonthFilter');
                    const period = document.getElementById('measurementPeriodFilter');
                    const category = document.getElementById('measurementCategoryFilter');
                    const status = document.getElementById('measurementStatusFilter');

                    if (day) day.value = '';
                    if (month) month.value = '';
                    if (period) period.value = 'all';
                    if (category) category.value = 'all';
                    if (status) status.value = 'all';

                    this.updateFilterBadge();
                    this.renderTable();
                    return;
                }

                if (button.dataset.action === 'measurement-edit') {
                    this.editMeasurement(button.dataset.measurementId);
                    return;
                }

                if (button.dataset.action === 'measurement-pdf') {
                    this.openMeasurementPdf(button.dataset.measurementId);
                    return;
                }

                if (button.dataset.action === 'measurement-complete') {
                    this.completeMeasurement(button.dataset.measurementId, button);
                    return;
                }

                if (button.dataset.action === 'measurement-delete-cancelled') {
                    this.deleteCancelledMeasurement(button.dataset.measurementId);
                    return;
                }

                if (button.dataset.action === 'remove-room') {
                    button.closest('.msr-room')?.remove();
                    this.renumber();
                    return;
                }

                if (button.dataset.action === 'add-opening') {
                    const room = button.closest('.msr-room');
                    if (room) this.addOpening(room, { scroll: true });
                    return;
                }

                if (button.dataset.action === 'remove-opening') {
                    button.closest('.msr-opening')?.remove();
                    this.renumber();
                }
            });

            root.addEventListener('input', event => {
                if (event.target.id === 'measurementCustomerSearch') {
                    this.updateCustomerInfo();
                }

                if (event.target.id === 'measurementHistorySearch') {
                    this.renderTable();
                }

                if (
                    event.target.id === 'measurementDayFilter' ||
                    event.target.id === 'measurementMonthFilter'
                ) {
                    if (event.target.id === 'measurementDayFilter' && event.target.value) {
                        const period = document.getElementById('measurementPeriodFilter');
                        if (period) period.value = 'all';
                    }
                    this.updateFilterBadge();
                    this.renderTable();
                }
            });

            root.addEventListener('change', event => {
                if (event.target.id === 'measurementCustomerSearch') {
                    this.updateCustomerInfo();
                }

                if (
                    event.target.id === 'measurementStatusFilter' ||
                    event.target.id === 'measurementCategoryFilter' ||
                    event.target.id === 'measurementDayFilter' ||
                    event.target.id === 'measurementMonthFilter' ||
                    event.target.id === 'measurementPeriodFilter'
                ) {
                    if (event.target.id === 'measurementDayFilter' && event.target.value) {
                        const period = document.getElementById('measurementPeriodFilter');
                        if (period) period.value = 'all';
                    }
                    this.updateFilterBadge();
                    this.renderTable();
                }

                const opening = event.target.closest('.msr-opening');

                if (!opening || !root.contains(opening)) return;

                if (event.target.matches('[name="product_type"]')) {
                    this.updateProductCodeFields(opening);
                }
            });

            root.addEventListener('submit', event => {
                if (event.target.id === 'measurementForm') {
                    this.save(event);
                }

                if (event.target.id === 'measurementCustomerForm') {
                    this.saveCustomer(event);
                }
            });
        },

        updateFilterBadge() {
            const badge = document.querySelector(
                '[data-action="msr-filter-toggle"] .msr-badge'
            );
            const button = document.querySelector('[data-action="msr-filter-toggle"]');

            if (!badge) return;

            const active = [
                document.getElementById('measurementDayFilter')?.value,
                document.getElementById('measurementMonthFilter')?.value,
                document.getElementById('measurementPeriodFilter')?.value !== 'all'
                    ? document.getElementById('measurementPeriodFilter')?.value
                    : '',
                document.getElementById('measurementCategoryFilter')?.value !== 'all'
                    ? document.getElementById('measurementCategoryFilter')?.value
                    : '',
                document.getElementById('measurementStatusFilter')?.value !== 'all'
                    ? document.getElementById('measurementStatusFilter')?.value
                    : ''
            ].filter(Boolean).length;

            badge.textContent = String(active);
            badge.hidden = active === 0;
            button?.classList.toggle('has-filter', active > 0);
        },

        renumber() {
            document.querySelectorAll('#measurementRooms .msr-room').forEach((room, roomIndex) => {
                const roomTitle = room.querySelector('.msr-room-title');
                if (roomTitle) roomTitle.textContent = 'Ruangan ' + (roomIndex + 1);

                room.querySelectorAll('.msr-opening').forEach((opening, openingIndex) => {
                    const title = opening.querySelector('.msr-opening-title');
                    if (title) title.textContent = 'Detail Ukuran ' + (openingIndex + 1);
                });
            });
        },

        renderCustomerOptions() {
            const datalist = document.getElementById('measurementCustomerOptions');
            if (!datalist) return;

            datalist.replaceChildren();

            this.customers.forEach(customer => {
                const option = document.createElement('option');
                option.value = this.customerLabel(customer);
                datalist.appendChild(option);
            });

            this.updateCustomerInfo();
        },

        getSelectedCustomer() {
            const input = document.getElementById('measurementCustomerSearch');
            if (!input) return null;

            const value = input.value.trim();
            if (!value) return null;

            return this.customers.find(customer =>
                this.customerLabel(customer) === value
            ) || null;
        },

        updateCustomerInfo() {
            const info = document.getElementById('measurementCustomerInfo');
            if (!info) return;

            const show = (...content) => {
                const icon = document.createElement('i');
                icon.className = 'msr-info-icon';
                icon.innerHTML = ICON.info;

                const body = document.createElement('div');
                body.className = 'msr-info-body';
                body.append(...content.map(item =>
                    typeof item === 'string' ? document.createTextNode(item) : item
                ));

                info.replaceChildren(icon, body);
            };

            const input = document.getElementById('measurementCustomerSearch');
            const value = input?.value.trim() || '';

            if (!value) {
                show('Pilih pelanggan untuk melihat informasi jadwalnya.');
                return;
            }

            const customer = this.getSelectedCustomer();

            if (!customer) {
                show('Pelanggan belum cocok dengan data yang tersimpan. Pilih salah satu saran yang muncul.');
                return;
            }

            const schedules = this.schedules
                .filter(schedule =>
                    String(schedule.customer_id) === String(customer.id) &&
                    String(schedule.status || '').toLowerCase() !== 'cancelled'
                )
                .sort((a, b) =>
                    String(b.scheduled_date || '').localeCompare(String(a.scheduled_date || ''))
                );

            if (!schedules.length) {
                show(`${customer.full_name} dipilih. Belum ada jadwal aktif; jadwal pengukuran akan dibuat otomatis saat draf disimpan.`);
                return;
            }

            const preferredSchedule = schedules.find(schedule =>
                schedule.work_type === 'measurement' &&
                !['completed', 'cancelled'].includes(
                    String(schedule.status || '').toLowerCase()
                )
            ) || schedules.find(schedule =>
                !['completed', 'cancelled'].includes(
                    String(schedule.status || '').toLowerCase()
                )
            ) || schedules[0];

            const summary = document.createElement('span');
            summary.textContent =
                `${customer.full_name} · ${customer.phone || customer.whatsapp || 'Nomor tidak tersedia'} dipilih. Tentukan jadwal yang terkait:`;

            const label = document.createElement('label');
            label.className = 'msr-schedule-label';
            label.textContent = 'Jadwal kerja';

            const select = document.createElement('select');
            select.id = 'measurementScheduleSelect';
            select.name = 'schedule_id';
            select.setAttribute('aria-label', 'Jadwal kerja untuk pengukuran');

            schedules.forEach(schedule => {
                const option = document.createElement('option');
                option.value = String(schedule.id);
                option.textContent = [
                    schedule.schedule_number || 'Jadwal tanpa nomor',
                    this.workTypeLabel(schedule.work_type),
                    this.formatDate(schedule.scheduled_date),
                    this.statusLabel(schedule.status)
                ].join(' · ');

                if (String(schedule.id) === String(preferredSchedule.id)) {
                    option.selected = true;
                }

                select.appendChild(option);
            });

            label.appendChild(select);

            const wrap = document.createElement('div');
            wrap.append(summary, label);

            show(wrap);
        },

        // =====================================================
        // RUANGAN DAN BUKAAN
        // =====================================================
        scrollToAddedElement(element) {
            if (!element) return;

            requestAnimationFrame(() => {
                if (!element.isConnected) return;

                const rect = element.getBoundingClientRect();
                const targetTop = window.scrollY + rect.top - 24;

                window.scrollTo({
                    top: Math.max(0, targetTop),
                    behavior: 'smooth'
                });
            });
        },

        addRoom({ scroll = false } = {}) {
            const container = document.getElementById('measurementRooms');
            if (!container) return;

            const room = document.createElement('div');
            room.className = 'msr-room';

            room.innerHTML = `
                <div class="msr-room-head">
                    <b class="msr-room-title">Ruangan</b>
                    <button type="button"
                            class="msr-del"
                            data-action="remove-room">
                        ${ICON.trash}Hapus
                    </button>
                </div>

                <label class="msr-f">
                    <span>Nama Ruangan *</span>
                    <input type="text"
                           name="room_name"
                           placeholder="Contoh: Ruang Tamu"
                           required>
                </label>

                <div class="msr-open-head">
                    <div>
                        <b>Ukuran Jendela / Pintu</b>
                        <small>Masukkan ukuran dalam sentimeter.</small>
                    </div>

                    <button type="button"
                            class="msr-btn sm"
                            data-action="add-opening">
                        ${ICON.plus}Tambah Ukuran
                    </button>
                </div>

                <div class="msr-openings"></div>
            `;

            container.appendChild(room);
            this.addOpening(room);

            if (scroll) this.scrollToAddedElement(room);
        },

        updateProductCodeFields(opening) {
            if (!opening) return;

            const product = opening.querySelector('[name="product_type"]')?.value || 'Gorden';
            const visibility = {
                curtain_code: ['Gorden', 'Gorden + Vitrase', 'Spending Gorden'],
                vitrase_code: ['Vitrase', 'Gorden + Vitrase', 'Spending Vitrase'],
                blinds_code: ['Blinds'],
                product_code: ['Lainnya']
            };

            Object.entries(visibility).forEach(([fieldName, categories]) => {
                const field = opening.querySelector(`[data-code-field="${fieldName}"]`);
                if (field) field.hidden = !categories.includes(product);
            });
        },

        addOpening(room, { scroll = false } = {}) {
            const container = room?.querySelector('.msr-openings');
            if (!container) return;

            const opening = document.createElement('div');
            opening.className = 'msr-opening';

            opening.innerHTML = `
                <div class="msr-room-head">
                    <b class="msr-opening-title">Detail Ukuran</b>
                    <button type="button"
                            class="msr-del"
                            data-action="remove-opening">
                        ${ICON.trash}Hapus
                    </button>
                </div>

                <label class="msr-f">
                    <span>Nama Jendela / Pintu *</span>
                    <input name="opening_name"
                           placeholder="Contoh: Jendela kiri"
                           required>
                </label>

                <div class="msr-grid2">
                    <label class="msr-f">
                        <span>Jenis Bukaan</span>
                        <select name="opening_type">
                            <option value="window">Jendela</option>
                            <option value="door">Pintu</option>
                            <option value="other">Lainnya</option>
                        </select>
                    </label>

                    <label class="msr-f">
                        <span>Jenis Produk</span>
                        <select name="product_type">
                            <option value="Gorden">Gorden</option>
                            <option value="Vitrase">Vitrase</option>
                            <option value="Blinds">Blinds</option>
                            <option value="Gorden + Vitrase">Gorden + Vitrase</option>
                            <option value="Spending Gorden">Spending Gorden</option>
                            <option value="Spending Vitrase">Spending Vitrase</option>
                            <option value="Lainnya">Lainnya</option>
                        </select>
                    </label>
                </div>

                <div class="msr-grid3">
                    <label class="msr-f">
                        <span>Lebar (cm) *</span>
                        <div class="msr-unit">
                            <input type="number"
                                   name="width_cm"
                                   min="0.01"
                                   step="0.01"
                                   placeholder="Contoh: 200"
                                   required>
                            <i>cm</i>
                        </div>
                    </label>

                    <label class="msr-f">
                        <span>Tinggi (cm) *</span>
                        <div class="msr-unit">
                            <input type="number"
                                   name="height_cm"
                                   min="0.01"
                                   step="0.01"
                                   placeholder="Contoh: 250"
                                   required>
                            <i>cm</i>
                        </div>
                    </label>

                    <label class="msr-f">
                        <span>Jumlah</span>
                        <input type="number"
                               name="quantity"
                               min="1"
                               step="1"
                               value="1"
                               required>
                    </label>
                </div>

                <details class="msr-more">
                    <summary>Detail Tambahan Kain dan Rel ${ICON.chevron}</summary>

                    <div class="msr-more-body">
                        <div class="msr-grid2 msr-custom">
                            <label class="msr-f" data-code-field="curtain_code" hidden>
                                <span>Kode Gorden</span>
                                <input name="curtain_code" placeholder="Contoh: BO-001">
                            </label>

                            <label class="msr-f" data-code-field="vitrase_code" hidden>
                                <span>Kode Vitrase</span>
                                <input name="vitrase_code" placeholder="Contoh: VT-001">
                            </label>

                            <label class="msr-f" data-code-field="blinds_code" hidden>
                                <span>Kode Blind</span>
                                <input name="blinds_code" placeholder="Contoh: BL-001">
                            </label>

                            <label class="msr-f" data-code-field="product_code" hidden>
                                <span>Kode Produk</span>
                                <input name="product_code" placeholder="Masukkan kode produk">
                            </label>

                            <label class="msr-f msr-full">
                                <span>Rel</span>
                                <input name="rail" placeholder="Contoh: Aluminium double track">
                            </label>
                        </div>

                        <label class="msr-f">
                            <span>Catatan Tambahan</span>
                            <textarea name="installation_notes"
                                      rows="2"
                                      placeholder="Catatan opsional untuk ukuran ini"></textarea>
                        </label>
                    </div>
                </details>
            `;

            container.appendChild(opening);
            this.updateProductCodeFields(opening);
            this.renumber();

            if (scroll) this.scrollToAddedElement(opening);
        },

        // =====================================================
        // PELANGGAN BARU
        // =====================================================
        async saveCustomer(event) {
            event.preventDefault();

            const client = this.getClient();
            const form = event.target;
            const button = document.getElementById('saveMeasurementCustomer');

            if (!client) {
                this.showMessage('Supabase tidak ditemukan.', true);
                return;
            }

            if (!form.reportValidity()) return;

            const formData = new FormData(form);

            const fullName = String(formData.get('full_name') || '').trim();
            const phone = String(formData.get('phone') || '').trim();
            const address = String(formData.get('address') || '').trim();

            if (!fullName || !phone || !address) {
                this.showMessage('Nama, nomor telepon, dan alamat wajib diisi.', true);
                return;
            }

            button.disabled = true;
            button.textContent = 'Menyimpan...';

            try {
                const { data: existing, error: lookupError } = await client
                    .from('customers')
                    .select('id, full_name, phone, whatsapp')
                    .eq('phone', phone)
                    .maybeSingle();

                if (lookupError) throw lookupError;

                if (existing) {
                    this.showMessage(
                        `Nomor ${phone} sudah terdaftar atas nama ${existing.full_name}. Pilih pelanggan tersebut pada kolom Pilih Pelanggan.`,
                        true
                    );
                    return;
                }

                const datePart = this.today().replaceAll('-', '');
                const randomPart = crypto.randomUUID()
                    .replaceAll('-', '')
                    .slice(0, 6)
                    .toUpperCase();

                const customerRecord = {
                    customer_code: `CUS-${datePart}-${randomPart}`,
                    full_name: fullName,
                    phone,
                    whatsapp: phone,
                    address
                };

                const { data: savedCustomer, error: insertError } = await client
                    .from('customers')
                    .insert(customerRecord)
                    .select(`
                        id,
                        customer_code,
                        full_name,
                        phone,
                        whatsapp,
                        address
                    `)
                    .single();

                if (insertError) throw insertError;

                this.customers.push(savedCustomer);

                this.customers.sort((a, b) =>
                    String(a.full_name || '').localeCompare(String(b.full_name || ''), 'id')
                );

                this.renderCustomerOptions();

                const searchInput = document.getElementById('measurementCustomerSearch');

                if (searchInput) {
                    searchInput.value = this.customerLabel(savedCustomer);
                }

                this.updateCustomerInfo();
                form.reset();

                const panel = document.getElementById('measurementCustomerPanel');
                if (panel) panel.hidden = true;

                this.openFormDrawer();

                this.showMessage(
                    'Pelanggan berhasil disimpan dan sudah dipilih pada form pengukuran.'
                );

            } catch (error) {
                console.error('Gagal menyimpan pelanggan:', error);

                this.showMessage(
                    'Gagal menyimpan pelanggan: ' + (error.message || 'Periksa koneksi Supabase.'),
                    true
                );

            } finally {
                button.disabled = false;
                button.textContent = 'Simpan Pelanggan';
            }
        },

        // =====================================================
        // EDIT
        // =====================================================
        async editMeasurement(measurementId) {
            const client = this.getClient();
            if (!client || !measurementId) return;

            const measurement = this.measurements.find(item =>
                String(item.id) === String(measurementId)
            );

            if (!measurement) {
                this.showMessage('Data pengukuran tidak ditemukan.', true);
                return;
            }

            const status = String(measurement.status || '').toLowerCase();

            if (status === 'cancelled') {
                this.showMessage('Data yang dibatalkan tidak dapat diedit.', true);
                return;
            }

            try {
                const { data: rooms, error: roomError } = await client
                    .from('measurement_rooms')
                    .select('*')
                    .eq('measurement_id', measurementId);

                if (roomError) throw roomError;

                const roomIds = (rooms || []).map(room => room.id);
                let openings = [];

                if (roomIds.length) {
                    const { data, error } = await client
                        .from('measurement_openings')
                        .select('*')
                        .in('room_id', roomIds);

                    if (error) throw error;
                    openings = data || [];
                }

                const schedule = this.schedules.find(item =>
                    String(item.id) === String(measurement.schedule_id)
                );

                const customer = schedule
                    ? this.customers.find(item =>
                        String(item.id) === String(schedule.customer_id)
                    )
                    : null;

                if (!customer) {
                    throw new Error('Data pelanggan tidak ditemukan.');
                }

                const form = document.getElementById('measurementForm');
                if (!form) throw new Error('Form pengukuran tidak ditemukan.');

                this.editingMeasurementId = measurementId;
                this.openFormDrawer();
                form.reset();

                const setValue = (selector, value) => {
                    const element = form.querySelector(selector);
                    if (element) element.value = value ?? '';
                };

                setValue('[name="customer_search"]', this.customerLabel(customer));
                setValue('[name="measured_at"]', this.dateKey(measurement.measured_at));
                setValue('[name="measurement_category"]', measurement.measurement_category || 'visit');
                setValue('[name="general_notes"]', measurement.general_notes || '');

                this.updateCustomerInfo();

                const scheduleSelect = document.getElementById('measurementScheduleSelect');

                if (scheduleSelect) {
                    scheduleSelect.value = String(measurement.schedule_id);
                }

                const roomsContainer = document.getElementById('measurementRooms');
                roomsContainer.innerHTML = '';

                (rooms || []).forEach(roomData => {
                    this.addRoom();

                    const roomElement = roomsContainer.lastElementChild;

                    roomElement.dataset.legacy = JSON.stringify(
                        Object.fromEntries(
                            [...LEGACY_ROOM_FIELDS,
                                'default_curtain_code',
                                'default_vitrase_code',
                                'default_rail',
                                'notes'
                            ].map(key => [key, roomData[key] ?? null])
                        )
                    );

                    const roomFields = {
                        room_name: roomData.room_name
                    };

                    Object.entries(roomFields).forEach(([name, value]) => {
                        const field = roomElement.querySelector(`[name="${name}"]`);
                        if (field) field.value = value || '';
                    });

                    const openingContainer = roomElement.querySelector('.msr-openings');
                    openingContainer.innerHTML = '';

                    openings
                        .filter(opening => String(opening.room_id) === String(roomData.id))
                        .forEach(openingData => {
                            this.addOpening(roomElement);

                            const openingElement = openingContainer.lastElementChild;

                            openingElement.dataset.legacy = JSON.stringify(
                                Object.fromEntries(
                                    LEGACY_OPENING_FIELDS.map(key => [key, openingData[key] ?? null])
                                )
                            );

                            const openingFields = {
                                opening_name: openingData.opening_name,
                                opening_type: openingData.opening_type,
                                product_type: openingData.product_type,
                                width_cm: openingData.width_cm,
                                height_cm: openingData.height_cm,
                                quantity: openingData.quantity,
                                curtain_code: this.pick(openingData, 'curtain_code', 'fabric_code') || roomData.default_curtain_code || roomData.default_fabric_code || '',
                                vitrase_code: this.pick(openingData, 'vitrase_code') || roomData.default_vitrase_code || '',
                                blinds_code: openingData.blinds_code || '',
                                product_code: openingData.product_code || '',
                                rail: this.pick(openingData, 'rail', 'rail_type') || roomData.default_rail || roomData.default_rail_type || '',
                                installation_notes: openingData.installation_notes
                            };

                            Object.entries(openingFields).forEach(([name, value]) => {
                                const field = openingElement.querySelector(`[name="${name}"]`);
                                if (field) field.value = value ?? '';
                            });

                            this.updateProductCodeFields(openingElement);
                        });
                });

                if (!rooms?.length) this.addRoom();

                this.renumber();

                const saveButton = document.getElementById('saveMeasurement');
                if (saveButton) saveButton.lastChild.textContent = 'Simpan Perubahan';

                const cancelButton = document.getElementById('cancelMeasurementEdit');
                if (cancelButton) cancelButton.hidden = false;

                const heading = document.querySelector('.msr-form-title');
                if (heading) heading.textContent = 'Edit Data Pengukuran';

                const mainHeading = document.querySelector('.msr-form-main-title');
                if (mainHeading) mainHeading.textContent = `Edit Pengukuran (${measurement.measurement_number})`;

                this.showMessage(
                    `Mode edit aktif untuk ${measurement.measurement_number}. Silakan ubah data lalu simpan.`
                );

                document.getElementById('measurementFormDrawer')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });

            } catch (error) {
                console.error('Gagal membuka data pengukuran:', error);

                this.editingMeasurementId = null;
                this.syncFormDrawerState();

                this.showMessage(
                    'Data tidak dapat dibuka untuk diedit: ' + (error.message || 'Terjadi kesalahan.'),
                    true
                );
            }
        },

        cancelEdit() {
            this.editingMeasurementId = null;

            const form = document.getElementById('measurementForm');
            if (form) form.reset();

            const roomsContainer = document.getElementById('measurementRooms');
            if (roomsContainer) roomsContainer.innerHTML = '';

            this.addRoom();

            const saveButton = document.getElementById('saveMeasurement');
            if (saveButton) saveButton.lastChild.textContent = 'Simpan sebagai Draf';

            const cancelButton = document.getElementById('cancelMeasurementEdit');
            if (cancelButton) cancelButton.hidden = true;

            const heading = document.querySelector('.msr-form-title');
            if (heading) heading.textContent = 'Data Pengukuran';

            const mainHeading = document.querySelector('.msr-form-main-title');
            if (mainHeading) mainHeading.textContent = 'Form Input Data Pengukuran & Ruangan';

            const dateInput = form?.querySelector('[name="measured_at"]');
            if (dateInput) dateInput.value = this.today();

            this.updateCustomerInfo();
            this.closeFormDrawer();
            this.showMessage('Mode edit dibatalkan. Data sebelumnya tidak berubah.');
        },

        // =====================================================
        // SIMPAN
        // =====================================================
        async save(event) {
            event.preventDefault();

            const client = this.getClient();
            const form = event.target;
            const button = document.getElementById('saveMeasurement');

            if (!client) {
                this.showMessage('Supabase tidak ditemukan.', true);
                return;
            }

            if (!form.reportValidity()) return;

            const formData = new FormData(form);
            const customer = this.getSelectedCustomer();

            if (!customer) {
                this.showMessage(
                    'Pilih pelanggan dari saran yang tersedia. Jangan hanya mengetik nama tanpa memilih hasilnya.',
                    true
                );
                return;
            }

            const measuredAt = String(formData.get('measured_at') || this.today());
            const category = String(formData.get('measurement_category') || 'visit');

            if (!['visit', 'online'].includes(category)) {
                this.showMessage('Pilih metode pengukuran Visit atau Online.', true);
                return;
            }

            const roomElements = [...form.querySelectorAll('.msr-room')];

            if (!roomElements.length) {
                this.showMessage('Tambahkan minimal satu ruangan.', true);
                return;
            }

            for (const room of roomElements) {
                if (!room.querySelector('[name="room_name"]')?.value.trim()) {
                    this.showMessage('Nama setiap ruangan wajib diisi.', true);
                    return;
                }

                const openings = [...room.querySelectorAll('.msr-opening')];

                if (!openings.length) {
                    this.showMessage('Setiap ruangan harus memiliki minimal satu ukuran.', true);
                    return;
                }

                for (const opening of openings) {
                    const name = opening.querySelector('[name="opening_name"]')?.value.trim();
                    const width = Number(opening.querySelector('[name="width_cm"]').value);
                    const height = Number(opening.querySelector('[name="height_cm"]').value);
                    const quantity = Number(opening.querySelector('[name="quantity"]').value);

                    if (
                        !name ||
                        !Number.isFinite(width) || width <= 0 ||
                        !Number.isFinite(height) || height <= 0 ||
                        !Number.isInteger(quantity) || quantity < 1
                    ) {
                        this.showMessage(
                            'Periksa nama bukaan, lebar, tinggi, dan jumlah.',
                            true
                        );
                        return;
                    }
                }
            }

            const editing = Boolean(this.editingMeasurementId);

            const existingMeasurement = editing
                ? this.measurements.find(item =>
                    String(item.id) === String(this.editingMeasurementId)
                )
                : null;

            if (editing && !existingMeasurement) {
                this.showMessage('Data pengukuran yang diedit tidak ditemukan.', true);
                return;
            }

            button.disabled = true;
            button.lastChild.textContent = editing ? 'Menyimpan Perubahan...' : 'Menyimpan...';

            let measurementId = null;

            try {
                const schemaOk = await this.checkSchema(client);

                if (!schemaOk) {
                    throw new Error(
                        'Kolom baru (Kode Gorden, Kode Vitrase, Rel) belum tersedia di Supabase. ' +
                        'Jalankan file SQL migrasi di Supabase SQL Editor, lalu coba lagi. ' +
                        'Tidak ada data yang diubah.'
                    );
                }

                const customerSchedules = this.schedules.filter(schedule =>
                    String(schedule.customer_id) === String(customer.id) &&
                    String(schedule.status || '').toLowerCase() !== 'cancelled'
                );

                let schedule;

                if (customerSchedules.length) {
                    const selectedScheduleId = document.getElementById(
                        'measurementScheduleSelect'
                    )?.value;

                    schedule = customerSchedules.find(item =>
                        String(item.id) === String(selectedScheduleId)
                    );

                    if (!schedule) {
                        throw new Error('Pilih jadwal kerja yang terkait dengan pengukuran ini.');
                    }
                } else {
                    const dateCompact = measuredAt.replaceAll('-', '');
                    const randomSchedule = crypto.randomUUID()
                        .replaceAll('-', '')
                        .slice(0, 8)
                        .toUpperCase();

                    const newSchedule = {
                        schedule_number: `JAD-${dateCompact}-${randomSchedule}`,
                        customer_id: customer.id,
                        work_type: 'measurement',
                        scheduled_date: measuredAt,
                        status: 'scheduled'
                    };

                    const { data: savedSchedule, error: scheduleError } = await client
                        .from('work_schedules')
                        .insert(newSchedule)
                        .select(`
                            id,
                            schedule_number,
                            customer_id,
                            work_type,
                            scheduled_date,
                            status
                        `)
                        .single();

                    if (scheduleError) throw scheduleError;

                    schedule = savedSchedule;
                    this.schedules.push(savedSchedule);
                }

                const dateCompact = measuredAt.replaceAll('-', '');
                const randomPart = crypto.randomUUID()
                    .replaceAll('-', '')
                    .slice(0, 8)
                    .toUpperCase();

                const measurementRecord = {
                    measurement_number: existingMeasurement?.measurement_number ||
                        `UK-${dateCompact}-${randomPart}`,

                    schedule_id: schedule.id,

                    measured_at: new Date(`${measuredAt}T00:00:00`).toISOString(),

                    measurement_category: category,

                    status: existingMeasurement?.status || 'draft',

                    general_notes:
                        String(formData.get('general_notes') || '').trim() || null
                };

                let measurement;

                if (editing) {
                    measurementId = this.editingMeasurementId;

                    const { data: oldRooms, error: oldRoomsError } = await client
                        .from('measurement_rooms')
                        .select('id')
                        .eq('measurement_id', measurementId);

                    if (oldRoomsError) throw oldRoomsError;

                    const oldRoomIds = (oldRooms || []).map(room => room.id);

                    if (oldRoomIds.length) {
                        const { error: deleteOpeningsError } = await client
                            .from('measurement_openings')
                            .delete()
                            .in('room_id', oldRoomIds);

                        if (deleteOpeningsError) throw deleteOpeningsError;
                    }

                    const { error: deleteRoomsError } = await client
                        .from('measurement_rooms')
                        .delete()
                        .eq('measurement_id', measurementId);

                    if (deleteRoomsError) throw deleteRoomsError;

                    const { data, error } = await client
                        .from('measurements')
                        .update(measurementRecord)
                        .eq('id', measurementId)
                        .select('id')
                        .single();

                    if (error) throw error;

                    measurement = data;

                } else {
                    const { data, error } = await client
                        .from('measurements')
                        .insert(measurementRecord)
                        .select('id')
                        .single();

                    if (error) throw error;

                    measurement = data;
                    measurementId = measurement.id;
                }

                for (const roomElement of roomElements) {
                    const roomValue = name =>
                        String(
                            roomElement.querySelector(`[name="${name}"]`)?.value || ''
                        ).trim();

                    let legacyRoom = {};

                    try {
                        legacyRoom = JSON.parse(roomElement.dataset.legacy || '{}');
                    } catch (error) {
                        legacyRoom = {};
                    }

                    const roomRecord = {
                        ...legacyRoom,
                        measurement_id: measurementId,
                        room_name: roomValue('room_name'),
                        default_curtain_code: legacyRoom.default_curtain_code || null,
                        default_vitrase_code: legacyRoom.default_vitrase_code || null,
                        default_rail: legacyRoom.default_rail || null,
                        notes: legacyRoom.notes || null
                    };

                    const { data: savedRoom, error: roomError } = await client
                        .from('measurement_rooms')
                        .insert(roomRecord)
                        .select('id')
                        .single();

                    if (roomError) throw roomError;

                    const openings = [
                        ...roomElement.querySelectorAll('.msr-opening')
                    ];

                    for (const openingElement of openings) {
                        const field = name =>
                            String(
                                openingElement.querySelector(`[name="${name}"]`)?.value || ''
                            ).trim();

                        let legacyOpening = {};

                        try {
                            legacyOpening = JSON.parse(openingElement.dataset.legacy || '{}');
                        } catch (error) {
                            legacyOpening = {};
                        }

                        const openingRecord = {
                            ...legacyOpening,
                            room_id: savedRoom.id,
                            opening_name: field('opening_name'),
                            opening_type: field('opening_type') || 'window',
                            width_cm: Number(field('width_cm')),
                            height_cm: Number(field('height_cm')),
                            quantity: Number(field('quantity') || 1),
                            product_type: field('product_type') || null,
                            use_room_defaults: false,
                            curtain_code: field('curtain_code') || null,
                            vitrase_code: field('vitrase_code') || null,
                            blinds_code: field('blinds_code') || null,
                            product_code: field('product_code') || null,
                            rail: field('rail') || null,
                            installation_notes: field('installation_notes') || null
                        };

                        const { error: openingError } = await client
                            .from('measurement_openings')
                            .insert(openingRecord);

                        if (openingError) throw openingError;
                    }
                }

                this.editingMeasurementId = null;

                form.reset();

                const roomsContainer = document.getElementById('measurementRooms');
                if (roomsContainer) roomsContainer.innerHTML = '';

                const dateInput = form.querySelector('[name="measured_at"]');
                if (dateInput) dateInput.value = this.today();

                this.addRoom();

                const heading = document.querySelector('.msr-form-title');
                if (heading) heading.textContent = 'Data Pengukuran';

                const mainHeading = document.querySelector('.msr-form-main-title');
                if (mainHeading) mainHeading.textContent = 'Form Input Data Pengukuran & Ruangan';

                const cancelButton = document.getElementById('cancelMeasurementEdit');
                if (cancelButton) cancelButton.hidden = true;

                button.lastChild.textContent = 'Simpan sebagai Draf';

                this.closeFormDrawer();

                this.showMessage(
                    editing
                        ? `Perubahan pengukuran ${measurementRecord.measurement_number} berhasil disimpan.`
                        : `Pengukuran berhasil disimpan untuk ${customer.full_name}.`
                );

                await this.init();

            } catch (error) {
                console.error('Gagal menyimpan pengukuran:', error);

                let message = error.message || 'Terjadi kesalahan yang tidak diketahui.';

                if (measurementId) {
                    message +=
                        ' Periksa data Supabase sebelum mencoba menyimpan ulang karena sebagian proses mungkin sudah berhasil.';
                }

                this.showMessage('Gagal menyimpan pengukuran: ' + message, true);

            } finally {
                button.disabled = false;

                button.lastChild.textContent = this.editingMeasurementId
                    ? 'Simpan Perubahan'
                    : 'Simpan sebagai Draf';
            }
        },

        renderStats() {
            const total = this.measurements.length;

            const drafts = this.measurements.filter(item =>
                String(item.status || '').toLowerCase() === 'draft'
            ).length;

            const completed = this.measurements.filter(item =>
                String(item.status || '').toLowerCase() === 'completed'
            ).length;

            [
                ['measurementTotalCount', total],
                ['measurementDraftCount', drafts],
                ['measurementCompletedCount', completed]
            ].forEach(([id, value]) => {
                const element = document.getElementById(id);
                if (element) element.textContent = value.toLocaleString('id-ID');
            });
        },

        async completeMeasurement(measurementId, button) {
            const client = this.getClient();
            if (!client || !measurementId || button?.disabled) return;

            button.disabled = true;
            button.textContent = 'Menyelesaikan...';

            try {
                const { data: updatedMeasurement, error } = await client
                    .from('measurements')
                    .update({ status: 'completed' })
                    .eq('id', measurementId)
                    .select('id')
                    .maybeSingle();

                if (error) throw error;

                if (!updatedMeasurement) {
                    throw new Error(
                        'Tidak ada baris yang berubah. Periksa izin akses akun di Supabase.'
                    );
                }

                this.measurements = this.measurements.map(item =>
                    String(item.id) === String(measurementId)
                        ? { ...item, status: 'completed' }
                        : item
                );

                this.renderStats();
                this.renderTable();

                this.showMessage(
                    'Pengukuran ditandai selesai. PDF sudah bisa dicetak dari baris data tersebut.'
                );

            } catch (error) {
                console.error('Gagal menyelesaikan pengukuran:', error);

                this.showMessage(
                    'Gagal menyelesaikan pengukuran: ' + (error.message || 'Periksa koneksi Supabase.'),
                    true
                );

                button.disabled = false;
                button.textContent = 'Tandai selesai';
            }
        },

        async deleteCancelledMeasurement(measurementId) {
            const client = this.getClient();
            if (!client || !measurementId) return;

            const measurement = this.measurements.find(item =>
                String(item.id) === String(measurementId)
            );

            if (String(measurement?.status || '').toLowerCase() !== 'cancelled') {
                this.showMessage(
                    'Hanya data pengukuran berstatus dibatalkan yang dapat dihapus.',
                    true
                );
                return;
            }

            if (!window.confirm(
                `Hapus permanen data pengukuran ${measurement.measurement_number || ''}? Rincian ruangan dan bukaan di dalamnya juga akan dihapus.`
            )) return;

            try {
                const { error } = await client.rpc(
                    'delete_gm_cancelled_measurement',
                    { p_measurement_id: measurementId }
                );

                if (error) throw error;

                this.showMessage('Data pengukuran yang dibatalkan berhasil dihapus.');
                await this.init();

            } catch (error) {
                console.error('Gagal menghapus pengukuran batal:', error);

                this.showMessage(
                    'Data pengukuran tidak dapat dihapus: ' + (error.message || 'Periksa akses Supabase.'),
                    true
                );
            }
        },

        // =====================================================
        // PDF
        // =====================================================
        async openMeasurementPdf(measurementId) {
            const client = this.getClient();
            if (!client || !measurementId) return;

            const printWindow = window.open('', '_blank');

            if (!printWindow) {
                this.showMessage(
                    'Jendela PDF diblokir browser. Izinkan pop-up untuk situs ini, lalu coba lagi.',
                    true
                );
                return;
            }

            printWindow.document.open();
            printWindow.document.write(
                '<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Menyiapkan PDF</title></head><body style="font-family:Arial,sans-serif;padding:32px;color:#263244"><h2>Menyiapkan data pengukuran...</h2><p>Jendela ini akan membuka dialog cetak untuk menyimpan sebagai PDF.</p></body></html>'
            );
            printWindow.document.close();

            try {
                const measurement = this.measurements.find(item =>
                    String(item.id) === String(measurementId)
                );

                if (!measurement) {
                    throw new Error('Data pengukuran tidak ditemukan. Muat ulang riwayat lalu coba lagi.');
                }

                const schedule = this.schedules.find(item =>
                    String(item.id) === String(measurement.schedule_id)
                );

                const customer = schedule
                    ? this.customers.find(item =>
                        String(item.id) === String(schedule.customer_id)
                    )
                    : null;

                const { data: rooms, error: roomsError } = await client
                    .from('measurement_rooms')
                    .select('*')
                    .eq('measurement_id', measurementId);

                if (roomsError) throw roomsError;

                const roomIds = (rooms || []).map(room => room.id).filter(Boolean);
                let openings = [];

                if (roomIds.length) {
                    const { data, error } = await client
                        .from('measurement_openings')
                        .select('*')
                        .in('room_id', roomIds);

                    if (error) throw error;
                    openings = data || [];
                }

                const html = this.buildPdfHtml({
                    measurement,
                    schedule,
                    customer,
                    rooms: rooms || [],
                    openings
                });

                printWindow.document.open();
                printWindow.document.write(html);
                printWindow.document.close();

            } catch (error) {
                console.error('Gagal menyiapkan PDF pengukuran:', error);

                printWindow.close();

                this.showMessage(
                    'PDF tidak dapat dibuat: ' + (error.message || 'Periksa akses data pengukuran.'),
                    true
                );
            }
        },

        buildPdfHtml({ measurement, schedule, customer, rooms, openings }) {
            const esc = value => this.escape(value || '');
            const fmtDate = value => esc(this.formatDate(value));

            const fmtNumber = value => {
                if (value === null || value === undefined || value === '') return '—';

                const number = Number(value);

                return Number.isFinite(number)
                    ? number.toLocaleString('id-ID', { maximumFractionDigits: 2 })
                    : esc(value);
            };

            const lines = values => values
                .filter(value => value !== null && value !== undefined && String(value).trim() !== '')
                .map(value => esc(value))
                .join('<br>') || '—';

            const orderedRooms = [...rooms].sort((a, b) =>
                String(a.room_name || '').localeCompare(String(b.room_name || ''), 'id')
            );

            const rows = [];
            let rowNumber = 0;

            orderedRooms.forEach(room => {
                const roomOpenings = openings
                    .filter(opening => String(opening.room_id) === String(room.id))
                    .sort((a, b) =>
                        String(a.opening_name || '').localeCompare(String(b.opening_name || ''), 'id')
                    );

                roomOpenings.forEach(opening => {
                    rowNumber += 1;

                    const curtainCode = this.pick(opening, 'curtain_code', 'fabric_code');
                    const vitraseCode = this.pick(opening, 'vitrase_code');
                    const blindsCode = this.pick(opening, 'blinds_code');
                    const productCode = this.pick(opening, 'product_code');
                    const rail = this.pick(opening, 'rail', 'rail_type');

                    rows.push(`
                        <tr>
                            <td class="center">${rowNumber}</td>
                            <td>
                                <strong>${esc(room.room_name || 'Tanpa nama')}</strong><br>
                                <span class="muted">${esc(opening.opening_name || 'Bukaan tanpa nama')}</span><br>
                                <span class="muted">${esc(({ window: 'Jendela', door: 'Pintu', other: 'Lainnya' })[opening.opening_type] || opening.opening_type || '')}</span>
                            </td>
                            <td>${esc(opening.product_type || '—')}</td>
                            <td class="center">${fmtNumber(opening.width_cm)} × ${fmtNumber(opening.height_cm)}</td>
                            <td class="center">${fmtNumber(opening.quantity)}</td>
                            <td>${lines([
                                curtainCode ? 'Gorden: ' + curtainCode : '',
                                vitraseCode ? 'Vitrase: ' + vitraseCode : '',
                                blindsCode ? 'Blind: ' + blindsCode : '',
                                productCode ? 'Produk: ' + productCode : ''
                            ])}</td>
                            <td>${lines([rail])}</td>
                            <td>${lines([room.notes, opening.installation_notes])}</td>
                        </tr>
                    `);
                });
            });

            const customerAddress = customer?.address || schedule?.address;
            const title = measurement.measurement_number || 'Pengukuran';

            return `<!doctype html>
                <html lang="id">
                <head>
                    <meta charset="utf-8">
                    <meta name="viewport" content="width=device-width,initial-scale=1">
                    <title>${esc(title)} - Data Pengukuran</title>
                    <style>
                        @page { size: A4 landscape; margin: 13mm; }
                        * { box-sizing: border-box; }
                        body { margin: 0; color: #202b3b; font: 10px/1.45 Arial, sans-serif; }
                        .toolbar { display: flex; justify-content: flex-end; gap: 8px; margin: 0 auto 14px; max-width: 1180px; }
                        .toolbar button { border: 0; border-radius: 6px; padding: 9px 14px; background: #14243a; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
                        main { max-width: 1180px; margin: 0 auto; }
                        header { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; padding-bottom: 12px; border-bottom: 2px solid #b08a4b; }
                        h1 { margin: 0; color: #14243a; font-size: 20px; letter-spacing: .04em; }
                        .brand { margin-top: 4px; color: #7b8491; font-size: 10px; }
                        .doc-number { text-align: right; }
                        .doc-number strong { display: block; color: #14243a; font-size: 13px; }
                        .info-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 9px; margin: 13px 0; }
                        .info-card { min-width: 0; padding: 9px 11px; border: 1px solid #d9dee6; border-radius: 6px; }
                        .info-card h2 { margin: 0 0 5px; color: #7b8491; font-size: 9px; text-transform: uppercase; letter-spacing: .05em; }
                        .info-card p { margin: 2px 0; overflow-wrap: anywhere; }
                        .info-card strong { color: #14243a; }
                        .notes { margin: 0 0 11px; padding: 8px 10px; border-left: 3px solid #b08a4b; background: #f7f4ee; overflow-wrap: anywhere; }
                        table { width: 100%; border-collapse: collapse; table-layout: fixed; }
                        thead { display: table-header-group; }
                        tr { break-inside: avoid; page-break-inside: avoid; }
                        th, td { padding: 6px 7px; border: 1px solid #cfd5dd; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
                        th { background: #eef1f5; color: #14243a; font-size: 9px; }
                        tbody tr:nth-child(even) { background: #f7f8fa; }
                        .center { text-align: center; }
                        .muted { color: #667085; font-size: 9px; }
                        .empty { padding: 14px; text-align: center; color: #667085; }
                        footer { display: flex; justify-content: space-between; gap: 20px; margin-top: 18px; color: #667085; font-size: 9px; }
                        @media screen {
                            body { padding: 22px; background: #eef1f5; }
                            main { padding: 22px; background: white; box-shadow: 0 3px 18px #14243a1c; }
                        }
                        @media print {
                            .toolbar { display: none; }
                            main { max-width: none; }
                        }
                    </style>
                </head>
                <body>
                    <div class="toolbar">
                        <button type="button" onclick="window.print()">Cetak / Simpan sebagai PDF</button>
                        <button type="button" onclick="window.close()">Tutup</button>
                    </div>

                    <main>
                        <header>
                            <div>
                                <h1>DATA PENGUKURAN GORDEN</h1>
                                <div class="brand">Gorden Malang · Dokumen ukuran pelanggan</div>
                            </div>

                            <div class="doc-number">
                                <span>Nomor Pengukuran</span>
                                <strong>${esc(title)}</strong>
                                <span>Tanggal: ${fmtDate(measurement.measured_at)}</span>
                            </div>
                        </header>

                        <section class="info-grid">
                            <div class="info-card">
                                <h2>Pelanggan</h2>
                                <p><strong>${esc(customer?.full_name || 'Pelanggan tidak ditemukan')}</strong></p>
                                <p>${esc(customer?.phone || customer?.whatsapp || 'Nomor tidak tersedia')}</p>
                                <p>${esc(customerAddress || 'Alamat tidak tersedia')}</p>
                            </div>

                            <div class="info-card">
                                <h2>Jadwal terkait</h2>
                                <p><strong>${esc(schedule?.schedule_number || 'Jadwal tidak ditemukan')}</strong></p>
                                <p>${esc(this.workTypeLabel(schedule?.work_type))} · ${fmtDate(schedule?.scheduled_date)}</p>
                                <p>Metode: ${this.categoryLabel(measurement.measurement_category)}</p>
                                <p>Status pengukuran: ${esc(this.statusLabel(measurement.status))}</p>
                            </div>

                            <div class="info-card">
                                <h2>Ringkasan ukuran</h2>
                                <p>Ruangan: <strong>${orderedRooms.length}</strong></p>
                                <p>Detail bukaan: <strong>${rowNumber}</strong></p>
                                <p>Satuan ukuran: sentimeter (cm)</p>
                            </div>
                        </section>

                        ${measurement.general_notes
                            ? `<p class="notes"><strong>Catatan umum:</strong> ${esc(measurement.general_notes)}</p>`
                            : ''}

                        <table>
                            <colgroup>
                                <col style="width:4%">
                                <col style="width:18%">
                                <col style="width:10%">
                                <col style="width:13%">
                                <col style="width:5%">
                                <col style="width:16%">
                                <col style="width:15%">
                                <col style="width:19%">
                            </colgroup>

                            <thead>
                                <tr>
                                    <th>No.</th>
                                    <th>Ruangan / Bukaan</th>
                                    <th>Produk</th>
                                    <th>Lebar × Tinggi (cm)</th>
                                    <th>Qty</th>
                                    <th>Kode Produk</th>
                                    <th>Rel</th>
                                    <th>Tambahan / Catatan</th>
                                </tr>
                            </thead>

                            <tbody>
                                ${rows.length
                                    ? rows.join('')
                                    : '<tr><td colspan="8" class="empty">Belum ada detail bukaan untuk data pengukuran ini.</td></tr>'}
                            </tbody>
                        </table>

                        <footer>
                            <span>Dokumen ini dibuat dari data pengukuran aplikasi Gorden Malang.</span>
                            <span>Nomor: ${esc(title)}</span>
                        </footer>
                    </main>

                    <script>
                        window.addEventListener('load', function () {
                            setTimeout(function () {
                                window.focus();
                                window.print();
                            }, 350);
                        });
                    </script>
                </body>
                </html>`;
        },

        // =====================================================
        // TABEL RIWAYAT (SEARCH LENGKAP + FILTER HARI/BULAN/DLL)
        // =====================================================
        buildSearchCorpus(item, schedule, customer) {
            const idKey = String(item.id);
            const rooms = this.roomsByMeasurement.get(idKey) || [];
            const openings = this.openingsByMeasurement.get(idKey) || [];

            const roomTexts = rooms.flatMap(room => [
                room.room_name,
                room.default_curtain_code,
                room.default_vitrase_code,
                room.default_fabric_code,
                room.default_rail,
                room.default_rail_type,
                room.notes
            ]);

            const openingTexts = openings.flatMap(opening => [
                opening.opening_name,
                opening.opening_type,
                opening.product_type,
                opening.width_cm,
                opening.height_cm,
                opening.quantity,
                this.pick(opening, 'curtain_code', 'fabric_code'),
                this.pick(opening, 'vitrase_code'),
                this.pick(opening, 'blinds_code'),
                this.pick(opening, 'product_code'),
                this.pick(opening, 'rail', 'rail_type'),
                opening.installation_notes
            ]);

            return [
                item.measurement_number,
                item.measurement_category,
                this.categoryLabel(item.measurement_category),
                item.status,
                this.statusLabel(item.status),
                item.general_notes,
                this.formatDate(item.measured_at),
                customer?.full_name,
                customer?.phone,
                customer?.whatsapp,
                customer?.address,
                schedule?.schedule_number,
                schedule?.work_type,
                this.workTypeLabel(schedule?.work_type),
                ...roomTexts,
                ...openingTexts
            ]
                .filter(value => value !== null && value !== undefined && String(value).trim() !== '')
                .join(' ')
                .toLocaleLowerCase('id');
        },

        matchesDateFilters(item, { dayFilter, monthFilter, periodFilter }) {
            const rawDate = item.measured_at || item.created_at;
            const itemDay = this.dateKey(rawDate);
            const itemMonth = itemDay.slice(0, 7);
            const itemYear = itemDay.slice(0, 4);

            const todayStr = this.today();
            const currentMonthStr = todayStr.slice(0, 7);
            const currentYearStr = todayStr.slice(0, 4);

            if (dayFilter && itemDay !== dayFilter) return false;
            if (monthFilter && itemMonth !== monthFilter) return false;

            if (periodFilter === 'today') return itemDay === todayStr;
            if (periodFilter === 'this_month') return itemMonth === currentMonthStr;
            if (periodFilter === 'this_year') return itemYear === currentYearStr;

            return true;
        },

        renderTable() {
            const tbody = document.getElementById('measurementTableBody');
            if (!tbody) return;

            const search = String(
                document.getElementById('measurementHistorySearch')?.value || ''
            ).trim().toLocaleLowerCase('id');

            const keywords = search ? search.split(/\s+/).filter(Boolean) : [];

            const dayFilter = String(
                document.getElementById('measurementDayFilter')?.value || ''
            ).trim();

            const monthFilter = String(
                document.getElementById('measurementMonthFilter')?.value || ''
            ).trim();

            const periodFilter = String(
                document.getElementById('measurementPeriodFilter')?.value || 'all'
            ).toLowerCase();

            const statusFilter = String(
                document.getElementById('measurementStatusFilter')?.value || 'all'
            ).toLowerCase();

            const categoryFilter = String(
                document.getElementById('measurementCategoryFilter')?.value || 'all'
            ).toLowerCase();

            const customerMap = new Map(
                this.customers.map(customer => [
                    String(customer.id),
                    customer
                ])
            );

            const filteredMeasurements = this.measurements.filter(item => {
                const schedule = this.schedules.find(entry =>
                    String(entry.id) === String(item.schedule_id)
                );

                const customer = schedule
                    ? customerMap.get(String(schedule.customer_id))
                    : null;

                const status = String(item.status || '').toLowerCase();
                const category = String(item.measurement_category || 'visit').toLowerCase();

                const matchesStatus =
                    statusFilter === 'all' || status === statusFilter;

                const matchesCategory =
                    categoryFilter === 'all' || category === categoryFilter;

                const matchesTime = this.matchesDateFilters(item, {
                    dayFilter,
                    monthFilter,
                    periodFilter
                });

                if (!matchesStatus || !matchesCategory || !matchesTime) {
                    return false;
                }

                if (!keywords.length) return true;

                const corpus = this.buildSearchCorpus(item, schedule, customer);
                return keywords.every(word => corpus.includes(word));
            });

            if (!filteredMeasurements.length) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="msr-empty">
                            ${this.measurements.length
                                ? 'Tidak ada data yang cocok dengan pencarian atau filter.'
                                : 'Belum ada data pengukuran.'}
                        </td>
                    </tr>
                `;
                return;
            }

            tbody.innerHTML = filteredMeasurements.map(item => {
                const schedule = this.schedules.find(entry =>
                    String(entry.id) === String(item.schedule_id)
                );

                const customer = schedule
                    ? customerMap.get(String(schedule.customer_id))
                    : null;

                const customerName = customer?.full_name || 'Pelanggan tidak ditemukan';

                const status = String(item.status || '').toLowerCase();
                const isDraft = status === 'draft';
                const isCancelled = status === 'cancelled';

                const statusClass = isDraft
                    ? 'is-draft'
                    : status === 'completed'
                        ? 'is-completed'
                        : isCancelled
                            ? 'is-cancelled'
                            : '';

                return `
                    <tr>
                        <td>
                            <div class="msr-no">
                                <b>${this.escape(item.measurement_number || '-')}</b>
                                <small>${this.escape(this.formatDate(item.measured_at))}</small>
                            </div>
                        </td>

                        <td>
                            <div class="msr-who">
                                <span class="msr-av msr-tone-${this.tone(customerName)}">${this.escape(this.initials(customerName))}</span>
                                <b>${this.escape(customerName)}</b>
                            </div>
                        </td>

                        <td class="msr-muted">${this.escape(schedule?.schedule_number || 'Jadwal tidak ditemukan')}</td>

                        <td>${this.categoryLabel(item.measurement_category)}</td>

                        <td>
                            <span class="msr-status ${statusClass}">
                                ${this.escape(this.statusLabel(item.status))}
                            </span>
                        </td>

                        <td>
                            <div class="msr-row-actions">

                                ${!isCancelled ? `
                                    <button type="button"
                                            class="msr-act"
                                            data-action="measurement-edit"
                                            data-measurement-id="${this.escape(item.id)}">
                                        Edit
                                    </button>
                                ` : ''}

                                ${isDraft ? `
                                    <button type="button"
                                            class="msr-act is-green"
                                            data-action="measurement-complete"
                                            data-measurement-id="${this.escape(item.id)}">
                                        Tandai selesai
                                    </button>
                                ` : ''}

                                <button type="button"
                                        class="msr-act is-navy"
                                        data-action="measurement-pdf"
                                        data-measurement-id="${this.escape(item.id)}">
                                    Cetak / PDF
                                </button>

                                ${isCancelled ? `
                                    <button type="button"
                                            class="msr-act is-red"
                                            data-action="measurement-delete-cancelled"
                                            data-measurement-id="${this.escape(item.id)}">
                                        Hapus Data Batal
                                    </button>
                                ` : ''}

                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        }
    };

    window.GMMeasurement = Measurement;
})();
