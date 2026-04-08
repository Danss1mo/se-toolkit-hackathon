const API_URL = '/api';

// Currency settings
const CURRENCIES = {
    USD: { symbol: '$', name: 'US Dollar', position: 'before' },
    EUR: { symbol: '€', name: 'Euro', position: 'before' },
    RUB: { symbol: '₽', name: 'Russian Ruble', position: 'after' },
    GBP: { symbol: '£', name: 'British Pound', position: 'before' },
    JPY: { symbol: '¥', name: 'Japanese Yen', position: 'before' },
    KZT: { symbol: '₸', name: 'Kazakh Tenge', position: 'after' }
};

const CATEGORIES = ['Food', 'Transport', 'Entertainment', 'Housing', 'Health', 'Education', 'Shopping', 'Bills', 'Other'];

let currentCurrency = localStorage.getItem('currency') || 'USD';
let exchangeRates = {};
let currentBudget = null;
let authToken = localStorage.getItem('authToken') || null;
let currentUser = JSON.parse(localStorage.getItem('currentUser') || 'null');

// Fetch exchange rates from API
async function fetchExchangeRates() {
    try {
        const response = await fetch(`${API_URL}/rates/?base=USD`);
        const data = await response.json();
        if (response.ok) {
            exchangeRates = data.rates;
            return data;
        }
    } catch (error) {
        console.error('Error fetching rates:', error);
    }
    return null;
}

// Convert currency
function convertCurrency(amount, fromCurrency, toCurrency) {
    if (fromCurrency === toCurrency) return amount;
    if (!exchangeRates || Object.keys(exchangeRates).length === 0) return amount;

    const rateFrom = fromCurrency === 'USD' ? 1 : exchangeRates[fromCurrency];
    const rateTo = toCurrency === 'USD' ? 1 : exchangeRates[toCurrency];

    if (!rateFrom || !rateTo) return amount;

    const amountInUSD = amount / rateFrom;
    return amountInUSD * rateTo;
}

// Format currency
function formatCurrency(amount, currency = null) {
    const displayCurrency = currency || currentCurrency;
    const curr = CURRENCIES[displayCurrency];
    const formatted = amount.toFixed(2);
    return curr.position === 'before'
        ? `${curr.symbol}${formatted}`
        : `${formatted} ${curr.symbol}`;
}

// Load all data
async function loadAllData() {
    if (!authToken) return;
    try {
        await fetchExchangeRates();
        await Promise.all([
            loadTransactions(),
            loadBalance(),
            loadStatistics(),
            loadBudget(),
            loadGoals(),
            loadDebts(),
            loadAnalyticsSummary()
        ]);
    } catch (error) {
        console.error('Error loading data:', error);
    }
}

// Budget functions
async function loadBudget() {
    try {
        const response = await fetch(`${API_URL}/budget/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await response.json();
        currentBudget = data;

        const budgetContainer = document.getElementById('budget-progress');
        if (!budgetContainer) return;

        if (data.budget === 0) {
            budgetContainer.innerHTML = `
                <div class="text-center py-4">
                    <p class="text-gray-500">No budget set for this month</p>
                    <button onclick="showBudgetModal()" class="mt-2 text-indigo-600 hover:underline">Set Budget</button>
                </div>
            `;
            return;
        }

        const budgetCurrency = data.currency || 'USD';
        const budgetConverted = convertCurrency(data.budget, budgetCurrency, currentCurrency);
        const spentConverted = convertCurrency(data.spent, budgetCurrency, currentCurrency);
        const remainingConverted = convertCurrency(data.remaining, budgetCurrency, currentCurrency);

        const percentage = Math.min(data.percentage, 100);
        let colorClass = 'bg-green-500';
        let warningText = '';

        if (percentage >= 100) {
            colorClass = 'bg-red-500';
            warningText = '<span class="text-red-500 font-semibold">Budget exceeded!</span>';
        } else if (percentage >= 90) {
            colorClass = 'bg-orange-500';
            warningText = '<span class="text-orange-500 font-semibold">Warning: 90% spent</span>';
        } else if (percentage >= 80) {
            colorClass = 'bg-yellow-500';
            warningText = '<span class="text-yellow-600">Caution: 80% spent</span>';
        }

        budgetContainer.innerHTML = `
            <div class="space-y-2">
                <div class="flex justify-between text-sm text-gray-500">
                    <span>Budget currency: ${budgetCurrency}</span>
                    <span>Display: ${currentCurrency}</span>
                </div>
                <div class="flex justify-between text-sm">
                    <span>Spent: ${formatCurrency(spentConverted)}</span>
                    <span>Budget: ${formatCurrency(budgetConverted)}</span>
                </div>
                <div class="w-full bg-gray-200 rounded-full h-4">
                    <div class="${colorClass} h-4 rounded-full transition-all" style="width: ${percentage}%"></div>
                </div>
                <div class="flex justify-between text-sm">
                    <span>${percentage.toFixed(1)}%</span>
                    <span>${formatCurrency(remainingConverted)} remaining</span>
                </div>
                ${warningText}
                <button onclick="showBudgetModal()" class="text-indigo-600 hover:underline text-sm">Edit Budget</button>
            </div>
        `;
    } catch (error) {
        console.error('Error loading budget:', error);
    }
}

async function showBudgetModal() {
    const currentBudgetCurrency = currentBudget?.currency || currentCurrency;
    const currentAmount = currentBudget?.budget || 0;

    const amount = prompt(`Enter monthly budget amount (${currentBudgetCurrency}):`, currentAmount);
    if (amount === null) return;

    const budgetAmount = parseFloat(amount);
    if (isNaN(budgetAmount) || budgetAmount < 0) {
        alert('Please enter a valid amount');
        return;
    }

    const currencies = ['USD', 'EUR', 'RUB', 'GBP', 'JPY', 'KZT'];
    const currency = prompt(`Enter currency code:\n${currencies.join(', ')}`, currentBudgetCurrency);
    if (!currency || !currencies.includes(currency.toUpperCase())) {
        alert('Invalid currency. Using ' + currentBudgetCurrency);
        return;
    }

    const today = new Date();
    try {
        await fetch(`${API_URL}/budget/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                amount: budgetAmount,
                currency: currency.toUpperCase(),
                month: today.getMonth() + 1,
                year: today.getFullYear()
            })
        });
        loadBudget();
        loadBalance();
    } catch (error) {
        console.error('Error setting budget:', error);
    }
}

