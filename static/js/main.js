// Global application state
let appData = [];
let categories = [];
let expenseChartInstance = null;
let annualChartInstances = [];
let trendChartInstance = null;
let assetPieChartInstance = null;
let assetLineChartInstance = null;
let bankBalanceHistory = [];
let stockBalanceHistory = [];
let currentMonth = new Date().toISOString().slice(0, 7); // 'YYYY-MM'
let currentRecordSort = { key: 'date', dir: 'desc' }; // 記録管理テーブルのデフォルト並び順

// Chart.js Plugin for displaying text in the center of the Doughnut chart
const doughnutCenterText = {
    id: 'doughnutCenterText',
    beforeDatasetsDraw(chart, args, pluginOptions) {
        const { ctx } = chart;
        const { text, color } = pluginOptions;
        if (!text) return;

        // Get the center of the chart area
        const x = (chart.chartArea.left + chart.chartArea.right) / 2;
        const y = (chart.chartArea.top + chart.chartArea.bottom) / 2;

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = pluginOptions.font || 'bold 1.5rem Inter, sans-serif';
        ctx.fillStyle = color || '#1f2937';
        ctx.fillText(text, x, y);
        ctx.restore();
    }
};
Chart.register(doughnutCenterText);
Chart.register(ChartDataLabels);

// Initialize the application
document.addEventListener('DOMContentLoaded', async () => {
    // Setup Month Selector
    const monthSelect = document.getElementById('month-select');
    monthSelect.value = currentMonth;
    monthSelect.addEventListener('change', (e) => {
        currentMonth = e.target.value;
        renderDashboard();
    });

    // Setup record filters listener
    ['filter-month', 'filter-date', 'filter-type', 'filter-category'].forEach(id => {
        document.getElementById(id).addEventListener('change', renderRecordsList);
    });

    // Setup Year Selector for Annual Summary
    const yearSelect = document.getElementById('year-select');
    for (let y = 2024; y <= 2050; y++) {
        const option = document.createElement('option');
        option.value = y;
        option.innerText = y + "年";
        yearSelect.appendChild(option);
    }
    const currentYear = currentMonth.split('-')[0];
    yearSelect.value = currentYear;
    
    // もし現在の年が2024〜2050の範囲外だった場合のフォールバック
    if (yearSelect.value !== currentYear) {
        yearSelect.value = "2026";
    }

    yearSelect.addEventListener('change', (e) => {
        renderStandaloneAnnualSummary(e.target.value);
    });

    // Setup Annual Chart Type Selector
    document.getElementById('annual-chart-type').addEventListener('change', (e) => {
        renderStandaloneAnnualSummary(document.getElementById('year-select').value);
    });

    // Setup navigation
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
            
            e.target.classList.add('active');
            const targetId = e.target.getAttribute('data-target');
            document.getElementById(targetId).classList.add('active');

            if (targetId === 'dashboard') {
                renderDashboard();
            } else if (targetId === 'annual-summary') {
                renderStandaloneAnnualSummary(yearSelect.value);
            } else if (targetId === 'assets') {
                renderAssetsView();
            }
        });
    });

    // Setup forms
    document.getElementById('record-form').addEventListener('submit', saveRecord);
    document.getElementById('category-form').addEventListener('submit', saveCategory);
    document.getElementById('record-category').addEventListener('change', toggleDetailGroup);

    // Initial load
    await fetchData();
    updateFilterCategoryOptions();
    renderDashboard();
    renderRecordsList();
    renderCategoriesList();
    renderAssetsView();
});

function toggleDetailGroup() {
    const categoryId = document.getElementById('record-category').value;
    const catName = getCategoryNameById(categoryId);
    const detailGroup = document.getElementById('record-detail-group');
    if (catName === '積立') {
        detailGroup.style.display = 'block';
    } else {
        detailGroup.style.display = 'none';
        document.getElementById('record-detail').value = '';
    }
}

function getCategoryNameById(id) {
    const cat = categories.find(c => String(c.id) === String(id));
    return cat ? cat.name : '不明';
}

