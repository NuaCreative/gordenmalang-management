(() => {
    'use strict';

    const PAGE_SIZE = 1000;
    const BOOKKEEPING_START_DATE = '2026-12-01';
    const PAID_STATUSES = ['paid', 'lunas', 'dibayar', 'sudah dibayar'];
    const REFUND_TYPES = ['refund', 'refund_payment', 'pengembalian_dana'];
    // Harus sama dengan pemetaan pada trigger public.set_payment_financial_account().
    const PAYMENT_ACCOUNT_BY_METHOD = {
        cash: 'a3af72b5-1487-49bd-b47a-4db7eb3c759e',
        bank_transfer: '8cf7782b-8103-4b7d-b97e-aad6f852b67f'
    };

    const money = value => new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0
    }).format(Number(value) || 0);

    const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);

    const dateKey = value => value ? String(value).slice(0, 10) : '';

    const formatDate = value => {
        const key = dateKey(value);
        if (!key) return '—';
        const date = new Date(key + 'T00:00:00');
        if (Number.isNaN(date.getTime())) return '—';
        return date.toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        });
    };

    const isPaid = status => PAID_STATUSES.includes(
        String(status || '').trim().toLowerCase()
    );


    const isSettlementPayment = payment => {
        if (!payment || isRefund(payment)) return false;
        const pType = String(payment.payment_type || '').trim().toLowerCase();
        if (['settlement', 'pelunasan', 'lunas'].includes(pType)) return true;
        const notes = String(payment.notes || '').trim().toLowerCase();
        return notes.includes('pelunasan');
    };

    const isRefund = payment => REFUND_TYPES.includes(
        String(payment?.payment_type || '').trim().toLowerCase()
    );

    const paymentFlow = payment => {
        const amount = Math.abs(Number(payment?.amount) || 0);
        return isRefund(payment) ? -amount : amount;
    };

    const methodLabel = method => ({
        cash: 'Tunai',
        bank_transfer: 'Transfer bank',
        transfer: 'Transfer bank',
        qris: 'QRIS',
        debit_card: 'Kartu debit',
        credit_card: 'Kartu kredit',
        other: 'Lainnya'
    }[String(method || '').toLowerCase()] || method || '—');

    const paymentTypeLabel = type => ({
        dp: 'Uang muka',
        installment: 'Cicilan',
        settlement: 'Pelunasan',
        refund: 'Pengembalian dana',
        refund_payment: 'Pengembalian dana'
    }[String(type || '').toLowerCase()] || type || 'Pembayaran');

    const UNCATEGORIZED = 'Tanpa kategori';
    const SYSTEM_PAYMENT = 'sys:payment';
    const SYSTEM_REFUND = 'sys:refund';

    const normalizeName = value => String(value ?? '').trim().replace(/\s+/g, ' ');
    const nameKey = value => normalizeName(value).toLocaleLowerCase('id');

    function getClient() {
        return window.gmSupabase || window.supabaseClient || null;
    }

    function localISODate(date) {
        const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
        return local.toISOString().slice(0, 10);
    }

    function getToday() {
        return localISODate(new Date());
    }

    function getMonthStart(monthOffset = 0) {
        const now = new Date();
        return localISODate(new Date(now.getFullYear(), now.getMonth() + monthOffset, 1));
    }

    function addDays(date, days) {
        const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        result.setDate(result.getDate() + days);
        return result;
    }

    function makeQueryPager(queryFactory) {
        return async () => {
            const records = [];
            let offset = 0;
            while (true) {
                const { data, error } = await queryFactory()
                    .range(offset, offset + PAGE_SIZE - 1);
                if (error) throw error;
                const page = data || [];
                records.push(...page);
                if (page.length < PAGE_SIZE) break;
                offset += PAGE_SIZE;
            }
            return records;
        };
    }

    function insideRange(value, start, end) {
        const key = dateKey(value);
        return Boolean(key && key >= start && key <= end);
    }

    function sumAmounts(records, amountSelector) {
        return records.reduce((sum, item) => sum + (Number(amountSelector(item)) || 0), 0);
    }

    function monthLabel(key) {
        const date = new Date(key + '-01T00:00:00');
        return date.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
    }

    function getMonthlyTrend(payments, expenses, manualIncomes = [], months = 6) {
        const now = new Date();
        const buckets = [];
        for (let index = months - 1; index >= 0; index -= 1) {
            const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
            const key = localISODate(date).slice(0, 7);
            buckets.push({ key, label: monthLabel(key), income: 0, expense: 0 });
        }

        const bucketByKey = new Map(buckets.map(bucket => [bucket.key, bucket]));
        payments.forEach(payment => {
            const bucket = bucketByKey.get(dateKey(payment.payment_date).slice(0, 7));
            if (bucket) {
                const amount = paymentFlow(payment);
                if (amount >= 0) bucket.income += amount;
                else bucket.expense += Math.abs(amount);
            }
        });
        manualIncomes.forEach(income => {
            const bucket = bucketByKey.get(dateKey(income.income_date).slice(0, 7));
            if (bucket) bucket.income += Math.abs(Number(income.amount) || 0);
        });
        expenses.forEach(expense => {
            if (!isPaid(expense.payment_status)) return;
            const bucket = bucketByKey.get(dateKey(expense.expense_date).slice(0, 7));
            if (bucket) bucket.expense += Math.abs(Number(expense.amount) || 0);
        });
        return buckets;
    }

    function renderBarChart(container, buckets, emptyMessage = 'Belum ada data untuk grafik.') {
        if (!container) return;
        const max = Math.max(1, ...buckets.flatMap(item => [item.income, item.expense]));
        const hasData = buckets.some(item => item.income || item.expense);
        if (!hasData) {
            container.innerHTML = `<p class="finance-empty">${escapeHTML(emptyMessage)}</p>`;
            return;
        }

        container.innerHTML = `
            <div class="finance-chart-legend">
                <span><i class="is-income"></i>Pemasukan</span>
                <span><i class="is-expense"></i>Pengeluaran</span>
            </div>
            <div class="finance-chart-scroll">
                <div class="finance-chart">
                    ${buckets.map(item => {
                        const incomeHeight = item.income ? Math.max(4, item.income / max * 145) : 2;
                        const expenseHeight = item.expense ? Math.max(4, item.expense / max * 145) : 2;
                        return `
                            <div class="finance-chart-group" title="${escapeHTML(item.label)} · Masuk ${escapeHTML(money(item.income))} · Keluar ${escapeHTML(money(item.expense))}">
                                <div class="finance-chart-bars">
                                    <span class="finance-chart-bar is-income" style="height:${incomeHeight}px"></span>
                                    <span class="finance-chart-bar is-expense" style="height:${expenseHeight}px"></span>
                                </div>
                                <small>${escapeHTML(item.label)}</small>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }

    function renderBreakdown(container, rows, emptyMessage) {
        if (!container) return;
        const meaningful = rows.filter(row => Number(row.amount) > 0);
        if (!meaningful.length) {
            container.innerHTML = `<p class="finance-empty">${escapeHTML(emptyMessage)}</p>`;
            return;
        }

        const max = Math.max(...meaningful.map(row => Number(row.amount) || 0), 1);
        container.innerHTML = `<div class="finance-breakdown-list">
            ${meaningful.map(row => {
                const percent = Math.max(3, Number(row.amount) / max * 100);
                return `<div class="finance-breakdown-row">
                    <div><strong>${escapeHTML(row.label)}</strong><span>${escapeHTML(money(row.amount))}</span></div>
                    <div class="finance-breakdown-track"><i style="width:${percent}%"></i></div>
                </div>`;
            }).join('')}
        </div>`;
    }

    const Finance = {
        historyPage: 1,
        historyPageSize: 10,

        accounts: [],
        categories: [],
        categoriesReady: true,
        editing: null,
        editingIndraManualId: null,
        manageKind: 'expense',
        renamingCategoryId: null,
        payments: [],
        manualIncomes: [],
        expenses: [],
        sales: [],
        fundAllocations: [],
        currentRange: null,
        incomeListOpen: false,
        expenseListOpen: false,

        render() {
            const today = getToday();
            const defaultRange = this.currentRange || {
                start: getMonthStart(),
                end: today
            };
            return `
                <section class="gm-dashboard gm-finance">
                    <div class="fin-toolbar">
                        <div class="fin-intro"><h2>Terbaru</h2><p>Catatan pemasukan dan pengeluaran terakhir. Untuk cek per bulan atau per akun, gunakan Riwayat Keuangan di bawah.</p></div>
                        <button type="button" class="fin-btn" data-finance-module="reports">Lihat Laporan Lengkap</button>
                    </div>

                    <div id="financeMessage" class="finance-message" role="status" aria-live="polite"></div>

                    <div class="fin-ledgers">
                        <section class="fin-card is-income">
                            <div class="fin-card-head">
                                <div>
                                    <span class="fin-label"><i></i>Pemasukan</span>
                                    <strong class="fin-total" id="financeIncomeTotal">—</strong><small class="fin-sub">Total bulan ini</small>
                                </div>
                                <button type="button" class="fin-btn is-primary" id="financeToggleIncome">+ Catat pemasukan</button>
                            </div>
                            <form id="financeIncomeForm" class="finance-expense-form" hidden>
                                <div class="finance-form-grid">
                                    <label>Tanggal pemasukan *<input type="date" name="income_date" value="${today}" max="${today}" required></label>
                                    <label>Nominal (Rp) *<input type="number" name="amount" min="1" step="1" placeholder="Contoh: 500000" required></label>
                                    <label>Akun tujuan *<select name="account_id" id="financeIncomeAccountSelect" required><option value="">Memuat akun...</option></select></label>
                                    <label>Metode *<select name="payment_method" required><option value="cash">Tunai</option><option value="bank_transfer">Transfer bank</option><option value="qris">QRIS</option><option value="other">Lainnya</option></select></label>
                                    <div class="fin-field finance-form-wide">
                                        <div class="fin-field-head"><label for="financeIncomeCategory">Kategori</label><button type="button" class="fin-link" data-finance-manage="income">Kelola</button></div>
                                        <input type="text" id="financeIncomeCategory" name="category" maxlength="60" list="financeIncomeCategoryList" autocomplete="off" placeholder="Pilih atau ketik baru">
                                        <datalist id="financeIncomeCategoryList"></datalist>
                                    </div>
                                    <label class="finance-form-wide">Sumber / keterangan *<input type="text" name="description" maxlength="200" placeholder="Contoh: setoran tabungan, tambahan modal" required></label>
                                </div>
                                <div class="finance-form-footer"><small>Pemasukan ini menambah saldo dan laporan arus kas. Jangan catat transfer antar rekening sendiri sebagai pemasukan.</small><button type="submit" class="fin-btn is-primary">Simpan Pemasukan</button></div>
                                <p id="financeIncomeFormMessage" class="finance-form-message" role="status" aria-live="polite"></p>
                            </form>
                            <div class="fin-card-toggle-bar">
                                <button type="button" class="fin-collapse-btn" id="financeToggleIncomeList" aria-expanded="false" aria-controls="financeIncomeCollapse">
                                    <span id="financeIncomeSummaryText">Lihat rincian pemasukan</span>
                                    <span class="fin-collapse-chevron" aria-hidden="true">▾</span>
                                </button>
                            </div>
                            <div id="financeIncomeCollapse" class="fin-collapsible" hidden>
                                <div class="fin-table-wrap"><table class="fin-table">
                                    <thead><tr><th>Tanggal & Jam</th><th>Keterangan</th><th>Akun</th><th class="numeric">Nominal</th></tr></thead>
                                    <tbody id="financeIncomeBody"><tr><td colspan="4" class="fin-empty">Memuat pemasukan...</td></tr></tbody>
                                </table></div>
                                <div class="fin-card-foot" id="financeIncomeFoot"></div>
                            </div>
                        </section>

                        <section class="fin-card is-expense">
                            <div class="fin-card-head">
                                <div>
                                    <span class="fin-label"><i></i>Pengeluaran</span>
                                    <strong class="fin-total" id="financeExpenseTotal">—</strong><small class="fin-sub">Total bulan ini</small>
                                </div>
                                <button type="button" class="fin-btn is-primary" id="financeToggleExpense">+ Catat pengeluaran</button>
                            </div>
                            <form id="financeExpenseForm" class="finance-expense-form" hidden>
                                <div class="finance-form-grid">
                                    <label>Tanggal pengeluaran *<input type="date" name="expense_date" value="${today}" max="${today}" required></label>
                                    <label>Nominal (Rp) *<input type="number" name="amount" min="1" step="1" placeholder="Contoh: 150000" required></label>
                                    <label>Akun pembayaran *<select name="account_id" id="financeAccountSelect" required><option value="">Memuat akun...</option></select></label>
                                    <label>Status pembayaran *<select name="payment_status" required><option value="paid">Sudah dibayar</option><option value="unpaid">Belum dibayar</option></select></label>
                                    <label>Metode *<select name="payment_method" required><option value="cash">Tunai</option><option value="bank_transfer">Transfer bank</option><option value="qris">QRIS</option><option value="other">Lainnya</option></select></label>
                                    <div class="fin-field">
                                        <div class="fin-field-head"><label for="financeExpenseCategory">Kategori</label><button type="button" class="fin-link" data-finance-manage="expense">Kelola</button></div>
                                        <input type="text" id="financeExpenseCategory" name="category" maxlength="60" list="financeExpenseCategoryList" autocomplete="off" placeholder="Pilih atau ketik untuk membuat kategori baru">
                                        <datalist id="financeExpenseCategoryList"></datalist>
                                    </div>
                                    <label class="finance-form-wide">Keterangan *<input type="text" name="description" maxlength="200" placeholder="Contoh: pembelian kain, ongkos kirim, listrik" required></label>
                                </div>
                                <div class="finance-form-footer"><small>Pengeluaran berstatus belum dibayar tidak mengurangi saldo akun sampai dibayar.</small><button type="submit" class="fin-btn is-primary">Simpan Pengeluaran</button></div>
                                <p id="financeFormMessage" class="finance-form-message" role="status" aria-live="polite"></p>
                            </form>
                            <div class="fin-card-toggle-bar">
                                <button type="button" class="fin-collapse-btn" id="financeToggleExpenseList" aria-expanded="false" aria-controls="financeExpenseCollapse">
                                    <span id="financeExpenseSummaryText">Lihat rincian pengeluaran</span>
                                    <span class="fin-collapse-chevron" aria-hidden="true">▾</span>
                                </button>
                            </div>
                            <div id="financeExpenseCollapse" class="fin-collapsible" hidden>
                                <div class="fin-table-wrap"><table class="fin-table">
                                    <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Status</th><th class="numeric">Nominal</th></tr></thead>
                                    <tbody id="financeExpenseBody"><tr><td colspan="4" class="fin-empty">Memuat pengeluaran...</td></tr></tbody>
                                </table></div>
                                <div class="fin-card-foot" id="financeExpenseFoot"></div>
                            </div>
                        </section>
                    </div>

                    <div class="fin-caption">Ringkasan bulan ini</div>
                    <div class="finance-kpi-grid">
                        <article class="finance-kpi is-net"><span>Arus Kas Bersih</span><strong id="financeNet">—</strong><small>Uang masuk dikurangi uang keluar</small></article>
                        <article class="finance-kpi is-pending"><span>Tagihan Pengeluaran</span><strong id="financeUnpaidExpense">—</strong><small id="financeUnpaidExpenseNote">Belum dibayar pada periode ini</small></article>
                        <article class="finance-kpi is-receivable"><span>Piutang Pelanggan</span><strong id="financeReceivable">—</strong><small id="financeReceivableNote">Sisa transaksi aktif</small></article>
                        <article class="finance-kpi is-income"><span>Uang Masuk</span><strong id="financeIncome">—</strong><small>Pembayaran pelanggan dan pemasukan manual</small></article>
                        <article class="finance-kpi is-expense"><span>Uang Keluar</span><strong id="financeExpense">—</strong><small>Pengeluaran dibayar dan pengembalian dana</small></article>
                    </div>

                    <section class="fin-section finance-cards-section" id="financeFundsPanel">
                        <div class="fin-section-head">
                            <div>
                                <h3>Saldo Akun &amp; Alokasi Dana</h3>
                                <p>Geser ke samping untuk melihat semua kartu saldo dan alokasi dana.</p>
                            </div>
                            <span id="financeAccountCount" class="finance-count-pill">0 akun aktif</span>
                        </div>

                        <div class="finance-cards-track" role="region" aria-label="Saldo akun dan alokasi dana" tabindex="0">
                            <div id="financeAccounts"><p class="finance-empty">Memuat akun keuangan...</p></div>

                            <article class="finance-account-card is-fund" id="financeIndraCard">
                                <div class="finance-account-top">
                                    <span class="finance-account-icon">%</span>
                                    <div>
                                        <strong>Pak Indra</strong>
                                        <small>Pembagian hasil</small>
                                    </div>
                                </div>

                                <span class="finance-account-balance-label">Sisa hak</span>
                                <strong class="finance-account-balance" id="financeIndraRemaining">Rp0</strong>

                                <div class="finance-account-breakdown">
                                    <span>Hak 10% dari omzet <b id="financeIndraEntitlement">Rp0</b></span>
                                    <span>Saldo awal manual <b id="financeIndraOpening">Rp0</b></span>
                                    <span>Pemasukan manual <b id="financeIndraManualIncome">Rp0</b></span>
                                    <span>Sudah dibayar <b id="financeIndraPaid">Rp0</b></span>
                                </div>

                                <small class="finance-account-date">Penjualan sejak 1 Desember 2026</small>

                                <details class="finance-fund-history">
                                    <summary>Lihat riwayat</summary>
                                    <div id="financeIndraManualList" class="finance-fund-allocation-list"></div>
                                </details>

                                <div class="finance-opening-actions" style="justify-content:flex-start;flex-wrap:wrap;margin-top:auto">
                                    <button type="button" class="finance-opening-toggle" data-finance-fund-edit="indra_manual">+ Tambah hak manual</button>
                                    <button type="button" class="finance-opening-toggle" data-finance-fund-edit="indra">Atur saldo awal</button>
                                </div>

                                <form id="financeIndraManualForm" class="finance-fund-form" method="dialog" hidden>
                                    <input type="hidden" name="id" value="">
                                    <label>Nominal hak manual (Rp)
                                        <input type="number" name="amount" min="1" step="1" placeholder="Contoh: 250000" required>
                                    </label>
                                    <label>Tanggal pencatatan
                                        <input type="date" name="allocation_date" value="${today}" max="${today}" required>
                                    </label>
                                    <label>Keterangan
                                        <input type="text" name="description" maxlength="200" placeholder="Contoh: Koreksi komisi / bonus Pak Indra">
                                    </label>
                                    <div class="finance-form-footer">
                                        <button type="button" class="finance-opening-cancel" data-finance-fund-cancel>Batal</button>
                                        <button type="submit" class="finance-opening-save">Simpan catatan</button>
                                    </div>
                                    <p class="finance-form-message" role="status"></p>
                                </form>

                                <form id="financeIndraOpeningForm" class="finance-fund-form" method="dialog" hidden>
                                    <label>Saldo awal Pak Indra (Rp)
                                        <input type="number" name="amount" min="0" step="1" required>
                                    </label>
                                    <label>Keterangan
                                        <input type="text" name="description" maxlength="200" placeholder="Keterangan saldo awal">
                                    </label>
                                    <div class="finance-form-footer">
                                        <button type="button" class="finance-opening-cancel" data-finance-fund-cancel>Batal</button>
                                        <button type="submit" class="finance-opening-save">Simpan</button>
                                    </div>
                                    <p class="finance-form-message" role="status"></p>
                                </form>
                            </article>

                            <article class="finance-account-card is-fund" id="financeAdCard">
                                <div class="finance-account-top">
                                    <span class="finance-account-icon">I</span>
                                    <div>
                                        <strong>Dana Iklan</strong>
                                        <small>Anggaran promosi</small>
                                    </div>
                                </div>

                                <span class="finance-account-balance-label">Sisa dana iklan</span>
                                <strong class="finance-account-balance" id="financeAdRemaining">Rp0</strong>

                                <div class="finance-account-breakdown">
                                    <span>Total alokasi <b id="financeAdAllocated">Rp0</b></span>
                                    <span>Sudah digunakan <b id="financeAdUsed">Rp0</b></span>
                                </div>

                                <small class="finance-account-date">Alokasi dikurangi pengeluaran iklan yang sudah dibayar</small>

                                <details class="finance-fund-history">
                                    <summary>Lihat riwayat</summary>
                                    <div id="financeAdAllocations" class="finance-fund-allocation-list"></div>
                                </details>

                                <button type="button" class="finance-opening-toggle" data-finance-fund-edit="advertising">Ubah saldo awal</button>
                                <form id="financeAdAllocationForm" class="finance-fund-form" method="dialog" hidden>
                                    <label>Saldo awal dana iklan (Rp)
                                        <input type="number" name="amount" min="0" step="1" required>
                                    </label>
                                    <label>Keterangan
                                        <input type="text" name="description" maxlength="200" placeholder="Keterangan saldo awal iklan">
                                    </label>
                                    <div class="finance-form-footer">
                                        <button type="button" class="finance-opening-cancel" data-finance-fund-cancel>Batal</button>
                                        <button type="submit" class="finance-opening-save">Simpan saldo awal</button>
                                    </div>
                                    <p class="finance-form-message" role="status"></p>
                                </form>
                            </article>
                        </div>

                        <div id="financeUnallocatedIncome" class="finance-unallocated"></div>
                    </section>

                    <section class="fin-section" id="financeHistoryPanel">
                        <div class="fin-section-head"><div><h3>Riwayat Keuangan</h3><p id="financeHistorySubtitle">Arus masuk dan keluar sesuai periode terpilih.</p></div></div>
                        <div class="fin-history-controls">
                            <div class="fin-seg" role="group" aria-label="Periode">
                                <button type="button" class="fin-seg-btn is-selected" data-finance-preset="month">Bulan ini</button>
                                <button type="button" class="fin-seg-btn" data-finance-preset="previous">Bulan lalu</button>
                                <button type="button" class="fin-seg-btn" data-finance-preset="quarter">90 hari</button>
                                <button type="button" class="fin-seg-btn" data-finance-preset="custom">Kustom</button>
                            </div>
                            <div class="fin-custom" id="financeCustomRange" hidden>
                                <label class="fin-date">Dari<input type="date" id="financeFromDate" value="${escapeHTML(defaultRange.start)}" max="${today}"></label>
                                <label class="fin-date">Sampai<input type="date" id="financeToDate" value="${escapeHTML(defaultRange.end)}" max="${today}"></label>
                                <button type="button" class="fin-btn is-primary" id="financeApplyFilter">Terapkan</button>
                            </div>
                            <div class="finance-history-filters">
                                <input type="search" id="financeHistorySearch" placeholder="Cari nomor, keterangan, akun..." aria-label="Cari transaksi keuangan">
                                <select id="financeAccountFilter" aria-label="Filter akun"><option value="all">Semua akun</option></select>
                                <select id="financeTypeFilter" aria-label="Jenis transaksi"><option value="all">Semua jenis</option><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option></select>
                                <select id="financeCategoryFilter" aria-label="Filter kategori"><option value="all">Semua kategori</option></select>
                            </div>
                        </div>
                        <div class="finance-table-wrap"><table class="fin-table finance-table"><thead><tr><th>Tanggal</th><th>Keterangan</th><th>Akun</th><th class="numeric">Nominal</th><th class="fin-actions-col"><span class="fin-sr">Aksi</span></th></tr></thead><tbody id="financeHistory"><tr><td colspan="5" class="fin-empty">Memuat riwayat...</td></tr></tbody></table></div>
                    </section>

                    <dialog id="financeEditDialog" class="fin-dialog" aria-labelledby="financeEditTitle">
                        <form id="financeEditForm" novalidate>
                            <div class="fin-dialog-head"><h3 id="financeEditTitle">Edit catatan</h3><button type="button" class="fin-dialog-x" data-finance-dialog-close aria-label="Tutup">×</button></div>
                            <div class="finance-form-grid">
                                <label>Tanggal *<input type="date" name="date" max="${today}" required></label>
                                <label>Nominal (Rp) *<input type="number" name="amount" min="1" step="1" required></label>
                                <label>Akun *<select name="account_id" id="financeEditAccount" required></select></label>
                                <label id="financeEditMethodField" hidden>Metode pembayaran *<select name="payment_method" required><option value="cash">Tunai</option><option value="bank_transfer">Transfer bank</option></select></label>
                                <label id="financeEditStatusField">Status pembayaran *<select name="payment_status"><option value="paid">Sudah dibayar</option><option value="unpaid">Belum dibayar</option></select></label>
                                <div class="fin-field finance-form-wide">
                                    <div class="fin-field-head"><label for="financeEditCategory">Kategori</label></div>
                                    <input type="text" id="financeEditCategory" name="category" maxlength="60" list="financeEditCategoryList" autocomplete="off" placeholder="Pilih atau ketik untuk membuat kategori baru">
                                    <datalist id="financeEditCategoryList"></datalist>
                                </div>
                                <label class="finance-form-wide">Keterangan *<input type="text" name="description" maxlength="200" required></label>
                            </div>
                            <p id="financeEditMessage" class="finance-form-message" role="status" aria-live="polite"></p>
                            <div class="fin-dialog-actions">
                                <button type="button" class="fin-btn" data-finance-dialog-close>Batal</button>
                                <button type="submit" class="fin-btn is-primary">Simpan perubahan</button>
                            </div>
                        </form>
                    </dialog>

                    <dialog id="financeCategoryDialog" class="fin-dialog" aria-labelledby="financeCategoryTitle">
                        <div class="fin-dialog-head"><h3 id="financeCategoryTitle">Kelola kategori</h3><button type="button" class="fin-dialog-x" data-finance-dialog-close aria-label="Tutup">×</button></div>
                        <form id="financeCategoryAddForm" class="fin-cat-add">
                            <input type="text" name="name" maxlength="60" placeholder="Nama kategori baru" aria-label="Nama kategori baru" autocomplete="off" required>
                            <button type="submit" class="fin-btn is-primary">Tambah</button>
                        </form>
                        <p id="financeCategoryMessage" class="finance-form-message" role="status" aria-live="polite"></p>
                        <ul id="financeCategoryList" class="fin-cat-list"></ul>
                        <p class="fin-cat-hint">Menghapus kategori tidak menghapus catatan. Catatan yang memakainya menjadi “Tanpa kategori”.</p>
                    </dialog>

                    <dialog id="financeConfirmDialog" class="fin-dialog is-small" aria-labelledby="financeConfirmTitle">
                        <form method="dialog">
                            <h3 id="financeConfirmTitle">Konfirmasi</h3>
                            <p id="financeConfirmText" class="fin-confirm-text"></p>
                            <div class="fin-dialog-actions">
                                <button type="submit" value="cancel" class="fin-btn">Batal</button>
                                <button type="submit" value="ok" class="fin-btn is-danger" id="financeConfirmOk">Hapus</button>
                            </div>
                        </form>
                    </dialog>
                </section>
            `;
        },

        async loadData() {
            const client = getClient();
            if (!client) throw new Error('Koneksi Supabase tidak ditemukan. Periksa config.js dan inisialisasi gmSupabase.');

            const fetchPayments = makeQueryPager(() => client
                .from('payments')
                .select('*')
                .order('created_at', { ascending: false }));

            const fetchManualIncomes = makeQueryPager(() => client
                .from('income_entries')
                .select('*')
                .order('created_at', { ascending: false }));

            const fetchExpenses = makeQueryPager(() => client
                .from('expenses')
                .select('*')
                .order('created_at', { ascending: false }));
            const fetchSales = makeQueryPager(() => client
                .from('sales')
                .select('id,sale_number,customer_id,sale_date,total,payment_status,cancelled_at,customers ( full_name )')
                .order('sale_date', { ascending: false }));

            const [accountResult, payments, manualIncomes, expenses, sales, categoryResult, fundResult] = await Promise.all([
                client.from('financial_accounts')
                    .select('*')
                    .eq('is_active', true)
                    .order('account_name'),
                fetchPayments(),
                fetchManualIncomes(),
                fetchExpenses(),
                fetchSales(),
                client.from('finance_categories')
                    .select('*')
                    .order('name'),
                client.from('finance_fund_allocations')
                    .select('*')
                    .order('allocation_date', { ascending: true })
            ]);

            if (accountResult.error) throw accountResult.error;
            if (fundResult.error) throw fundResult.error;
            this.fundAllocations = fundResult.data || [];

            if (categoryResult.error) {
                // Tabel kategori belum dibuat: halaman tetap berjalan tanpa kategori.
                console.warn('Kategori keuangan belum tersedia:', categoryResult.error);
                this.categories = [];
                this.categoriesReady = false;
            } else {
                this.categories = categoryResult.data || [];
                this.categoriesReady = true;
            }
            this.accounts = accountResult.data || [];
            this.payments = payments;
            this.manualIncomes = manualIncomes;
            this.expenses = expenses;
            this.sales = sales;

            // Kategori DP disimpan sebagai kategori pemasukan sungguhan.
            // ensureCategory memeriksa kategori yang sudah ada agar tidak membuat duplikat.
            if (this.categoriesReady && this.payments.some(payment =>
                String(payment.payment_type || '').trim().toLowerCase() === 'dp'
            )) {
                await this.ensureCategory('income', 'DP');
            }

            return this.getSnapshot();
        },

        getSnapshot() {
            return {
                accounts: [...this.accounts],
                categories: [...this.categories],
                payments: [...this.payments],
                manualIncomes: [...this.manualIncomes],
                expenses: [...this.expenses],
                sales: [...this.sales],
                fundAllocations: [...this.fundAllocations]
            };
        },

        async init() {
            try {
                const url = new URL(window.location.href);
                if (url.searchParams.has('allocation_date') && url.searchParams.has('amount')) {
                    ['id', 'amount', 'allocation_date', 'description'].forEach(k => url.searchParams.delete(k));
                    window.history.replaceState({}, '', url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : '') + url.hash);
                }
            } catch (_) {}
            this.bindEvents();
            try {
                await this.loadData();
                this.populateAccountControls();
                this.populateCategoryControls();
                this.renderCurrentPeriod();
                this.renderAccounts();
                this.renderFunds();
                this.renderLedgers();
                this.renderHistory();
                this.showMessage(this.categoriesReady
                    ? ''
                    : 'Fitur kategori belum aktif di database. Jalankan file kategori_keuangan.sql di Supabase terlebih dahulu.',
                !this.categoriesReady);
            } catch (error) {
                console.error('Gagal memuat Keuangan:', error);
                this.showMessage('Data keuangan gagal dimuat: ' + error.message, true);
                this.showError(error.message);
            }
        },

        // Muat ulang data dan gambar ulang tanpa menutup formulir yang sedang terbuka.
        async refreshAll() {
            await this.loadData();
            this.populateAccountControls();
            this.populateCategoryControls();
            this.renderCurrentPeriod();
            this.renderAccounts();
            this.renderFunds();
            this.renderLedgers();
            this.renderHistory();
            if (document.getElementById('financeCategoryDialog')?.open) this.renderCategoryManager();
        },

        bindEvents() {
            const root = document.querySelector('.gm-finance');
            if (!root || root.dataset.eventsBound === 'true') return;
            root.dataset.eventsBound = 'true';

            if (!window.__gmFinanceGlobalBound) {
                window.__gmFinanceGlobalBound = true;
                document.addEventListener('submit', event => {
                    const f = event.target;
                    if (f instanceof HTMLFormElement && (
                        f.id === 'financeIndraManualForm' ||
                        f.id === 'financeIndraOpeningForm' ||
                        f.id === 'financeAdAllocationForm' ||
                        f.classList.contains('finance-opening-form')
                    )) {
                        event.preventDefault();
                    }
                }, true);
                const closeMenus = () => document.querySelectorAll('.gm-finance .fin-menu').forEach(menu => {
                    menu.hidden = true;
                    menu.parentElement?.querySelector('[data-finance-menu]')?.setAttribute('aria-expanded', 'false');
                });
                document.addEventListener('click', event => {
                    if (!event.target.closest('.fin-kebab-wrap')) closeMenus();
                });
                document.addEventListener('keydown', event => {
                    if (event.key === 'Escape') closeMenus();
                });
                // Abaikan event scroll yang datang tepat setelah menu dibuka
                // (mis. dari gulir otomatis ke tombol) agar menu tidak langsung menutup.
                window.addEventListener('scroll', () => {
                    if (Date.now() - (window.__gmFinanceMenuOpenedAt || 0) > 300) closeMenus();
                }, true);
                window.addEventListener('resize', closeMenus);
            }

            const expenseForm = root.querySelector('#financeExpenseForm');
            expenseForm?.addEventListener('submit', event => this.saveExpense(event));
            const incomeForm = root.querySelector('#financeIncomeForm');
            incomeForm?.addEventListener('submit', event => this.saveManualIncome(event));

            const indraManualForm = root.querySelector('#financeIndraManualForm');
            if (indraManualForm) {
                indraManualForm.noValidate = true;
                indraManualForm.addEventListener('submit', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.saveFundAllocation(indraManualForm, 'indra_manual');
                });
                const indraManualSubmitBtn = indraManualForm.querySelector('button[type="submit"], .finance-opening-save');
                indraManualSubmitBtn?.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.saveFundAllocation(indraManualForm, 'indra_manual');
                });
            }

            root.addEventListener('submit', event => {
                const form = event.target;
                if (!(form instanceof HTMLFormElement)) return;

                if (form.classList.contains('finance-opening-form')) {
                    event.preventDefault();
                    this.saveOpeningBalance(form);
                } else if (form.id === 'financeIndraOpeningForm') {
                    event.preventDefault();
                    this.saveFundAllocation(form, 'indra_opening');
                } else if (form.id === 'financeIndraManualForm') {
                    event.preventDefault();
                    this.saveFundAllocation(form, 'indra_manual');
                } else if (form.id === 'financeAdAllocationForm') {
                    event.preventDefault();
                    this.saveFundAllocation(form, 'advertising');
                } else if (form.id === 'financeEditForm') {
                    event.preventDefault();
                    this.saveEdit(form);
                } else if (form.id === 'financeCategoryAddForm') {
                    event.preventDefault();
                    this.addCategory(form);
                } else if (form.classList.contains('fin-cat-rename')) {
                    event.preventDefault();
                    this.renameCategory(form);
                }
            });

            // Klik di luar kotak dialog (pada latar belakang) menutupnya.
            root.addEventListener('click', event => {
                const dialog = event.target;
                if (!(dialog instanceof HTMLDialogElement) || dialog.id === 'financeConfirmDialog') return;
                const rect = dialog.getBoundingClientRect();
                const outside = event.clientX < rect.left || event.clientX > rect.right ||
                    event.clientY < rect.top || event.clientY > rect.bottom;
                if (outside) dialog.close();
            });

            root.addEventListener('click', event => {
                const pageButton = event.target.closest('[data-finance-history-page]');
                if (pageButton && !pageButton.disabled) {
                    this.historyPage = Number(pageButton.dataset.financeHistoryPage) || 1;
                    this.renderHistory();
                    return;
                }
                const button = event.target.closest('button');
                if (!button || !root.contains(button)) return;

                if (button.hasAttribute('data-finance-menu')) {
                    this.toggleRowMenu(button);
                    return;
                }

                if (button.dataset.financeEdit) {
                    const [kind, id] = button.dataset.financeEdit.split(':');
                    this.closeRowMenus();
                    this.openEdit(kind, id);
                    return;
                }

                if (button.dataset.financeDelete) {
                    const [kind, id] = button.dataset.financeDelete.split(':');
                    this.closeRowMenus();
                    this.deleteRecord(kind, id);
                    return;
                }

                if (button.hasAttribute('data-finance-dialog-close')) {
                    button.closest('dialog')?.close();
                    return;
                }

                if (button.dataset.financeManage) {
                    this.openCategoryManager(button.dataset.financeManage);
                    return;
                }

                if (button.dataset.financeCatRename) {
                    this.renamingCategoryId = button.dataset.financeCatRename;
                    this.renderCategoryManager();
                    document.querySelector('#financeCategoryList .fin-cat-rename input')?.focus();
                    return;
                }

                if (button.hasAttribute('data-finance-cat-rename-cancel')) {
                    this.renamingCategoryId = null;
                    this.renderCategoryManager();
                    return;
                }

                if (button.dataset.financeCatDelete) {
                    this.deleteCategory(button.dataset.financeCatDelete);
                    return;
                }

                if (button.dataset.financeIndraManualEdit) {
                    if (!this.canEditFunds()) return;
                    const itemId = String(button.dataset.financeIndraManualEdit);
                    const item = this.fundAllocations.find(entry =>
                        entry.fund_type === 'indra_manual' && String(entry.id) === itemId
                    );
                    const form = root.querySelector('#financeIndraManualForm');
                    const openingForm = root.querySelector('#financeIndraOpeningForm');
                    if (openingForm) openingForm.hidden = true;
                    if (item && form) {
                        this.editingIndraManualId = item.id;
                        form.hidden = false;
                        const idInput = form.querySelector('[name="id"]');
                        const amountInput = form.querySelector('[name="amount"]');
                        const dateInput = form.querySelector('[name="allocation_date"]');
                        const descInput = form.querySelector('[name="description"]');
                        const submitBtn = form.querySelector('[type="submit"]');
                        const msg = form.querySelector('.finance-form-message');
                        if (idInput) idInput.value = String(item.id);
                        if (amountInput) amountInput.value = String(Math.max(0, Number(item.amount) || 0));
                        if (dateInput) dateInput.value = dateKey(item.allocation_date) || getToday();
                        if (descInput) descInput.value = item.description || '';
                        if (submitBtn) submitBtn.textContent = 'Simpan perubahan';
                        if (msg) msg.textContent = '';
                        amountInput?.focus();
                    }
                    return;
                }

                if (button.dataset.financeIndraManualDelete) {
                    if (!this.canEditFunds()) return;
                    this.deleteIndraManual(button.dataset.financeIndraManualDelete);
                    return;
                }

                if (button.dataset.financeFundEdit) {
                    if (!this.canEditFunds()) return;
                    const formMap = {
                        indra: 'financeIndraOpeningForm',
                        indra_manual: 'financeIndraManualForm',
                        advertising: 'financeAdAllocationForm'
                    };
                    const formId = formMap[button.dataset.financeFundEdit];
                    if (!formId) return;
                    if (button.dataset.financeFundEdit === 'indra' || button.dataset.financeFundEdit === 'indra_manual') {
                        const otherId = button.dataset.financeFundEdit === 'indra' ? 'financeIndraManualForm' : 'financeIndraOpeningForm';
                        const otherForm = root.querySelector('#' + otherId);
                        if (otherForm) otherForm.hidden = true;
                    }
                    const form = root.querySelector('#' + formId);
                    if (form) {
                        const wasEditingManual = button.dataset.financeFundEdit === 'indra_manual' &&
                            Boolean(form.querySelector('[name="id"]')?.value);
                        if (button.dataset.financeFundEdit === 'indra_manual') {
                            this.editingIndraManualId = null;
                            form.reset();
                            const idInput = form.querySelector('[name="id"]');
                            const dateInput = form.querySelector('[name="allocation_date"]');
                            const submitBtn = form.querySelector('[type="submit"]');
                            const msg = form.querySelector('.finance-form-message');
                            if (idInput) idInput.value = '';
                            if (dateInput) dateInput.value = getToday();
                            if (submitBtn) submitBtn.textContent = 'Simpan catatan';
                            if (msg) msg.textContent = '';
                        }
                        form.hidden = wasEditingManual ? false : !form.hidden;
                        if (!form.hidden) form.querySelector('input:not([type="hidden"])')?.focus();
                    }
                    return;
                }

                if (button.hasAttribute('data-finance-fund-cancel')) {
                    this.editingIndraManualId = null;
                    const form = button.closest('.finance-fund-form');
                    if (form) {
                        form.reset();
                        const idInput = form.querySelector('[name="id"]');
                        const dateInput = form.querySelector('[name="allocation_date"]');
                        const submitBtn = form.querySelector('[type="submit"]');
                        if (idInput) idInput.value = '';
                        if (dateInput) dateInput.value = getToday();
                        if (submitBtn && form.id === 'financeIndraManualForm') {
                            submitBtn.textContent = 'Simpan catatan';
                        }
                        form.hidden = true;
                        const message = form.querySelector('.finance-form-message');
                        if (message) message.textContent = '';
                    }
                    return;
                }

                if (button.dataset.financeEditOpening) {
                    const card = button.closest('.finance-account-card');
                    const form = card?.querySelector('.finance-opening-form');
                    if (form) {
                        form.hidden = false;
                        form.querySelector('[name="opening_balance"]')?.focus();
                    }
                    return;
                }

                if (button.hasAttribute('data-finance-opening-cancel')) {
                    const form = button.closest('.finance-opening-form');
                    if (form) {
                        form.reset();
                        form.hidden = true;
                    }
                    return;
                }

                if (button.dataset.financeAccount !== undefined) {
                    const select = root.querySelector('#financeAccountFilter');
                    if (select) select.value = button.dataset.financeAccount;
                    this.renderAccountChips();
                    this.historyPage = 1;
                    this.renderHistory();
                    return;
                }

                if (button.dataset.financeScroll) {
                    document.getElementById(button.dataset.financeScroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    return;
                }

                if (button.dataset.financeModule === 'reports') {
                    document.querySelector('.gm-nav-button[data-module="reports"]')?.click();
                    return;
                }

                if (button.dataset.financePreset) {
                    this.applyPreset(button.dataset.financePreset);
                    return;
                }

                if (button.id === 'financeApplyFilter') {
                    root.querySelectorAll('[data-finance-preset]').forEach(preset => {
                        preset.classList.toggle('is-selected', preset.dataset.financePreset === 'custom');
                    });
                    this.renderCurrentPeriod();
                    this.historyPage = 1;
                    this.renderHistory();
                    return;
                }

                if (button.id === 'financeToggleExpense') {
                    const form = root.querySelector('#financeExpenseForm');
                    if (!form) return;
                    form.hidden = !form.hidden;
                    button.textContent = form.hidden ? '+ Catat pengeluaran' : 'Tutup formulir';
                    if (!form.hidden) form.querySelector('[name="description"]')?.focus();
                }

                if (button.id === 'financeToggleIncome') {
                    const form = root.querySelector('#financeIncomeForm');
                    if (!form) return;
                    form.hidden = !form.hidden;
                    button.textContent = form.hidden ? '+ Catat pemasukan' : 'Tutup formulir';
                    if (!form.hidden) form.querySelector('[name="description"]')?.focus();
                }

                if (button.closest('#financeToggleIncomeList')) {
                    this.incomeListOpen = !this.incomeListOpen;
                    this.renderLedgers();
                    return;
                }

                if (button.closest('#financeToggleExpenseList')) {
                    this.expenseListOpen = !this.expenseListOpen;
                    this.renderLedgers();
                    return;
                }
            });

            root.addEventListener('input', event => {
                if (event.target.id === 'financeHistorySearch') { this.historyPage = 1; this.renderHistory(); }
            });
            root.addEventListener('change', event => {
                if (event.target.name === 'payment_method' && event.target.closest('#financeEditForm')) {
                    const method = String(event.target.value || '').trim().toLowerCase();
                    const mappedAccount = PAYMENT_ACCOUNT_BY_METHOD[method] || '';
                    const accountSelect = root.querySelector('#financeEditAccount');
                    if (accountSelect) accountSelect.value = mappedAccount;
                    return;
                }
                if (['financeTypeFilter', 'financeAccountFilter', 'financeCategoryFilter'].includes(event.target.id)) {
                    this.historyPage = 1;
                    this.renderHistory();
                }
            });
        },

        applyPreset(preset) {
            const customRow = document.getElementById('financeCustomRange');
            if (preset === 'custom') {
                if (customRow) customRow.hidden = false;
                document.querySelectorAll('.gm-finance [data-finance-preset]').forEach(button => {
                    button.classList.toggle('is-selected', button.dataset.financePreset === 'custom');
                });
                return;
            }
            if (customRow) customRow.hidden = true;
            const from = document.getElementById('financeFromDate');
            const to = document.getElementById('financeToDate');
            const now = new Date();
            const today = getToday();
            let start = getMonthStart();
            let end = today;

            if (preset === 'previous') {
                start = getMonthStart(-1);
                end = localISODate(new Date(now.getFullYear(), now.getMonth(), 0));
            } else if (preset === 'quarter') {
                start = localISODate(addDays(now, -89));
            }

            if (from) from.value = start;
            if (to) to.value = end;
            document.querySelectorAll('.gm-finance [data-finance-preset]').forEach(button => {
                button.classList.toggle('is-selected', button.dataset.financePreset === preset);
            });
            this.renderCurrentPeriod();
            this.historyPage = 1;
            this.renderHistory();
        },

        getRange() {
            const selectedFrom =
                document.getElementById('financeFromDate')?.value || getMonthStart();

            const selectedTo =
                document.getElementById('financeToDate')?.value || getToday();

            let start = selectedFrom;
            let end = selectedTo;

            if (start > end) {
                [start, end] = [end, start];
            }

            // Pembukuan baru tidak menampilkan arus kas sebelum 1 Desember 2026.
            if (start < BOOKKEEPING_START_DATE) {
                start = BOOKKEEPING_START_DATE;
            }

            if (end < BOOKKEEPING_START_DATE) {
                end = BOOKKEEPING_START_DATE;
            }

            return { start, end };
        },

        applyDateFilter(records, field, range) {
            return records.filter(record => insideRange(record[field], range.start, range.end));
        },

        populateAccountControls() {
            const expenseSelect = document.getElementById('financeAccountSelect');
            const incomeSelect = document.getElementById('financeIncomeAccountSelect');
            const accountFilter = document.getElementById('financeAccountFilter');
            const options = this.accounts.map(account =>
                `<option value="${escapeHTML(account.id)}">${escapeHTML(account.account_name)}</option>`
            ).join('');

            if (expenseSelect) {
                expenseSelect.innerHTML = '<option value="">Pilih akun</option>' + options;
                expenseSelect.disabled = !this.accounts.length;
            }
            if (incomeSelect) {
                incomeSelect.innerHTML = '<option value="">Pilih akun tujuan</option>' + options;
                incomeSelect.disabled = !this.accounts.length;
            }
            if (accountFilter) {
                const current = accountFilter.value || 'all';
                accountFilter.innerHTML = '<option value="all">Semua akun</option>' +
                    options + '<option value="unassigned">Belum dialokasikan</option>';
                if ([...accountFilter.options].some(option => option.value === current)) {
                    accountFilter.value = current;
                }
                this.renderAccountChips();
            }
        },

        categoriesOf(kind) {
            return this.categories
                .filter(category => category.kind === kind)
                .sort((a, b) => String(a.name).localeCompare(String(b.name), 'id'));
        },

        canEditFunds() {
            const modules = Array.isArray(window.gmModuleAccess) ? window.gmModuleAccess : [];
            return modules.includes('finance');
        },

        renderFunds() {
            const panel = document.getElementById('financeFundsPanel');
            if (!panel) return;

            const startDate = BOOKKEEPING_START_DATE;
            const sales = this.sales.filter(sale =>
                !sale.cancelled_at && dateKey(sale.sale_date) >= startDate
            );
            const entitlement = sumAmounts(sales, sale => sale.total) * 0.10;

            const indraCategory = this.categories.find(category =>
                category.kind === 'expense' &&
                nameKey(category.name) === '10% pak indra'
            );

            const indraIncomeCategory = this.categories.find(category =>
                category.kind === 'income' &&
                nameKey(category.name) === '10% pak indra'
            );

            // Catatan hak manual 10% Pak Indra (tidak memengaruhi saldo kas/ATM GM)
            const indraManualNotes = this.fundAllocations
                .filter(item => item.fund_type === 'indra_manual' && dateKey(item.allocation_date) >= startDate)
                .sort((a, b) => dateKey(b.allocation_date).localeCompare(dateKey(a.allocation_date)));
            const manualIndraNotesTotal = sumAmounts(indraManualNotes, item => Math.abs(Number(item.amount) || 0));

            // Pemasukan manual kategori 10% Pak Indra (jika ada di buku kas)
            const manualIndraEntryTotal = this.manualIncomes
                .filter(income =>
                    dateKey(income.income_date) >= startDate &&
                    indraIncomeCategory &&
                    String(income.category_id) === String(indraIncomeCategory.id)
                )
                .reduce((sum, income) =>
                    sum + Math.abs(Number(income.amount) || 0), 0
                );

            const manualIndraIncome = manualIndraNotesTotal + manualIndraEntryTotal;

            // Pengeluaran 10% Pak Indra yang sudah dibayar
            const paidIndra = this.expenses.filter(expense =>
                isPaid(expense.payment_status) &&
                dateKey(expense.expense_date) >= startDate &&
                indraCategory &&
                String(expense.category_id) === String(indraCategory.id)
            ).reduce((sum, expense) =>
                sum + Math.abs(Number(expense.amount) || 0), 0
            );

            const adCategory = this.categories.find(category =>
                category.kind === 'expense' &&
                nameKey(category.name) === 'iklan'
            );

            const paidAds = this.expenses.filter(expense =>
                isPaid(expense.payment_status) &&
                dateKey(expense.expense_date) >= startDate &&
                adCategory &&
                String(expense.category_id) === String(adCategory.id)
            ).reduce((sum, expense) =>
                sum + Math.abs(Number(expense.amount) || 0), 0
            );

            const opening = this.fundAllocations.find(item =>
                item.fund_type === 'indra_opening'
            );

            const openingAmount = Math.max(0, Number(opening?.amount) || 0);

            // Hak total dikurangi pembayaran
            const remainingIndra =
                openingAmount +
                entitlement +
                manualIndraIncome -
                paidIndra;

            const adAllocations = this.fundAllocations
                .filter(item => item.fund_type === 'advertising' && dateKey(item.allocation_date) >= startDate)
                .sort((a, b) => dateKey(b.allocation_date).localeCompare(dateKey(a.allocation_date)));
            const allocatedAds = sumAmounts(adAllocations, item => item.amount);
            const remainingAds = allocatedAds - paidAds;

            const setText = (id, value) => {
                const element = document.getElementById(id);
                if (element) element.textContent = money(value);
            };
            setText('financeIndraEntitlement', entitlement);
            setText('financeIndraOpening', openingAmount);
            setText('financeIndraManualIncome', manualIndraIncome);
            setText('financeIndraPaid', paidIndra);
            setText('financeIndraRemaining', remainingIndra);
            setText('financeAdAllocated', allocatedAds);
            setText('financeAdUsed', paidAds);
            setText('financeAdRemaining', remainingAds);
            document.getElementById('financeIndraCard')?.classList.toggle('is-negative', remainingIndra < 0);
            document.getElementById('financeAdCard')?.classList.toggle('is-negative', remainingAds < 0);

            const indraForm = document.getElementById('financeIndraOpeningForm');
            if (indraForm && !indraForm.matches(':focus-within')) {
                const amountInput = indraForm.querySelector('[name="amount"]');
                const descriptionInput = indraForm.querySelector('[name="description"]');
                if (amountInput) amountInput.value = opening ? String(openingAmount) : '';
                if (descriptionInput) descriptionInput.value = opening?.description || '';
            }

            const indraManualList = document.getElementById('financeIndraManualList');
            if (indraManualList) {
                indraManualList.innerHTML = this.renderIndraMovementList(
                    startDate,
                    sales,
                    indraManualNotes,
                    manualIndraEntryTotal,
                    indraCategory,
                    indraIncomeCategory
                );
            }

            const adOpening = this.fundAllocations.find(item =>
                item.fund_type === 'advertising' && dateKey(item.allocation_date) === startDate
            ) || this.fundAllocations.find(item => item.fund_type === 'advertising');

            const adForm = document.getElementById('financeAdAllocationForm');
            if (adForm && !adForm.matches(':focus-within')) {
                const amountInput = adForm.querySelector('[name="amount"]');
                const descriptionInput = adForm.querySelector('[name="description"]');
                if (amountInput) amountInput.value = adOpening ? String(Math.max(0, Number(adOpening.amount) || 0)) : '';
                if (descriptionInput) descriptionInput.value = adOpening?.description || '';
            }

            const allocationList = document.getElementById('financeAdAllocations');
            if (allocationList) {
                allocationList.innerHTML = this.renderAdMovementList(
                    startDate,
                    adAllocations,
                    adCategory
                );
            }

            panel.querySelectorAll('[data-finance-fund-edit]').forEach(button => {
                button.hidden = !this.canEditFunds();
            });
        },

        async saveFundAllocation(form, fundType) {
            const client = getClient();
            if (!client) return;
            if (!this.canEditFunds()) {
                const message = form.querySelector('.finance-form-message');
                if (message) message.textContent = 'Anda tidak memiliki akses untuk mengubah alokasi dana.';
                return;
            }

            const data = new FormData(form);
            const amount = Number(data.get('amount'));
            const message = form.querySelector('.finance-form-message');
            const saveButton = form.querySelector('[type="submit"]');

            if (!Number.isFinite(amount) || amount < 0 || (fundType === 'indra_manual' && amount <= 0)) {
                if (message) message.textContent = 'Masukkan nominal yang valid.';
                return;
            }

            if (saveButton) saveButton.disabled = true;
            if (message) message.textContent = 'Menyimpan...';

            try {
                if (fundType === 'indra_opening') {
                    const existing = this.fundAllocations.find(item => item.fund_type === 'indra_opening');
                    const payload = {
                        fund_type: 'indra_opening',
                        amount,
                        allocation_date: BOOKKEEPING_START_DATE,
                        description: normalizeName(data.get('description')) || 'Saldo awal hak Pak Indra',
                        updated_at: new Date().toISOString()
                    };
                    const result = existing
                        ? await client.from('finance_fund_allocations').update(payload).eq('id', existing.id)
                        : await client.from('finance_fund_allocations').insert(payload);
                    if (result.error) throw result.error;
                } else if (fundType === 'indra_manual') {
                    const rawEditId = normalizeName(data.get('id')) || (this.editingIndraManualId != null ? String(this.editingIndraManualId) : '');
                    const targetItem = rawEditId
                        ? this.fundAllocations.find(entry => entry.fund_type === 'indra_manual' && String(entry.id) === rawEditId)
                        : null;
                    const editId = targetItem ? targetItem.id : rawEditId;
                    const allocationDate = dateKey(data.get('allocation_date'));
                    if (!allocationDate || allocationDate < BOOKKEEPING_START_DATE || allocationDate > getToday()) {
                        throw new Error('Tanggal catatan harus mulai 1 Desember 2026 dan tidak boleh melebihi hari ini.');
                    }
                    const payload = {
                        fund_type: 'indra_manual',
                        amount,
                        allocation_date: allocationDate,
                        description: normalizeName(data.get('description')) || 'Penambahan hak manual Pak Indra'
                    };
                    if (editId) {
                        const { data: updated, error } = await client
                            .from('finance_fund_allocations')
                            .update(payload)
                            .eq('id', editId)
                            .select('id');
                        if (error) throw error;
                        if (!updated || !updated.length) {
                            throw new Error('Catatan tidak terupdate di database (cek RLS policy UPDATE pada finance_fund_allocations).');
                        }
                        this.editingIndraManualId = null;
                    } else {
                        const { error } = await client.from('finance_fund_allocations').insert(payload);
                        if (error) throw error;
                    }
                } else {
                    const existingAd = this.fundAllocations.find(item =>
                        item.fund_type === 'advertising' && dateKey(item.allocation_date) === BOOKKEEPING_START_DATE
                    ) || this.fundAllocations.find(item => item.fund_type === 'advertising');

                    const payload = {
                        fund_type: 'advertising',
                        amount,
                        allocation_date: BOOKKEEPING_START_DATE,
                        description: normalizeName(data.get('description')) || 'Saldo awal dana iklan'
                    };

                    const result = existingAd
                        ? await client.from('finance_fund_allocations').update(payload).eq('id', existingAd.id)
                        : await client.from('finance_fund_allocations').insert(payload);
                    if (result.error) throw result.error;
                }

                form.hidden = true;
                form.reset();
                await this.refreshAll();
                this.showMessage('Alokasi dana berhasil disimpan.');
            } catch (error) {
                console.error('Gagal menyimpan alokasi dana:', error);
                if (message) message.textContent = 'Gagal menyimpan: ' + error.message;
            } finally {
                if (saveButton) saveButton.disabled = false;
            }
        },

        async deleteIndraManual(id) {
            const client = getClient();
            if (!client || !this.canEditFunds()) return;

            const item = this.fundAllocations.find(entry =>
                entry.fund_type === 'indra_manual' && String(entry.id) === String(id)
            );
            if (!item) return;

            const label = item.description || 'Hak manual Pak Indra';
            const confirmed = await this.confirmAction({
                title: 'Hapus catatan hak manual?',
                text: `“${label}” sebesar ${money(item.amount)} akan dihapus dari catatan hak Pak Indra.`
            });
            if (!confirmed) return;

            try {
                const { data, error } = await client
                    .from('finance_fund_allocations')
                    .delete()
                    .eq('id', id)
                    .select('id');
                if (error) throw error;
                if (!data || !data.length) {
                    throw new Error('Catatan tidak terhapus. Pastikan akun Anda memiliki izin menghapus data.');
                }

                const form = document.getElementById('financeIndraManualForm');
                if (form && String(form.querySelector('[name="id"]')?.value) === String(id)) {
                    form.reset();
                    form.querySelector('[name="id"]').value = '';
                    form.hidden = true;
                }

                await this.refreshAll();
                this.showMessage('Catatan hak manual berhasil dihapus.');
            } catch (error) {
                console.error('Gagal menghapus hak manual:', error);
                this.showMessage('Gagal menghapus: ' + (error.message || error), true);
            }
        },

        
        renderAccountMovementList(account, openingDate) {
            const saleMap = new Map(this.sales.map(sale => [String(sale.id), sale]));
            const items = [
                ...this.payments
                    .filter(payment =>
                        String(payment.financial_account_id || '') === String(account.id) &&
                        dateKey(payment.payment_date) >= openingDate
                    )
                    .map(payment => {
                        const sale = saleMap.get(String(payment.sale_id));
                        const flow = paymentFlow(payment);
                        return {
                            date: payment.payment_date,
                            createdAt: payment.created_at,
                            title: payment.notes || sale?.sale_number || paymentTypeLabel(payment.payment_type),
                            meta: paymentTypeLabel(payment.payment_type),
                            amount: flow
                        };
                    }),
                ...this.manualIncomes
                    .filter(income =>
                        String(income.account_id || '') === String(account.id) &&
                        dateKey(income.income_date) >= openingDate
                    )
                    .map(income => ({
                        date: income.income_date,
                        createdAt: income.created_at,
                        title: income.description || 'Pemasukan manual',
                        meta: this.categoryName(income.category_id) || 'Pemasukan manual',
                        amount: Math.abs(Number(income.amount) || 0)
                    })),
                ...this.expenses
                    .filter(expense =>
                        String(expense.account_id || '') === String(account.id) &&
                        isPaid(expense.payment_status) &&
                        dateKey(expense.expense_date) >= openingDate
                    )
                    .map(expense => ({
                        date: expense.expense_date,
                        createdAt: expense.created_at,
                        title: expense.description || expense.notes || 'Pengeluaran',
                        meta: this.categoryName(expense.category_id) || 'Pengeluaran',
                        amount: -Math.abs(Number(expense.amount) || 0)
                    }))
            ].sort((a, b) => {
                const dateCmp = dateKey(b.date).localeCompare(dateKey(a.date));
                if (dateCmp !== 0) return dateCmp;
                const timeA = new Date(a.createdAt || a.date).getTime() || 0;
                const timeB = new Date(b.createdAt || b.date).getTime() || 0;
                return timeB - timeA;
            });

            if (!items.length) {
                return '<p class="finance-fund-empty">Belum ada riwayat mutasi pada akun ini.</p>';
            }

            return items.map(item => {
                const isPos = item.amount >= 0;
                const sign = isPos ? '+' : '−';
                const cls = isPos ? 'is-positive' : 'is-negative';
                return `
                    <div class="finance-fund-allocation-row">
                        <span>
                            <strong>${escapeHTML(item.title)}</strong>
                            <small>${escapeHTML(formatDate(item.date))}${item.meta ? ` · ${escapeHTML(item.meta)}` : ''}</small>
                        </span>
                        <b class="${cls}">${sign}${escapeHTML(money(Math.abs(item.amount)))}</b>
                    </div>
                `;
            }).join('');
        },

        renderIndraMovementList(startDate, sales, indraManualNotes, manualIndraEntryTotal, indraCategory, indraIncomeCategory) {
            const entries = [
                ...sales.map(sale => ({
                    date: sale.sale_date,
                    createdAt: sale.sale_date,
                    title: sale.sale_number ? `Omzet 10% (${sale.sale_number})` : 'Hak 10% penjualan',
                    meta: 'Penjualan',
                    amount: (Number(sale.total) || 0) * 0.10,
                    canEdit: false
                })),
                ...indraManualNotes.map(item => ({
                    id: item.id,
                    date: item.allocation_date,
                    createdAt: item.created_at || item.allocation_date,
                    title: item.description || 'Hak manual Pak Indra',
                    meta: 'Hak manual',
                    amount: Math.abs(Number(item.amount) || 0),
                    canEdit: this.canEditFunds()
                })),
                ...this.manualIncomes
                    .filter(income =>
                        dateKey(income.income_date) >= startDate &&
                        indraIncomeCategory &&
                        String(income.category_id) === String(indraIncomeCategory.id)
                    )
                    .map(income => ({
                        date: income.income_date,
                        createdAt: income.created_at || income.income_date,
                        title: income.description || 'Pemasukan manual Pak Indra',
                        meta: 'Pemasukan manual',
                        amount: Math.abs(Number(income.amount) || 0),
                        canEdit: false
                    })),
                ...this.expenses
                    .filter(expense =>
                        isPaid(expense.payment_status) &&
                        dateKey(expense.expense_date) >= startDate &&
                        indraCategory &&
                        String(expense.category_id) === String(indraCategory.id)
                    )
                    .map(expense => ({
                        date: expense.expense_date,
                        createdAt: expense.created_at || expense.expense_date,
                        title: expense.description || expense.notes || 'Pembayaran Pak Indra',
                        meta: 'Dibayar',
                        amount: -Math.abs(Number(expense.amount) || 0),
                        canEdit: false
                    }))
            ].sort((a, b) => {
                const dateCmp = dateKey(b.date).localeCompare(dateKey(a.date));
                if (dateCmp !== 0) return dateCmp;
                const timeA = new Date(a.createdAt || a.date).getTime() || 0;
                const timeB = new Date(b.createdAt || b.date).getTime() || 0;
                return timeB - timeA;
            });

            if (!entries.length) {
                return '<p class="finance-fund-empty">Belum ada riwayat Pak Indra.</p>';
            }

            return entries.map(item => {
                const isPos = item.amount >= 0;
                const sign = isPos ? '+' : '−';
                const cls = isPos ? 'is-positive' : 'is-negative';
                const actions = item.canEdit && item.id
                    ? ` · <button type="button" class="fin-link" style="padding:0;font-size:11px" data-finance-indra-manual-edit="${escapeHTML(item.id)}">Edit</button> · <button type="button" class="fin-link is-danger" style="padding:0;font-size:11px" data-finance-indra-manual-delete="${escapeHTML(item.id)}">Hapus</button>`
                    : '';
                return `
                    <div class="finance-fund-allocation-row">
                        <span>
                            <strong>${escapeHTML(item.title)}</strong>
                            <small>${escapeHTML(formatDate(item.date))}${item.meta ? ` · ${escapeHTML(item.meta)}` : ''}${actions}</small>
                        </span>
                        <b class="${cls}">${sign}${escapeHTML(money(Math.abs(item.amount)))}</b>
                    </div>
                `;
            }).join('');
        },

        renderAdMovementList(startDate, adAllocations, adCategory) {
            const entries = [
                ...adAllocations.map(item => ({
                    date: item.allocation_date,
                    createdAt: item.created_at || item.allocation_date,
                    title: item.description || 'Alokasi dana iklan',
                    meta: 'Alokasi',
                    amount: Math.abs(Number(item.amount) || 0)
                })),
                ...this.expenses
                    .filter(expense =>
                        isPaid(expense.payment_status) &&
                        dateKey(expense.expense_date) >= startDate &&
                        adCategory &&
                        String(expense.category_id) === String(adCategory.id)
                    )
                    .map(expense => ({
                        date: expense.expense_date,
                        createdAt: expense.created_at || expense.expense_date,
                        title: expense.description || expense.notes || 'Pengeluaran iklan',
                        meta: 'Terpakai',
                        amount: -Math.abs(Number(expense.amount) || 0)
                    }))
            ].sort((a, b) => {
                const dateCmp = dateKey(b.date).localeCompare(dateKey(a.date));
                if (dateCmp !== 0) return dateCmp;
                const timeA = new Date(a.createdAt || a.date).getTime() || 0;
                const timeB = new Date(b.createdAt || b.date).getTime() || 0;
                return timeB - timeA;
            });

            if (!entries.length) {
                return '<p class="finance-fund-empty">Belum ada riwayat dana iklan.</p>';
            }

            return entries.map(item => {
                const isPos = item.amount >= 0;
                const sign = isPos ? '+' : '−';
                const cls = isPos ? 'is-positive' : 'is-negative';
                return `
                    <div class="finance-fund-allocation-row">
                        <span>
                            <strong>${escapeHTML(item.title)}</strong>
                            <small>${escapeHTML(formatDate(item.date))}${item.meta ? ` · ${escapeHTML(item.meta)}` : ''}</small>
                        </span>
                        <b class="${cls}">${sign}${escapeHTML(money(Math.abs(item.amount)))}</b>
                    </div>
                `;
            }).join('');
        },
