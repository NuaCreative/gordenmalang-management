
(() => {
    'use strict';

    const STATUSES = [
        { value: 'waiting', label: 'Menunggu Produksi' },
        { value: 'in_production', label: 'Proses Produksi' },
        { value: 'ready_for_check', label: 'Siap Di Check' },
        { value: 'ready_for_installation', label: 'Siap Dipasang' },
        { value: 'completed', label: 'Selesai' },
        { value: 'cancelled', label: 'Dibatalkan' }
    ];

    const escapeHTML = value =>
        String(value ?? '').replace(/[&<>"']/g, char => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[char]);

    const money = value =>
        new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            maximumFractionDigits: 0
        }).format(Number(value) || 0);

    function getClient() {
        return window.gmSupabase || window.supabaseClient || null;
    }

    function formatDate(value) {
        if (!value) return '-';

        const parts = String(value).slice(0, 10).split('-');
        if (parts.length !== 3) return value;

        return new Date(
            Number(parts[0]),
            Number(parts[1]) - 1,
            Number(parts[2])
        ).toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        });
    }

    const Production = {
        sales: [],
        customers: [],
        items: [],
        productionOrders: [],
        search: '',
        statusFilter: '',
        dateFilter: 'all',
        selectedDay: '',
        selectedMonth: '',
        selectedYear: String(new Date().getFullYear()),
        dateFrom: '',
        dateTo: '',
        showCompleted: false,
        initialized: false,

        render() {
            return `
                <section class="production-module">
                    <div class="production-header">
                        <div>
                            <p>
                                Pantau pesanan pelanggan dan progres
                                pengerjaan produk Gorden Malang.
                            </p>
                        </div>

                        <button type="button"
                            id="productionRefresh"
                            class="production-secondary-btn">
                            Muat Ulang
                        </button>
                    </div>

                    <div id="productionMessage"
                        role="status"
                        aria-live="polite"></div>

                    <div class="production-stats">
                        <div class="production-stat">
                            <span>Total Pesanan</span>
                            <strong id="productionTotal">0</strong>
                        </div>
                        <div class="production-stat">
                            <span>Menunggu</span>
                            <strong id="productionWaiting">0</strong>
                        </div>
                        <div class="production-stat">
                            <span>Proses Produksi</span>
                            <strong id="productionProgress">0</strong>
                        </div>
                        <div class="production-stat">
                            <span>Siap Di Check</span>
                            <strong id="productionReadyCheck">0</strong>
                        </div>
                        <div class="production-stat">
                            <span>Siap Dipasang</span>
                            <strong id="productionReady">0</strong>
                        </div>
                        <div class="production-stat">
                            <span>Selesai</span>
                            <strong id="productionCompleted">0</strong>
                        </div>
                    </div>

                    <div class="production-panel">
                        <div class="production-list-header">
                            <h3>Daftar Pesanan</h3>

                            <div class="production-filters production-filters-extended">
                                <input type="search"
                                    id="productionSearch"
                                    placeholder="Cari nomor atau pelanggan..."
                                    aria-label="Cari pesanan">

                                <select id="productionStatusFilter" aria-label="Filter status produksi">
                                    <option value="">Semua Status</option>
                                    ${STATUSES.map(status => `
                                        <option value="${status.value}">${status.label}</option>
                                    `).join('')}
                                    <option value="not_created">Belum Ada Status Produksi</option>
                                </select>

                                <select id="productionDateFilter" aria-label="Filter periode tanggal">
                                    <option value="all">Semua Tanggal</option>
                                    <option value="day">Harian</option>
                                    <option value="month">Bulanan (Pilih Bulan)</option>
                                    <option value="year">Tahunan</option>
                                    <option value="custom">Kustom Tanggal</option>
                                </select>
                                <div class="production-date-value-control" id="productionDateValueControl"></div>
                            </div>
                            <div class="production-list-actions">
                                <button type="button" id="productionToggleCompleted" class="production-secondary-btn">
                                    Lihat Pesanan Selesai
                                </button>
                            </div>
                        </div>

                        <div class="production-table-wrap">
                            <table class="production-table">
                                <thead>
                                    <tr>
                                        <th>Nomor Pesanan</th>
                                        <th>Pelanggan</th>
                                        <th>Tanggal</th>
                                        <th>Total</th>
                                        <th>Pembayaran</th>
                                        <th>Status Produksi</th>
                                        <th>Aksi</th>
                                    </tr>
                                </thead>
                                <tbody id="productionTableBody">
                                    <tr>
                                        <td colspan="7">Memuat pesanan...</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div class="production-panel"
                        id="productionDetailPanel"
                        hidden>
                        <div class="production-list-header">
                            <h3>Detail Pesanan</h3>
                            <button type="button"
                                id="productionCloseDetail"
                                class="production-secondary-btn">
                                Tutup
                            </button>
                        </div>
                        <div id="productionDetailContent"></div>
                    </div>
                </section>
            `;
        },

        async init() {
            const client = getClient();

            if (!client) {
                this.showMessage(
                    'Client Supabase tidak ditemukan. Periksa config.js.',
                    true
                );
                return;
            }

            this.bindEvents();
            this.updateDateFilterInputs();
            this.showMessage('Memuat data pesanan...');

            try {
                const [
                    salesResult,
                    customersResult,
                    itemsResult,
                    productionResult
                ] = await Promise.all([
                    client.from('sales')
                        .select(`
                            id,
                            sale_number,
                            customer_id,
                            sale_date,
                            subtotal,
                            discount,
                            total,
                            payment_status,
                            notes
                        `)
                        .order('sale_number', { ascending: true }),

                    client.from('customers')
                        .select('id, full_name, phone, address'),

                    client.from('sale_items')
                        .select(`
                            id,
                            sale_id,
                            item_name,
                            description,
                            quantity,
                            unit,
                            unit_price,
                            line_total
                        `),

                    client.from('production_orders')
                        .select(`
                            id,
                            sale_id,
                            status,
                            production_notes,
                            started_at,
                            completed_at,
                            created_at,
                            updated_at
                        `)
                ]);

                const errors = [
                    salesResult.error,
                    customersResult.error,
                    itemsResult.error,
                    productionResult.error
                ].filter(Boolean);

                if (errors.length) {
                    throw new Error(
                        errors.map(error => error.message).join(' | ')
                    );
                }

                this.sales = salesResult.data || [];
                this.customers = customersResult.data || [];
                this.items = itemsResult.data || [];
                this.productionOrders = productionResult.data || [];

                this.renderStats();
                this.renderTable();

                this.showMessage(
                    `Data berhasil dimuat: ${this.sales.length} pesanan.`,
                    false,
                    true
                );
            } catch (error) {
                console.error(
                    'Gagal memuat modul Produksi:',
                    error
                );

                this.showMessage(
                    'Gagal memuat data. Periksa tabel, koneksi, dan RLS Supabase. ' +
                    error.message,
                    true
                );
            }
        },

        bindEvents() {
            const root = document.querySelector('.production-module');

            if (!root || root.dataset.eventsBound === 'true') return;

            root.dataset.eventsBound = 'true';

            root.addEventListener('click', event => {
                const button = event.target.closest('button');
                if (!button) return;

                if (button.id === 'productionRefresh') {
                    this.init();
                }

                if (button.id === 'productionToggleCompleted') {
                    this.showCompleted = !this.showCompleted;
                    button.textContent = this.showCompleted ? 'Kembali ke Pesanan Aktif' : 'Lihat Pesanan Selesai';
                    const heading = root.querySelector('.production-list-header h3');
                    if (heading) heading.textContent = this.showCompleted ? 'Arsip Pesanan Selesai' : 'Daftar Pesanan Aktif';
                    this.renderTable();
                }

                if (button.id === 'productionCloseDetail') {
                    const panel = document.getElementById(
                        'productionDetailPanel'
                    );
                    if (panel) panel.hidden = true;
                }

                if (button.dataset.action === 'detail') {
                    this.showDetail(button.dataset.id);
                }

                if (button.dataset.action === 'edit-notes') {
                    this.showDetail(button.dataset.id, { focusNotes: true });
                }

                if (button.dataset.action === 'save-status') {
                    this.saveStatus(button.dataset.id);
                }

                if (button.dataset.action === 'delete-cancelled-production') {
                    this.deleteCancelledProduction(button.dataset.id);
                }
            });

            root.addEventListener('change', event => {
                if (event.target.id === 'productionStatusFilter') {
                    this.statusFilter = event.target.value;
                    this.renderTable();
                    return;
                }

                const dateInputs = {
                    productionDateFilter: ['dateFilter', 'value'],
                    productionDayFilter: ['selectedDay', 'value'],
                    productionYearFilter: ['selectedYear', 'value'],
                    productionDateFrom: ['dateFrom', 'value'],
                    productionDateTo: ['dateTo', 'value']
                };
                if (
                    event.target.id === 'productionMonthName' ||
                    event.target.id === 'productionMonthYear'
                ) {
                    const monthSelect = root.querySelector('#productionMonthName');
                    const yearSelect = root.querySelector('#productionMonthYear');
                    if (monthSelect && yearSelect) {
                        this.selectedMonth = `${yearSelect.value}-${monthSelect.value}`;
                        this.renderTable();
                    }
                    return;
                }

                const dateBinding = dateInputs[event.target.id];
                if (dateBinding) {
                    this[dateBinding[0]] = event.target.value;
                    if (event.target.id === 'productionDateFilter') this.updateDateFilterInputs();
                    this.renderTable();
                    return;
                }

                if (event.target.matches('[data-action="inline-status"]')) {
                    this.saveInlineStatus(
                        event.target.dataset.id,
                        event.target.value,
                        event.target
                    );
                }
            });

            root.addEventListener('input', event => {
                if (event.target.id === 'productionSearch') {
                    this.search = event.target.value.trim().toLowerCase();
                    this.renderTable();
                }
            });
        },

        updateDateFilterInputs() {
            const container = document.getElementById('productionDateValueControl');
            if (!container) return;

            if (this.dateFilter === 'month' && !this.selectedMonth) {
                const now = new Date();
                this.selectedMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            }

            const controls = {
                all: '',
                day: `<input type="date" id="productionDayFilter"
                    aria-label="Pilih tanggal harian"
                    value="${escapeHTML(this.selectedDay || '')}">`,
                month: `<div class="production-month-year-select">
                    <select id="productionMonthName" aria-label="Pilih bulan">
                        ${[
                            ['01', 'Januari'], ['02', 'Februari'], ['03', 'Maret'],
                            ['04', 'April'], ['05', 'Mei'], ['06', 'Juni'],
                            ['07', 'Juli'], ['08', 'Agustus'], ['09', 'September'],
                            ['10', 'Oktober'], ['11', 'November'], ['12', 'Desember']
                        ].map(([value, label]) => `
                            <option value="${value}"
                                ${(this.selectedMonth || `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}`).slice(5,7) === value ? 'selected' : ''}>
                                ${label}
                            </option>
                        `).join('')}
                    </select>
                    <select id="productionMonthYear" aria-label="Pilih tahun">
                        ${Array.from({ length: 11 }, (_, index) => new Date().getFullYear() - 5 + index)
                            .map(year => `
                                <option value="${year}"
                                    ${Number((this.selectedMonth || `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}`).slice(0,4)) === year ? 'selected' : ''}>
                                    ${year}
                                </option>
                            `).join('')}
                    </select>
                </div>`,
                year: `<input type="number" id="productionYearFilter"
                    aria-label="Pilih tahun" min="2000" max="2100"
                    value="${escapeHTML(this.selectedYear || new Date().getFullYear())}">`,
                custom: `<div class="production-custom-date" id="productionCustomDate">
                    <label>Dari <input type="date" id="productionDateFrom"
                        value="${escapeHTML(this.dateFrom || '')}"></label>
                    <label>Sampai <input type="date" id="productionDateTo"
                        value="${escapeHTML(this.dateTo || '')}"></label>
                </div>`
            };

            container.innerHTML = controls[this.dateFilter] ?? '';
            container.style.display = this.dateFilter === 'all' ? 'none' : 'flex';
        },

        matchesDateFilter(saleDate) {
            if (this.dateFilter === 'all') return true;
            const date = String(saleDate || '').slice(0, 10);
            if (!date) return false;
            if (this.dateFilter === 'day') return !!this.selectedDay && date === this.selectedDay;
            if (this.dateFilter === 'month') return !!this.selectedMonth && date.startsWith(this.selectedMonth);
            if (this.dateFilter === 'year') return !!this.selectedYear && date.startsWith(this.selectedYear + '-');
            if (this.dateFilter === 'custom') {
                if (this.dateFrom && date < this.dateFrom) return false;
                if (this.dateTo && date > this.dateTo) return false;
                return true;
            }
            return true;
        },

        getProduction(saleId) {
            return this.productionOrders.find(
                order => order.sale_id === saleId
            ) || null;
        },

        getCustomer(customerId) {
            return this.customers.find(
                customer => customer.id === customerId
            ) || null;
        },

        getStatusLabel(status) {
            return STATUSES.find(
                item => item.value === status
            )?.label || status || 'Belum diatur';
        },

        renderStats() {
            const getCount = status =>
                this.sales.filter(sale =>
                    this.getProduction(sale.id)?.status === status
                ).length;

            document.getElementById('productionTotal').textContent =
                this.sales.length;

            document.getElementById('productionWaiting').textContent =
                getCount('waiting');

            document.getElementById('productionProgress').textContent =
                getCount('in_production');

            document.getElementById('productionReadyCheck').textContent =
                getCount('ready_for_check');

            document.getElementById('productionReady').textContent =
                getCount('ready_for_installation');

            document.getElementById('productionCompleted').textContent =
                getCount('completed');
        },

        renderTable() {
            const tbody = document.getElementById(
                'productionTableBody'
            );

            if (!tbody) return;

            const filtered = this.sales.filter(sale => {
                const customer = this.getCustomer(sale.customer_id);
                const production = this.getProduction(sale.id);

                const searchable = [
                    sale.sale_number,
                    customer?.full_name,
                    customer?.phone
                ].join(' ').toLowerCase();

                const matchesSearch =
                    !this.search || searchable.includes(this.search);

                const isCompleted = production?.status === 'completed';
                const matchesCompletedView = this.showCompleted ? isCompleted : !isCompleted;
                const matchesStatus =
                    !this.statusFilter ||
                    (this.statusFilter === 'not_created'
                        ? !production
                        : production?.status === this.statusFilter);
                const matchesDate = this.matchesDateFilter(sale.sale_date);

                return matchesSearch && matchesStatus && matchesDate && matchesCompletedView;
            });

            if (!filtered.length) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="7">
                            ${this.showCompleted ? 'Belum ada pesanan selesai yang cocok.' : 'Tidak ada pesanan aktif yang cocok.'}
                        </td>
                    </tr>
                `;
                return;
            }

            tbody.innerHTML = filtered.map(sale => {
                const customer = this.getCustomer(sale.customer_id);
                const production = this.getProduction(sale.id);
                const status = production?.status || 'not_created';

                return `
                    <tr>
                        <td>
                            <strong>${escapeHTML(sale.sale_number)}</strong>
                        </td>

                        <td>
                            ${escapeHTML(
                                customer?.full_name ||
                                'Pelanggan tidak ditemukan'
                            )}
                            <br>
                            <small>${escapeHTML(customer?.phone || '')}</small>
                        </td>

                        <td>${escapeHTML(formatDate(sale.sale_date))}</td>

                        <td>${escapeHTML(money(sale.total))}</td>

                        <td>
                            ${escapeHTML(sale.payment_status || '-')}
                        </td>

                        <td>
                            <select
                                class="production-inline-status"
                                data-action="inline-status"
                                data-id="${escapeHTML(sale.id)}"
                                aria-label="Ubah status produksi untuk ${escapeHTML(sale.sale_number)}">
                                <option value="" disabled ${!production ? 'selected' : ''}>
                                    Belum diatur
                                </option>
                                ${STATUSES.map(item => `
                                    <option value="${item.value}"
                                        ${production?.status === item.value ? 'selected' : ''}>
                                        ${item.label}
                                    </option>
                                `).join('')}
                            </select>
                            ${production?.production_notes ? `
                                <small class="production-row-note">
                                    ${escapeHTML(production.production_notes)}
                                </small>
                            ` : ''}
                        </td>

                        <td>
                            <details class="production-action-menu">
                                <summary aria-label="Menu tindakan">⋮</summary>
                                <div class="production-action-menu-items">
                                    <button type="button"
                                        data-action="detail"
                                        data-id="${escapeHTML(sale.id)}">
                                        Lihat Detail Pesanan
                                    </button>
                                    <button type="button"
                                        data-action="edit-notes"
                                        data-id="${escapeHTML(sale.id)}">
                                        Edit Keterangan
                                    </button>
                                    ${production?.status === 'cancelled' ? `
                                        <button type="button"
                                            data-action="delete-cancelled-production"
                                            data-id="${escapeHTML(production.id)}">
                                            Hapus Data Produksi Batal
                                        </button>
                                    ` : ''}
                                </div>
                            </details>
                        </td>
                    </tr>
                `;
            }).join('');
        },

        showDetail(saleId, options = {}) {
            const sale = this.sales.find(
                item => item.id === saleId
            );

            if (!sale) {
                this.showMessage('Pesanan tidak ditemukan.', true);
                return;
            }

            const customer = this.getCustomer(sale.customer_id);
            const production = this.getProduction(sale.id);

            const saleItems = this.items.filter(
                item => item.sale_id === sale.id
            );

            const panel = document.getElementById(
                'productionDetailPanel'
            );
            const content = document.getElementById(
                'productionDetailContent'
            );

            if (!panel || !content) return;

            content.innerHTML = `
                <div class="production-detail-grid">
                    <div>
                        <span>Nomor Pesanan</span>
                        <strong>${escapeHTML(sale.sale_number)}</strong>
                    </div>
                    <div>
                        <span>Pelanggan</span>
                        <strong>${escapeHTML(customer?.full_name || '-')}</strong>
                    </div>
                    <div>
                        <span>Kontak</span>
                        <strong>${escapeHTML(customer?.phone || '-')}</strong>
                    </div>
                    <div>
                        <span>Tanggal Pesanan</span>
                        <strong>${escapeHTML(formatDate(sale.sale_date))}</strong>
                    </div>
                    <div>
                        <span>Total Transaksi</span>
                        <strong>${escapeHTML(money(sale.total))}</strong>
                    </div>
                    <div>
                        <span>Status Pembayaran</span>
                        <strong>${escapeHTML(sale.payment_status || '-')}</strong>
                    </div>
                </div>

                <h4>Rincian Barang</h4>

                <div class="production-table-wrap">
                    <table class="production-table">
                        <thead>
                            <tr>
                                <th>Nama Barang</th>
                                <th>Deskripsi</th>
                                <th>Jumlah</th>
                                <th>Harga Satuan</th>
                                <th>Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${saleItems.length ? saleItems.map(item => `
                                <tr>
                                    <td>${escapeHTML(item.item_name)}</td>
                                    <td>${escapeHTML(item.description || '-')}</td>
                                    <td>
                                        ${escapeHTML(item.quantity)}
                                        ${escapeHTML(item.unit)}
                                    </td>
                                    <td>${escapeHTML(money(item.unit_price))}</td>
                                    <td>${escapeHTML(money(
                                        item.line_total ??
                                        Number(item.quantity) * Number(item.unit_price)
                                    ))}</td>
                                </tr>
                            `).join('') : `
                                <tr>
                                    <td colspan="5">
                                        Tidak ada rincian barang.
                                    </td>
                                </tr>
                            `}
                        </tbody>
                    </table>
                </div>

                <form id="productionStatusForm"
                    data-sale-id="${escapeHTML(sale.id)}">

                    <h4>Pengelolaan Produksi</h4>

                    <label class="production-form-label">
                        Status Produksi
                        <select name="status" required>
                            ${STATUSES.map(status => `
                                <option value="${status.value}"
                                    ${(production?.status || 'waiting') === status.value
                                        ? 'selected'
                                        : ''}>
                                    ${status.label}
                                </option>
                            `).join('')}
                        </select>
                    </label>

                    <label class="production-form-label">
                        Keterangan Produksi
                        <textarea name="production_notes"
                            rows="4"
                            placeholder="Contoh: warna kain, ukuran, model lipatan, detail pengerjaan..."
                        >${escapeHTML(production?.production_notes || '')}</textarea>
                    </label>

                    <button type="submit"
                        class="production-primary-btn"
                        id="productionSaveButton">
                        Simpan Perubahan Produksi
                    </button>
                </form>
                ${production?.status === 'cancelled' ? `
                    <button type="button"
                        class="production-delete-btn"
                        data-action="delete-cancelled-production"
                        data-id="${escapeHTML(production.id)}">
                        Hapus Data Produksi Batal
                    </button>
                ` : ''}
            `;

            const form = document.getElementById(
                'productionStatusForm'
            );

            form.addEventListener('submit', event => {
                event.preventDefault();
                this.saveStatus(sale.id);
            });

            panel.hidden = false;
            panel.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });

            if (options.focusNotes) {
                requestAnimationFrame(() => {
                    const notesField = content.querySelector('[name="production_notes"]');
                    if (notesField) {
                        notesField.focus();
                        notesField.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                });
            }
        },

        async saveInlineStatus(saleId, status, selectElement) {
            const client = getClient();
            if (!client || !saleId) return;

            if (!STATUSES.some(item => item.value === status)) {
                this.showMessage('Status produksi tidak valid.', true);
                return;
            }

            const previousValue = this.getProduction(saleId)?.status || '';
            selectElement.disabled = true;

            const existing = this.getProduction(saleId);
            const now = new Date().toISOString();
            const record = {
                sale_id: saleId,
                status,
                production_notes: existing?.production_notes || null,
                started_at: existing?.started_at ||
                    (status === 'in_production' ? now : null),
                completed_at: status === 'completed'
                    ? (existing?.completed_at || now)
                    : null,
                updated_at: now
            };

            try {
                const { error } = await client
                    .from('production_orders')
                    .upsert(record, { onConflict: 'sale_id' });

                if (error) throw error;

                const localIndex = this.productionOrders.findIndex(
                    order => order.sale_id === saleId
                );

                if (localIndex >= 0) {
                    this.productionOrders[localIndex] = {
                        ...this.productionOrders[localIndex],
                        ...record
                    };
                } else {
                    this.productionOrders.push(record);
                }

                this.renderStats();
                this.renderTable();
                this.showMessage('Status produksi berhasil diperbarui ke Supabase.');
            } catch (error) {
                console.error('Gagal memperbarui status produksi:', error);
                selectElement.value = previousValue;
                this.showMessage('Gagal memperbarui status: ' + (error.message || error), true);
            } finally {
                selectElement.disabled = false;
            }
        },

        async deleteCancelledProduction(productionId) {
            const client = getClient();
            if (!client || !productionId) return;

            const production = this.productionOrders.find(order =>
                String(order.id) === String(productionId)
            );
            if (production?.status !== 'cancelled') {
                this.showMessage('Hanya data produksi berstatus dibatalkan yang dapat dihapus.', true);
                return;
            }

            if (!window.confirm(
                'Hapus permanen data produksi yang dibatalkan? Data transaksi penjualannya tetap disimpan.'
            )) return;

            try {
                const { error } = await client.rpc('delete_gm_cancelled_production', {
                    p_production_id: productionId
                });
                if (error) throw error;

                const panel = document.getElementById('productionDetailPanel');
                if (panel) panel.hidden = true;
                await this.init();
                this.showMessage('Data produksi yang dibatalkan berhasil dihapus. Transaksi tetap tersimpan.');
            } catch (error) {
                console.error('Gagal menghapus produksi batal:', error);
                this.showMessage('Data produksi tidak dapat dihapus: ' + (error.message || error), true);
            }
        },

        async saveStatus(saleId) {
            const client = getClient();
            const form = document.getElementById(
                'productionStatusForm'
            );

            if (!client || !form) return;

            const data = new FormData(form);
            const status = String(data.get('status') || '');
            const notes = String(
                data.get('production_notes') || ''
            ).trim();

            if (!STATUSES.some(item => item.value === status)) {
                this.showMessage('Status produksi tidak valid.', true);
                return;
            }

            const existing = this.getProduction(saleId);
            const now = new Date().toISOString();

            const record = {
                sale_id: saleId,
                status,
                production_notes: notes || null,
                started_at: existing?.started_at ||
                    (status === 'in_production' ? now : null),
                completed_at: status === 'completed'
                    ? (existing?.completed_at || now)
                    : null,
                updated_at: now
            };

            const button = document.getElementById(
                'productionSaveButton'
            );

            if (button) {
                button.disabled = true;
                button.textContent = 'Menyimpan...';
            }

            try {
                const { error } = await client
                    .from('production_orders')
                    .upsert(record, {
                        onConflict: 'sale_id'
                    });

                if (error) throw error;

                this.showMessage('Status produksi berhasil disimpan.');

                await this.init();
                this.showDetail(saleId);
            } catch (error) {
                console.error(
                    'Gagal menyimpan status produksi:',
                    error
                );

                this.showMessage(
                    'Gagal menyimpan status: ' + error.message,
                    true
                );

                if (button) {
                    button.disabled = false;
                    button.textContent = 'Simpan Perubahan Produksi';
                }
            }
        },

        showMessage(message, isError = false, quiet = false) {
            const element = document.getElementById(
                'productionMessage'
            );

            if (!element) return;

            element.textContent = quiet ? '' : message;
            element.className = quiet
                ? ''
                : isError
                    ? 'production-message production-message-error'
                    : 'production-message production-message-success';
        }
    };

    window.GMProduction = Production;
})();
