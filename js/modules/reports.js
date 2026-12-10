(() => {
    'use strict';

    // =========================================================
    // PENGATURAN PEMBUKUAN
    // =========================================================
    const BOOKKEEPING_START_DATE = '2026-12-01';

    const todayISO = () => {
        const now = new Date();
        return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
            .toISOString().slice(0, 10);
    };

    const monthStart = (year, month) => {
        const date = new Date(year, month, 1);
        return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
            .toISOString().slice(0, 10);
    };

    const toISO = date => new Date(
        date.getTime() - date.getTimezoneOffset() * 60000
    ).toISOString().slice(0, 10);

    const insideRange = (value, start, end) => {
        const key = value ? String(value).slice(0, 10) : '';
        return Boolean(key && key >= start && key <= end);
    };

    const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);

    // =========================================================
    // IKON (SVG KONSTAN)
    // =========================================================
    const svg = (paths, size = 18) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

    const ICON = {
        refresh: svg('<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>', 16),
        print: svg('<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>', 16),
        income: svg('<path d="M7 17L17 7"/><path d="M8 7h9v9"/>'),
        expense: svg('<path d="M7 7l10 10"/><path d="M17 8v9H8"/>'),
        net: svg('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
        bill: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h4"/>'),
        filter: svg('<path d="M3 5h18l-7 8v6l-4 2v-8z"/>', 16),
        search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 16)
    };

    const Reports = {
        tablePageSize: 10,
        tablePages: { payment: 1, expense: 1 },
        chartMode: 'bulanan',
        data: {
            accounts: [],
            payments: [],
            manualIncomes: [],
            expenses: [],
            sales: []
        },

        // =====================================================
        // TAMPILAN UTAMA
        // =====================================================
        render() {
            const today = todayISO();

            const initialStart = BOOKKEEPING_START_DATE;
            const initialEnd = today < BOOKKEEPING_START_DATE
                ? BOOKKEEPING_START_DATE
                : today;

            const kpi = (cls, icon, label, id, note, noteId = '') => `
                <article class="finance-kpi ${cls}">
                    <div class="rp-kpi-head">
                        <i class="rp-kpi-icon">${icon}</i>
                        <span>${label}</span>
                    </div>
                    <strong id="${id}">—</strong>
                    <small${noteId ? ` id="${noteId}"` : ''}>${note}</small>
                </article>
            `;

            const stat = (label, id) => `
                <article>
                    <span>${label}</span>
                    <strong id="${id}">—</strong>
                </article>
            `;

            const filterButton = panelId => `
                <button type="button" class="rp-filter-btn"
                    data-rp-toggle="${panelId}" aria-expanded="false"
                    aria-controls="${panelId}">
                    ${ICON.filter}
                    <span>Filter</span>
                    <b class="rp-badge" hidden></b>
                </button>
            `;

            const resetButton = panelId => `
                <button type="button" class="rp-reset"
                    data-rp-reset="${panelId}">
                    Atur ulang
                </button>
            `;

            return `
                <section class="gm-dashboard gm-reports">

                    <div class="gm-dashboard-heading report-heading">
                        <div>
                            <span class="finance-eyebrow">ANALISIS &amp; REKAP</span>
                            <p>Rekap omzet, laba operasional, arus kas, pengeluaran, dan piutang pelanggan.</p>
                        </div>

                        <div class="report-heading-actions">
                            <button type="button" class="rp-btn" data-report-module="finance">
                                Buka Keuangan
                            </button>

                            <button type="button" class="rp-btn" id="reportRefresh">
                                ${ICON.refresh}
                                Muat ulang
                            </button>

                            <button type="button" class="rp-btn primary" id="reportPrint">
                                ${ICON.print}
                                Cetak laporan
                            </button>
                        </div>
                    </div>

                    <!-- FILTER PERIODE UTAMA -->
                    <form id="reportFilterForm" class="rp-filters">
                        <div class="report-filter-controls">

                            <div class="rp-seg" role="group" aria-label="Periode cepat">
                                <button type="button" class="rp-seg-btn is-selected"
                                    data-report-preset="year">Tahun ini</button>

                                <button type="button" class="rp-seg-btn"
                                    data-report-preset="month">Bulan ini</button>

                                <button type="button" class="rp-seg-btn"
                                    data-report-preset="six">6 bulan</button>
                            </div>

                            <div class="rp-range">
                                <label>
                                    <span>Dari</span>
                                    <input type="date" id="reportFromDate"
                                        value="${initialStart}">
                                </label>

                                <label>
                                    <span>Sampai</span>
                                    <input type="date" id="reportToDate"
                                        value="${initialEnd}">
                                </label>

                                <button type="submit" class="rp-btn primary">
                                    Terapkan
                                </button>
                            </div>

                        </div>

                        <div id="reportMessage"
                            class="finance-message rp-note"
                            role="status"
                            aria-live="polite">
                        </div>
                    </form>

                    <!-- KPI UTAMA -->
                    <div class="finance-kpi-grid report-kpi-grid">
                        ${kpi('is-income', ICON.income, 'Pemasukan Kas', 'reportIncome',
                            'Pembayaran pelanggan dan pemasukan manual')}
                        ${kpi('is-expense', ICON.expense, 'Pengeluaran Kas', 'reportExpense',
                            'Pengeluaran dibayar dan pengembalian dana')}
                        ${kpi('is-net', ICON.net, 'Arus Kas Bersih', 'reportNet',
                            'Pemasukan kas dikurangi pengeluaran kas')}
                        ${kpi('is-receivable', ICON.bill, 'Piutang Pelanggan', 'reportReceivable',
                            'Sisa transaksi aktif saat ini', 'reportReceivableNote')}
                    </div>

                    <!-- KPI TAMBAHAN -->
                    <div class="report-secondary-kpis">

                        <section class="rp-group">
                            <h4>Penjualan &amp; Laba</h4>
                            <div class="rp-group-grid">
                                ${stat('Transaksi dibuat', 'reportSaleCount')}
                                ${stat('Omzet', 'reportSaleTotal')}
                                ${stat('Laba operasional', 'reportOperatingProfit')}
                                ${stat('Jumlah catatan pemasukan', 'reportPaymentCount')}
                            </div>
                        </section>

                        <section class="rp-group">
                            <h4>Pengeluaran</h4>
                            <div class="rp-group-grid">
                                ${stat('Pengeluaran dibayar', 'reportPaidExpense')}
                                ${stat('Pengeluaran belum dibayar', 'reportUnpaidExpense')}
                                ${stat('Nilai pengeluaran tertunda', 'reportUnpaidAmount')}
                            </div>
                        </section>

                    </div>

                    <!-- GRAFIK ARUS KAS -->
                    <section class="gm-dashboard-panel report-panel">

                        <div class="finance-section-heading">
                            <div>
                                <h3>Grafik Arus Kas</h3>
                                <p id="reportChartCaption">
                                    Pemasukan dan pengeluaran kas per bulan.
                                </p>
                            </div>

                            <div class="rp-card-tools">
                                <div class="rp-seg rp-chart-modes" role="group" aria-label="Pengelompokan grafik arus kas">
                                    <button type="button" class="rp-seg-btn"
                                        data-report-chart-mode="harian">Harian</button>
                                    <button type="button" class="rp-seg-btn is-selected"
                                        data-report-chart-mode="bulanan">Bulanan</button>
                                    <button type="button" class="rp-seg-btn"
                                        data-report-chart-mode="tahunan">Tahunan</button>
                                </div>
                                <span class="finance-chart-unit">Rupiah</span>
                            </div>
                        </div>

                        <div id="reportCashflowChart" class="finance-chart-area">
                            <p class="finance-empty">Menghitung laporan...</p>
                        </div>

                    </section>

                    <!-- BREAKDOWN -->
                    <div class="report-chart-grid">

                        <!-- PEMASUKAN PER METODE -->
                        <section class="gm-dashboard-panel report-panel">

                            <div class="finance-section-heading">
                                <div>
                                    <h3>Pemasukan per Metode</h3>
                                    <p>Komposisi uang masuk selama periode.</p>
                                </div>

                                <div class="rp-card-tools">
                                    <select id="methodType" class="rp-select"
                                        aria-label="Filter metode pembayaran">
                                        <option value="">Semua metode</option>
                                    </select>
                                </div>
                            </div>

                            <div id="reportMethodBreakdown"></div>

                        </section>

                        <!-- PENGELUARAN PER AKUN -->
                        <section class="gm-dashboard-panel report-panel">

                            <div class="finance-section-heading">
                                <div>
                                    <h3>Pengeluaran per Akun</h3>
                                    <p>Biaya berdasarkan akun dan status pembayaran.</p>
                                </div>

                                <div class="rp-card-tools">
                                    ${filterButton('accountFilterPanel')}
                                </div>
                            </div>

                            <div class="rp-filter-panel" id="accountFilterPanel" hidden>
                                <label>
                                    <span>Akun</span>
                                    <select id="accountType">
                                        <option value="">Semua akun</option>
                                    </select>
                                </label>

                                <label>
                                    <span>Status</span>
                                    <select id="accountStatus">
                                        <option value="">Semua status</option>
                                        <option value="paid">Dibayar</option>
                                        <option value="unpaid">Belum dibayar</option>
                                    </select>
                                </label>

                                ${resetButton('accountFilterPanel')}
                            </div>

                            <div id="reportExpenseBreakdown"></div>

                        </section>

                    </div>

                    <!-- RINGKASAN PER KATEGORI -->
                    <div class="report-chart-grid">

                        <section class="gm-dashboard-panel report-panel">
                            <div class="finance-section-heading">
                                <div>
                                    <h3>Pemasukan per Kategori</h3>
                                    <p>Berdasarkan periode yang dipilih di atas.</p>
                                </div>
                            </div>
                            <div id="reportIncomeCategoryBreakdown"></div>
                        </section>

                        <section class="gm-dashboard-panel report-panel">
                            <div class="finance-section-heading">
                                <div>
                                    <h3>Pengeluaran per Kategori</h3>
                                    <p>Termasuk biaya yang belum dibayar.</p>
                                </div>
                            </div>
                            <div id="reportExpenseCategoryBreakdown"></div>
                        </section>

                    </div>

                    <!-- RINCIAN PEMASUKAN -->
                    <section class="gm-dashboard-panel report-panel">

                        <div class="finance-section-heading">
                            <div>
                                <h3>Rincian Pemasukan</h3>
                                <p>
                                    Pembayaran pelanggan dan pemasukan manual
                                    berdasarkan tanggal diterima.
                                </p>
                            </div>
                        </div>

                        <div class="rp-toolbar">
                            <label class="rp-search">
                                ${ICON.search}
                                <input type="search"
                                    id="paymentSearch"
                                    placeholder="Cari referensi atau keterangan..."
                                    aria-label="Cari pemasukan">
                            </label>

                            ${filterButton('paymentFilterPanel')}
                        </div>

                        <div class="rp-filter-panel" id="paymentFilterPanel" hidden>
                            <label>
                                <span>Metode</span>
                                <select id="paymentMethod">
                                    <option value="">Semua metode</option>
                                </select>
                            </label>

                            <label>
                                <span>Akun</span>
                                <select id="paymentAccount">
                                    <option value="">Semua akun</option>
                                </select>
                            </label>

                            <label>
                                <span>Kategori</span>
                                <select id="paymentCategory">
                                    <option value="">Semua kategori</option>
                                </select>
                            </label>

                            ${resetButton('paymentFilterPanel')}
                        </div>

                        <div class="finance-table-wrap">
                            <table class="gm-dashboard-table finance-table report-table">

                                <thead>
                                    <tr>
                                        <th>Tanggal</th>
                                        <th>No. / Referensi</th>
                                        <th>Jenis / Keterangan</th>
                                        <th>Kategori</th>
                                        <th>Metode</th>
                                        <th>Akun</th>
                                        <th class="numeric">Nominal</th>
                                    </tr>
                                </thead>

                                <tbody id="reportPaymentRows">
                                    <tr><td colspan="7">Memuat...</td></tr>
                                </tbody>

                            </table>
                        </div>

                    </section>

                    <!-- RINCIAN PENGELUARAN -->
                    <section class="gm-dashboard-panel report-panel">

                        <div class="finance-section-heading">
                            <div>
                                <h3>Rincian Pengeluaran</h3>
                                <p>Termasuk biaya yang sudah maupun belum dibayar.</p>
                            </div>
                        </div>

                        <div class="rp-toolbar">
                            <label class="rp-search">
                                ${ICON.search}
                                <input type="search"
                                    id="expenseSearch"
                                    placeholder="Cari nomor atau keterangan..."
                                    aria-label="Cari pengeluaran">
                            </label>

                            ${filterButton('expenseFilterPanel')}
                        </div>

                        <div class="rp-filter-panel" id="expenseFilterPanel" hidden>
                            <label>
                                <span>Akun</span>
                                <select id="expenseAccount">
                                    <option value="">Semua akun</option>
                                </select>
                            </label>

                            <label>
                                <span>Kategori</span>
                                <select id="expenseCategory">
                                    <option value="">Semua kategori</option>
                                </select>
                            </label>

                            <label>
                                <span>Metode</span>
                                <select id="expenseMethod">
                                    <option value="">Semua metode</option>
                                </select>
                            </label>

                            <label>
                                <span>Status</span>
                                <select id="expenseStatus">
                                    <option value="">Semua status</option>
                                    <option value="paid">Dibayar</option>
                                    <option value="unpaid">Belum dibayar</option>
                                </select>
                            </label>

                            ${resetButton('expenseFilterPanel')}
                        </div>

                        <div class="finance-table-wrap">
                            <table class="gm-dashboard-table finance-table report-table">

                                <thead>
                                    <tr>
                                        <th>Tanggal</th>
                                        <th>No. Pengeluaran</th>
                                        <th>Keterangan</th>
                                        <th>Kategori</th>
                                        <th>Akun</th>
                                        <th>Metode</th>
                                        <th>Status</th>
                                        <th class="numeric">Nominal</th>
                                    </tr>
                                </thead>

                                <tbody id="reportExpenseRows">
                                    <tr><td colspan="8">Memuat...</td></tr>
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
            this.bindEvents();

            const finance = window.GMFinance;

            if (!finance?.loadData) {
                this.showMessage(
                    'Sumber data Keuangan belum dimuat. Pastikan finance.js dimuat sebelum reports.js.',
                    true
                );
                return;
            }

            try {
                this.data = await finance.loadData();

                this.data.accounts ||= [];
                this.data.payments ||= [];
                this.data.manualIncomes ||= [];
                this.data.expenses ||= [];
                this.data.sales ||= [];
                this.data.categories ||= [];

                this.renderReport();

                this.showMessage(
                    'Laporan memakai sumber data yang sama dengan modul Keuangan.'
                );

            } catch (error) {
                console.error('Gagal memuat Laporan Keuangan:', error);
                this.showMessage(
                    'Laporan gagal dimuat: ' + error.message,
                    true
                );
            }
        },

        // =====================================================
        // EVENT UTAMA
        // =====================================================
        bindEvents() {
            const root = document.querySelector('.gm-reports');

            if (!root || root.dataset.eventsBound === 'true') return;

            root.dataset.eventsBound = 'true';

            root.querySelector('#reportFilterForm')
                ?.addEventListener('submit', event => {
                    event.preventDefault();
                    this.renderReport();
                });

            root.addEventListener('click', event => {
                const pageButton = event.target.closest('[data-rp-page]');
                if (pageButton && !pageButton.disabled) {
                    const [pageKey, pageValue] = pageButton.dataset.rpPage.split(':');
                    if (Object.prototype.hasOwnProperty.call(this.tablePages, pageKey)) {
                        this.tablePages[pageKey] = Number(pageValue) || 1;
                        this.applyTableFilters();
                    }
                    return;
                }

                const button = event.target.closest('button');

                if (!button || !root.contains(button)) return;

                if (button.dataset.reportChartMode) {
                    this.setChartMode(button.dataset.reportChartMode);
                    return;
                }

                if (button.dataset.rpToggle) {
                    this.togglePanel(button.dataset.rpToggle);
                    return;
                }

                if (button.dataset.rpReset) {
                    this.resetPanel(button.dataset.rpReset);
                    return;
                }

                if (button.dataset.reportPreset) {
                    this.applyPreset(button.dataset.reportPreset);
                    return;
                }

                if (button.dataset.reportModule === 'finance') {
                    document.querySelector(
                        '.gm-nav-button[data-module="finance"]'
                    )?.click();
                    return;
                }

                if (button.id === 'reportRefresh') {
                    this.init();
                    return;
                }

                if (button.id === 'reportPrint') {
                    this.printReport();
                }
            });

            // Perbarui angka pada tombol Filter saat pilihan berubah
            root.addEventListener('change', () => {
                this.updateFilterBadges();
            });
        },

        // =====================================================
        // PANEL FILTER RINGKAS
        // =====================================================
        togglePanel(panelId) {
            const root = document.querySelector('.gm-reports');
            const panel = root?.querySelector('#' + panelId);

            if (!panel) return;

            panel.hidden = !panel.hidden;

            root.querySelectorAll(`[data-rp-toggle="${panelId}"]`)
                .forEach(button => {
                    button.setAttribute(
                        'aria-expanded',
                        String(!panel.hidden)
                    );
                    button.classList.toggle('is-open', !panel.hidden);
                });
        },

        resetPanel(panelId) {
            const panel = document.querySelector(
                `.gm-reports #${panelId}`
            );

            if (!panel) return;

            panel.querySelectorAll('select').forEach(select => {
                if (select.value === '') return;

                select.value = '';
                select.dispatchEvent(
                    new Event('change', { bubbles: true })
                );
            });

            this.updateFilterBadges();
        },

        updateFilterBadges() {
            const root = document.querySelector('.gm-reports');

            if (!root) return;

            root.querySelectorAll('[data-rp-toggle]').forEach(button => {
                const panel = root.querySelector(
                    '#' + button.dataset.rpToggle
                );
                const badge = button.querySelector('.rp-badge');

                if (!panel || !badge) return;

                const active = [...panel.querySelectorAll('select')]
                    .filter(select => select.value).length;

                badge.textContent = String(active);
                badge.hidden = active === 0;
                button.classList.toggle('has-filter', active > 0);
            });
        },

        // =====================================================
        // PRESET PERIODE
        // =====================================================
        applyPreset(preset) {
            const now = new Date();
            const today = todayISO();

            let start = monthStart(now.getFullYear(), 0);

            if (preset === 'month') {
                start = monthStart(
                    now.getFullYear(),
                    now.getMonth()
                );
            }

            if (preset === 'six') {
                start = monthStart(
                    now.getFullYear(),
                    now.getMonth() - 5
                );
            }

            if (start < BOOKKEEPING_START_DATE) {
                start = BOOKKEEPING_START_DATE;
            }

            const end = today < BOOKKEEPING_START_DATE
                ? BOOKKEEPING_START_DATE
                : today;

            const from = document.getElementById('reportFromDate');
            const to = document.getElementById('reportToDate');

            if (from) from.value = start;
            if (to) to.value = end;

            document.querySelectorAll(
                '.gm-reports [data-report-preset]'
            ).forEach(button => {
                button.classList.toggle(
                    'is-selected',
                    button.dataset.reportPreset === preset
                );
            });

            this.renderReport();
        },

        // =====================================================
        // RENTANG PERIODE UTAMA
        // =====================================================
        getRange() {
            let start = document.getElementById('reportFromDate')?.value
                || BOOKKEEPING_START_DATE;

            let end = document.getElementById('reportToDate')?.value
                || todayISO();

            if (start < BOOKKEEPING_START_DATE) {
                start = BOOKKEEPING_START_DATE;
            }

            if (start > end) {
                end = start;
            }

            return { start, end };
        },

        // =====================================================
        // BUCKET GRAFIK BULANAN
        // =====================================================
        createMonthlyBuckets(start, end) {
            const startDate = new Date(start + 'T00:00:00');
            const endDate = new Date(end + 'T00:00:00');

            const startMonth = new Date(
                startDate.getFullYear(),
                startDate.getMonth(),
                1
            );

            const endMonth = new Date(
                endDate.getFullYear(),
                endDate.getMonth(),
                1
            );

            const monthCount = Math.max(
                1,
                (endMonth.getFullYear() - startMonth.getFullYear()) * 12
                + endMonth.getMonth() - startMonth.getMonth() + 1
            );

            const firstOffset = Math.max(0, monthCount - 24);
            const buckets = [];

            for (
                let index = firstOffset;
                index < monthCount;
                index += 1
            ) {
                const date = new Date(
                    startMonth.getFullYear(),
                    startMonth.getMonth() + index,
                    1
                );

                const key = toISO(date).slice(0, 7);

                buckets.push({
                    key,
                    label: window.GMFinance.monthLabel(key),
                    income: 0,
                    expense: 0
                });
            }

            return {
                buckets,
                omittedMonths: firstOffset
            };
        },

        // =====================================================
        // BUCKET GRAFIK HARIAN DAN TAHUNAN
        // =====================================================
        createDailyBuckets(year, month) {
            const dayCount = new Date(year, month + 1, 0).getDate();
            const buckets = [];

            for (let day = 1; day <= dayCount; day += 1) {
                const date = new Date(year, month, day);
                const key = toISO(date);

                buckets.push({
                    key,
                    label: String(day),
                    income: 0,
                    expense: 0
                });
            }

            return buckets;
        },

        createYearlyBuckets() {
            const years = new Set();

            const addYear = value => {
                const date = String(value || '').slice(0, 10);
                const year = Number(date.slice(0, 4));

                if (date.length === 10 && Number.isInteger(year) && year > 0) {
                    years.add(year);
                }
            };

            this.data.payments.forEach(item => addYear(item.payment_date));
            this.data.manualIncomes.forEach(item => addYear(item.income_date));
            this.data.expenses
                .filter(item => window.GMFinance.isPaid(item.payment_status))
                .forEach(item => addYear(item.expense_date));

            return [...years].sort((a, b) => a - b).map(year => ({
                key: String(year),
                label: String(year),
                income: 0,
                expense: 0
            }));
        },

        setChartMode(mode) {
            if (!['harian', 'bulanan', 'tahunan'].includes(mode)) return;

            this.chartMode = mode;

            document.querySelectorAll(
                '.gm-reports [data-report-chart-mode]'
            ).forEach(button => {
                const selected = button.dataset.reportChartMode === mode;
                button.classList.toggle('is-selected', selected);
                button.setAttribute('aria-pressed', String(selected));
            });

            this.renderCashflowChart();
        },

        renderCashflowChart() {
            const finance = window.GMFinance;
            const container = document.getElementById('reportCashflowChart');
            if (!finance || !container) return;

            const { end } = this.getRange();
            const anchor = new Date(`${end}T00:00:00`);
            const year = anchor.getFullYear();
            const month = anchor.getMonth();

            let buckets = [];
            let caption = '';

            if (this.chartMode === 'harian') {
                buckets = this.createDailyBuckets(year, month);
                caption = `${finance.monthLabel(end.slice(0, 7))} ${year} · dikelompokkan per hari.`;
            } else if (this.chartMode === 'tahunan') {
                buckets = this.createYearlyBuckets();
                caption = 'Seluruh tahun yang memiliki transaksi · dikelompokkan per tahun.';
            } else {
                buckets = this.createMonthlyBuckets(
                    `${year}-01-01`,
                    `${year}-12-31`
                ).buckets;
                caption = `Januari–Desember ${year} · dikelompokkan per bulan.`;
            }

            const bucketMap = new Map(
                buckets.map(bucket => [bucket.key, bucket])
            );

            const getKey = value => {
                const date = String(value || '').slice(0, 10);
                if (date.length !== 10) return '';

                if (this.chartMode === 'harian') return date;
                if (this.chartMode === 'tahunan') return date.slice(0, 4);
                return date.slice(0, 7);
            };

            this.data.payments.forEach(payment => {
                const bucket = bucketMap.get(getKey(payment.payment_date));
                if (!bucket) return;

                const flow = finance.paymentFlow(payment);
                if (flow >= 0) {
                    bucket.income += flow;
                } else {
                    bucket.expense += Math.abs(flow);
                }
            });

            this.data.manualIncomes.forEach(item => {
                const bucket = bucketMap.get(getKey(item.income_date));
                if (bucket) {
                    bucket.income += Math.abs(Number(item.amount) || 0);
                }
            });

            this.data.expenses
                .filter(expense => finance.isPaid(expense.payment_status))
                .forEach(expense => {
                    const bucket = bucketMap.get(getKey(expense.expense_date));
                    if (bucket) {
                        bucket.expense += Math.abs(Number(expense.amount) || 0);
                    }
                });

            this.setText('reportChartCaption', caption);

            finance.renderBarChart(
                container,
                buckets,
                'Tidak ada arus kas pada periode ini.'
            );
        },

        // =====================================================
        // PIUTANG SELURUH TRANSAKSI AKTIF
        // =====================================================
        getReceivables() {
            const paidBySale = new Map();

            this.data.payments.forEach(payment => {
                const key = String(payment.sale_id);

                paidBySale.set(
                    key,
                    (paidBySale.get(key) || 0) +
                    window.GMFinance.paymentFlow(payment)
                );
            });

            return this.data.sales
                .filter(sale => !sale.cancelled_at)
                .map(sale => ({
                    sale,
                    balance: Math.max(
                        0,
                        (Number(sale.total) || 0) -
                        (paidBySale.get(String(sale.id)) || 0)
                    )
                }))
                .filter(item => item.balance > 0)
                .sort((a, b) => b.balance - a.balance);
        },

        // =====================================================
        // HITUNG DAN TAMPILKAN LAPORAN
        // =====================================================
        renderReport() {
            const finance = window.GMFinance;

            if (!finance || !this.data.payments) return;

            this.tablePages.payment = 1;
            this.tablePages.expense = 1;

            const { start, end } = this.getRange();

            // PEMBAYARAN BERDASARKAN TANGGAL DITERIMA
            const payments = this.data.payments.filter(payment =>
                insideRange(payment.payment_date, start, end)
            );

            // PEMASUKAN MANUAL
            const manualIncomes = this.data.manualIncomes.filter(income =>
                insideRange(income.income_date, start, end)
            );

            // PENGELUARAN
            const expenses = this.data.expenses.filter(expense =>
                insideRange(expense.expense_date, start, end)
            );

            // OMZET: TRANSAKSI AKTIF BERDASARKAN SALE DATE
            const periodSales = this.data.sales.filter(sale =>
                !sale.cancelled_at &&
                insideRange(sale.sale_date, start, end)
            );

            const periodSalesTotal = periodSales.reduce(
                (sum, sale) => sum + (Number(sale.total) || 0),
                0
            );

            // PEMASUKAN KAS
            const income = payments
                .filter(payment => !finance.isRefund(payment))
                .reduce(
                    (sum, payment) =>
                        sum + Math.abs(Number(payment.amount) || 0),
                    0
                )
                + manualIncomes.reduce(
                    (sum, item) =>
                        sum + Math.abs(Number(item.amount) || 0),
                    0
                );

            // REFUND
            const refunds = payments
                .filter(payment => finance.isRefund(payment))
                .reduce(
                    (sum, payment) =>
                        sum + Math.abs(Number(payment.amount) || 0),
                    0
                );

            // PENGELUARAN DIBAYAR
            const paidExpenses = expenses.filter(expense =>
                finance.isPaid(expense.payment_status)
            );

            const paidExpenseTotal = paidExpenses.reduce(
                (sum, expense) =>
                    sum + Math.abs(Number(expense.amount) || 0),
                0
            );

            // PENGELUARAN BELUM DIBAYAR
            const unpaidExpenses = expenses.filter(expense =>
                !finance.isPaid(expense.payment_status)
            );

            const unpaidTotal = unpaidExpenses.reduce(
                (sum, expense) =>
                    sum + Math.abs(Number(expense.amount) || 0),
                0
            );

            // SELURUH BIAYA OPERASIONAL
            const operatingExpenseTotal = expenses.reduce(
                (sum, expense) =>
                    sum + Math.abs(Number(expense.amount) || 0),
                0
            );

            const operatingProfit =
                periodSalesTotal - operatingExpenseTotal;

            // ARUS KAS
            const cashOut = refunds + paidExpenseTotal;
            const cashNet = income - cashOut;

            // PIUTANG SELURUH TRANSAKSI AKTIF
            const receivables = this.getReceivables();

            const receivableTotal = receivables.reduce(
                (sum, item) => sum + item.balance,
                0
            );

            // =================================================
            // KPI
            // =================================================
            this.setText('reportIncome', finance.formatMoney(income));
            this.setText('reportExpense', finance.formatMoney(cashOut));
            this.setText('reportNet', finance.formatMoney(cashNet));

            this.setText(
                'reportReceivable',
                finance.formatMoney(receivableTotal)
            );

            this.setText(
                'reportReceivableNote',
                `${receivables.length.toLocaleString('id-ID')} transaksi aktif belum lunas`
            );

            this.setText(
                'reportPaymentCount',
                (
                    payments.filter(payment =>
                        !finance.isRefund(payment)
                    ).length + manualIncomes.length
                ).toLocaleString('id-ID')
            );

            this.setText(
                'reportSaleCount',
                periodSales.length.toLocaleString('id-ID')
            );

            this.setText(
                'reportSaleTotal',
                finance.formatMoney(periodSalesTotal)
            );

            this.setText(
                'reportOperatingProfit',
                finance.formatMoney(operatingProfit)
            );

            this.setText(
                'reportPaidExpense',
                `${paidExpenses.length.toLocaleString('id-ID')} · ${finance.formatMoney(paidExpenseTotal)}`
            );

            this.setText(
                'reportUnpaidExpense',
                unpaidExpenses.length.toLocaleString('id-ID')
            );

            this.setText(
                'reportUnpaidAmount',
                finance.formatMoney(unpaidTotal)
            );

            // =================================================
            // GRAFIK ARUS KAS
            // =================================================
            this.renderCashflowChart();

            // =================================================
            // ACCOUNT MAP
            // =================================================
            const accountMap = new Map(
                this.data.accounts.map(account => [
                    String(account.id),
                    account.account_name
                ])
            );

            // =================================================
            // PILIHAN FILTER
            // =================================================
            this.populateLocalFilters(accountMap);

            // =================================================
            // BREAKDOWN DENGAN FILTER LOKAL
            // =================================================
            this.renderLocalBreakdowns(
                payments,
                manualIncomes,
                expenses,
                accountMap
            );

            this.bindLocalFilters();

            // =================================================
            // RINGKASAN PER KATEGORI
            // =================================================
            this.renderCategoryBreakdowns(
                payments,
                manualIncomes,
                expenses
            );

            // =================================================
            // TABEL
            // =================================================
            this.renderPaymentRows(
                payments,
                accountMap,
                manualIncomes
            );

            this.renderExpenseRows(
                expenses,
                accountMap
            );

            this.applyTableFilters();
            this.updateFilterBadges();

            this.showMessage(
                'Data Laporan diperbarui dari modul Keuangan.'
            );
        },

        // =====================================================
        // BREAKDOWN FILTER INDEPENDEN
        // =====================================================
        renderLocalBreakdowns(
            payments,
            manualIncomes,
            expenses,
            accountMap
        ) {
            const finance = window.GMFinance;
            const root = document.querySelector('.gm-reports');

            if (!root) return;

            // Filter tanggal lokal sudah dihapus dari tampilan; periode
            // utama di bagian atas berlaku untuk seluruh laporan.
            const methodFrom = root.querySelector('#methodFrom')?.value || '';
            const methodTo = root.querySelector('#methodTo')?.value || '';
            const selectedMethod = root.querySelector('#methodType')?.value || '';

            const accountFrom = root.querySelector('#accountFrom')?.value || '';
            const accountTo = root.querySelector('#accountTo')?.value || '';
            const selectedAccount = root.querySelector('#accountType')?.value || '';
            const selectedStatus = root.querySelector('#accountStatus')?.value || '';

            const inLocalRange = (date, from, to) => {
                const value = String(date || '').slice(0, 10);

                return Boolean(value) &&
                    (!from || value >= from) &&
                    (!to || value <= to);
            };

            // PEMASUKAN PER METODE
            const methodTotals = new Map();

            payments
                .filter(payment =>
                    !finance.isRefund(payment) &&
                    inLocalRange(
                        payment.payment_date,
                        methodFrom,
                        methodTo
                    ) &&
                    (
                        !selectedMethod ||
                        finance.methodLabel(payment.payment_method) === selectedMethod
                    )
                )
                .forEach(payment => {
                    const label =
                        finance.methodLabel(payment.payment_method) ||
                        'Tidak diketahui';

                    methodTotals.set(
                        label,
                        (methodTotals.get(label) || 0) +
                        Math.abs(Number(payment.amount) || 0)
                    );
                });

            manualIncomes
                .filter(item =>
                    inLocalRange(item.income_date, methodFrom, methodTo) &&
                    (
                        !selectedMethod ||
                        finance.methodLabel(item.payment_method) === selectedMethod
                    )
                )
                .forEach(item => {
                    const label =
                        finance.methodLabel(item.payment_method) ||
                        'Tidak diketahui';

                    methodTotals.set(
                        label,
                        (methodTotals.get(label) || 0) +
                        Math.abs(Number(item.amount) || 0)
                    );
                });

            finance.renderBreakdown(
                root.querySelector('#reportMethodBreakdown'),
                [...methodTotals]
                    .map(([label, amount]) => ({ label, amount }))
                    .sort((a, b) => b.amount - a.amount),
                'Belum ada pemasukan sesuai filter.'
            );

            // PENGELUARAN PER AKUN
            const filteredExpenses = expenses.filter(expense => {
                const paid = finance.isPaid(expense.payment_status);

                const accountName =
                    accountMap.get(String(expense.account_id)) || '';

                return (
                    inLocalRange(
                        expense.expense_date,
                        accountFrom,
                        accountTo
                    ) &&
                    (!selectedAccount || accountName === selectedAccount) &&
                    (
                        !selectedStatus ||
                        (selectedStatus === 'paid' && paid) ||
                        (selectedStatus === 'unpaid' && !paid)
                    )
                );
            });

            const expenseTotals = new Map();

            filteredExpenses.forEach(expense => {
                const label =
                    accountMap.get(String(expense.account_id)) ||
                    'Akun tidak aktif / tidak diketahui';

                expenseTotals.set(
                    label,
                    (expenseTotals.get(label) || 0) +
                    Math.abs(Number(expense.amount) || 0)
                );
            });

            finance.renderBreakdown(
                root.querySelector('#reportExpenseBreakdown'),
                [...expenseTotals]
                    .map(([label, amount]) => ({ label, amount }))
                    .sort((a, b) => b.amount - a.amount),
                'Belum ada pengeluaran sesuai filter.'
            );
        },

        // =====================================================
        // RINGKASAN PER KATEGORI
        // =====================================================
        renderCategoryBreakdowns(payments, manualIncomes, expenses) {
            const finance = window.GMFinance;
            const root = document.querySelector('.gm-reports');

            if (!root) return;

            const uncategorized = finance.UNCATEGORIZED || 'Tanpa kategori';
            const incomeTotals = new Map();
            const expenseTotals = new Map();

            const add = (map, label, amount) => {
                map.set(label, (map.get(label) || 0) + amount);
            };

            payments
                .filter(payment => !finance.isRefund(payment))
                .forEach(payment => add(
                    incomeTotals,
                    'Pembayaran pelanggan',
                    Math.abs(Number(payment.amount) || 0)
                ));

            manualIncomes.forEach(item => add(
                incomeTotals,
                finance.categoryName(item.category_id) || uncategorized,
                Math.abs(Number(item.amount) || 0)
            ));

            expenses.forEach(expense => add(
                expenseTotals,
                finance.categoryName(expense.category_id) || uncategorized,
                Math.abs(Number(expense.amount) || 0)
            ));

            const toRows = map => [...map]
                .map(([label, amount]) => ({ label, amount }))
                .sort((a, b) => b.amount - a.amount);

            finance.renderBreakdown(
                root.querySelector('#reportIncomeCategoryBreakdown'),
                toRows(incomeTotals),
                'Belum ada pemasukan pada periode ini.'
            );

            finance.renderBreakdown(
                root.querySelector('#reportExpenseCategoryBreakdown'),
                toRows(expenseTotals),
                'Belum ada pengeluaran pada periode ini.'
            );
        },

        // =====================================================
        // EVENT FILTER LOKAL
        // =====================================================
        bindLocalFilters() {
            const root = document.querySelector('.gm-reports');

            if (!root || root.dataset.localFiltersBound === 'true') {
                return;
            }

            root.dataset.localFiltersBound = 'true';

            root.addEventListener('input', event => {
                const id = event.target.id;

                if (id === 'paymentSearch') {
                    this.tablePages.payment = 1;
                    this.applyTableFilters();
                } else if (id === 'expenseSearch') {
                    this.tablePages.expense = 1;
                    this.applyTableFilters();
                }
            });

            root.addEventListener('change', event => {
                const id = event.target.id;

                if ([
                    'methodFrom',
                    'methodTo',
                    'methodType',
                    'accountFrom',
                    'accountTo',
                    'accountType',
                    'accountStatus'
                ].includes(id)) {
                    this.refreshLocalBreakdowns();
                    return;
                }

                if ([
                    'paymentFrom',
                    'paymentTo',
                    'paymentMethod',
                    'paymentAccount',
                    'paymentCategory'
                ].includes(id)) {
                    this.tablePages.payment = 1;
                    this.applyTableFilters();
                    return;
                }

                if ([
                    'expenseFrom',
                    'expenseTo',
                    'expenseAccount',
                    'expenseMethod',
                    'expenseStatus',
                    'expenseCategory'
                ].includes(id)) {
                    this.tablePages.expense = 1;
                    this.applyTableFilters();
                }
            });

            this.refreshLocalBreakdowns = () => {
                const { start, end } = this.getRange();

                const payments = this.data.payments.filter(item =>
                    insideRange(item.payment_date, start, end)
                );

                const manualIncomes = this.data.manualIncomes.filter(item =>
                    insideRange(item.income_date, start, end)
                );

                const expenses = this.data.expenses.filter(item =>
                    insideRange(item.expense_date, start, end)
                );

                const accountMap = new Map(
                    this.data.accounts.map(account => [
                        String(account.id),
                        account.account_name
                    ])
                );

                this.renderLocalBreakdowns(
                    payments,
                    manualIncomes,
                    expenses,
                    accountMap
                );
            };
        },

        // =====================================================
        // ISI PILIHAN FILTER
        // =====================================================
        populateLocalFilters(accountMap) {
            const root = document.querySelector('.gm-reports');

            if (!root) return;

            const fillSelect = (id, values, defaultLabel) => {
                const select = root.querySelector(`#${id}`);

                if (!select) return;

                const previous = select.value;

                const unique = [...new Set(
                    values.filter(value =>
                        value && String(value).trim()
                    )
                )].sort((a, b) =>
                    String(a).localeCompare(String(b))
                );

                select.innerHTML = `
                    <option value="">${escapeHTML(defaultLabel)}</option>

                    ${unique.map(value => `
                        <option value="${escapeHTML(value)}">
                            ${escapeHTML(value)}
                        </option>
                    `).join('')}
                `;

                if (unique.includes(previous)) {
                    select.value = previous;
                }
            };

            const finance = window.GMFinance;

            const methods = [
                ...this.data.payments.map(item =>
                    finance.methodLabel(item.payment_method)
                ),
                ...this.data.manualIncomes.map(item =>
                    finance.methodLabel(item.payment_method)
                ),
                ...this.data.expenses.map(item =>
                    finance.methodLabel(item.payment_method)
                )
            ];

            const accounts = [...accountMap.values()];

            [
                'methodType',
                'paymentMethod',
                'expenseMethod'
            ].forEach(id => {
                fillSelect(id, methods, 'Semua metode');
            });

            [
                'accountType',
                'paymentAccount',
                'expenseAccount'
            ].forEach(id => {
                fillSelect(id, accounts, 'Semua akun');
            });

            // Kategori: kategori yang dibuat pengguna + kategori otomatis
            const uncategorized = finance.UNCATEGORIZED || 'Tanpa kategori';
            const categoryNames = kind => (this.data.categories || [])
                .filter(category => category.kind === kind)
                .map(category => category.name);

            const incomeCategories = [
                'Pembayaran pelanggan',
                'Pengembalian dana',
                ...categoryNames('income'),
                ...(this.data.manualIncomes.some(item => !item.category_id) ? [uncategorized] : [])
            ];

            const expenseCategories = [
                ...categoryNames('expense'),
                ...(this.data.expenses.some(item => !item.category_id) ? [uncategorized] : [])
            ];

            fillSelect('paymentCategory', incomeCategories, 'Semua kategori');
            fillSelect('expenseCategory', expenseCategories, 'Semua kategori');
        },

        // =====================================================
        // FILTER TABEL
        // =====================================================
        applyTableFilters() {
            const root = document.querySelector('.gm-reports');
            if (!root) return;

            const apply = (prefix, tbodyId, isExpense, pageKey) => {
                const tbody = root.querySelector(`#${tbodyId}`);
                if (!tbody) return;

                const search = root.querySelector(`#${prefix}Search`)
                    ?.value.trim().toLocaleLowerCase('id') || '';
                const from = root.querySelector(`#${prefix}From`)?.value || '';
                const to = root.querySelector(`#${prefix}To`)?.value || '';
                const method = root.querySelector(`#${prefix}Method`)?.value || '';
                const account = root.querySelector(`#${prefix}Account`)?.value || '';
                const category = root.querySelector(`#${prefix}Category`)?.value || '';
                const status = isExpense
                    ? root.querySelector('#expenseStatus')?.value || ''
                    : '';

                const rows = [...tbody.querySelectorAll('tr[data-date]')];
                const matchedRows = rows.filter(row => {
                    const date = row.dataset.date || '';
                    const rowMethod = row.dataset.method || '';
                    const rowAccount = row.dataset.account || '';
                    const rowCategory = row.dataset.category || '';
                    const rowStatus = row.dataset.status || '';
                    const text = row.textContent.toLocaleLowerCase('id');

                    return (
                        (!search || text.includes(search)) &&
                        (!from || date >= from) &&
                        (!to || date <= to) &&
                        (!method || rowMethod === method) &&
                        (!account || rowAccount === account) &&
                        (!category || rowCategory === category) &&
                        (
                            !status ||
                            (status === 'paid' && rowStatus === 'paid') ||
                            (status === 'unpaid' && rowStatus === 'unpaid')
                        )
                    );
                });

                const pageCount = Math.max(
                    1,
                    Math.ceil(matchedRows.length / this.tablePageSize)
                );

                this.tablePages[pageKey] = Math.min(
                    Math.max(1, this.tablePages[pageKey] || 1),
                    pageCount
                );

                const page = this.tablePages[pageKey];
                const firstIndex = (page - 1) * this.tablePageSize;
                const visibleRows = new Set(
                    matchedRows.slice(firstIndex, firstIndex + this.tablePageSize)
                );

                rows.forEach(row => {
                    row.hidden = !visibleRows.has(row);
                });

                this.renderTablePagination(
                    tbody,
                    pageKey,
                    matchedRows.length,
                    page,
                    pageCount
                );
            };

            apply('payment', 'reportPaymentRows', false, 'payment');
            apply('expense', 'reportExpenseRows', true, 'expense');
        },

        renderTablePagination(tbody, pageKey, total, page, pageCount) {
            const wrapper = tbody.closest('.finance-table-wrap');
            if (!wrapper) return;

            const pagerId = `report${pageKey === 'payment' ? 'Payment' : 'Expense'}Pagination`;
            let pager = wrapper.querySelector(`#${pagerId}`);

            if (!pager) {
                pager = document.createElement('div');
                pager.id = pagerId;
                pager.className = 'rp-table-pagination';
                pager.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 2px 2px;';
                wrapper.appendChild(pager);
            }

            if (total === 0) {
                pager.innerHTML = '<span class="finance-empty">Tidak ada data yang cocok dengan filter.</span>';
                return;
            }

            if (total <= this.tablePageSize) {
                pager.innerHTML = '';
                return;
            }

            const first = (page - 1) * this.tablePageSize + 1;
            const last = Math.min(page * this.tablePageSize, total);
            const button = (label, target, disabled = false, active = false) => `
                <button type="button"
                    class="rp-btn${active ? ' primary' : ''}"
                    data-rp-page="${pageKey}:${target}"
                    ${disabled ? 'disabled' : ''}
                    style="min-width:34px;padding:7px 10px;">
                    ${label}
                </button>
            `;

            const controls = [
                button('Sebelumnya', page - 1, page <= 1)
            ];

            for (let number = 1; number <= pageCount; number += 1) {
                if (
                    pageCount > 7 &&
                    number > 2 &&
                    number < pageCount - 1 &&
                    Math.abs(number - page) > 1
                ) {
                    if (number === 3 || number === pageCount - 2) {
                        controls.push('<span>…</span>');
                    }
                    continue;
                }
                controls.push(button(number, number, false, number === page));
            }

            controls.push(button('Berikutnya', page + 1, page >= pageCount));

            pager.innerHTML = `
                <span style="color:var(--text-muted,#667085);font-size:13px;">
                    Menampilkan ${first}–${last} dari ${total.toLocaleString('id-ID')} catatan
                </span>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    ${controls.join('')}
                </div>
            `;
        },

        // =====================================================
        // RENDER SALDO AKUN
        // =====================================================
        renderAccounts(accountMap) {
            const container = document.getElementById(
                'reportAccountSummary'
            );

            if (!container) return;

            const cards = this.data.accounts.map(account => {
                const opening = Number(account.opening_balance) || 0;

                const inflows = this.data.payments
                    .filter(payment =>
                        String(payment.financial_account_id || '') ===
                        String(account.id)
                    )
                    .reduce(
                        (sum, payment) =>
                            sum + window.GMFinance.paymentFlow(payment),
                        0
                    )
                    + this.data.manualIncomes
                        .filter(item =>
                            String(item.account_id) === String(account.id)
                        )
                        .reduce(
                            (sum, item) =>
                                sum + Math.abs(Number(item.amount) || 0),
                            0
                        );

                const expenses = this.data.expenses
                    .filter(expense =>
                        String(expense.account_id || '') ===
                        String(account.id) &&
                        window.GMFinance.isPaid(expense.payment_status)
                    )
                    .reduce(
                        (sum, expense) =>
                            sum + Math.abs(Number(expense.amount) || 0),
                        0
                    );

                const balance = opening + inflows - expenses;

                return `
                    <article class="finance-account-card ${balance < 0 ? 'is-negative' : ''}">
                        <div class="finance-account-top">
                            <span class="finance-account-icon">
                                ${escapeHTML(
                                    (account.account_name || 'A')
                                        .slice(0, 1)
                                        .toUpperCase()
                                )}
                            </span>

                            <div>
                                <strong>${escapeHTML(account.account_name || 'Akun keuangan')}</strong>
                                <small>${escapeHTML(account.account_type || account.bank_name || 'Akun aktif')}</small>
                            </div>
                        </div>

                        <span class="finance-account-balance-label">
                            Saldo berjalan
                        </span>

                        <strong class="finance-account-balance">
                            ${escapeHTML(window.GMFinance.formatMoney(balance))}
                        </strong>

                        <div class="finance-account-breakdown">
                            <span>
                                Saldo awal
                                <b>${escapeHTML(window.GMFinance.formatMoney(opening))}</b>
                            </span>

                            <span>
                                Pemasukan
                                <b>${escapeHTML(window.GMFinance.formatMoney(inflows))}</b>
                            </span>

                            <span>
                                Pengeluaran dibayar
                                <b>${escapeHTML(window.GMFinance.formatMoney(expenses))}</b>
                            </span>
                        </div>
                    </article>
                `;
            });

            const unallocated = this.data.payments
                .filter(payment => !payment.financial_account_id)
                .reduce(
                    (sum, payment) =>
                        sum + window.GMFinance.paymentFlow(payment),
                    0
                );

            container.innerHTML = cards.length
                ? `
                    <div class="finance-account-grid">
                        ${cards.join('')}
                    </div>

                    ${unallocated
                        ? `
                            <div class="finance-unallocated">
                                <span>Arus pembayaran belum dialokasikan</span>
                                <strong>
                                    ${escapeHTML(window.GMFinance.formatMoney(unallocated))}
                                </strong>
                            </div>
                        `
                        : ''
                    }
                `
                : '<p class="finance-empty">Belum ada akun keuangan aktif.</p>';
        },

        // =====================================================
        // TABEL PEMASUKAN
        // =====================================================
        renderPaymentRows(payments, accountMap, manualIncomes = []) {
            const tbody = document.getElementById('reportPaymentRows');

            if (!tbody) return;

            const sales = new Map(
                this.data.sales.map(sale => [
                    String(sale.id),
                    sale
                ])
            );

            const rows = [
                ...payments.map(payment => {
                    const sale = sales.get(String(payment.sale_id));
                    const refund = window.GMFinance.isRefund(payment);

                    return {
                        date: payment.payment_date,
                        reference: sale?.sale_number || '—',
                        kind: (() => {
                            if (refund) return 'Pengembalian dana';
                            const customerName = String(sale?.customers?.full_name || '')
                                .trim().replace(/\s+/g, ' ');
                            const paymentType = String(payment.payment_type || '').trim().toLowerCase();
                            const label = paymentType === 'dp'
                                ? 'DP'
                                : window.GMFinance.paymentTypeLabel(payment.payment_type);
                            return customerName ? `${label} ${customerName}` : label;
                        })(),
                        method: window.GMFinance.methodLabel(
                            payment.payment_method
                        ),
                        account:
                            accountMap.get(
                                String(payment.financial_account_id)
                            ) || 'Belum dialokasikan',
                        category: refund
                            ? 'Pengembalian dana'
                            : (String(payment.payment_type || '').trim().toLowerCase() === 'dp'
                                ? 'DP'
                                : 'Pembayaran pelanggan'),
                        amount: Math.abs(Number(payment.amount) || 0),
                        negative: refund
                    };
                }),

                ...manualIncomes.map(item => ({
                    date: item.income_date,
                    reference: item.income_number || '—',
                    kind: item.description || 'Pemasukan manual',
                    method: window.GMFinance.methodLabel(
                        item.payment_method
                    ),
                    account:
                        accountMap.get(String(item.account_id)) ||
                        'Akun tidak aktif / tidak diketahui',
                    category:
                        window.GMFinance.categoryName(item.category_id) ||
                        window.GMFinance.UNCATEGORIZED,
                    amount: Math.abs(Number(item.amount) || 0),
                    negative: false
                }))
            ].sort((a, b) =>
                String(b.date || '').localeCompare(String(a.date || ''))
            );

            tbody.innerHTML = rows.length
                ? rows.map(row => `
                    <tr
                        data-date="${escapeHTML(String(row.date || '').slice(0, 10))}"
                        data-method="${escapeHTML(row.method || '')}"
                        data-account="${escapeHTML(row.account || '')}"
                        data-category="${escapeHTML(row.category || '')}"
                    >
                        <td>
                            ${escapeHTML(window.GMFinance.formatDate(row.date))}
                        </td>

                        <td>${escapeHTML(row.reference)}</td>

                        <td>${escapeHTML(row.kind)}</td>

                        <td>${escapeHTML(row.category || '—')}</td>

                        <td>${escapeHTML(row.method)}</td>

                        <td>${escapeHTML(row.account)}</td>

                        <td class="numeric ${row.negative ? 'is-negative' : 'is-positive'}">
                            ${row.negative ? '− ' : '+ '}
                            ${escapeHTML(window.GMFinance.formatMoney(row.amount))}
                        </td>
                    </tr>
                `).join('')
                : `
                    <tr>
                        <td colspan="7" class="finance-empty-cell">
                            Tidak ada pemasukan pada periode ini.
                        </td>
                    </tr>
                `;

            this.applyTableFilters();
        },

        // =====================================================
        // TABEL PENGELUARAN
        // =====================================================
        renderExpenseRows(expenses, accountMap) {
            const tbody = document.getElementById('reportExpenseRows');

            if (!tbody) return;

            const rows = [...expenses].sort((a, b) =>
                String(b.expense_date || '').localeCompare(
                    String(a.expense_date || '')
                )
            );

            tbody.innerHTML = rows.length
                ? rows.map(expense => {
                    const paid = window.GMFinance.isPaid(
                        expense.payment_status
                    );

                    const account =
                        accountMap.get(String(expense.account_id)) ||
                        'Akun tidak aktif / tidak diketahui';

                    const method =
                        window.GMFinance.methodLabel(
                            expense.payment_method
                        );

                    const category =
                        window.GMFinance.categoryName(expense.category_id) ||
                        window.GMFinance.UNCATEGORIZED;

                    return `
                        <tr
                            data-date="${escapeHTML(String(expense.expense_date || '').slice(0, 10))}"
                            data-method="${escapeHTML(method)}"
                            data-account="${escapeHTML(account)}"
                            data-category="${escapeHTML(category)}"
                            data-status="${paid ? 'paid' : 'unpaid'}"
                        >
                            <td>
                                ${escapeHTML(
                                    window.GMFinance.formatDate(
                                        expense.expense_date
                                    )
                                )}
                            </td>

                            <td>
                                ${escapeHTML(expense.expense_number || '—')}
                            </td>

                            <td>
                                ${escapeHTML(
                                    expense.description ||
                                    expense.notes ||
                                    '—'
                                )}
                            </td>

                            <td>${escapeHTML(category)}</td>

                            <td>${escapeHTML(account)}</td>

                            <td>${escapeHTML(method)}</td>

                            <td>
                                <span class="finance-kind-badge ${
                                    paid ? 'is-income' : 'is-pending'
                                }">
                                    ${paid ? 'Dibayar' : 'Belum dibayar'}
                                </span>
                            </td>

                            <td class="numeric">
                                ${escapeHTML(
                                    window.GMFinance.formatMoney(
                                        expense.amount
                                    )
                                )}
                            </td>
                        </tr>
                    `;
                }).join('')
                : `
                    <tr>
                        <td colspan="8" class="finance-empty-cell">
                            Tidak ada pengeluaran pada periode ini.
                        </td>
                    </tr>
                `;

            this.applyTableFilters();
        },

        // =====================================================
        // CATATAN BATAS TABEL
        // =====================================================
        appendLimitNote(tbody, count, colspan) {
            const row = document.createElement('tr');
            const cell = document.createElement('td');

            cell.colSpan = colspan;
            cell.className = 'finance-empty-cell';

            cell.textContent =
                `Menampilkan 500 dari ${count.toLocaleString('id-ID')} baris. Atur periode yang lebih pendek untuk melihat bagian lain.`;

            row.appendChild(cell);
            tbody.appendChild(row);
        },

        // =====================================================
        // HELPER TAMPILAN
        // =====================================================
        setText(id, value) {
            const element = document.getElementById(id);

            if (element) {
                element.textContent = value;
            }
        },

        showMessage(text, isError = false) {
            const element = document.getElementById('reportMessage');

            if (!element) return;

            element.textContent = text || '';
            element.classList.toggle('is-error', Boolean(isError));
        },

        // =====================================================
        // CETAK LAPORAN
        // =====================================================
        printReport() {
            const root = document.querySelector('.gm-reports');

            if (!root) return;

            const popup = window.open('', '_blank');

            if (!popup) {
                this.showMessage(
                    'Pop-up diblokir. Izinkan pop-up untuk mencetak laporan.',
                    true
                );
                return;
            }

            const range = this.getRange();

            const title =
                `Laporan Keuangan ${range.start} - ${range.end}`;

            popup.document.open();

            popup.document.write(`
                <!doctype html>
                <html lang="id">
                <head>
                    <meta charset="utf-8">
                    <title>${escapeHTML(title)}</title>

                    <style>
                        @page { size: A4 landscape; margin: 12mm; }
                        * { box-sizing: border-box; }
                        body { font: 9px/1.4 Arial, sans-serif; color: #202b3b; margin: 0; }

                        /* Elemen interaktif tidak ikut dicetak */
                        .report-heading-actions,
                        .report-filter-controls,
                        .rp-filters,
                        .rp-toolbar,
                        .rp-filter-panel,
                        .rp-card-tools,
                        .rp-chart-modes,
                        .rp-kpi-icon,
                        .report-footnote,
                        .finance-message { display: none !important; }

                        [hidden] { display: none !important; }

                        .gm-dashboard-heading { margin-bottom: 10px !important; }
                        .gm-dashboard-heading h2 { margin: 0; color: #14243a; font-size: 19px; }
                        .gm-dashboard-heading p { margin: 3px 0; color: #667085; }
                        .finance-eyebrow { color: #9a743b; font-weight: bold; letter-spacing: .1em; }

                        .finance-kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; margin: 8px 0; }

                        .finance-kpi,
                        .report-secondary-kpis article { padding: 8px; border: 1px solid #d9dee6; border-radius: 5px; }

                        .finance-kpi span,
                        .finance-kpi small,
                        .report-secondary-kpis span { display: block; color: #667085; font-size: 8px; }

                        .finance-kpi strong,
                        .report-secondary-kpis strong { display: block; margin: 4px 0; color: #14243a; font-size: 12px; }

                        .report-secondary-kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin: 7px 0; }
                        .rp-group h4 { margin: 0 0 5px; color: #14243a; font-size: 10px; }
                        .rp-group-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; }

                        .gm-dashboard-panel { padding: 10px; margin: 8px 0; border: 1px solid #d9dee6; border-radius: 5px; break-inside: avoid; }

                        .finance-section-heading { margin-bottom: 6px; }
                        .finance-section-heading h3 { margin: 0; color: #14243a; font-size: 12px; }
                        .finance-section-heading p { margin: 2px 0; color: #667085; font-size: 8px; }

                        .finance-chart-legend { display: flex; gap: 12px; margin: 3px 0; }
                        .finance-chart { display: flex; align-items: flex-end; height: 105px; gap: 4px; }
                        .finance-chart-group { flex: 1; min-width: 20px; }
                        .finance-chart-bars { height: 85px; display: flex; align-items: flex-end; justify-content: center; gap: 2px; border-bottom: 1px solid #d9dee6; }
                        .finance-chart-bar { display: block; width: 9px; }
                        .finance-chart-bar.is-income { background: #17966f; }
                        .finance-chart-bar.is-expense { background: #d26956; }
                        .finance-chart-group small { display: block; text-align: center; font-size: 7px; }

                        .report-chart-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

                        .finance-breakdown-row { margin: 4px 0; }
                        .finance-breakdown-row > div:first-child { display: flex; justify-content: space-between; }
                        .finance-breakdown-track { height: 5px; background: #eef1f5; }
                        .finance-breakdown-track i { display: block; height: 100%; background: #b08a4b; }

                        .finance-account-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
                        .finance-account-card { padding: 8px; border: 1px solid #d9dee6; border-radius: 5px; }
                        .finance-account-top { display: flex; gap: 6px; align-items: center; }
                        .finance-account-icon { display: none; }
                        .finance-account-top strong,
                        .finance-account-top small { display: block; }
                        .finance-account-balance-label,
                        .finance-account-breakdown span { display: block; color: #667085; font-size: 8px; }
                        .finance-account-balance { display: block; color: #14243a; font-size: 12px; }
                        .finance-account-breakdown { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; margin-top: 5px; }

                        .finance-table-wrap { overflow: visible; }
                        .finance-table { width: 100%; border-collapse: collapse; font-size: 7px; }
                        .finance-table th,
                        .finance-table td { padding: 4px; border: 1px solid #cfd5dd; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
                        .finance-table th { background: #eef1f5; color: #14243a; }
                        .finance-table .numeric { text-align: right; white-space: nowrap; }
                        .finance-kind-badge { padding: 2px 4px; border: 1px solid #d9dee6; border-radius: 3px; }

                        .finance-chart-scroll { overflow: visible; }
                        tr[hidden] { display: none !important; }
                    </style>
                </head>

                <body>
                    ${root.outerHTML}

                    <script>
                        window.addEventListener('load', function() {
                            setTimeout(function() {
                                window.focus();
                                window.print();
                            }, 350);
                        });
                    <\/script>
                </body>
                </html>
            `);

            popup.document.close();
        }
    };

    window.GMReports = Reports;

})();