categoryName(id) {
            if (id === null || id === undefined || id === '') return '';
            const found = this.categories.find(category => String(category.id) === String(id));
            return found ? found.name : '';
        },

        findCategory(kind, name) {
            const key = nameKey(name);
            if (!key) return null;
            return this.categories.find(category =>
                category.kind === kind && nameKey(category.name) === key
            ) || null;
        },

        categoryUsage(category) {
            if (category.kind === 'income' && nameKey(category.name) === 'dp') {
                const dpPayments = this.payments.filter(payment =>
                    String(payment.payment_type || '').trim().toLowerCase() === 'dp'
                ).length;
                const manualRecords = this.manualIncomes.filter(record =>
                    String(record.category_id || '') === String(category.id)
                ).length;
                return dpPayments + manualRecords;
            }
            const records = category.kind === 'income' ? this.manualIncomes : this.expenses;
            return records.filter(record => String(record.category_id || '') === String(category.id)).length;
        },

        // Mengembalikan id kategori; membuat kategori baru bila namanya belum ada.
        async ensureCategory(kind, rawName) {
            const name = normalizeName(rawName);
            if (!name || !this.categoriesReady) return null;

            const existing = this.findCategory(kind, name);
            if (existing) return existing.id;

            const client = getClient();
            const { data, error } = await client
                .from('finance_categories')
                .insert({ kind, name })
                .select('*')
                .single();

            if (error) {
                if (error.code === '23505') {
                    // Kategori yang sama baru dibuat dari tempat lain: muat ulang dan pakai itu.
                    const reload = await client.from('finance_categories').select('*').order('name');
                    if (!reload.error) this.categories = reload.data || [];
                    const again = this.findCategory(kind, name);
                    if (again) return again.id;
                }
                throw error;
            }

            this.categories = [...this.categories, data];
            this.populateCategoryControls();
            return data.id;
        },

        populateCategoryControls() {
            const options = kind => this.categoriesOf(kind)
                .map(category => `<option value="${escapeHTML(category.name)}"></option>`).join('');
            const incomeList = document.getElementById('financeIncomeCategoryList');
            const expenseList = document.getElementById('financeExpenseCategoryList');
            if (incomeList) incomeList.innerHTML = options('income');
            if (expenseList) expenseList.innerHTML = options('expense');

            const filter = document.getElementById('financeCategoryFilter');
            if (filter) {
                const current = filter.value || 'all';
                const incomeCats = this.categoriesOf('income').filter(c => nameKey(c.name) !== 'pelunasan');
                const pelunasanCat = this.categoriesOf('income').find(c => nameKey(c.name) === 'pelunasan');
                const pelunasanVal = pelunasanCat ? String(pelunasanCat.id) : 'sys:settlement';
                const groupOptions = (kind, listOverride = null) => (listOverride || this.categoriesOf(kind))
                    .map(category => `<option value="${escapeHTML(category.id)}">${escapeHTML(category.name)}</option>`).join('');
                filter.innerHTML = '<option value="all">Semua kategori</option>' +
                    `<optgroup label="Pemasukan"><option value="${SYSTEM_PAYMENT}">Pembayaran pelanggan</option><option value="${escapeHTML(pelunasanVal)}">Pelunasan</option>${groupOptions('income', incomeCats)}</optgroup>` +
                    `<optgroup label="Pengeluaran">${groupOptions('expense')}<option value="${SYSTEM_REFUND}">Pengembalian dana</option></optgroup>` +
                    `<option value="none">${UNCATEGORIZED}</option>`;
                filter.value = [...filter.options].some(option => option.value === current) ? current : 'all';
            }
        },

        renderCurrentPeriod() {
            const range = this.getMonthRange();

            const payments = this.applyDateFilter(this.payments, 'payment_date', range);
            const manualIncomes = this.applyDateFilter(this.manualIncomes, 'income_date', range);
            const expenses = this.applyDateFilter(this.expenses, 'expense_date', range);
            const positiveIncome = sumAmounts(payments.filter(item => !isRefund(item)), item => Math.abs(Number(item.amount) || 0)) +
                sumAmounts(manualIncomes, item => Math.abs(Number(item.amount) || 0));
            const refunds = sumAmounts(payments.filter(isRefund), item => Math.abs(Number(item.amount) || 0));
            const paidExpenses = sumAmounts(expenses.filter(item => isPaid(item.payment_status)), item => Math.abs(Number(item.amount) || 0));
            const unpaidExpenses = expenses.filter(item => !isPaid(item.payment_status));
            const unpaidTotal = sumAmounts(unpaidExpenses, item => Math.abs(Number(item.amount) || 0));
            const cashOut = refunds + paidExpenses;
            const receivables = this.getReceivables();
            const receivable = sumAmounts(receivables, item => item.balance);

            this.setText('financeIncome', money(positiveIncome));
            this.setText('financeExpense', money(cashOut));
            this.setText('financeNet', money(positiveIncome - cashOut));
            this.setText('financeUnpaidExpense', money(unpaidTotal));
            this.setText('financeUnpaidExpenseNote', `${unpaidExpenses.length.toLocaleString('id-ID')} catatan belum dibayar pada periode ini`);
            this.setText('financeReceivable', money(receivable));
            this.setText('financeReceivableNote', `${receivables.length.toLocaleString('id-ID')} transaksi aktif`);

        },

        renderAccountChips() {
            const select = document.getElementById('financeAccountFilter');
            const holder = document.getElementById('financeAccountChips');
            if (!select || !holder) return;
            holder.innerHTML = [...select.options].map(option => `
                <button type="button" class="fin-chip ${option.value === select.value ? 'is-selected' : ''}"
                    data-finance-account="${escapeHTML(option.value)}">${escapeHTML(option.textContent)}</button>
            `).join('');
        },

        getMonthRange() {
            const clamp = value => (value < BOOKKEEPING_START_DATE ? BOOKKEEPING_START_DATE : value);
            return { start: clamp(getMonthStart()), end: clamp(getToday()) };
        },

        renderLedgers() {
            const incomeBody = document.getElementById('financeIncomeBody');
            const expenseBody = document.getElementById('financeExpenseBody');
            if (!incomeBody || !expenseBody) return;

            const LIMIT = 8;
            const month = this.getMonthRange();
            const accountMap = new Map(this.accounts.map(account => [String(account.id), account.account_name]));
            const accountName = id => accountMap.get(String(id)) || 'Belum dialokasikan';
            const latest = rows => rows
                .filter(row => dateKey(row.date) >= BOOKKEEPING_START_DATE)
                .sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date)));

            const incomes = latest([
                ...this.payments.filter(payment => !isRefund(payment)).map(payment => {
                    const settlement = isSettlementPayment(payment);
                    return {
                        date: payment.payment_date,
                        description: payment.notes || payment.reference_number || paymentTypeLabel(payment.payment_type),
                        meta: settlement ? 'Pelunasan' : paymentTypeLabel(payment.payment_type),
                        category: settlement ? 'Pelunasan' : '',
                        accountId: payment.financial_account_id,
                        amount: Math.abs(Number(payment.amount) || 0)
                    };
                }),
                ...this.manualIncomes.map(income => ({
                    date: income.income_date,
                    description: income.description || 'Pemasukan manual',
                    meta: 'Pemasukan manual',
                    category: this.categoryName(income.category_id),
                    accountId: income.account_id,
                    amount: Math.abs(Number(income.amount) || 0)
                }))
            ]);

            const outgoing = latest([
                ...this.payments.filter(isRefund).map(payment => ({
                    date: payment.payment_date,
                    description: payment.notes || 'Pengembalian dana',
                    status: 'Pengembalian',
                    accountId: payment.financial_account_id,
                    amount: Math.abs(Number(payment.amount) || 0),
                    paid: true
                })),
                ...this.expenses.map(expense => ({
                    date: expense.expense_date,
                    description: expense.description || expense.notes || 'Pengeluaran',
                    category: this.categoryName(expense.category_id),
                    status: isPaid(expense.payment_status) ? 'Dibayar' : 'Belum dibayar',
                    accountId: expense.account_id,
                    amount: Math.abs(Number(expense.amount) || 0),
                    paid: isPaid(expense.payment_status)
                }))
            ]);

            const inMonth = row => insideRange(row.date, month.start, month.end);
            this.setText('financeIncomeTotal', money(sumAmounts(incomes.filter(inMonth), row => row.amount)));
            this.setText('financeExpenseTotal', money(sumAmounts(outgoing.filter(row => row.paid && inMonth(row)), row => row.amount)));

            incomeBody.innerHTML = incomes.length
                ? incomes.slice(0, LIMIT).map(row => `
                    <tr>
                        <td class="fin-muted">
                            ${escapeHTML(formatDate(row.date))}
                            <small>
                                ${escapeHTML(
                                    new Date(row.createdAt || row.date).toLocaleTimeString('id-ID', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                        second: '2-digit',
                                        hour12: false
                                    })
                                )}
                            </small>
                        </td>
                        <td>${escapeHTML(row.description)}<small>${escapeHTML([row.meta, row.category].filter(Boolean).join(' · '))}</small></td>
                        <td class="fin-muted">${escapeHTML(accountName(row.accountId))}</td>
                        <td class="numeric is-positive">${escapeHTML(money(row.amount))}</td>
                    </tr>`).join('')
                : '<tr><td colspan="4" class="fin-empty">Belum ada pemasukan tercatat.</td></tr>';

            expenseBody.innerHTML = outgoing.length
                ? outgoing.slice(0, LIMIT).map(row => `
                    <tr>
                        <td class="fin-muted">${escapeHTML(formatDate(row.date))}</td>
                        <td>${escapeHTML(row.description)}<small>${escapeHTML([accountName(row.accountId), row.category].filter(Boolean).join(' · '))}</small></td>
                        <td><span class="fin-pill ${row.paid ? 'is-paid' : 'is-pending'}">${escapeHTML(row.status)}</span></td>
                        <td class="numeric ${row.paid ? 'is-negative' : 'fin-muted'}">${escapeHTML(money(row.amount))}</td>
                    </tr>`).join('')
                : '<tr><td colspan="4" class="fin-empty">Belum ada pengeluaran tercatat.</td></tr>';

            const foot = (rows, id) => {
                const element = document.getElementById(id);
                if (!element) return;
                element.innerHTML = rows.length > LIMIT
                    ? `<span>Menampilkan ${LIMIT} terbaru dari ${rows.length.toLocaleString('id-ID')} catatan</span><button type="button" class="fin-link" data-finance-scroll="financeHistoryPanel">Cek riwayat lengkap</button>`
                    : '';
            };
            foot(incomes, 'financeIncomeFoot');
            foot(outgoing, 'financeExpenseFoot');

            const syncCollapse = (btnId, panelId, labelId, isOpen, count, noun) => {
                const btn = document.getElementById(btnId);
                const panel = document.getElementById(panelId);
                const label = document.getElementById(labelId);
                if (panel) panel.hidden = !isOpen;
                if (btn) {
                    btn.setAttribute('aria-expanded', String(isOpen));
                    btn.classList.toggle('is-open', isOpen);
                }
                if (label) {
                    label.textContent = isOpen
                        ? `Sembunyikan rincian ${noun} (${count.toLocaleString('id-ID')} catatan)`
                        : `Lihat rincian ${noun} (${count.toLocaleString('id-ID')} catatan)`;
                }
            };

            syncCollapse('financeToggleIncomeList', 'financeIncomeCollapse', 'financeIncomeSummaryText', this.incomeListOpen, incomes.length, 'pemasukan');
            syncCollapse('financeToggleExpenseList', 'financeExpenseCollapse', 'financeExpenseSummaryText', this.expenseListOpen, outgoing.length, 'pengeluaran');
        },

        getReceivables() {
            const paidBySale = new Map();
            this.payments.forEach(payment => {
                const key = String(payment.sale_id);
                paidBySale.set(key, (paidBySale.get(key) || 0) + paymentFlow(payment));
            });
            return this.sales.filter(sale => !sale.cancelled_at).map(sale => ({
                sale,
                balance: Math.max(0, (Number(sale.total) || 0) - (paidBySale.get(String(sale.id)) || 0))
            })).filter(item => item.balance > 0);
        },

        setText(id, value) {
            const element = document.getElementById(id);
            if (element) element.textContent = value;
        },

        showMessage(text, isError = false) {
            const element = document.getElementById('financeMessage');
            if (!element) return;
            element.textContent = text || '';
            element.classList.toggle('is-error', Boolean(isError));
                    },

        async saveExpense(event) {
            event.preventDefault();
            const client = getClient();
            const form = event.currentTarget;
            const message = document.getElementById('financeFormMessage');
            const submitButton = form.querySelector('button[type="submit"]');
            if (!client) {
                if (message) message.textContent = 'Koneksi Supabase tidak tersedia.';
                return;
            }
            if (!form.reportValidity()) return;

            const formData = new FormData(form);
            const amount = Number(formData.get('amount'));
            const accountId = String(formData.get('account_id') || '');
            if (!Number.isFinite(amount) || amount <= 0) {
                if (message) message.textContent = 'Nominal harus lebih besar dari nol.';
                return;
            }
            if (kind === 'payment') {
                const paymentMethod = String(form.elements.payment_method?.value || '').trim().toLowerCase();
                accountId = PAYMENT_ACCOUNT_BY_METHOD[paymentMethod] || '';
                if (!accountId) {
                    if (message) message.textContent = 'Metode pembayaran harus Tunai atau Transfer bank sesuai trigger database.';
                    return;
                }
                const accountSelect = document.getElementById('financeEditAccount');
                if (accountSelect) accountSelect.value = accountId;
            }
            if (!this.accounts.some(account => String(account.id) === accountId)) {
                if (message) message.textContent = 'Pilih akun keuangan yang aktif.';
                return;
            }

            const expenseDate = String(formData.get('expense_date') || getToday());
            if (expenseDate < BOOKKEEPING_START_DATE) {
                if (message) {
                    message.textContent = 'Pengeluaran hanya dapat dicatat mulai 1 Desember 2026.';
                }
                return;
            }
            const datePart = expenseDate.replaceAll('-', '');
            const record = {
                expense_number: `EXP-${datePart}-${Date.now().toString().slice(-6)}`,
                expense_date: expenseDate,
                account_id: accountId,
                description: String(formData.get('description') || '').trim(),
                amount,
                payment_method: formData.get('payment_method') || 'cash',
                payment_status: formData.get('payment_status'),
                notes: String(formData.get('notes') || '').trim() || null
            };

            if (submitButton) submitButton.disabled = true;
            if (message) message.textContent = 'Menyimpan pengeluaran...';
            try {
                const categoryId = await this.ensureCategory('expense', formData.get('category'));
                if (this.categoriesReady) record.category_id = categoryId;
                const { error } = await client.from('expenses').insert(record);
                if (error) throw error;

                form.reset();
                const dateInput = form.querySelector('[name="expense_date"]');
                if (dateInput) dateInput.value = getToday();
                if (message) message.textContent = 'Pengeluaran berhasil dicatat.';
                await this.init();
                const currentForm = document.getElementById('financeExpenseForm');
                if (currentForm) currentForm.hidden = false;
                this.setText('financeToggleExpense', 'Tutup formulir');
                if (message) message.textContent = 'Pengeluaran berhasil dicatat.';
            } catch (error) {
                console.error('Gagal menyimpan pengeluaran:', error);
                if (message) message.textContent = 'Gagal menyimpan pengeluaran: ' + error.message;
            } finally {
                if (submitButton) submitButton.disabled = false;
            }
        },

        async saveManualIncome(event) {
            event.preventDefault();
            const client = getClient();
            const form = event.currentTarget;
            const message = document.getElementById('financeIncomeFormMessage');
            const submitButton = form.querySelector('button[type="submit"]');
            if (!client) {
                if (message) message.textContent = 'Koneksi Supabase tidak tersedia.';
                return;
            }
            if (!form.reportValidity()) return;

            const formData = new FormData(form);
            const amount = Number(formData.get('amount'));
            const accountId = String(formData.get('account_id') || '');
            if (!Number.isFinite(amount) || amount <= 0) {
                if (message) message.textContent = 'Nominal harus lebih besar dari nol.';
                return;
            }
            if (!this.accounts.some(account => String(account.id) === accountId)) {
                if (message) message.textContent = 'Pilih akun tujuan yang aktif.';
                return;
            }

            const incomeDate = String(formData.get('income_date') || getToday());
            if (incomeDate < BOOKKEEPING_START_DATE) {
                if (message) {
                    message.textContent = 'Pemasukan manual hanya dapat dicatat mulai 1 Desember 2026.';
                }
                return;
            }
            const record = {
                income_number: `INC-${incomeDate.replaceAll('-', '')}-${Date.now()}`,
                income_date: incomeDate,
                account_id: accountId,
                description: String(formData.get('description') || '').trim(),
                amount,
                payment_method: formData.get('payment_method') || 'cash',
                notes: String(formData.get('notes') || '').trim() || null
            };

            if (submitButton) submitButton.disabled = true;
            if (message) message.textContent = 'Menyimpan pemasukan...';
            try {
                const categoryId = await this.ensureCategory('income', formData.get('category'));
                if (this.categoriesReady) record.category_id = categoryId;
                const { error } = await client.from('income_entries').insert(record);
                if (error) throw error;

                form.reset();
                const dateInput = form.querySelector('[name="income_date"]');
                if (dateInput) dateInput.value = getToday();
                await this.init();
                const currentForm = document.getElementById('financeIncomeForm');
                if (currentForm) currentForm.hidden = false;
                this.setText('financeToggleIncome', 'Tutup formulir');
                const currentMessage = document.getElementById('financeIncomeFormMessage');
                if (currentMessage) currentMessage.textContent = 'Pemasukan berhasil dicatat.';
            } catch (error) {
                console.error('Gagal mencatat pemasukan manual:', error);
                if (message) message.textContent = 'Pemasukan gagal dicatat: ' + error.message;
            } finally {
                if (submitButton) submitButton.disabled = false;
            }
        },

        async saveOpeningBalance(form) {
            const client = getClient();
            const accountId = String(form.dataset.accountId || '');
            const input = form.querySelector('[name="opening_balance"]');
            const submitButton = form.querySelector('button[type="submit"]');
            const openingBalance = Number(input?.value);

            if (!client) {
                this.showMessage('Koneksi Supabase tidak tersedia.', true);
                return;
            }

            if (!accountId || !Number.isFinite(openingBalance) || openingBalance < 0) {
                this.showMessage('Masukkan saldo awal yang valid dan tidak kurang dari nol.', true);
                return;
            }

            if (getToday() < BOOKKEEPING_START_DATE) {
                this.showMessage(
                    'Saldo awal pembukuan baru dapat ditetapkan mulai 1 Desember 2026.',
                    true
                );
                return;
            }

            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = 'Menyimpan...';
            }

            try {
                const { data, error } = await client
                    .from('financial_accounts')
                    .update({
                        opening_balance: openingBalance,
                        opening_balance_date: BOOKKEEPING_START_DATE
                    })
                    .eq('id', accountId)
                    .select('id,opening_balance,opening_balance_date')
                    .maybeSingle();

                if (error) throw error;

                if (!data) {
                    throw new Error(
                        'Saldo tidak berubah. Pastikan akun Anda memiliki izin untuk mengubah saldo.'
                    );
                }

                this.accounts = this.accounts.map(account =>
                    String(account.id) === accountId
                        ? {
                            ...account,
                            opening_balance: data.opening_balance,
                            opening_balance_date: data.opening_balance_date
                        }
                        : account
                );

                this.renderAccounts();
                this.showMessage(
                    `Saldo awal ${BOOKKEEPING_START_DATE} berhasil disimpan.`
                );

            } catch (error) {
                console.error('Gagal memperbarui saldo awal:', error);
                this.showMessage(
                    'Saldo awal gagal diperbarui: ' + (error.message || error),
                    true
                );

                if (submitButton) {
                    submitButton.disabled = false;
                    submitButton.textContent = 'Simpan saldo awal';
                }
            }
        },

        renderAccounts() {
            const container = document.getElementById('financeAccounts');
            if (!container) return;

            this.setText(
                'financeAccountCount',
                `${this.accounts.length.toLocaleString('id-ID')} akun aktif`
            );

            const accountCards = this.accounts.map(account => {
                const opening = Number(account.opening_balance) || 0;

                const openingDate = dateKey(account.opening_balance_date)
                    || BOOKKEEPING_START_DATE;

                // Pembayaran hanya dihitung sejak tanggal saldo awal akun.
                const accountPayments = this.payments.filter(payment =>
                    String(payment.financial_account_id || '') === String(account.id) &&
                    dateKey(payment.payment_date) >= openingDate
                );

                const paymentIncome = accountPayments.reduce(
                    (sum, payment) => sum + paymentFlow(payment),
                    0
                );

                // Pemasukan manual setelah tanggal saldo awal.
                const manualIncome = this.manualIncomes
                    .filter(item =>
                        String(item.account_id || '') === String(account.id) &&
                        dateKey(item.income_date) >= openingDate
                    )
                    .reduce(
                        (sum, item) => sum + Math.abs(Number(item.amount) || 0),
                        0
                    );

                // Hanya pengeluaran yang sudah dibayar yang mengurangi saldo.
                const expenses = this.expenses
                    .filter(expense =>
                        String(expense.account_id || '') === String(account.id) &&
                        isPaid(expense.payment_status) &&
                        dateKey(expense.expense_date) >= openingDate
                    )
                    .reduce(
                        (sum, expense) => sum + Math.abs(Number(expense.amount) || 0),
                        0
                    );

                const income = paymentIncome + manualIncome;
                const balance = opening + income - expenses;

                return `
                    <article class="finance-account-card ${balance < 0 ? 'is-negative' : ''}">
                        <div class="finance-account-top">
                            <span class="finance-account-icon">
                                ${escapeHTML((account.account_name || 'A').slice(0, 1).toUpperCase())}
                            </span>
                            <div>
                                <strong>${escapeHTML(account.account_name || 'Akun keuangan')}</strong>
                                <small>${escapeHTML(account.account_type || account.bank_name || 'Akun aktif')}</small>
                            </div>
                        </div>

                        <span class="finance-account-balance-label">Saldo berjalan</span>
                        <strong class="finance-account-balance">
                            ${escapeHTML(money(balance))}
                        </strong>

                        <div class="finance-account-breakdown">
                            <span>Saldo awal <b>${escapeHTML(money(opening))}</b></span>
                            <span>Uang masuk <b>${escapeHTML(money(income))}</b></span>
                            <span>Uang keluar <b>${escapeHTML(money(expenses))}</b></span>
                        </div>

                        <small class="finance-account-date">
                            Saldo awal per ${escapeHTML(formatDate(openingDate))}
                        </small>

                        <button
                            type="button"
                            class="finance-opening-toggle"
                            data-finance-edit-opening="${escapeHTML(account.id)}">
                            Ubah saldo awal
                        </button>

                        <details class="finance-fund-history">
                            <summary>Lihat riwayat</summary>
                            <div class="finance-fund-allocation-list">${this.renderAccountMovementList(account, openingDate)}</div>
                        </details>

                        <form
                            class="finance-opening-form"
                            data-account-id="${escapeHTML(account.id)}"
                            hidden>

                            <label>
                                Saldo awal per 1 Desember 2026 (Rp)
                                <input
                                    type="number"
                                    name="opening_balance"
                                    min="0"
                                    step="1"
                                    value="${escapeHTML(opening)}"
                                    required>
                            </label>

                            <small>
                                Masukkan saldo aktual akun pada awal pembukuan.
                                Transaksi sebelum 1 Desember tidak akan dihitung dalam saldo berjalan baru.
                            </small>

                            <div class="finance-opening-actions">
                                <button
                                    type="button"
                                    class="finance-opening-cancel"
                                    data-finance-opening-cancel>
                                    Batal
                                </button>

                                <button type="submit" class="finance-opening-save">
                                    Simpan saldo awal
                                </button>
                            </div>
                        </form>
                    </article>
                `;
            });

            container.innerHTML = accountCards.length
                ? `<div class="finance-account-grid">${accountCards.join('')}</div>`
                : '<p class="finance-empty">Belum ada akun keuangan aktif.</p>';

            // Pembayaran yang belum memiliki akun tujuan tetap ditampilkan terpisah.
            const unallocated = this.payments
                .filter(payment =>
                    !payment.financial_account_id &&
                    dateKey(payment.payment_date) >= BOOKKEEPING_START_DATE
                )
                .reduce(
                    (sum, payment) => sum + paymentFlow(payment),
                    0
                );

            const unallocatedContainer =
                document.getElementById('financeUnallocatedIncome');

            if (unallocatedContainer) {
                unallocatedContainer.innerHTML = unallocated
                    ? `
                        <span>Arus pembayaran sejak 1 Desember yang belum dialokasikan ke akun</span>
                        <strong>${escapeHTML(money(unallocated))}</strong>
                    `
                    : '';
            }
        },

        renderHistory() {
            const tbody = document.getElementById('financeHistory');
            if (!tbody) return;

            const range = this.getRange();
            const search = String(
                document.getElementById('financeHistorySearch')?.value || ''
            ).trim().toLocaleLowerCase('id');

            const typeFilter = document.getElementById('financeTypeFilter')?.value || 'all';
            const accountFilter = document.getElementById('financeAccountFilter')?.value || 'all';
            const categoryFilter = document.getElementById('financeCategoryFilter')?.value || 'all';

            const accountMap = new Map(
                this.accounts.map(account => [
                    String(account.id),
                    account.account_name
                ])
            );

            const saleMap = new Map(
                this.sales.map(sale => [
                    String(sale.id),
                    sale
                ])
            );

            const rows = [
                ...this.payments.map(payment => {
                    const sale = saleMap.get(String(payment.sale_id));
                    const refund = isRefund(payment);
                    const isDp = !refund && String(payment.payment_type || '').trim().toLowerCase() === 'dp';
                    const settlement = !refund && !isDp && isSettlementPayment(payment);
                    const pelunasanCat = settlement
                        ? this.categories.find(c => c.kind === 'income' && nameKey(c.name) === 'pelunasan')
                        : null;
                    const dpCat = isDp
                        ? this.categories.find(c => c.kind === 'income' && nameKey(c.name) === 'dp')
                        : null;
                    const customerName = normalizeName(sale?.customers?.full_name || '');
                    const dpDescription = customerName ? `DP ${customerName}` : 'DP pelanggan';

                    return {
                        date: payment.payment_date,
                        createdAt: payment.created_at,
                        direction: refund ? 'expense' : 'income',
                        type: refund ? 'Pengembalian dana' : (isDp ? 'Uang muka' : (settlement ? 'Pelunasan' : paymentTypeLabel(payment.payment_type))),
                        reference: payment.reference_number || sale?.sale_number || '—',
                        description: isDp ? dpDescription : (payment.notes || sale?.sale_number || 'Pembayaran pelanggan'),
                        accountId: payment.financial_account_id
                            ? String(payment.financial_account_id)
                            : 'unassigned',
                        account: accountMap.get(String(payment.financial_account_id))
                            || 'Belum dialokasikan',
                        method: methodLabel(payment.payment_method),
                        status: refund ? 'Pengembalian dana' : 'Tercatat',
                        isSettlement: settlement,
                        categoryKey: refund
                            ? SYSTEM_REFUND
                            : (isDp
                                ? (dpCat ? String(dpCat.id) : SYSTEM_PAYMENT)
                                : (settlement
                                    ? (pelunasanCat ? String(pelunasanCat.id) : 'sys:settlement')
                                    : SYSTEM_PAYMENT)),
                        category: isDp ? 'DP' : (settlement ? 'Pelunasan' : ''),
                        source: 'payment',
                        id: payment.id,
                        amount: paymentFlow(payment),
                        paid: true
                    };
                }),

                ...this.manualIncomes.map(income => ({
                    date: income.income_date,
                    createdAt: income.created_at,
                    direction: 'income',
                    type: 'Pemasukan manual',
                    reference: income.income_number || '—',
                    description: income.description || income.notes || 'Pemasukan manual',
                    accountId: income.account_id
                        ? String(income.account_id)
                        : 'unassigned',
                    account: accountMap.get(String(income.account_id))
                        || 'Akun tidak aktif / tidak diketahui',
                    method: methodLabel(income.payment_method),
                    status: 'Tercatat',
                    source: 'income',
                    id: income.id,
                    categoryKey: income.category_id ? String(income.category_id) : 'none',
                    category: this.categoryName(income.category_id),
                    amount: Math.abs(Number(income.amount) || 0),
                    paid: true
                })),

                ...this.expenses.map(expense => {
                    const paid = isPaid(expense.payment_status);

                    return {
                        date: expense.expense_date,
                        createdAt: expense.created_at,
                        direction: 'expense',
                        type: 'Pengeluaran',
                        reference: expense.expense_number || '—',
                        description: expense.description || expense.notes || '—',
                        accountId: expense.account_id
                            ? String(expense.account_id)
                            : 'unassigned',
                        account: accountMap.get(String(expense.account_id))
                            || 'Akun tidak aktif / tidak diketahui',
                        method: methodLabel(expense.payment_method),
                        status: paid ? 'Dibayar' : 'Belum dibayar',
                        source: 'expense',
                        id: expense.id,
                        categoryKey: expense.category_id ? String(expense.category_id) : 'none',
                        category: this.categoryName(expense.category_id),
                        amount: paid
                            ? -Math.abs(Number(expense.amount) || 0)
                            : 0,
                        paid
                    };
                })
            ]
                .filter(row => insideRange(row.date, range.start, range.end))
                .filter(row => typeFilter === 'all' || row.direction === typeFilter)
                .filter(row => accountFilter === 'all' || row.accountId === accountFilter)
                .filter(row => {
                    if (categoryFilter === 'all') return true;
                    if (row.categoryKey === categoryFilter) return true;
                    const selectedCat = this.categories.find(c => String(c.id) === String(categoryFilter));
                    const isPelunasanFilter = categoryFilter === 'sys:settlement' ||
                        (selectedCat && nameKey(selectedCat.name) === 'pelunasan');
                    if (isPelunasanFilter && (row.isSettlement || nameKey(row.category) === 'pelunasan')) {
                        return true;
                    }
                    return false;
                })
                .filter(row => !search || [
                    row.type,
                    row.reference,
                    row.description,
                    row.category,
                    row.account,
                    row.method,
                    row.status
                ].join(' ').toLocaleLowerCase('id').includes(search))
                .sort((a, b) => {
                    const dateCmp = dateKey(b.date).localeCompare(dateKey(a.date));
                    if (dateCmp !== 0) return dateCmp;
                    const timeA = new Date(a.createdAt || a.date).getTime() || 0;
                    const timeB = new Date(b.createdAt || b.date).getTime() || 0;
                    return timeB - timeA;
                });

            this.currentRange = { ...range };
            this.setText('financeHistorySubtitle', `${formatDate(range.start)} – ${formatDate(range.end)} · ${rows.length.toLocaleString('id-ID')} catatan`);

            if (!rows.length) {
                tbody.innerHTML = `<tr><td colspan="5" class="finance-empty-cell">Tidak ada catatan yang cocok dengan periode dan filter.</td></tr>`;
                this.renderHistoryPagination(0);
                return;
            }

            const pageCount = Math.max(1, Math.ceil(rows.length / this.historyPageSize));
            this.historyPage = Math.min(Math.max(1, this.historyPage), pageCount);
            const startIndex = (this.historyPage - 1) * this.historyPageSize;
            const pageRows = rows.slice(startIndex, startIndex + this.historyPageSize);

            tbody.innerHTML = pageRows.map(row => {
                const amountClass = row.amount < 0
                    ? 'is-negative'
                    : row.amount > 0
                        ? 'is-positive'
                        : '';

                const amountLabel = !row.paid && row.direction === 'expense'
                    ? 'Belum dibayar'
                    : `${row.amount < 0 ? '− ' : row.amount > 0 ? '+ ' : ''}${money(Math.abs(row.amount))}`;

                const statusClass = !row.paid && row.direction === 'expense'
                    ? 'is-pending'
                    : row.direction === 'income'
                        ? 'is-income'
                        : 'is-expense';

                const categoryTag = row.category
                    ? `<span class="fin-tag">${escapeHTML(row.category)}</span>`
                    : '';
                const actions = row.source
                    ? `<div class="fin-kebab-wrap">
                            <button type="button" class="fin-kebab" data-finance-menu aria-haspopup="true" aria-expanded="false" aria-label="Aksi untuk ${escapeHTML(row.description)}">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
                            </button>
                            <div class="fin-menu" role="menu" hidden>
                                <button type="button" role="menuitem" data-finance-edit="${row.source}:${escapeHTML(row.id)}">Edit</button>
                                ${row.source === 'payment' ? '' : `<button type="button" role="menuitem" class="is-danger" data-finance-delete="${row.source}:${escapeHTML(row.id)}">Hapus</button>`}
                            </div>
                        </div>`
                    : '';

                return `
                    <tr>
                        <td class="fin-muted">${escapeHTML(formatDate(row.date))}</td>
                        <td>${escapeHTML(row.description)}<small>${categoryTag}${escapeHTML(row.type)}${row.reference && row.reference !== '—' ? ' · ' + escapeHTML(row.reference) : ''}</small></td>
                        <td class="fin-muted">${escapeHTML(row.account)}<small>${escapeHTML(row.method)}</small></td>
                        <td class="numeric ${amountClass} ${!row.paid && row.direction === 'expense' ? 'is-pending' : ''}">${escapeHTML(amountLabel)}</td>
                        <td class="fin-actions">${actions}</td>
                    </tr>
                `;
            }).join('');

            this.renderHistoryPagination(rows.length);
        },

        renderHistoryPagination(total) {
            const tbody = document.getElementById('financeHistory');
            const wrapper = tbody?.closest('.finance-table-wrap');
            if (!wrapper) return;

            let pager = wrapper.querySelector('#financeHistoryPagination');

            if (!pager) {
                pager = document.createElement('div');
                pager.id = 'financeHistoryPagination';
                pager.className = 'finance-history-pagination';
                wrapper.appendChild(pager);
            }

            const size = this.historyPageSize;
            const pages = Math.max(1, Math.ceil(total / size));
            const page = Math.min(Math.max(1, this.historyPage), pages);

            this.historyPage = page;

            if (total <= size) {
                pager.innerHTML = '';
                return;
            }

            const start = (page - 1) * size;

            const buttons = [
                `<button type="button" data-finance-history-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Sebelumnya</button>`
            ];

            for (let n = 1; n <= pages; n++) {
                if (
                    pages > 7 &&
                    n > 2 &&
                    n < pages - 1 &&
                    Math.abs(n - page) > 1
                ) {
                    if (n === 3 || n === pages - 2) {
                        buttons.push('<span>…</span>');
                    }
                    continue;
                }

                buttons.push(`
                    <button
                        type="button"
                        data-finance-history-page="${n}"
                        class="${n === page ? 'is-active' : ''}">
                        ${n}
                    </button>
                `);
            }

            buttons.push(`
                <button
                    type="button"
                    data-finance-history-page="${page + 1}"
                    ${page >= pages ? 'disabled' : ''}>
                    Berikutnya
                </button>
            `);

            pager.innerHTML = `
                <span>
                    Menampilkan ${start + 1}–${Math.min(start + size, total)}
                    dari ${total.toLocaleString('id-ID')} catatan
                </span>
                <div>${buttons.join('')}</div>
            `;
        },

        // ---------------------------------------------------
        // Menu aksi baris riwayat
        // ---------------------------------------------------
        closeRowMenus() {
            document.querySelectorAll('.gm-finance .fin-menu').forEach(menu => {
                menu.hidden = true;
                menu.parentElement?.querySelector('[data-finance-menu]')?.setAttribute('aria-expanded', 'false');
            });
        },

        toggleRowMenu(button) {
            const menu = button.parentElement?.querySelector('.fin-menu');
            if (!menu) return;
            const willOpen = menu.hidden;
            this.closeRowMenus();
            if (!willOpen) return;

            menu.hidden = false;
            window.__gmFinanceMenuOpenedAt = Date.now();
            button.setAttribute('aria-expanded', 'true');

            // Posisi tetap agar tidak terpotong oleh tabel yang bisa digulir.
            const rect = button.getBoundingClientRect();
            const width = menu.offsetWidth || 140;
            const height = menu.offsetHeight || 90;
            const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
            const top = rect.bottom + height + 8 > window.innerHeight
                ? Math.max(8, rect.top - height - 4)
                : rect.bottom + 4;
            menu.style.left = left + 'px';
            menu.style.top = top + 'px';
            menu.querySelector('button')?.focus({ preventScroll: true });
        },

        // ---------------------------------------------------
        // Konfirmasi
        // ---------------------------------------------------
        confirmAction({ title, text, okLabel = 'Hapus' }) {
            const dialog = document.getElementById('financeConfirmDialog');
            if (!dialog) return Promise.resolve(window.confirm(text));
            this.setText('financeConfirmTitle', title);
            this.setText('financeConfirmText', text);
            this.setText('financeConfirmOk', okLabel);
            dialog.returnValue = '';
            return new Promise(resolve => {
                dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
                dialog.showModal();
            });
        },

        // ---------------------------------------------------
        // Edit catatan manual
        // ---------------------------------------------------
        findRecord(kind, id) {
            const list = kind === 'income'
                ? this.manualIncomes
                : kind === 'expense'
                    ? this.expenses
                    : kind === 'payment'
                        ? this.payments
                        : [];
            return list.find(record => String(record.id) === String(id)) || null;
        },

        openEdit(kind, id) {
            const record = this.findRecord(kind, id);
            const dialog = document.getElementById('financeEditDialog');
            const form = document.getElementById('financeEditForm');
            if (!record || !dialog || !form) return;

            this.editing = { kind, id: String(id) };
            const isPayment = kind === 'payment';
            this.setText('financeEditTitle', isPayment ? 'Edit pembayaran dari Struk' : (kind === 'income' ? 'Edit pemasukan' : 'Edit pengeluaran'));

            const accountSelect = document.getElementById('financeEditAccount');
            if (accountSelect) {
                const current = String(isPayment ? record.financial_account_id || '' : record.account_id || '');
                const paymentMethod = String(record.payment_method || 'cash').trim().toLowerCase();
                const triggerAccountId = PAYMENT_ACCOUNT_BY_METHOD[paymentMethod] || current;
                accountSelect.innerHTML = '<option value="">Pilih akun</option>' + this.accounts.map(account =>
                    `<option value="${escapeHTML(account.id)}">${escapeHTML(account.account_name)}</option>`
                ).join('');
                accountSelect.value = this.accounts.some(account => String(account.id) === triggerAccountId)
                    ? triggerAccountId
                    : (this.accounts.some(account => String(account.id) === current) ? current : '');
                // Trigger database menentukan akun dari metode; jangan izinkan pilihan yang bertentangan.
                accountSelect.disabled = isPayment;
            }

            const list = document.getElementById('financeEditCategoryList');
            if (list) {
                list.innerHTML = isPayment ? '' : this.categoriesOf(kind)
                    .map(category => `<option value="${escapeHTML(category.name)}"></option>`).join('');
            }

            form.elements.date.value = dateKey(isPayment ? record.payment_date : (kind === 'income' ? record.income_date : record.expense_date));
            form.elements.amount.value = Math.abs(Number(record.amount) || 0);
            form.elements.description.value = isPayment
                ? ''
                : (record.description || '');
            const descriptionField = form.elements.description.closest('label');
            if (descriptionField) descriptionField.hidden = isPayment;
            // Field yang disembunyikan tidak boleh tetap menjadi syarat validasi form.
            form.elements.description.required = !isPayment;
            form.elements.description.disabled = isPayment;
            const statusField = document.getElementById('financeEditStatusField');
            if (statusField) statusField.hidden = kind !== 'expense';
            form.elements.payment_status.required = kind === 'expense';
            form.elements.payment_status.disabled = kind !== 'expense';
            form.elements.category.value = isPayment
                ? (String(record.payment_type || '').toLowerCase() === 'dp'
                    ? 'DP'
                    : (['settlement', 'pelunasan', 'lunas'].includes(String(record.payment_type || '').toLowerCase())
                        ? 'Pelunasan'
                        : (record.payment_type || '')))
                : this.categoryName(record.category_id);
            // Untuk pembayaran Struk, kategori mengikuti payment_type. Input tetap aktif.
            form.elements.category.disabled = !isPayment && !this.categoriesReady;
            const methodField = document.getElementById('financeEditMethodField');
            if (methodField) methodField.hidden = !isPayment;
            if (isPayment && form.elements.payment_method) {
                const currentMethod = String(record.payment_method || 'cash').trim().toLowerCase();
                form.elements.payment_method.value = currentMethod;
                const mappedAccount = PAYMENT_ACCOUNT_BY_METHOD[currentMethod];
                if (accountSelect && mappedAccount && this.accounts.some(account => String(account.id) === mappedAccount)) {
                    accountSelect.value = mappedAccount;
                }
            }
            if (kind === 'expense') {
                form.elements.payment_status.value = isPaid(record.payment_status) ? 'paid' : 'unpaid';
            }
            this.setText('financeEditMessage', '');

            dialog.showModal();
            (isPayment ? form.elements.category : form.elements.description).focus();
        },

        async saveEdit(form) {
            const client = getClient();
            const message = document.getElementById('financeEditMessage');
            const submitButton = form.querySelector('button[type="submit"]');
            const editing = this.editing;
            if (!client || !editing) {
                if (message) message.textContent = 'Form edit belum siap. Tutup lalu buka kembali edit transaksi.';
                return;
            }

            const { kind, id } = editing;
            if (!form.reportValidity()) return;
            const amount = Number(form.elements.amount.value);
            const date = String(form.elements.date.value || '');
            let accountId = String(form.elements.account_id.value || '');
            const description = String(form.elements.description.value || '').trim();
            const paymentCategory = normalizeName(form.elements.category.value);

            if (!Number.isFinite(amount) || amount <= 0) {
                if (message) message.textContent = 'Nominal harus lebih besar dari nol.';
                return;
            }
            if (!this.accounts.some(account => String(account.id) === accountId)) {
                if (message) message.textContent = 'Pilih akun keuangan yang aktif.';
                return;
            }
            if (date < BOOKKEEPING_START_DATE) {
                if (message) message.textContent = 'Tanggal hanya dapat dipilih mulai 1 Desember 2026.';
                return;
            }
            if (date > getToday()) {
                if (message) message.textContent = 'Tanggal tidak boleh melewati hari ini.';
                return;
            }

            if (submitButton) submitButton.disabled = true;
            if (message) message.textContent = 'Menyimpan perubahan...';
            try {
                let table;
                let patch;
                if (kind === 'payment') {
                    // Pembayaran Struk tetap terhubung ke sale_id. Kategori pembayaran
                    // disimpan pada payment_type (mis. DP / Pelunasan), tanpa mengubah notes.
                    const normalizedCategory = nameKey(paymentCategory);
                    let paymentType = paymentCategory || 'payment';
                    if (normalizedCategory === 'dp' || normalizedCategory === 'uang muka') paymentType = 'dp';
                    else if (normalizedCategory === 'pelunasan' || normalizedCategory === 'lunas') paymentType = 'settlement';
                    else if (normalizedCategory === 'cicilan') paymentType = 'installment';
                    patch = {
                        payment_date: date,
                        amount,
                        financial_account_id: accountId,
                        payment_method: form.elements.payment_method.value,
                        payment_type: paymentType
                    };
                    table = 'payments';
                } else {
                    patch = kind === 'income'
                        ? { income_date: date, account_id: accountId, amount, description }
                        : {
                            expense_date: date,
                            account_id: accountId,
                            amount,
                            description,
                            payment_status: form.elements.payment_status.value
                        };

                    if (this.categoriesReady) {
                        patch.category_id = await this.ensureCategory(kind, form.elements.category.value);
                    }
                    table = kind === 'income' ? 'income_entries' : 'expenses';
                }

                // Jangan memakai .select() pada UPDATE: kebijakan SELECT/RLS dapat membuat
                // Supabase mengembalikan data kosong walaupun UPDATE berhasil.
                const { error } = await client
                    .from(table)
                    .update(patch)
                    .eq('id', id);

                if (error) throw error;

                if (kind === 'payment') {
                    // Verifikasi langsung ke baris pembayaran yang sama. Jangan memakai
                    // cache hasil refreshAll karena dapat tertinggal / terfilter.
                    const { data: verifiedPayment, error: verifyError } = await client
                        .from('payments')
                        .select('id, payment_date, amount, financial_account_id, payment_method, payment_type')
                        .eq('id', id)
                        .maybeSingle();

                    if (verifyError) throw verifyError;
                    if (!verifiedPayment) {
                        throw new Error('Pembayaran tidak ditemukan setelah disimpan. Periksa izin SELECT dan UPDATE pada tabel payments (RLS).');
                    }

                    const matches =
                        dateKey(verifiedPayment.payment_date) === date &&
                        Math.abs(Number(verifiedPayment.amount) || 0) === amount &&
                        String(verifiedPayment.financial_account_id || '') === accountId &&
                        String(verifiedPayment.payment_method || '') === String(patch.payment_method || '') &&
                        String(verifiedPayment.payment_type || '') === String(patch.payment_type || '');

                    if (!matches) {
                        throw new Error('Data pembayaran masih berbeda dari perubahan yang dimasukkan. Periksa policy UPDATE atau trigger pada tabel payments.');
                    }
                } else {
                    await this.refreshAll();
                    const updatedRecord = this.findRecord(kind, id);
                    const saved = updatedRecord &&
                        Math.abs(Number(updatedRecord.amount) || 0) === amount &&
                        dateKey(kind === 'income' ? updatedRecord.income_date : updatedRecord.expense_date) === date &&
                        String(updatedRecord.account_id || '') === accountId;
                    if (!saved) {
                        throw new Error('Data belum berubah. Periksa izin UPDATE pada tabel ' + table + ' (RLS Supabase) untuk akun yang sedang login.');
                    }
                }

                document.getElementById('financeEditDialog')?.close();
                this.editing = null;
                await this.refreshAll();
                this.showMessage(kind === 'payment' ? 'Pembayaran Struk berhasil diperbarui.' : 'Catatan berhasil diperbarui.');
            } catch (error) {
                console.error('Gagal memperbarui catatan:', error);
                if (message) message.textContent = 'Gagal menyimpan: ' + (error.message || error);
            } finally {
                if (submitButton) submitButton.disabled = false;
            }
        },

        // ---------------------------------------------------
        // Hapus catatan manual
        // ---------------------------------------------------
        async deleteRecord(kind, id) {
            const record = this.findRecord(kind, id);
            const client = getClient();
            if (!record || !client) return;

            const label = record.description || (kind === 'income' ? 'pemasukan ini' : 'pengeluaran ini');
            const confirmed = await this.confirmAction({
                title: kind === 'income' ? 'Hapus pemasukan?' : 'Hapus pengeluaran?',
                text: `“${label}” sebesar ${money(record.amount)} akan dihapus dan saldo akun dihitung ulang. Tindakan ini tidak bisa dibatalkan.`
            });
            if (!confirmed) return;

            try {
                const table = kind === 'income' ? 'income_entries' : 'expenses';
                const { data, error } = await client
                    .from(table)
                    .delete()
                    .eq('id', id)
                    .select('id');

                if (error) throw error;
                if (!data || !data.length) {
                    throw new Error('Catatan tidak terhapus. Pastikan akun Anda memiliki izin untuk menghapus catatan.');
                }

                await this.refreshAll();
                this.showMessage('Catatan berhasil dihapus.');
            } catch (error) {
                console.error('Gagal menghapus catatan:', error);
                this.showMessage('Gagal menghapus: ' + (error.message || error), true);
            }
        },

        // ---------------------------------------------------
        // Kelola kategori
        // ---------------------------------------------------
        openCategoryManager(kind) {
            const dialog = document.getElementById('financeCategoryDialog');
            if (!dialog) return;
            this.manageKind = kind === 'income' ? 'income' : 'expense';
            this.renamingCategoryId = null;
            this.setText('financeCategoryTitle', this.manageKind === 'income' ? 'Kelola kategori pemasukan' : 'Kelola kategori pengeluaran');
            this.setText('financeCategoryMessage', '');
            document.getElementById('financeCategoryAddForm')?.reset();
            this.renderCategoryManager();
            if (!dialog.open) dialog.showModal();
            if (!this.categoriesReady) {
                this.setText('financeCategoryMessage', 'Kategori belum aktif di database. Jalankan kategori_keuangan.sql terlebih dahulu.');
            }
        },

        renderCategoryManager() {
            const list = document.getElementById('financeCategoryList');
            if (!list) return;
            const categories = this.categoriesOf(this.manageKind);
            if (!categories.length) {
                list.innerHTML = '<li class="fin-cat-empty">Belum ada kategori. Tambahkan yang pertama di atas.</li>';
                return;
            }
            list.innerHTML = categories.map(category => {
                const id = escapeHTML(category.id);
                if (String(category.id) === String(this.renamingCategoryId)) {
                    return `<li><form class="fin-cat-rename" data-category-id="${id}">
                        <input type="text" name="name" value="${escapeHTML(category.name)}" maxlength="60" aria-label="Nama kategori" autocomplete="off" required>
                        <button type="submit" class="fin-btn is-primary">Simpan</button>
                        <button type="button" class="fin-btn" data-finance-cat-rename-cancel>Batal</button>
                    </form></li>`;
                }
                const used = this.categoryUsage(category);
                return `<li>
                    <div class="fin-cat-name"><strong>${escapeHTML(category.name)}</strong><small>${used.toLocaleString('id-ID')} catatan</small></div>
                    <div class="fin-cat-actions">
                        <button type="button" class="fin-link" data-finance-cat-rename="${id}">Ubah nama</button>
                        <button type="button" class="fin-link is-danger" data-finance-cat-delete="${id}">Hapus</button>
                    </div>
                </li>`;
            }).join('');
        },

        async addCategory(form) {
            const message = document.getElementById('financeCategoryMessage');
            const name = normalizeName(form.elements.namedItem('name').value);
            if (!name) return;
            if (!this.categoriesReady) {
                if (message) message.textContent = 'Kategori belum aktif di database.';
                return;
            }
            if (this.findCategory(this.manageKind, name)) {
                if (message) message.textContent = `Kategori “${name}” sudah ada.`;
                return;
            }
            try {
                await this.ensureCategory(this.manageKind, name);
                form.reset();
                if (message) message.textContent = `Kategori “${name}” ditambahkan.`;
                this.renderCategoryManager();
            } catch (error) {
                console.error('Gagal menambah kategori:', error);
                if (message) message.textContent = 'Gagal menambah kategori: ' + (error.message || error);
            }
        },

        async renameCategory(form) {
            const client = getClient();
            const message = document.getElementById('financeCategoryMessage');
            const id = String(form.dataset.categoryId || '');
            const category = this.categories.find(item => String(item.id) === id);
            const name = normalizeName(form.elements.namedItem('name').value);
            if (!client || !category || !name) return;

            const duplicate = this.categories.find(item =>
                item.kind === category.kind &&
                String(item.id) !== id &&
                nameKey(item.name) === nameKey(name)
            );
            if (duplicate) {
                if (message) message.textContent = `Kategori “${name}” sudah ada.`;
                return;
            }

            try {
                const { data, error } = await client
                    .from('finance_categories')
                    .update({ name })
                    .eq('id', id)
                    .select('*')
                    .maybeSingle();
                if (error) throw error;
                if (!data) throw new Error('Nama tidak berubah. Pastikan akun Anda memiliki izin mengubah kategori.');

                this.categories = this.categories.map(item => String(item.id) === id ? data : item);
                this.renamingCategoryId = null;
                if (message) message.textContent = 'Nama kategori diperbarui.';
                this.populateCategoryControls();
                this.renderCategoryManager();
                this.renderLedgers();
                this.renderHistory();
            } catch (error) {
                console.error('Gagal mengubah kategori:', error);
                if (message) message.textContent = 'Gagal mengubah nama: ' + (error.message || error);
            }
        },

        async deleteCategory(id) {
            const client = getClient();
            const message = document.getElementById('financeCategoryMessage');
            const category = this.categories.find(item => String(item.id) === String(id));
            if (!client || !category) return;

            const used = this.categoryUsage(category);
            const confirmed = await this.confirmAction({
                title: `Hapus kategori “${category.name}”?`,
                text: used
                    ? `${used.toLocaleString('id-ID')} catatan yang memakai kategori ini akan menjadi “${UNCATEGORIZED}”. Catatannya sendiri tidak dihapus.`
                    : 'Kategori ini belum dipakai oleh catatan mana pun.'
            });
            if (!confirmed) return;

            try {
                const { data, error } = await client
                    .from('finance_categories')
                    .delete()
                    .eq('id', id)
                    .select('id');
                if (error) throw error;
                if (!data || !data.length) {
                    throw new Error('Kategori tidak terhapus. Pastikan akun Anda memiliki izin menghapus kategori.');
                }

                const filter = document.getElementById('financeCategoryFilter');
                if (filter && filter.value === String(id)) filter.value = 'all';
                await this.refreshAll();
                if (message) message.textContent = `Kategori “${category.name}” dihapus.`;
            } catch (error) {
                console.error('Gagal menghapus kategori:', error);
                if (message) message.textContent = 'Gagal menghapus kategori: ' + (error.message || error);
            }
        },

        showError(message) {
            const accounts = document.getElementById('financeAccounts');
            const history = document.getElementById('financeHistory');

            if (accounts) {
                const error = document.createElement('p');
                error.className = 'finance-empty';
                error.textContent = message;
                accounts.replaceChildren(error);
            }

            if (history) {
                history.innerHTML = '';
                const row = document.createElement('tr');
                const cell = document.createElement('td');
                cell.colSpan = 5;
                cell.className = 'finance-empty-cell is-error';
                cell.textContent = message;
                row.appendChild(cell);
                history.appendChild(row);
            }
        }
    };

    Finance.UNCATEGORIZED = UNCATEGORIZED;
    Finance.normalizeName = normalizeName;
    Finance.formatMoney = money;
    Finance.formatDate = formatDate;
    Finance.isPaid = isPaid;
    Finance.isRefund = isRefund;
    Finance.paymentFlow = paymentFlow;
    Finance.methodLabel = methodLabel;
    Finance.paymentTypeLabel = paymentTypeLabel;
    Finance.rangeFilter = insideRange;
    Finance.renderBarChart = renderBarChart;
    Finance.renderBreakdown = renderBreakdown;
    Finance.monthLabel = monthLabel;

    window.GMFinance = Finance;
})();