// Goals functions
async function loadGoals() {
    try {
        const response = await fetch(`${API_URL}/goals/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const goals = await response.json();

        const container = document.getElementById('goals-list');
        if (!container) return;

        if (goals.length === 0) {
            container.innerHTML = `
                <div class="text-center py-4">
                    <p class="text-gray-500">No savings goals yet</p>
                    <button onclick="showGoalModal()" class="mt-2 text-indigo-600 hover:underline">Add Goal</button>
                </div>
            `;
            return;
        }

        container.innerHTML = goals.map(gp => {
            const g = gp.goal;
            const goalCurrency = g.currency || 'USD';
            const targetConverted = convertCurrency(g.target_amount, goalCurrency, currentCurrency);
            const currentConverted = convertCurrency(g.current_amount, goalCurrency, currentCurrency);
            const percentage = gp.percentage || 0;

            let savingsInfo = '';
            if (gp.daily_savings_needed && gp.daily_savings_needed > 0) {
                const dailyConverted = convertCurrency(gp.daily_savings_needed, goalCurrency, currentCurrency);
                const weeklyConverted = convertCurrency(gp.weekly_savings_needed, goalCurrency, currentCurrency);
                savingsInfo = `<p class="text-xs text-gray-400">Save ${formatCurrency(dailyConverted)}/day or ${formatCurrency(weeklyConverted)}/week</p>`;
            }

            return `
                <div class="border-b py-3">
                    <div class="flex justify-between items-center">
                        <div>
                            <p class="font-medium">${escapeHtml(g.name)}</p>
                            <p class="text-sm text-gray-500">${formatCurrency(currentConverted)} / ${formatCurrency(targetConverted)}</p>
                            ${savingsInfo}
                        </div>
                        <div class="flex items-center gap-2">
                            <div class="w-24 bg-gray-200 rounded-full h-2">
                                <div class="bg-indigo-600 h-2 rounded-full" style="width: ${percentage}%"></div>
                            </div>
                            <span class="text-sm text-gray-500">${percentage.toFixed(0)}%</span>
                            <button onclick="addToGoal(${g.id})" class="text-green-600 hover:underline text-sm">+</button>
                            <button onclick="deleteGoal(${g.id})" class="text-red-600 hover:underline text-sm">×</button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML += `<button onclick="showGoalModal()" class="mt-3 text-indigo-600 hover:underline">Add Goal</button>`;
    } catch (error) {
        console.error('Error loading goals:', error);
    }
}

async function showGoalModal() {
    document.getElementById('goals-form').reset();
    document.getElementById('goal-currency').value = currentCurrency;
    document.getElementById('goals-modal').classList.remove('hidden');
    document.getElementById('goals-modal').classList.add('flex');
}

async function handleGoalSubmit(e) {
    e.preventDefault();
    const data = {
        name: document.getElementById('goal-name').value,
        target_amount: parseFloat(document.getElementById('goal-amount').value),
        currency: document.getElementById('goal-currency').value,
        current_amount: 0,
        deadline: document.getElementById('goal-deadline').value || null
    };

    try {
        const response = await fetch(`${API_URL}/goals/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(data)
        });

        if (response.ok) {
            document.getElementById('goals-modal').classList.add('hidden');
            document.getElementById('goals-modal').classList.remove('flex');
            loadGoals();
        }
    } catch (error) {
        console.error('Error adding goal:', error);
    }
}

let currentGoalId = null;

async function addToGoal(goalId) {
    currentGoalId = goalId;
    document.getElementById('add-goal-form').reset();
    document.getElementById('add-goal-currency').value = currentCurrency;
    document.getElementById('add-goal-modal').classList.remove('hidden');
    document.getElementById('add-goal-modal').classList.add('flex');
}

async function handleAddToGoal(e) {
    e.preventDefault();
    if (!currentGoalId) return;

    const amount = parseFloat(document.getElementById('add-goal-amount').value);
    const currency = document.getElementById('add-goal-currency').value;

    try {
        await fetch(`${API_URL}/goals/${currentGoalId}/add-savings/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({ amount: amount, currency: currency })
        });
        document.getElementById('add-goal-modal').classList.add('hidden');
        document.getElementById('add-goal-modal').classList.remove('flex');
        loadGoals();
        loadBalance();
        loadTransactions();
        loadStatistics();
        loadAnalyticsSummary();
    } catch (error) {
        console.error('Error adding to goal:', error);
    }
}