// Fetch Data from APIs
async function fetchData() {
    try {
        const [catRes, dataRes, balanceRes, stockRes] = await Promise.all([
            fetch('/api/categories'),
            fetch('/api/data'),
            fetch('/api/bank-balance'),
            fetch('/api/stock-balance')
        ]);
        categories = await catRes.json();
        appData = await dataRes.json();
        
        const [balanceData, stockData] = await Promise.all([
            balanceRes.json(),
            stockRes.json()
        ]);
        
        bankBalanceHistory = Array.isArray(balanceData) ? balanceData : (balanceData.updated_at ? [balanceData] : []);
        stockBalanceHistory = Array.isArray(stockData) ? stockData : (stockData.updated_at ? [stockData] : []);

        const latestBank = bankBalanceHistory.length > 0 ? bankBalanceHistory[bankBalanceHistory.length - 1] : { balance: 0, updated_at: null };
        const latestStock = stockBalanceHistory.length > 0 ? stockBalanceHistory[stockBalanceHistory.length - 1] : { balance: 0, updated_at: null };

        document.getElementById('bank-balance-updated').innerText = `(更新日: ${latestBank.updated_at || '--'})`;
        document.getElementById('stock-balance-updated').innerText = `(更新日: ${latestStock.updated_at || '--'})`;
    } catch (error) {
        console.error('Error fetching data:', error);
    }
}

// ----------------------
// Dashboard View
// ----------------------
function renderDashboard() {
    const currentYear = currentMonth.split('-')[0];
    
    // Filter data for the selected month
    const monthData = appData.filter(d => d.month === currentMonth);
    const incomeTotal = monthData.filter(d => d.type === '収入').reduce((sum, d) => sum + parseInt(d.amount), 0);
    const expenseTotal = monthData.filter(d => d.type === '支出').reduce((sum, d) => sum + parseInt(d.amount), 0);
    const balance = incomeTotal - expenseTotal;

    // Update Summary Cards
    document.getElementById('total-income').innerText = `¥${incomeTotal.toLocaleString()}`;
    document.getElementById('total-expense').innerText = `¥${expenseTotal.toLocaleString()}`;
    document.getElementById('total-balance').innerText = `¥${balance.toLocaleString()}`;

    // Prepare data for Chart
    const expenseData = monthData.filter(d => d.type === '支出');
    const expenseByCategory = {};
    expenseData.forEach(d => {
        expenseByCategory[d.categoryId] = (expenseByCategory[d.categoryId] || 0) + parseInt(d.amount);
    });

    let sortedDashboardCats = Object.keys(expenseByCategory).map(catId => ({ 
        name: getCategoryNameById(catId), 
        amt: expenseByCategory[catId] 
    }));
    sortedDashboardCats.sort((a, b) => {
        if (a.name === 'その他' || a.name === 'その他支出' || a.name === 'その他収入') return 1;
        if (b.name === 'その他' || b.name === 'その他支出' || b.name === 'その他収入') return -1;
        return b.amt - a.amt;
    });

    const chartLabels = sortedDashboardCats.map(x => x.name);
    const chartData = sortedDashboardCats.map(x => x.amt);
    
    const backgroundColors = [
        '#f87171', '#fb923c', '#fbbf24', '#a3e635', '#4ade80', '#34d399', 
        '#2dd4bf', '#38bdf8', '#60a5fa', '#818cf8', '#a78bfa', '#c084fc', '#f472b6'
    ];

    if (expenseChartInstance) {
        expenseChartInstance.destroy();
    }

    const ctx = document.getElementById('expenseChart').getContext('2d');
    
    if (chartData.length === 0) {
        // Render empty chart
        expenseChartInstance = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['支出なし'],
                datasets: [{ data: [1], backgroundColor: ['#e5e7eb'] }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '70%',
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false },
                    doughnutCenterText: {
                        text: '¥0',
                        color: '#6b7280'
                    }
                }
            }
        });
    } else {
        expenseChartInstance = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: chartLabels,
                datasets: [{
                    data: chartData,
                    backgroundColor: backgroundColors.slice(0, chartLabels.length),
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '70%', // makes room for center text
                plugins: {
                    legend: {
                        position: 'right',
                        labels: { font: { family: 'Inter' } }
                    },
                    datalabels: {
                        color: '#fff',
                        font: { weight: 'bold', size: 10 },
                        formatter: (value, context) => context.chart.data.labels[context.dataIndex]
                    },
                    doughnutCenterText: {
                        text: `¥${expenseTotal.toLocaleString()}`,
                        color: '#1f2937'
                    }
                }
            }
        });
    }

    // Render Annual Summary
    renderAnnualSummary(currentYear);
}

function renderAnnualSummary(year) {
    const yearData = appData.filter(d => d.month.startsWith(year));
    const annualByCategory = {};
    
    // Initialize mapping based on all known categories
    categories.forEach(c => {
        annualByCategory[c.name] = { type: c.type, amount: 0 };
    });

    yearData.forEach(d => {
        const catName = getCategoryNameById(d.categoryId);
        if (!annualByCategory[catName]) {
            annualByCategory[catName] = { type: d.type, amount: 0 };
        }
        annualByCategory[catName].amount += parseInt(d.amount);
    });

    const tbody = document.getElementById('annual-summary-body');
    tbody.innerHTML = '';
    
    Object.keys(annualByCategory).forEach(cat => {
        if (annualByCategory[cat].amount > 0) {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${cat}</td>
                <td><span class="badge ${annualByCategory[cat].type === '収入' ? 'income' : 'expense'}">${annualByCategory[cat].type}</span></td>
                <td style="font-weight: 500;">¥${annualByCategory[cat].amount.toLocaleString()}</td>
            `;
            tbody.appendChild(tr);
        }
    });

    if (tbody.innerHTML === '') {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted)">データがありません</td></tr>`;
    }
}

function renderStandaloneAnnualSummary(year) {
    // 古いチャートのクリーンアップ
    annualChartInstances.forEach(c => c.destroy());
    annualChartInstances = [];
    if (trendChartInstance) trendChartInstance.destroy();

    const grid = document.getElementById('annual-months-grid');
    grid.innerHTML = '';
    
    const monthlyExpenseTotals = [];
    const monthlyIncomeTotals = [];
    const monthlyBalanceTotals = [];
    
    const monthBackgroundColors = [
        '#f87171', '#fb923c', '#fbbf24', '#a3e635', '#4ade80', '#34d399', 
        '#2dd4bf', '#38bdf8', '#60a5fa', '#818cf8', '#a78bfa', '#c084fc', '#f472b6'
    ];

    for (let m = 1; m <= 12; m++) {
        const monthStr = `${year}-${String(m).padStart(2, '0')}`;
        const monthRecords = appData.filter(d => d.month === monthStr);
        
        let total = 0; 
        let incTotal = 0;
        const catTotals = {};
        monthRecords.forEach(d => {
            const amt = parseInt(d.amount);
            if (d.type === '支出') {
                catTotals[d.categoryId] = (catTotals[d.categoryId] || 0) + amt;
                total += amt;
            } else if (d.type === '収入') {
                incTotal += amt;
            }
        });
        
        monthlyExpenseTotals.push(total);
        monthlyIncomeTotals.push(incTotal);
        monthlyBalanceTotals.push(incTotal - total);
        
        // Generate card exactly as requested
        const card = document.createElement('div');
        card.className = 'month-card';
        card.innerHTML = `
            <h4>${m}月合計</h4>
            <div class="chart-container" style="height: 180px;">
                <canvas id="chart-${m}"></canvas>
            </div>
            <div class="table-responsive">
                <table class="modern-table" style="font-size: 0.85rem;">
                    <thead>
                        <tr><th>カテゴリ</th><th>金額</th><th>割合</th></tr>
                    </thead>
                    <tbody id="tbody-${m}"></tbody>
                </table>
            </div>
        `;
        grid.appendChild(card);
        
        const tbody = document.getElementById(`tbody-${m}`);
        
        // ソート処理: 金額降順、ただし「その他」は最後尾
        let sortedMonthCat = Object.keys(catTotals).map(catId => ({ 
            name: getCategoryNameById(catId), 
            amt: catTotals[catId] 
        }));
        sortedMonthCat.sort((a, b) => {
            if (a.name === 'その他' || a.name === 'その他支出') return 1;
            if (b.name === 'その他' || b.name === 'その他支出') return -1;
            return b.amt - a.amt;
        });
        
        const labels = sortedMonthCat.map(x => x.name);
        const data = sortedMonthCat.map(x => x.amt);
        
        const catColors = total > 0 ? monthBackgroundColors.slice(0, labels.length) : ['#e5e7eb'];

        if (total > 0) {
            labels.forEach((cat, idx) => {
                const amt = data[idx];
                const pct = ((amt / total) * 100).toFixed(1);
                const color = catColors[idx];
                tbody.innerHTML += `<tr>
                    <td><span style="display:inline-block; width:12px; height:12px; background-color: ${color}; margin-right: 8px; border-radius: 2px;"></span>${cat}</td>
                    <td style="font-weight: 500;">¥${amt.toLocaleString()}</td>
                    <td><span class="badge" style="background:#e5e7eb;color:#374151;">${pct}%</span></td>
                </tr>`;
            });
        } else {
            tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">支出なし</td></tr>`;
        }

        // Render Pie Chart for the month
        const ctx = document.getElementById(`chart-${m}`).getContext('2d');
        const chart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: total > 0 ? labels : ['支出なし'],
                datasets: [{
                    data: total > 0 ? data : [1],
                    backgroundColor: catColors,
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '65%',
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: total > 0 },
                    datalabels: {
                        display: total > 0,
                        color: '#fff',
                        font: { weight: 'bold', size: 10 },
                        formatter: (value, context) => context.chart.data.labels[context.dataIndex]
                    },
                    doughnutCenterText: {
                        text: `¥${total.toLocaleString()}`,
                        color: total > 0 ? '#1f2937' : '#9ca3af',
                        font: 'bold 1.2rem Inter, sans-serif'
                    }
                }
            }
        });
        annualChartInstances.push(chart);
    }
    
    // Render trend chart at the bottom based on user selection
    const chartType = document.getElementById('annual-chart-type').value;
    const trendCtx = document.getElementById('annualTrendChart').getContext('2d');
    
    let config = {
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: { top: 20 }
            },
            scales: {
                x: {
                    offset: true
                },
                y: { 
                    beginAtZero: true, 
                    grace: '10%',
                    ticks: { callback: function(value) { return '¥' + value.toLocaleString(); } } 
                }
            },
            plugins: {
                legend: { display: false },
                datalabels: {
                    display: true,
                    align: 'top',
                    anchor: 'end',
                    offset: 6,
                    color: '#4b5563',
                    font: { size: 10, weight: 'bold' },
                    formatter: function(value) {
                        return value === 0 ? '' : '¥' + value.toLocaleString();
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return ' ¥' + context.parsed.y.toLocaleString();
                        }
                    }
                }
            }
        }
    };

    if (chartType === 'expense') {
        document.getElementById('annual-chart-title').innerText = '支出推移 (線グラフ)';
        config.type = 'line';
        config.data = {
            labels: ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'],
            datasets: [{
                label: '月間支出合計',
                data: monthlyExpenseTotals,
                borderColor: '#f87171',
                backgroundColor: 'rgba(248, 113, 113, 0.1)',
                borderWidth: 3,
                fill: true,
                tension: 0.3,
                pointBackgroundColor: '#f87171',
                pointRadius: 5,
                pointHoverRadius: 7
            }]
        };
    } else if (chartType === 'income') {
        document.getElementById('annual-chart-title').innerText = '収入推移 (線グラフ)';
        config.type = 'line';
        config.data = {
            labels: ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'],
            datasets: [{
                label: '月間収入合計',
                data: monthlyIncomeTotals,
                borderColor: '#4ade80',
                backgroundColor: 'rgba(74, 222, 128, 0.1)',
                borderWidth: 3,
                fill: true,
                tension: 0.3,
                pointBackgroundColor: '#4ade80',
                pointRadius: 5,
                pointHoverRadius: 7
            }]
        };
    } else if (chartType === 'combo') {
        document.getElementById('annual-chart-title').innerText = '収支推移 (コンボグラフ)';
        
        // マイナス支出を生成
        const negativeExpenseTotals = monthlyExpenseTotals.map(v => -v);
        
        config.type = 'bar';
        config.data = {
            labels: ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'],
            datasets: [
                {
                    type: 'line',
                    label: '収支 (利益)',
                    data: monthlyBalanceTotals,
                    borderColor: '#60a5fa',
                    backgroundColor: '#60a5fa',
                    borderWidth: 3,
                    tension: 0.3,
                    pointBackgroundColor: '#60a5fa',
                    pointRadius: 4,
                    fill: false,
                    order: 1
                },
                {
                    type: 'bar',
                    label: '収入',
                    data: monthlyIncomeTotals,
                    backgroundColor: 'rgba(74, 222, 128, 0.8)',
                    borderRadius: 4,
                    order: 2
                },
                {
                    type: 'bar',
                    label: '支出',
                    data: negativeExpenseTotals,
                    backgroundColor: 'rgba(248, 113, 113, 0.8)',
                    borderRadius: 4,
                    order: 3
                }
            ]
        };
        // 凡例表示やツールチップを調整
        config.options.plugins.legend = { display: true, position: 'top' };
        config.options.plugins.datalabels = { display: false };
        config.options.plugins.tooltip.callbacks.label = function(context) {
            return context.dataset.label + ': ¥' + context.raw.toLocaleString();
        };
        config.options.scales.x.stacked = true;
        config.options.scales.y.stacked = true;
    }
    trendChartInstance = new Chart(trendCtx, config);
}