async function deleteGoal(goalId) {
    if (!confirm('Delete this goal?')) return;

    try {
        await fetch(`${API_URL}/goals/${goalId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadGoals();
    } catch (error) {
        console.error('Error deleting goal:', error);
    }
}

// Debts functions
async function loadDebts() {
    try {
        const response = await fetch(`${API_URL}/debts/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await response.json();
        const debts = data.debts || data || [];

        const container = document.getElementById('debts-list');
        if (!container) return;

        if (debts.length === 0) {
            container.innerHTML = `
                <div class="text-center py-4">
                    <p class="text-gray-500">No debts recorded</p>
                    <button onclick="showDebtModal()" class="mt-2 text-indigo-600 hover:underline">Add Debt</button>
                </div>
            `;
            return;
        }

        container.innerHTML = debts.map(debt => {
            const debtCurrency = debt.currency || 'USD';
            const amountConverted = convertCurrency(debt.amount, debtCurrency, currentCurrency);
            const typeClass = debt.is_owed_to_user ? 'text-green-600' : 'text-red-600';
            const typeText = debt.is_owed_to_user ? 'Owed to you' : 'You owe';

            return `
                <div class="border-b py-3">
                    <div class="flex justify-between items-center">
                        <div>
                            <p class="font-medium">${escapeHtml(debt.person_name)}</p>
                            <p class="text-sm ${typeClass}">${typeText}: ${formatCurrency(amountConverted)}</p>
                            ${debt.description ? `<p class="text-sm text-gray-500">${escapeHtml(debt.description)}</p>` : ''}
                        </div>
                        <div class="flex items-center gap-2">
                            <button onclick="markDebtPaid(${debt.id})" class="text-green-600 hover:underline text-sm">✓</button>
                            <button onclick="deleteDebt(${debt.id})" class="text-red-600 hover:underline text-sm">×</button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML += `<button onclick="showDebtModal()" class="mt-3 text-indigo-600 hover:underline">Add Debt</button>`;
    } catch (error) {
        console.error('Error loading debts:', error);
    }
}

async function showDebtModal() {
    document.getElementById('debts-form').reset();
    document.getElementById('debt-currency').value = currentCurrency;
    document.getElementById('debts-modal').classList.remove('hidden');
    document.getElementById('debts-modal').classList.add('flex');
}

async function handleDebtSubmit(e) {
    e.preventDefault();
    const isOwed = document.getElementById('debt-type').value === 'owed_to_me';
    const descEl = document.getElementById('debt-description');
    const data = {
        person_name: document.getElementById('debt-person').value,
        amount: parseFloat(document.getElementById('debt-amount').value),
        currency: document.getElementById('debt-currency').value,
        description: descEl ? descEl.value : null,
        is_owed_to_user: isOwed,
        due_date: document.getElementById('debt-due-date').value || null
    };

    try {
        const response = await fetch(`${API_URL}/debts/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(data)
        });

        if (response.ok) {
            document.getElementById('debts-modal').classList.add('hidden');
            document.getElementById('debts-modal').classList.remove('flex');
            loadDebts();
        }
    } catch (error) {
        console.error('Error adding debt:', error);
    }
}

async function markDebtPaid(debtId) {
    try {
        await fetch(`${API_URL}/debts/${debtId}/mark-paid/`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadDebts();
        loadBalance();
        loadTransactions();
        loadStatistics();
        loadAnalyticsSummary();
    } catch (error) {
        console.error('Error marking debt paid:', error);
    }
}

async function deleteDebt(debtId) {
    if (!confirm('Delete this debt?')) return;

    try {
        await fetch(`${API_URL}/debts/${debtId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadDebts();
    } catch (error) {
        console.error('Error deleting debt:', error);
    }
}

// Transactions functions
async function loadTransactions(filterCategory = 'All') {
    try {
        const response = await fetch(`${API_URL}/transactions/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        let transactions = await response.json();

        if (filterCategory !== 'All') {
            transactions = transactions.filter(t => t.category === filterCategory);
        }

        const container = document.getElementById('transactions-list');
        if (!container) return;

        if (transactions.length === 0) {
            container.innerHTML = '<p class="text-gray-500 text-center py-4">No transactions yet</p>';
            return;
        }

        container.innerHTML = transactions.slice(0, 50).map(t => {
            const txCurrency = t.currency || 'USD';
            const amountConverted = convertCurrency(t.amount, txCurrency, currentCurrency);
            const typeClass = t.type === 'income' ? 'text-green-600' : 'text-red-600';

            return `
                <tr class="border-b hover:bg-gray-50">
                    <td class="py-2 px-2">${t.date}</td>
                    <td class="py-2 px-2">${escapeHtml(t.description)}</td>
                    <td class="py-2 px-2"><span class="px-2 py-1 bg-gray-100 rounded text-xs">${t.category}</span></td>
                    <td class="py-2 px-2 ${typeClass} font-medium">${t.type === 'income' ? '+' : '-'}${formatCurrency(amountConverted)}</td>
                    <td class="py-2 px-2">
                        <button onclick="editTransaction(${t.id})" class="text-indigo-600 hover:underline text-sm mr-2">Edit</button>
                        <button onclick="deleteTransaction(${t.id})" class="text-red-600 hover:underline text-sm">Delete</button>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading transactions:', error);
    }
}

async function loadBalance() {
    try {
        const response = await fetch(`${API_URL}/transactions/balance/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await response.json();

        const balanceCurrency = data.currency || 'USD';
        const displayBalance = convertCurrency(data.balance, balanceCurrency, currentCurrency);
        const displayIncome = convertCurrency(data.income, balanceCurrency, currentCurrency);
        const displayExpenses = convertCurrency(data.expenses, balanceCurrency, currentCurrency);

        document.getElementById('balance').textContent = formatCurrency(displayBalance);
        document.getElementById('total-income').textContent = formatCurrency(displayIncome);
        document.getElementById('total-expenses').textContent = formatCurrency(displayExpenses);
    } catch (error) {
        console.error('Error loading balance:', error);
    }
}

async function loadStatistics() {
    try {
        const response = await fetch(`${API_URL}/transactions/stats/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const stats = await response.json();

        const container = document.getElementById('statistics');
        if (!container || !stats.by_category) return;

        if (Object.keys(stats.by_category).length === 0) {
            container.innerHTML = '<p class="text-gray-500 text-center py-4">No expense data yet</p>';
            return;
        }

        const statsCurrency = stats.currency || 'USD';
        const totalExpense = Object.values(stats.by_category).reduce((a, b) => a + b, 0);
        container.innerHTML = Object.entries(stats.by_category)
            .sort((a, b) => b[1] - a[1])
            .map(([category, amount]) => {
                const converted = convertCurrency(amount, statsCurrency, currentCurrency);
                const percentage = ((amount / totalExpense) * 100).toFixed(1);
                return `
                    <div>
                        <div class="flex justify-between text-sm mb-1">
                            <span>${category}</span>
                            <span>${formatCurrency(converted)}</span>
                        </div>
                        <div class="w-full bg-gray-200 rounded-full h-2">
                            <div class="bg-indigo-600 h-2 rounded-full" style="width: ${percentage}%"></div>
                        </div>
                    </div>
                `;
            }).join('');
    } catch (error) {
        console.error('Error loading statistics:', error);
    }
}

async function loadAnalyticsSummary() {
    try {
        const response = await fetch(`${API_URL}/analytics/summary/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const summary = await response.json();

        const container = document.getElementById('analytics-summary');
        if (!container) return;

        const sumCurrency = summary.currency || 'USD';
        const monthIncome = convertCurrency(summary.this_month?.income || 0, sumCurrency, currentCurrency);
        const monthExpense = convertCurrency(summary.this_month?.expense || 0, sumCurrency, currentCurrency);
        const monthBalance = convertCurrency(summary.this_month?.balance || 0, sumCurrency, currentCurrency);

        container.innerHTML = `
            <div class="grid grid-cols-3 gap-4">
                <div class="text-center">
                    <p class="text-2xl font-bold text-blue-600">${formatCurrency(monthIncome)}</p>
                    <p class="text-sm text-gray-500">Income</p>
                </div>
                <div class="text-center">
                    <p class="text-2xl font-bold text-red-600">${formatCurrency(monthExpense)}</p>
                    <p class="text-sm text-gray-500">Expenses</p>
                </div>
                <div class="text-center">
                    <p class="text-2xl font-bold ${summary.this_month?.balance >= 0 ? 'text-green-600' : 'text-red-600'}">${formatCurrency(monthBalance)}</p>
                    <p class="text-sm text-gray-500">Balance</p>
                </div>
            </div>
        `;
    } catch (error) {
        console.error('Error loading analytics:', error);
    }
}

function editTransaction(id) {
    fetch(`${API_URL}/transactions/${id}`, {
        headers: { 'Authorization': `Bearer ${authToken}` }
    })
    .then(res => res.json())
    .then(t => {
        document.getElementById('edit-id').value = t.id;
        document.getElementById('edit-amount').value = t.amount;
        document.getElementById('edit-description').value = t.description;
        document.getElementById('edit-type').value = t.type;
        document.getElementById('edit-category').value = t.category;
        document.getElementById('edit-currency').value = t.currency || 'USD';
        document.getElementById('edit-date').value = t.date;
        document.getElementById('edit-modal').classList.remove('hidden');
        document.getElementById('edit-modal').classList.add('flex');
    });
}

async function deleteTransaction(id) {
    if (!confirm('Delete this transaction?')) return;

    try {
        await fetch(`${API_URL}/transactions/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadAllData();
    } catch (error) {
        console.error('Error deleting transaction:', error);
    }
}

// Recurring transactions
async function loadRecurringTransactions() {
    try {
        const response = await fetch(`${API_URL}/recurring/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const recurring = await response.json();

        const container = document.getElementById('recurring-list');
        if (!container) return;

        if (recurring.length === 0) {
            container.innerHTML = '<p class="text-gray-500 text-center py-4">No recurring transactions</p>';
        } else {
            container.innerHTML = recurring.map(r => `
                <div class="border-b py-2 flex justify-between items-center">
                    <div>
                        <p class="font-medium">${escapeHtml(r.description)}</p>
                        <p class="text-sm text-gray-500">${formatCurrency(r.amount)} - ${r.recurrence_type}</p>
                    </div>
                    <button onclick="deleteRecurring(${r.id})" class="text-red-600 hover:underline text-sm">Delete</button>
                </div>
            `).join('');
        }
    } catch (error) {
        console.error('Error loading recurring:', error);
    }
}

function showRecurringModal() {
    document.getElementById('recurring-form').reset();
    document.getElementById('recurring-currency').value = currentCurrency;
    document.getElementById('recurring-modal').classList.remove('hidden');
    document.getElementById('recurring-modal').classList.add('flex');
}

async function handleRecurringSubmit(e) {
    e.preventDefault();
    const data = {
        amount: parseFloat(document.getElementById('recurring-amount').value),
        description: document.getElementById('recurring-description').value,
        type: document.getElementById('recurring-type').value,
        category: document.getElementById('recurring-category').value,
        currency: document.getElementById('recurring-currency').value,
        recurrence_type: document.getElementById('recurring-frequency').value,
        next_date: document.getElementById('recurring-next-date').value
    };

    try {
        const response = await fetch(`${API_URL}/recurring/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify(data)
        });

        if (response.ok) {
            document.getElementById('recurring-modal').classList.add('hidden');
            document.getElementById('recurring-modal').classList.remove('flex');
            loadRecurringTransactions();
        }
    } catch (error) {
        console.error('Error adding recurring:', error);
    }
}

async function deleteRecurring(id) {
    if (!confirm('Delete this recurring transaction?')) return;

    try {
        await fetch(`${API_URL}/recurring/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadRecurringTransactions();
    } catch (error) {
        console.error('Error deleting recurring:', error);
    }
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Initialize app after authentication
async function initializeApp() {
    document.getElementById('date').valueAsDate = new Date();
    document.getElementById('currency-select').value = currentCurrency;
    document.getElementById('transaction-currency').value = currentCurrency;

    updateUserInfo();

    await fetchExchangeRates();
    loadAllData();
    loadRecurringTransactions();
    loadNotifications();

    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }

    setupEventListeners();
}

function updateUserInfo() {
    if (currentUser) {
        document.getElementById('user-name').textContent = currentUser.name || currentUser.email.split('@')[0];
        document.getElementById('user-initial').textContent = (currentUser.name || currentUser.email)[0].toUpperCase();

        if (currentUser.is_admin) {
            document.getElementById('admin-btn').classList.remove('hidden');
        }
    }
}

function setupEventListeners() {
    document.getElementById('currency-select').addEventListener('change', async (e) => {
        currentCurrency = e.target.value;
        localStorage.setItem('currency', currentCurrency);
        await fetchExchangeRates();
        loadAllData();
    });

    document.getElementById('transaction-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const amount = parseFloat(document.getElementById('amount').value);
        const description = document.getElementById('description').value;
        const type = document.getElementById('type').value;
        const category = document.getElementById('category').value;
        const currency = document.getElementById('transaction-currency').value;
        const date = document.getElementById('date').value;

        try {
            const response = await fetch(`${API_URL}/transactions/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${authToken}`
                },
                body: JSON.stringify({ amount, description, type, category, currency, date })
            });

            if (response.ok) {
                document.getElementById('transaction-form').reset();
                document.getElementById('date').valueAsDate = new Date();
                document.getElementById('transaction-currency').value = currentCurrency;
                loadAllData();
            }
        } catch (error) {
            console.error('Error adding transaction:', error);
        }
    });

    document.getElementById('close-modal').addEventListener('click', () => {
        document.getElementById('edit-modal').classList.add('hidden');
        document.getElementById('edit-modal').classList.remove('flex');
    });

    document.getElementById('edit-modal').addEventListener('click', (e) => {
        if (e.target.id === 'edit-modal') {
            document.getElementById('edit-modal').classList.add('hidden');
            document.getElementById('edit-modal').classList.remove('flex');
        }
    });

    document.getElementById('edit-form').addEventListener('submit', async (e) => {
        e.preventDefault();

        const id = document.getElementById('edit-id').value;
        const amount = parseFloat(document.getElementById('edit-amount').value);
        const description = document.getElementById('edit-description').value;
        const type = document.getElementById('edit-type').value;
        const category = document.getElementById('edit-category').value;
        const currency = document.getElementById('edit-currency').value;
        const date = document.getElementById('edit-date').value;

        try {
            const response = await fetch(`${API_URL}/transactions/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${authToken}`
                },
                body: JSON.stringify({ amount, description, type, category, currency, date })
            });

            if (response.ok) {
                document.getElementById('edit-modal').classList.add('hidden');
                document.getElementById('edit-modal').classList.remove('flex');
                loadAllData();
            }
        } catch (error) {
            console.error('Error updating transaction:', error);
        }
    });

    document.getElementById('filter-category').addEventListener('change', (e) => {
        loadTransactions(e.target.value);
    });

    document.getElementById('export-btn').addEventListener('click', async () => {
        try {
            const response = await fetch(`${API_URL}/transactions/export/`, {
                headers: { 'Authorization': `Bearer ${authToken}` }
            });
            const data = await response.json();

            const blob = new Blob([data.csv], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `budget-transactions-${new Date().toISOString().split('T')[0]}.csv`;
            a.click();
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error('Error exporting transactions:', error);
        }
    });

    document.getElementById('user-menu-btn').addEventListener('click', () => {
        document.getElementById('user-menu').classList.toggle('hidden');
    });

    document.getElementById('profile-btn').addEventListener('click', showProfileModal);
    document.getElementById('logout-btn').addEventListener('click', logout);

    document.getElementById('close-profile-modal').addEventListener('click', () => {
        document.getElementById('profile-modal').classList.add('hidden');
        document.getElementById('profile-modal').classList.remove('flex');
    });

    document.getElementById('profile-form').addEventListener('submit', handleProfileUpdate);
    document.getElementById('delete-account-btn').addEventListener('click', handleDeleteAccount);

    document.getElementById('close-admin-modal').addEventListener('click', () => {
        document.getElementById('admin-modal').classList.add('hidden');
        document.getElementById('admin-modal').classList.remove('flex');
    });

    document.getElementById('admin-btn').addEventListener('click', showAdminPanel);
    document.getElementById('admin-currency').addEventListener('change', () => {
        loadAdminStats();
        loadAdminUsers();
    });

    // Recurring modal button uses onclick in HTML
    document.getElementById('close-recurring-modal').addEventListener('click', () => {
        document.getElementById('recurring-modal').classList.add('hidden');
        document.getElementById('recurring-modal').classList.remove('flex');
    });
    document.getElementById('recurring-form').addEventListener('submit', handleRecurringSubmit);

    document.getElementById('close-goals-modal').addEventListener('click', () => {
        document.getElementById('goals-modal').classList.add('hidden');
        document.getElementById('goals-modal').classList.remove('flex');
    });
    document.getElementById('goals-form').addEventListener('submit', handleGoalSubmit);

    document.getElementById('close-add-goal-modal').addEventListener('click', () => {
        document.getElementById('add-goal-modal').classList.add('hidden');
        document.getElementById('add-goal-modal').classList.remove('flex');
    });
    document.getElementById('add-goal-form').addEventListener('submit', handleAddToGoal);

    document.getElementById('close-debts-modal').addEventListener('click', () => {
        document.getElementById('debts-modal').classList.add('hidden');
        document.getElementById('debts-modal').classList.remove('flex');
    });
    document.getElementById('debts-form').addEventListener('submit', handleDebtSubmit);
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', async () => {
    if (!authToken) {
        showAuthScreen();
        setupAuthForms();
        return;
    }

    try {
        const response = await fetch(`${API_URL}/auth/me`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });

        if (!response.ok) {
            logout();
            return;
        }

        currentUser = await response.json();
        localStorage.setItem('currentUser', JSON.stringify(currentUser));
        showApp();

        // Initialize app only after successful auth
        document.getElementById('date').valueAsDate = new Date();
        document.getElementById('currency-select').value = currentCurrency;
        document.getElementById('transaction-currency').value = currentCurrency;
        updateUserInfo();

        await fetchExchangeRates();
        await loadAllData();

        // Load these separately with error handling
        try { await loadRecurringTransactions(); } catch (e) { console.error('Recurring load failed:', e); }
        try { await loadNotifications(); } catch (e) { console.error('Notifications load failed:', e); }

        setupEventListeners();

        if ('Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission();
        }
    } catch (error) {
        console.error('Auth check failed:', error);
        logout();
    }
});

// Authentication functions
function showAuthScreen() {
    document.getElementById('app-container').classList.add('hidden');
    document.getElementById('auth-container').classList.remove('hidden');
}

function showApp() {
    document.getElementById('auth-container').classList.add('hidden');
    document.getElementById('app-container').classList.remove('hidden');
}

function setupAuthForms() {
    const loginTab = document.getElementById('login-tab');
    const registerTab = document.getElementById('register-tab');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');

    loginTab.addEventListener('click', () => {
        loginTab.classList.add('text-indigo-600', 'border-indigo-600');
        loginTab.classList.remove('text-gray-400', 'border-gray-200');
        registerTab.classList.remove('text-indigo-600', 'border-indigo-600');
        registerTab.classList.add('text-gray-400', 'border-gray-200');
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
    });

    registerTab.addEventListener('click', () => {
        registerTab.classList.add('text-indigo-600', 'border-indigo-600');
        registerTab.classList.remove('text-gray-400', 'border-gray-200');
        loginTab.classList.remove('text-indigo-600', 'border-indigo-600');
        loginTab.classList.add('text-gray-400', 'border-gray-200');
        registerForm.classList.remove('hidden');
        loginForm.classList.add('hidden');
    });

    loginForm.addEventListener('submit', handleLogin);
    registerForm.addEventListener('submit', handleRegister);
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const errorEl = document.getElementById('login-error');

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        if (response.ok) {
            const data = await response.json();
            authToken = data.token;
            currentUser = data.user;
            localStorage.setItem('authToken', authToken);
            localStorage.setItem('currentUser', JSON.stringify(currentUser));

            showApp();
            await initializeApp();
        } else {
            const error = await response.json();
            errorEl.textContent = error.detail || 'Login failed';
            errorEl.classList.remove('hidden');
        }
    } catch (error) {
        errorEl.textContent = 'Network error. Please try again.';
        errorEl.classList.remove('hidden');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const name = document.getElementById('register-name').value;
    const email = document.getElementById('register-email').value;
    const password = document.getElementById('register-password').value;
    const errorEl = document.getElementById('register-error');

    try {
        const response = await fetch(`${API_URL}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password, name: name || null })
        });

        if (response.ok) {
            const data = await response.json();
            authToken = data.token;
            currentUser = data.user;
            localStorage.setItem('authToken', authToken);
            localStorage.setItem('currentUser', JSON.stringify(currentUser));

            showApp();
            await initializeApp();
        } else {
            const error = await response.json();
            errorEl.textContent = error.detail || 'Registration failed';
            errorEl.classList.remove('hidden');
        }
    } catch (error) {
        errorEl.textContent = 'Network error. Please try again.';
        errorEl.classList.remove('hidden');
    }
}

function logout() {
    const token = authToken;
    authToken = null;
    currentUser = null;
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');

    if (token) {
        fetch(`${API_URL}/auth/logout`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        }).catch(() => {});
    }

    showAuthScreen();
    setupAuthForms();
}

function showProfileModal() {
    document.getElementById('user-menu').classList.add('hidden');
    document.getElementById('profile-name').value = currentUser?.name || '';
    document.getElementById('profile-currency').value = currentCurrency;
    document.getElementById('profile-password').value = '';
    document.getElementById('profile-modal').classList.remove('hidden');
    document.getElementById('profile-modal').classList.add('flex');
}

async function handleProfileUpdate(e) {
    e.preventDefault();
    const name = document.getElementById('profile-name').value;
    const currency = document.getElementById('profile-currency').value;
    const password = document.getElementById('profile-password').value;

    try {
        const response = await fetch(`${API_URL}/auth/profile`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({ name, default_currency: currency, password: password || null })
        });

        if (response.ok) {
            currentUser = await response.json();
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
            currentCurrency = currency;
            localStorage.setItem('currency', currency);
            document.getElementById('currency-select').value = currency;
            document.getElementById('profile-modal').classList.add('hidden');
            document.getElementById('user-name').textContent = currentUser.name || currentUser.email.split('@')[0];
            document.getElementById('user-initial').textContent = (currentUser.name || currentUser.email)[0].toUpperCase();
            loadAllData();
        }
    } catch (error) {
        console.error('Error updating profile:', error);
    }
}

async function handleDeleteAccount() {
    if (!confirm('Are you sure you want to delete your account? This action cannot be undone.')) return;

    try {
        await fetch(`${API_URL}/auth/account`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        logout();
    } catch (error) {
        console.error('Error deleting account:', error);
    }
}

// Notifications
async function loadNotifications() {
    try {
        const response = await fetch(`${API_URL}/notifications/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const notifications = await response.json();

        const container = document.getElementById('notifications-list');
        const badge = document.getElementById('notification-badge');

        if (notifications.length === 0) {
            container.innerHTML = '<div class="p-4 text-gray-500 text-center">No notifications</div>';
            badge.classList.add('hidden');
            return;
        }

        badge.textContent = notifications.length;
        badge.classList.remove('hidden');

        container.innerHTML = notifications.map(n => `
            <div class="p-4 border-b hover:bg-gray-50">
                <div class="flex items-start gap-3">
                    <div class="flex-shrink-0 mt-1">
                        ${n.severity === 'error' ? '<span class="text-red-500">⚠️</span>' :
                          n.severity === 'warning' ? '<span class="text-orange-500">⚡</span>' :
                          n.severity === 'success' ? '<span class="text-green-500">✓</span>' :
                          '<span class="text-blue-500">ℹ️</span>'}
                    </div>
                    <div>
                        <p class="font-medium text-gray-800">${escapeHtml(n.title)}</p>
                        <p class="text-sm text-gray-600">${escapeHtml(n.message)}</p>
                    </div>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error loading notifications:', error);
    }
}

// Admin Panel functions
async function showAdminPanel() {
    document.getElementById('user-menu').classList.add('hidden');
    document.getElementById('admin-modal').classList.remove('hidden');
    document.getElementById('admin-modal').classList.add('flex');

    await loadAdminStats();
    await loadAdminUsers();
}

async function loadAdminStats() {
    try {
        const response = await fetch(`${API_URL}/admin/stats`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });

        if (response.status === 403) {
            alert('Admin access required');
            document.getElementById('admin-modal').classList.add('hidden');
            return;
        }

        const stats = await response.json();
        const displayCurrency = document.getElementById('admin-currency').value;

        document.getElementById('stat-total-users').textContent = stats.total_users;
        document.getElementById('stat-active-today').textContent = stats.active_users_today;
    } catch (error) {
        console.error('Error loading admin stats:', error);
    }
}

async function loadAdminUsers() {
    try {
        const response = await fetch(`${API_URL}/admin/users`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });

        if (response.status === 403) return;

        const users = await response.json();
        const displayCurrency = document.getElementById('admin-currency').value;

        const container = document.getElementById('admin-users-list');
        container.innerHTML = users.map(user => {
            const totalConverted = convertCurrency(user.total_transactions_amount, 'USD', displayCurrency);
            return `
                <tr class="border-b hover:bg-gray-50">
                    <td class="py-2 px-3">${user.id}</td>
                    <td class="py-2 px-3">${escapeHtml(user.email)}</td>
                    <td class="py-2 px-3">${escapeHtml(user.name || '-')}</td>
                    <td class="py-2 px-3">${user.transaction_count} (${formatCurrency(totalConverted, displayCurrency)})</td>
                    <td class="py-2 px-3">
                        ${user.is_admin
                            ? '<span class="px-2 py-1 bg-purple-100 text-purple-800 rounded text-xs">Admin</span>'
                            : '<span class="px-2 py-1 bg-gray-100 text-gray-600 rounded text-xs">User</span>'}
                    </td>
                    <td class="py-2 px-3">
                        ${user.is_admin
                            ? `<button onclick="removeAdmin(${user.id})" class="text-xs text-orange-600 hover:underline">Remove Admin</button>`
                            : `<button onclick="makeAdmin(${user.id})" class="text-xs text-purple-600 hover:underline">Make Admin</button>`}
                        <button onclick="deleteUser(${user.id})" class="text-xs text-red-600 hover:underline ml-2">Delete</button>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (error) {
        console.error('Error loading admin users:', error);
    }
}

async function makeAdmin(userId) {
    if (!confirm('Make this user an admin?')) return;
    try {
        await fetch(`${API_URL}/admin/users/${userId}/make-admin`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadAdminUsers();
    } catch (error) {
        console.error('Error making admin:', error);
    }
}

async function removeAdmin(userId) {
    if (!confirm('Remove admin privileges from this user?')) return;
    try {
        await fetch(`${API_URL}/admin/users/${userId}/remove-admin`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadAdminUsers();
    } catch (error) {
        console.error('Error removing admin:', error);
    }
}

async function deleteUser(userId) {
    if (!confirm('Delete this user and all their data? This cannot be undone!')) return;
    try {
        await fetch(`${API_URL}/admin/users/${userId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadAdminUsers();
        loadAdminStats();
    } catch (error) {
        console.error('Error deleting user:', error);
    }
}