function renderAssetsView() {
    // 1. カテゴリIDの完全固定
    const SAVINGS_CAT_ID = '4376940a-f06f-4462-8ff0-3c7df6029366';
    
    // 現在の最新スナップショットを抽出
    const snapBank = bankBalanceHistory.length > 0 ? bankBalanceHistory[bankBalanceHistory.length - 1] : { balance: 0, updated_at: null };
    const snapStock = stockBalanceHistory.length > 0 ? stockBalanceHistory[stockBalanceHistory.length - 1] : { balance: 0, updated_at: null };

    // 集計用変数
    let bankVal = snapBank.balance || 0;
    let stockVal = snapStock.balance || 0;
    let otherSavings = 0;
    const finalBreakdown = {};

    // 2. 資産全レコードと銀行調整のスキャン
    appData.forEach((r, idx) => {
        const amt = parseInt(r.amount) || 0;
        const rDate = (r.date || "").trim();
        const cid = String(r.categoryId || "").trim();

        // --- A. 銀行残高の調整 (基準日以降) ---
        if (snapBank.updated_at && rDate.length === 10 && rDate >= snapBank.updated_at) {
            if (r.type === '収入') bankVal += amt;
            else if (r.type === '支出') bankVal -= amt;
        }

        // --- B. 投資・積立の集計 ---
        if (cid === SAVINGS_CAT_ID) {
            if (r.detail === '株式(現物)') {
                if (snapStock.updated_at && rDate.length === 10 && rDate >= snapStock.updated_at) {
                    if (r.type === '支出') stockVal += amt; // 購入
                    else if (r.type === '収入') stockVal -= amt; // 売却
                }
            } else {
                otherSavings += amt;
                const dName = r.detail ? r.detail : '積立(その他)';
                finalBreakdown[dName] = (finalBreakdown[dName] || 0) + amt;
            }
        }
    });

    finalBreakdown['預金・現金'] = bankVal;
    finalBreakdown['株式(現物)'] = stockVal;

    const totalAssets = bankVal + stockVal + otherSavings;
    
    // UIへの反映
    const breakdownStr = `(内訳: 銀行 ${bankVal.toLocaleString()} / 株式 ${stockVal.toLocaleString()} / その他 ${otherSavings.toLocaleString()})`;
    document.getElementById('total-assets').innerText = '¥' + totalAssets.toLocaleString() + ' ' + breakdownStr;

    // 3. 円グラフの描画
    if (assetPieChartInstance) assetPieChartInstance.destroy();
    
    const pieLabels = Object.keys(finalBreakdown);
    const pieData = Object.values(finalBreakdown);
    const colors = ['#10b981', '#34d399', '#6ee7b7', '#059669', '#047857', '#064e3b', '#86efac', '#60a5fa', '#fbbf24'];

    const pieCtx = document.getElementById('assetPieChart').getContext('2d');
    assetPieChartInstance = new Chart(pieCtx, {
        type: 'doughnut',
        data: {
            labels: pieLabels,
            datasets: [{
                data: pieData,
                backgroundColor: colors.slice(0, pieLabels.length),
                borderWidth: 1,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'right' },
                datalabels: {
                    display: true, color: '#ffffff', font: { weight: 'bold' },
                    formatter: (value, ctx) => {
                        let sum = 0;
                        ctx.chart.data.datasets[0].data.map(data => { sum += data; });
                        if(sum === 0) return '';
                        return (value * 100 / sum).toFixed(1) + "%";
                    }
                }
            }
        }
    });

    // 4. 線グラフの描画
    if (assetLineChartInstance) assetLineChartInstance.destroy();
    const lineCtx = document.getElementById('assetLineChart').getContext('2d');
    
    const assetRecords = appData.filter(d => String(d.categoryId) === SAVINGS_CAT_ID);
    const allMonths = [...new Set(assetRecords.map(d => d.month).filter(m => m))].sort();
    
    if (allMonths.length === 0) {
        assetLineChartInstance = new Chart(lineCtx, { type: 'line', data: { labels: [], datasets: [] } });
        return;
    }

    const trendData = [];
    allMonths.forEach(m => {
        const monthEnd = m + "-31";
        const histBank = bankBalanceHistory.filter(h => h.updated_at <= monthEnd).pop() || { balance: 0, updated_at: null };
        const histStock = stockBalanceHistory.filter(h => h.updated_at <= monthEnd).pop() || { balance: 0, updated_at: null };

        let mBank = histBank.balance;
        if (histBank.updated_at) {
            const snapM = histBank.updated_at.slice(0, 7);
            appData.forEach(r => {
                const amt = parseInt(r.amount) || 0;
                if (r.month > snapM && r.month <= m) {
                    if (r.type === '収入') mBank += amt;
                    else if (r.type === '支出') mBank -= amt;
                }
            });
        }

        let mStock = histStock.balance;
        if (histStock.updated_at) {
            const snapM = histStock.updated_at.slice(0, 7);
            appData.forEach(r => {
                if (r.detail === '株式(現物)' && r.month > snapM && r.month <= m) {
                    const amt = parseInt(r.amount) || 0;
                    if (r.type === '支出') mStock += amt;
                    else if (r.type === '収入') mStock -= amt;
                }
            });
        }

        const mOthers = assetRecords
            .filter(d => d.month <= m)
            .filter(d => !(d.detail === '株式(現物)' && (histStock.updated_at && d.month <= histStock.updated_at.slice(0, 7))))
            .reduce((sum, d) => sum + (parseInt(d.amount) || 0), 0);

        trendData.push(mBank + mStock + mOthers);
    });

    assetLineChartInstance = new Chart(lineCtx, {
        type: 'line',
        data: {
            labels: allMonths,
            datasets: [{
                label: '推移 (総資産)',
                data: trendData,
                borderColor: '#10b981',
                backgroundColor: 'rgba(16, 185, 129, 0.2)',
                borderWidth: 3,
                fill: true,
                tension: 0.1,
                pointBackgroundColor: '#059669',
                pointRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 20 } },
            scales: {
                x: { offset: true },
                y: { beginAtZero: true, grace: '10%', ticks: { callback: v => '¥' + v.toLocaleString() } }
            },
            plugins: {
                legend: { display: false },
                datalabels: {
                    display: true, align: 'top', anchor: 'end', offset: 6,
                    color: '#4b5563', font: { size: 10, weight: 'bold' },
                    formatter: v => v === 0 ? '' : '¥' + v.toLocaleString()
                },
                tooltip: { callbacks: { label: ctx => ' ¥' + ctx.parsed.y.toLocaleString() } }
            }
        }
    });
}

async function updateBankBalance() {
    const inputEl = document.getElementById('bank-balance-input');
    const val = inputEl.value;
    const balance = parseInt(val.replace(/,/g, '')) || 0;
    
    await fetch('/api/bank-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ balance })
    });
    
    await fetchData();
    renderAssetsView();
    inputEl.value = ''; // 更新後は入力を消す
    alert('銀行残高を更新しました');
}

async function updateStockBalance() {
    const inputEl = document.getElementById('stock-balance-input');
    const val = inputEl.value;
    const balance = parseInt(val.replace(/,/g, '')) || 0;
    
    await fetch('/api/stock-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ balance })
    });
    
    await fetchData();
    renderAssetsView();
    inputEl.value = ''; // 更新後は入力を消す
    // fetchData内で日付も更新されるため追加処理不要
    alert('株式残高を更新しました');
}

function formatComma(el) {
    let v = el.value.replace(/[^0-9]/g, '');
    if (v === '') {
        el.value = '';
    } else {
        el.value = Number(v).toLocaleString();
    }
}

// ----------------------
// Records Management
// ----------------------
function sortRecords(key) {
    if (currentRecordSort.key === key) {
        currentRecordSort.dir = currentRecordSort.dir === 'asc' ? 'desc' : 'asc';
    } else {
        currentRecordSort.key = key;
        currentRecordSort.dir = 'asc';
    }
    renderRecordsList();
}

function renderRecordsList() {
    const tbody = document.getElementById('records-body');
    tbody.innerHTML = '';
    
    // ヘッダーのソートアイコンをリセットして更新
    ['date', 'month', 'type', 'category', 'amount'].forEach(k => {
        const span = document.getElementById(`sort-${k}`);
        if(span) span.innerText = '';
    });
    const activeSpan = document.getElementById(`sort-${currentRecordSort.key}`);
    if (activeSpan) {
        activeSpan.innerText = currentRecordSort.dir === 'asc' ? '▲' : '▼';
    }

    // フィルタリング処理
    const fMonth = document.getElementById('filter-month').value;
    const fDate = document.getElementById('filter-date').value;
    const fType = document.getElementById('filter-type').value;
    const fCategory = document.getElementById('filter-category').value;
    
    let filteredData = appData;
    if (fMonth) filteredData = filteredData.filter(d => d.month === fMonth);
    if (fDate) filteredData = filteredData.filter(d => d.date === fDate);
    if (fType) filteredData = filteredData.filter(d => d.type === fType);
    if (fCategory) filteredData = filteredData.filter(d => String(d.categoryId) === fCategory);

    // Sort the data based on state
    const sortedData = [...filteredData].sort((a, b) => {
        let valA = a[currentRecordSort.key] || '';
        let valB = b[currentRecordSort.key] || '';
        
        if (currentRecordSort.key === 'category') {
            valA = getCategoryNameById(a.categoryId);
            valB = getCategoryNameById(b.categoryId);
        } else if (currentRecordSort.key === 'amount') {
            valA = parseInt(valA);
            valB = parseInt(valB);
        } else {
            // String comparison
            valA = String(valA);
            valB = String(valB);
            // localeCompare
            return currentRecordSort.dir === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        }

        // Numeric comparison
        if (valA < valB) return currentRecordSort.dir === 'asc' ? -1 : 1;
        if (valA > valB) return currentRecordSort.dir === 'asc' ? 1 : -1;
        return 0;
    });

    sortedData.forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${row.date}</td>
            <td>${row.month}</td>
            <td><span class="badge ${row.type === '収入' ? 'income' : 'expense'}">${row.type}</span></td>
            <td>${getCategoryNameById(row.categoryId)}${row.detail ? ` <small style="color:var(--text-muted); font-size:0.85em;">(${row.detail})</small>` : ''}</td>
            <td style="font-weight: 500;">¥${parseInt(row.amount).toLocaleString()}</td>
            <td>
                <button class="btn outline" onclick="editRecord('${row.id}')" style="padding: 0.25rem 0.5rem; font-size: 0.75rem;">編集</button>
                <button class="btn danger" onclick="deleteRecord('${row.id}')" style="padding: 0.25rem 0.5rem; font-size: 0.75rem;">削除</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function editRecord(id) {
    openRecordModal(id);
}

function openRecordModal(id = null) {
    const modal = document.getElementById('record-modal');
    modal.classList.add('active');
    updateRecordCategoryOptions();

    if (id) {
        document.getElementById('record-modal-title').innerText = '記録の編集';
        const record = appData.find(d => d.id === id);
        document.getElementById('record-id').value = record.id;
        document.getElementById('record-date').value = record.date || '';
        document.getElementById('record-month').value = record.month;
        document.getElementById('record-type').value = record.type;
        updateRecordCategoryOptions();
        document.getElementById('record-category').value = record.categoryId;
        document.getElementById('record-detail').value = record.detail || '';
        document.getElementById('record-amount').value = record.amount;
    } else {
        document.getElementById('record-modal-title').innerText = '記録の追加';
        document.getElementById('record-form').reset();
        document.getElementById('record-id').value = '';
        const today = new Date().toISOString().split('T')[0];
        document.getElementById('record-date').value = today;
        document.getElementById('record-month').value = currentMonth;
        updateRecordCategoryOptions();
        document.getElementById('record-detail').value = '';
    }
    toggleDetailGroup();
}

function updateRecordCategoryOptions() {
    const type = document.getElementById('record-type').value;
    const catSelect = document.getElementById('record-category');
    catSelect.innerHTML = '';
    
    categories.filter(c => c.type === type).forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.innerText = cat.name;
        catSelect.appendChild(opt);
    });
    toggleDetailGroup();
}

async function saveRecord(e) {
    e.preventDefault();
    const id = document.getElementById('record-id').value;
    const data = {
        date: document.getElementById('record-date').value,
        month: document.getElementById('record-month').value,
        type: document.getElementById('record-type').value,
        categoryId: document.getElementById('record-category').value,
        detail: document.getElementById('record-detail').value,
        amount: document.getElementById('record-amount').value
    };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `/api/data/${id}` : '/api/data';

    await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });

    await fetchData();
    closeModal('record-modal');
    renderDashboard();
    renderRecordsList();
    renderAssetsView();
}

async function deleteRecord(id) {
    if (!confirm('本当に削除しますか？')) return;
    await fetch(`/api/data/${id}`, { method: 'DELETE' });
    await fetchData();
    renderDashboard();
    renderRecordsList();
    renderAssetsView();
}


// ----------------------
// Categories Management
// ----------------------
function renderCategoriesList() {
    const tbody = document.getElementById('categories-body');
    tbody.innerHTML = '';

    categories.forEach(row => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><span class="badge ${row.type === '収入' ? 'income' : 'expense'}">${row.type}</span></td>
            <td>${row.name}</td>
            <td>
                <button class="btn outline" onclick="editCategory('${row.id}')" style="padding: 0.25rem 0.5rem; font-size: 0.75rem;">編集</button>
                <button class="btn danger" onclick="deleteCategory('${row.id}')" style="padding: 0.25rem 0.5rem; font-size: 0.75rem;">削除</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function editCategory(id) {
    openCategoryModal(id);
}

function openCategoryModal(id = null) {
    const modal = document.getElementById('category-modal');
    modal.classList.add('active');

    if (id) {
        document.getElementById('category-modal-title').innerText = 'カテゴリの編集';
        const cat = categories.find(c => c.id === id);
        document.getElementById('category-id').value = cat.id;
        document.getElementById('category-type').value = cat.type;
        document.getElementById('category-name').value = cat.name;
    } else {
        document.getElementById('category-modal-title').innerText = 'カテゴリの追加';
        document.getElementById('category-form').reset();
        document.getElementById('category-id').value = '';
    }
}

async function saveCategory(e) {
    e.preventDefault();
    const id = document.getElementById('category-id').value;
    const data = {
        type: document.getElementById('category-type').value,
        name: document.getElementById('category-name').value
    };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `/api/categories/${id}` : '/api/categories';

    await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });

    await fetchData();
    closeModal('category-modal');
    renderCategoriesList();
    renderDashboard(); 
    renderAssetsView();
}

async function deleteCategory(id) {
    const isUsed = appData.some(record => String(record.categoryId) === String(id));
    if (isUsed) {
        alert('削除前にカテゴリを変更する必要があります。');
        return;
    }

    if (!confirm('本当に削除しますか？')) return;
    await fetch(`/api/categories/${id}`, { method: 'DELETE' });
    await fetchData();
    renderCategoriesList();
    renderDashboard();
    renderAssetsView();
}


// ----------------------
// Utils / Filters
// ----------------------
function closeModal(id) {
    document.getElementById(id).classList.remove('active');
}

function clearFilters() {
    document.getElementById('record-filter-form').reset();
    updateFilterCategoryOptions();
    renderRecordsList();
}

function updateFilterCategoryOptions() {
    const fType = document.getElementById('filter-type').value;
    const catSelect = document.getElementById('filter-category');
    catSelect.innerHTML = '<option value="">すべて</option>';
    
    const filteredCats = fType ? categories.filter(c => c.type === fType) : categories;
    filteredCats.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.innerText = cat.name;
        catSelect.appendChild(opt);
    });
}
