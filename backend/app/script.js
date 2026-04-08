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
let appInitialized = false;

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
    await fetchExchangeRates();
    loadTransactions();
    loadBalance();
    loadStatistics();
    loadBudget();
    loadGoals();
    loadDebts();
    loadAnalyticsSummary();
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

        // Budget is stored in its own currency, spent is converted to that currency
        // We need to convert both to display currency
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

        container.innerHTML = goals.map(g => {
            const goalCurrency = g.goal.currency || 'USD';
            const targetConverted = convertCurrency(g.goal.target_amount, goalCurrency, currentCurrency);
            const currentConverted = convertCurrency(g.goal.current_amount, goalCurrency, currentCurrency);
            const dailyConverted = g.daily_savings_needed ? convertCurrency(g.daily_savings_needed, goalCurrency, currentCurrency) : null;

            return `
            <div class="bg-gray-50 rounded-lg p-4">
                <div class="flex justify-between items-start mb-2">
                    <div>
                        <h4 class="font-semibold">${escapeHtml(g.goal.name)}</h4>
                        <span class="text-xs text-gray-400">${goalCurrency}</span>
                    </div>
                    <div class="flex gap-2">
                        <button onclick="addSavingsToGoal(${g.goal.id}, '${goalCurrency}')" class="text-green-600 hover:text-green-800 text-sm">+ Add</button>
                        <button onclick="deleteGoal(${g.goal.id})" class="text-red-600 hover:text-red-800 text-sm">Delete</button>
                    </div>
                </div>
                <div class="mb-2">
                    <div class="w-full bg-gray-200 rounded-full h-3">
                        <div class="bg-indigo-500 h-3 rounded-full" style="width: ${g.percentage}%"></div>
                    </div>
                </div>
                <div class="text-sm text-gray-600">
                    <span>${formatCurrency(currentConverted)} / ${formatCurrency(targetConverted)}</span>
                    <span class="float-right">${g.percentage.toFixed(1)}%</span>
                </div>
                ${g.goal.deadline ? `<p class="text-xs text-gray-400 mt-1">Due: ${formatDate(g.goal.deadline)}</p>` : ''}
                ${dailyConverted ? `<p class="text-xs text-gray-500 mt-1">Save ${formatCurrency(dailyConverted)}/day</p>` : ''}
            </div>
        `}).join('');
    } catch (error) {
        console.error('Error loading goals:', error);
    }
}

async function showGoalModal() {
    const name = prompt('Goal name:');
    if (!name) return;

    const amount = prompt('Target amount:');
    if (!amount) return;

    const currencies = ['USD', 'EUR', 'RUB', 'GBP', 'JPY', 'KZT'];
    const currency = prompt(`Currency:\n${currencies.join(', ')}`, currentCurrency);
    if (!currency || !currencies.includes(currency.toUpperCase())) {
        alert('Invalid currency. Using ' + currentCurrency);
    }

    const deadline = prompt('Deadline (YYYY-MM-DD, optional):');

    try {
        await fetch(`${API_URL}/goals/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                name: name,
                target_amount: parseFloat(amount),
                current_amount: 0,
                currency: (currency || currentCurrency).toUpperCase(),
                deadline: deadline || null
            })
        });
        loadGoals();
    } catch (error) {
        console.error('Error creating goal:', error);
    }
}

async function addSavingsToGoal(goalId, goalCurrency) {
    const amount = prompt('Amount to add:');
    if (!amount) return;

    const addCurrency = prompt(`Currency (goal is in ${goalCurrency}):`, goalCurrency);
    if (!addCurrency) return;

    try {
        await fetch(`${API_URL}/goals/${goalId}/add-savings?amount=${parseFloat(amount)}&currency=${addCurrency}`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        loadGoals();
    } catch (error) {
        console.error('Error adding savings:', error);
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

        const container = document.getElementById('debts-list');
        if (!container) return;

        if (data.debts.length === 0) {
            container.innerHTML = `
                <div class="text-center py-4">
                    <p class="text-gray-500">No debts recorded</p>
                    <button onclick="showDebtModal()" class="mt-2 text-indigo-600 hover:underline">Add Debt</button>
                </div>
            `;
            return;
        }

        // Convert all debt amounts to display currency and sum
        let totalOwedToUser = 0;
        let totalYouOwe = 0;

        data.debts.forEach(d => {
            const convertedAmount = convertCurrency(d.amount, d.currency || 'USD', currentCurrency);
            if (d.is_owed_to_user) {
                totalOwedToUser += convertedAmount;
            } else {
                totalYouOwe += convertedAmount;
            }
        });

        const netBalance = totalOwedToUser - totalYouOwe;

        const owedToYou = data.debts.filter(d => d.is_owed_to_user);
        const youOwe = data.debts.filter(d => !d.is_owed_to_user);

        container.innerHTML = `
            <div class="mb-4 p-3 bg-gray-50 rounded">
                <div class="flex justify-between">
                    <span class="text-green-600">Owed to you: ${formatCurrency(totalOwedToUser)}</span>
                    <span class="text-red-600">You owe: ${formatCurrency(totalYouOwe)}</span>
                </div>
                <div class="mt-2 font-semibold ${netBalance >= 0 ? 'text-green-600' : 'text-red-600'}">
                    Net: ${formatCurrency(Math.abs(netBalance))} ${netBalance >= 0 ? '(receivable)' : '(payable)'}
                </div>
            </div>
            ${owedToYou.length > 0 ? `<h5 class="font-medium text-green-700 mb-2">Owed to You</h5>` + owedToYou.map(d => debtCard(d)).join('') : ''}
            ${youOwe.length > 0 ? `<h5 class="font-medium text-red-700 mb-2 mt-4">You Owe</h5>` + youOwe.map(d => debtCard(d)).join('') : ''}
            <button onclick="showDebtModal()" class="mt-4 text-indigo-600 hover:underline text-sm">+ Add Debt</button>
        `;
    } catch (error) {
        console.error('Error loading debts:', error);
    }
}

function debtCard(debt) {
    const isOverdue = debt.due_date && new Date(debt.due_date) < new Date();
    // Convert amount from debt's currency to display currency
    const amountConverted = convertCurrency(debt.amount, debt.currency || 'USD', currentCurrency);
    return `
        <div class="bg-gray-50 rounded p-3 mb-2 ${isOverdue ? 'border-l-4 border-orange-500' : ''}">
            <div class="flex justify-between">
                <span class="font-medium">${escapeHtml(debt.person_name)}</span>
                <span class="${debt.is_owed_to_user ? 'text-green-600' : 'text-red-600'}">${formatCurrency(amountConverted)}</span>
            </div>
            ${debt.description ? `<p class="text-sm text-gray-500">${escapeHtml(debt.description)}</p>` : ''}
            ${debt.due_date ? `<p class="text-xs ${isOverdue ? 'text-orange-600' : 'text-gray-400'}">Due: ${formatDate(debt.due_date)}</p>` : ''}
            <div class="mt-2 flex gap-2">
                <button onclick="markDebtPaid(${debt.id})" class="text-green-600 hover:text-green-800 text-xs">Mark Paid</button>
                <button onclick="deleteDebt(${debt.id})" class="text-red-600 hover:text-red-800 text-xs">Delete</button>
            </div>
        </div>
    `;
}

async function showDebtModal() {
    const person = prompt('Person name:');
    if (!person) return;

    const amount = prompt('Amount:');
    if (!amount) return;

    const currencies = ['USD', 'EUR', 'RUB', 'GBP', 'JPY', 'KZT'];
    const currency = prompt(`Currency:\n${currencies.join(', ')}`, currentCurrency);
    if (!currency || !currencies.includes(currency.toUpperCase())) {
        alert('Invalid currency. Using ' + currentCurrency);
    }

    const isOwedToUser = confirm('Is this money owed TO you?\n\nOK = Someone owes you money\nCancel = You owe someone money');

    const dueDate = prompt('Due date (YYYY-MM-DD, optional):');

    try {
        await fetch(`${API_URL}/debts/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                person_name: person,
                amount: parseFloat(amount),
                currency: (currency || currentCurrency).toUpperCase(),
                description: '',
                due_date: dueDate || null,
                is_owed_to_user: isOwedToUser
            })
        });
        loadDebts();
    } catch (error) {
        console.error('Error creating debt:', error);
    }
}

async function markDebtPaid(debtId) {
    if (!confirm('Mark this debt as paid?\n\nThis will add a transaction to your balance.')) return;
    try {
        const response = await fetch(`${API_URL}/debts/${debtId}/mark-paid`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await response.json();

        if (response.ok) {
            // Show confirmation of transaction created
            alert(`${data.transaction_type === 'income' ? 'Income' : 'Expense'} added: ${CURRENCIES[data.currency]?.symbol || '$'}${data.amount}`);
        }

        loadDebts();
        loadBalance();
        loadBudget();
    } catch (error) {
        console.error('Error marking debt:', error);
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

// Analytics
async function loadAnalyticsSummary() {
    try {
        const response = await fetch(`${API_URL}/analytics/summary/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const data = await response.json();

        const container = document.getElementById('analytics-summary');
        if (!container) return;

        // Convert amounts to current currency
        const incomeMonthConverted = convertCurrency(data.this_month.income, 'USD', currentCurrency);
        const expenseMonthConverted = convertCurrency(data.this_month.expense, 'USD', currentCurrency);

        container.innerHTML = `
            <div class="grid grid-cols-2 gap-4">
                <div class="bg-green-50 p-3 rounded-lg">
                    <p class="text-sm text-gray-500">This Month Income</p>
                    <p class="text-lg font-semibold text-green-600">${formatCurrency(incomeMonthConverted)}</p>
                </div>
                <div class="bg-red-50 p-3 rounded-lg">
                    <p class="text-sm text-gray-500">This Month Expenses</p>
                    <p class="text-lg font-semibold text-red-600">${formatCurrency(expenseMonthConverted)}</p>
                </div>
            </div>
        `;
    } catch (error) {
        console.error('Error loading analytics:', error);
    }
}

// Transaction functions
async function editTransaction(id) {
    try {
        const response = await fetch(`${API_URL}/transactions/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const transactions = await response.json();
        const transaction = transactions.find(t => t.id === id);

        if (!transaction) return;

        document.getElementById('edit-id').value = transaction.id;
        document.getElementById('edit-amount').value = transaction.amount;
        document.getElementById('edit-description').value = transaction.description;
        document.getElementById('edit-type').value = transaction.type;
        document.getElementById('edit-category').value = transaction.category;
        document.getElementById('edit-currency').value = transaction.currency || 'USD';
        document.getElementById('edit-date').value = transaction.date;

        document.getElementById('edit-modal').classList.remove('hidden');
        document.getElementById('edit-modal').classList.add('flex');
    } catch (error) {
        console.error('Error loading transaction for edit:', error);
    }
}

async function deleteTransaction(id) {
    if (!confirm('Are you sure you want to delete this transaction?')) return;

    try {
        const response = await fetch(`${API_URL}/transactions/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${authToken}` }
        });

        if (response.ok) {
            loadTransactions(document.getElementById('filter-category').value);
            loadBalance();
            loadStatistics();
            loadBudget();
        }
    } catch (error) {
        console.error('Error deleting transaction:', error);
    }
}

async function loadTransactions(category = 'All') {
    try {
        const url = category === 'All'
            ? `${API_URL}/transactions/`
            : `${API_URL}/transactions/?category=${category}`;

        const response = await fetch(url, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const transactions = await response.json();

        const tbody = document.getElementById('transactions-list');

        if (transactions.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center py-8 text-gray-500">No transactions yet</td></tr>';
            return;
        }

        tbody.innerHTML = transactions.map(t => {
            const originalCurrency = t.currency || 'USD';
            const displayAmount = convertCurrency(t.amount, originalCurrency, currentCurrency);

            return `
            <tr class="border-b border-gray-100">
                <td class="py-3 px-2">${formatDate(t.date)}</td>
                <td class="py-3 px-2">${escapeHtml(t.description)}</td>
                <td class="py-3 px-2">
                    <span class="px-2 py-1 text-xs rounded-full bg-gray-100">${escapeHtml(t.category)}</span>
                </td>
                <td class="py-3 px-2 text-right font-medium ${t.type === 'income' ? 'transaction-income' : 'transaction-expense'}">
                    ${t.type === 'income' ? '+' : '-'}${formatCurrency(displayAmount)}
                    ${originalCurrency !== currentCurrency ? `<span class="text-xs text-gray-400">(${CURRENCIES[originalCurrency].symbol}${t.amount.toFixed(2)})</span>` : ''}
                </td>
                <td class="py-3 px-2 text-center">
                    <button onclick="editTransaction(${t.id})" class="text-indigo-600 hover:text-indigo-800 mr-2">Edit</button>
                    <button onclick="deleteTransaction(${t.id})" class="text-red-600 hover:text-red-800">Delete</button>
                </td>
            </tr>
        `}).join('');
    } catch (error) {
        console.error('Error loading transactions:', error);
    }
}

async function loadBalance() {
    try {
        const response = await fetch(`${API_URL}/transactions/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const transactions = await response.json();

        let totalIncome = 0;
        let totalExpenses = 0;

        transactions.forEach(t => {
            const originalCurrency = t.currency || 'USD';
            const convertedAmount = convertCurrency(t.amount, originalCurrency, currentCurrency);

            if (t.type === 'income') {
                totalIncome += convertedAmount;
            } else {
                totalExpenses += convertedAmount;
            }
        });

        const balance = totalIncome - totalExpenses;

        const balanceEl = document.getElementById('balance');
        balanceEl.textContent = formatCurrency(balance);
        balanceEl.className = `text-4xl font-bold text-center py-4 ${balance >= 0 ? 'balance-positive' : 'balance-negative'}`;

        document.getElementById('total-income').textContent = formatCurrency(totalIncome);
        document.getElementById('total-expenses').textContent = formatCurrency(totalExpenses);
    } catch (error) {
        console.error('Error loading balance:', error);
    }
}

async function loadStatistics() {
    try {
        const response = await fetch(`${API_URL}/transactions/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const transactions = await response.json();

        const expenses = transactions.filter(t => t.type === 'expense');
        const categoryTotals = {};

        expenses.forEach(t => {
            const originalCurrency = t.currency || 'USD';
            const convertedAmount = convertCurrency(t.amount, originalCurrency, currentCurrency);
            const cat = t.category;
            categoryTotals[cat] = (categoryTotals[cat] || 0) + convertedAmount;
        });

        const container = document.getElementById('statistics');
        const categories = Object.entries(categoryTotals).map(([category, total]) => ({ category, total }));

        if (categories.length === 0) {
            container.innerHTML = '<p class="text-gray-500 text-center py-4">No expense data yet</p>';
            return;
        }

        const maxTotal = Math.max(...categories.map(c => c.total));

        container.innerHTML = categories.map(c => `
            <div class="flex items-center gap-4">
                <span class="w-28 text-sm font-medium text-gray-600">${escapeHtml(c.category)}</span>
                <div class="flex-1 bg-gray-200 rounded-full h-6 overflow-hidden">
                    <div class="category-bar" style="width: ${(c.total / maxTotal * 100)}%"></div>
                </div>
                <span class="w-24 text-right font-semibold">${formatCurrency(c.total)}</span>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error loading statistics:', error);
    }
}

// Helper functions
function formatDate(dateStr) {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Initialize app after authentication
async function initializeApp() {
    if (appInitialized) return;
    appInitialized = true;

    document.getElementById('date').valueAsDate = new Date();
    document.getElementById('currency-select').value = currentCurrency;
    document.getElementById('transaction-currency').value = currentCurrency;

    updateUserInfo();

    await fetchExchangeRates();
    loadAllData();
    loadRecurringTransactions();
    loadNotifications();

    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }

    setupEventListeners();
}

function updateUserInfo() {
    if (currentUser) {
        document.getElementById('user-name').textContent = currentUser.name || currentUser.email.split('@')[0];
        document.getElementById('user-initial').textContent = (currentUser.name || currentUser.email)[0].toUpperCase();

        // Show admin button if user is admin
        if (currentUser.is_admin) {
            document.getElementById('admin-btn').classList.remove('hidden');
        }
    }
}

function setupEventListeners() {
    // Event listeners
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

    // Modal handlers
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
            const response = await fetch(`${API_URL}/transactions/export/`);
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

    // User menu toggle
    document.getElementById('user-menu-btn').addEventListener('click', () => {
        document.getElementById('user-menu').classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#user-menu-btn') && !e.target.closest('#user-menu')) {
            document.getElementById('user-menu').classList.add('hidden');
        }
    });

    // Profile modal
    document.getElementById('profile-btn').addEventListener('click', showProfileModal);
    document.getElementById('close-profile-modal').addEventListener('click', () => {
        document.getElementById('profile-modal').classList.add('hidden');
        document.getElementById('profile-modal').classList.remove('flex');
    });
    document.getElementById('profile-form').addEventListener('submit', handleProfileUpdate);
    document.getElementById('delete-account-btn').addEventListener('click', handleDeleteAccount);

    // Logout
    document.getElementById('logout-btn').addEventListener('click', logout);

    // Notifications
    document.getElementById('notification-btn').addEventListener('click', toggleNotificationsPanel);
    document.getElementById('close-notifications').addEventListener('click', () => {
        document.getElementById('notifications-panel').classList.add('translate-x-full');
    });

    // Recurring transactions modal
    document.getElementById('close-recurring-modal').addEventListener('click', () => {
        document.getElementById('recurring-modal').classList.add('hidden');
        document.getElementById('recurring-modal').classList.remove('flex');
    });
    document.getElementById('recurring-form').addEventListener('submit', handleRecurringSubmit);

    // Bank import modal
    document.getElementById('close-bank-modal').addEventListener('click', () => {
        document.getElementById('bank-import-modal').classList.add('hidden');
        document.getElementById('bank-import-modal').classList.remove('flex');
    });
    document.getElementById('bank-file').addEventListener('change', handleBankFileSelect);
    document.getElementById('process-import').addEventListener('click', handleBankImport);

    // Receipt scanner modal
    document.getElementById('close-scanner-modal').addEventListener('click', () => {
        document.getElementById('receipt-scanner-modal').classList.add('hidden');
        document.getElementById('receipt-scanner-modal').classList.remove('flex');
        stopQrScanner();
    });
    document.getElementById('receipt-image').addEventListener('change', handleReceiptImage);
    document.getElementById('create-ocr-transaction').addEventListener('click', handleCreateOcrTransaction);

    // QR Code scanner
    document.getElementById('tab-qr').addEventListener('click', () => switchReceiptTab('qr'));
    document.getElementById('tab-photo').addEventListener('click', () => switchReceiptTab('photo'));
    document.getElementById('parse-qr-btn').addEventListener('click', parseQrText);
    document.getElementById('create-qr-transaction').addEventListener('click', handleCreateQrTransaction);

    // Admin panel
    document.getElementById('admin-btn').addEventListener('click', showAdminPanel);
    document.getElementById('close-admin-modal').addEventListener('click', () => {
        document.getElementById('admin-modal').classList.add('hidden');
        document.getElementById('admin-modal').classList.remove('flex');
    });
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', async () => {
    // Check authentication first
    if (!authToken) {
        showAuthScreen();
        setupAuthForms();
        return;
    }

    // Verify token is still valid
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
        await initializeApp();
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
    authToken = null;
    currentUser = null;
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');

    // Try to notify server
    fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${authToken}` }
    }).catch(() => {});

    showAuthScreen();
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

        // Show browser notification for critical ones
        if ('Notification' in window && Notification.permission === 'granted') {
            notifications.filter(n => n.severity === 'error' || n.severity === 'warning').forEach(n => {
                new Notification(n.title, { body: n.message });
            });
        }
    } catch (error) {
        console.error('Error loading notifications:', error);
    }
}

function toggleNotificationsPanel() {
    const panel = document.getElementById('notifications-panel');
    panel.classList.toggle('translate-x-full');
}

// Recurring Transactions
async function loadRecurringTransactions() {
    try {
        const response = await fetch(`${API_URL}/recurring/`, {
            headers: { 'Authorization': `Bearer ${authToken}` }
        });
        const recurring = await response.json();

        const container = document.getElementById('recurring-list');

        if (recurring.length === 0) {
            container.innerHTML = `
                <div class="text-center py-4">
                    <p class="text-gray-500 text-sm">No recurring transactions</p>
                </div>
            `;
            return;
        }

        container.innerHTML = recurring.map(r => `
            <div class="bg-gray-50 rounded p-3 mb-2">
                <div class="flex justify-between items-start">
                    <div>
                        <p class="font-medium">${escapeHtml(r.description)}</p>
                        <p class="text-sm text-gray-500">${r.recurrence_type} • Next: ${formatDate(r.next_date)}</p>
                    </div>
                    <div class="text-right">
                        <p class="${r.type === 'income' ? 'text-green-600' : 'text-red-600'} font-medium">
                            ${r.type === 'income' ? '+' : '-'}${CURRENCIES[r.currency || 'USD']?.symbol}${r.amount.toFixed(2)}
                        </p>
                        <button onclick="deleteRecurring(${r.id})" class="text-xs text-red-600 hover:underline">Delete</button>
                    </div>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error loading recurring:', error);
    }
}

function showRecurringModal() {
    document.getElementById('recurring-form').reset();
    document.getElementById('recurring-next-date').valueAsDate = new Date();
    document.getElementById('recurring-currency').value = currentCurrency;
    document.getElementById('recurring-modal').classList.remove('hidden');
    document.getElementById('recurring-modal').classList.add('flex');
}

async function handleRecurringSubmit(e) {
    e.preventDefault();

    const data = {
        description: document.getElementById('recurring-description').value,
        amount: parseFloat(document.getElementById('recurring-amount').value),
        currency: document.getElementById('recurring-currency').value,
        type: document.getElementById('recurring-type').value,
        category: document.getElementById('recurring-category').value,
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
        console.error('Error creating recurring:', error);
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

// Bank Import
function showBankImportModal() {
    document.getElementById('bank-file').value = '';
    document.getElementById('import-preview').classList.add('hidden');
    document.getElementById('import-result').classList.add('hidden');
    document.getElementById('import-currency').value = currentCurrency;
    document.getElementById('bank-import-modal').classList.remove('hidden');
    document.getElementById('bank-import-modal').classList.add('flex');
}

let bankImportData = [];

function handleBankFileSelect(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        const text = event.target.result;
        const lines = text.split('\n').filter(line => line.trim());
        bankImportData = [];

        // Parse CSV
        const headers = lines[0].toLowerCase().split(',').map(h => h.trim());
        const amountIdx = headers.findIndex(h => h.includes('amount'));
        const dateIdx = headers.findIndex(h => h.includes('date'));
        const descIdx = headers.findIndex(h => h.includes('desc'));
        const typeIdx = headers.findIndex(h => h.includes('type'));
        const catIdx = headers.findIndex(h => h.includes('category'));

        for (let i = 1; i < lines.length && i <= 100; i++) {
            const values = lines[i].split(',').map(v => v.trim());
            if (values.length >= 2) {
                bankImportData.push({
                    date: dateIdx >= 0 ? values[dateIdx] : new Date().toISOString().split('T')[0],
                    description: descIdx >= 0 ? values[descIdx] : 'Imported transaction',
                    amount: amountIdx >= 0 ? parseFloat(values[amountIdx].replace(/[^0-9.-]/g, '')) || 0 : 0,
                    type: typeIdx >= 0 ? values[typeIdx].toLowerCase() : 'expense',
                    category: catIdx >= 0 ? values[catIdx] : 'Other'
                });
            }
        }

        // Show preview
        const previewContent = document.getElementById('import-preview-content');
        previewContent.innerHTML = `
            <table class="w-full text-xs">
                <thead>
                    <tr><th>Date</th><th>Description</th><th>Amount</th><th>Type</th></tr>
                </thead>
                <tbody>
                    ${bankImportData.slice(0, 5).map(r => `
                        <tr>
                            <td>${r.date}</td>
                            <td>${escapeHtml(r.description.substring(0, 20))}</td>
                            <td>${r.amount.toFixed(2)}</td>
                            <td>${r.type}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
            <p class="mt-2 text-gray-500">${bankImportData.length} transactions found</p>
        `;
        document.getElementById('import-preview').classList.remove('hidden');
    };
    reader.readAsText(file);
}

async function handleBankImport() {
    if (bankImportData.length === 0) {
        alert('No data to import');
        return;
    }

    const currency = document.getElementById('import-currency').value;
    const resultEl = document.getElementById('import-result');
    let successCount = 0;

    for (const row of bankImportData) {
        try {
            const response = await fetch(`${API_URL}/transactions/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${authToken}`
                },
                body: JSON.stringify({
                    amount: Math.abs(row.amount),
                    description: row.description,
                    type: row.amount >= 0 ? 'income' : 'expense',
                    category: row.category || 'Other',
                    currency: currency,
                    date: row.date
                })
            });
            if (response.ok) successCount++;
        } catch (error) {
            console.error('Import error:', error);
        }
    }

    resultEl.innerHTML = `<p class="text-green-600">Successfully imported ${successCount} of ${bankImportData.length} transactions</p>`;
    resultEl.classList.remove('hidden');

    setTimeout(() => {
        document.getElementById('bank-import-modal').classList.add('hidden');
        loadAllData();
    }, 2000);
}

// Receipt Scanner (OCR)
function showReceiptScanner() {
    // Reset all tabs and states
    document.getElementById('receipt-image').value = '';
    document.getElementById('ocr-preview').classList.add('hidden');
    document.getElementById('ocr-result').classList.add('hidden');
    document.getElementById('qr-result').classList.add('hidden');
    document.getElementById('qr-text-input').value = '';
    document.getElementById('qr-amount').value = '';
    document.getElementById('qr-store').value = '';

    // Reset to QR tab
    switchReceiptTab('qr');

    document.getElementById('receipt-scanner-modal').classList.remove('hidden');
    document.getElementById('receipt-scanner-modal').classList.add('flex');
}

function handleReceiptImage(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        document.getElementById('receipt-preview-img').src = event.target.result;
        document.getElementById('ocr-preview').classList.remove('hidden');
        document.getElementById('ocr-status').textContent = 'Processing receipt...';

        // Use Tesseract.js with Russian + English for better Russian receipt recognition
        Tesseract.recognize(file, 'rus+eng', {
            logger: m => {
                if (m.status === 'recognizing text') {
                    document.getElementById('ocr-status').textContent = `Processing: ${Math.round(m.progress * 100)}%`;
                }
            }
        }).then(({ data: { text } }) => {
            parseReceiptText(text);
        }).catch(err => {
            console.error('OCR Error:', err);
            document.getElementById('ocr-status').textContent = 'Error processing receipt. Please try again.';
        });
    };
    reader.readAsDataURL(file);
}

function parseReceiptText(text) {
    document.getElementById('ocr-status').textContent = 'Receipt processed!';

    let amount = null;
    const lines = text.split('\n').map(l => l.trim()).filter(l => l);

    // Priority 1: Find "ИТОГ" (uppercase) on its own line, amount is on next line
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        // Check for standalone "ИТОГ" or "ИТОГО" (uppercase, possibly with whitespace)
        if (/^ИТОГО?$/.test(line.toUpperCase().replace(/\s/g, ''))) {
            // Look at next line for amount
            if (i + 1 < lines.length) {
                const nextLine = lines[i + 1];
                const numMatch = nextLine.match(/(\d+[.,]\d{2})/);
                if (numMatch) {
                    amount = parseFloat(numMatch[1].replace(',', '.'));
                    break;
                }
            }
            // Or check same line if amount is there
            const sameLineMatch = line.match(/(\d+[.,]\d{2})/);
            if (sameLineMatch) {
                amount = parseFloat(sameLineMatch[1].replace(',', '.'));
                break;
            }
        }
    }

    // Priority 2: Find "ИТОГ" with amount on same line (but NOT "Итог без скидок")
    if (!amount) {
        for (const line of lines) {
            const upperLine = line.toUpperCase();
            // Match "ИТОГ" with number, but exclude "без скидок"
            if (upperLine.includes('ИТОГ') && !upperLine.includes('БЕЗ СКИДОК') && !upperLine.includes('БЕЗ СКИД')) {
                const numMatch = line.match(/(\d+[.,]\d{2})/);
                if (numMatch) {
                    amount = parseFloat(numMatch[1].replace(',', '.'));
                    break;
                }
            }
        }
    }

    // Priority 3: Look for "К ОПЛАТЕ" or "К ОПЛАТ" with amount
    if (!amount) {
        for (const line of lines) {
            const upperLine = line.toUpperCase();
            if (upperLine.includes('К ОПЛАТ') || upperLine.includes('К_ОПЛАТ')) {
                const numMatch = line.match(/(\d+[.,]\d{2})/);
                if (numMatch) {
                    amount = parseFloat(numMatch[1].replace(',', '.'));
                    break;
                }
            }
        }
    }

    // Priority 4: Look for payment method lines (безналичными/наличными) with amount
    if (!amount) {
        for (const line of lines) {
            const upperLine = line.toUpperCase();
            if (upperLine.includes('БЕЗНАЛИЧ') || upperLine.includes('НАЛИЧН') || upperLine.includes('КАРТОЙ')) {
                const numMatch = line.match(/(\d+[.,]\d{2})/);
                if (numMatch) {
                    amount = parseFloat(numMatch[1].replace(',', '.'));
                    break;
                }
            }
        }
    }

    // Priority 5: English receipts - TOTAL, SUM
    if (!amount) {
        for (const line of lines) {
            const upperLine = line.toUpperCase();
            if ((upperLine.includes('TOTAL') || upperLine.includes('SUM') || upperLine.includes('AMOUNT DUE')) &&
                !upperLine.includes('SUBTOTAL')) {
                const numMatch = line.match(/(\d+[.,]\d{2})/);
                if (numMatch) {
                    amount = parseFloat(numMatch[1].replace(',', '.'));
                    break;
                }
            }
        }
    }

    // Priority 6: Fallback - largest amount found
    if (!amount) {
        const allAmounts = [];
        const amountPattern = /(\d+[.,]\d{2})/g;
        let match;
        while ((match = amountPattern.exec(text)) !== null) {
            const num = parseFloat(match[1].replace(',', '.'));
            if (!isNaN(num) && num > 0) {
                allAmounts.push(num);
            }
        }
        if (allAmounts.length > 0) {
            amount = Math.max(...allAmounts);
        }
    }

    // Extract store name - look for known Russian stores or use first line
    let storeName = 'Receipt';
    const storePatterns = [
        /магнит/i, /пятёрочка/i, /перекрёсток/i, /лыбедмиль/i, /дикси/i,
        /ашан/i, /карусель/i, /окей/i, /лента/i, /продукты/i
    ];

    for (const line of lines.slice(0, 5)) {
        for (const pattern of storePatterns) {
            if (pattern.test(line)) {
                storeName = line.substring(0, 50);
                break;
            }
        }
        if (storeName !== 'Receipt') break;
    }

    if (storeName === 'Receipt') {
        // Use first meaningful line (skip empty and short lines)
        for (const line of lines) {
            if (line.length > 3 && !/^\d+$/.test(line)) {
                storeName = line.substring(0, 50);
                break;
            }
        }
    }

    document.getElementById('ocr-amount').value = amount || '';
    document.getElementById('ocr-description').value = storeName;
    document.getElementById('ocr-result').classList.remove('hidden');
}

async function handleCreateOcrTransaction() {
    const amount = parseFloat(document.getElementById('ocr-amount').value);
    const description = document.getElementById('ocr-description').value;
    const category = document.getElementById('ocr-category').value;

    if (!amount || !description) {
        alert('Please fill in amount and description');
        return;
    }

    try {
        const response = await fetch(`${API_URL}/transactions/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                amount: amount,
                description: description,
                type: 'expense',
                category: category,
                currency: currentCurrency,
                date: new Date().toISOString().split('T')[0]
            })
        });

        if (response.ok) {
            document.getElementById('receipt-scanner-modal').classList.add('hidden');
            loadAllData();
        }
    } catch (error) {
        console.error('Error creating transaction:', error);
    }
}

// QR Code Scanner functions
function switchReceiptTab(tab) {
    const qrTab = document.getElementById('tab-qr');
    const photoTab = document.getElementById('tab-photo');
    const qrContent = document.getElementById('qr-tab-content');
    const photoContent = document.getElementById('photo-tab-content');

    if (tab === 'qr') {
        qrTab.classList.add('border-indigo-600', 'text-indigo-600');
        qrTab.classList.remove('text-gray-500');
        photoTab.classList.remove('border-indigo-600', 'text-indigo-600');
        photoTab.classList.add('text-gray-500');
        qrContent.classList.remove('hidden');
        photoContent.classList.add('hidden');
    } else {
        photoTab.classList.add('border-indigo-600', 'text-indigo-600');
        photoTab.classList.remove('text-gray-500');
        qrTab.classList.remove('border-indigo-600', 'text-indigo-600');
        qrTab.classList.add('text-gray-500');
        photoContent.classList.remove('hidden');
        qrContent.classList.add('hidden');
    }
}

async function parseQrText() {
    const qrText = document.getElementById('qr-text-input').value.trim();
    if (!qrText) {
        alert('Вставьте данные из QR-кода');
        return;
    }

    // Show loading
    const parseBtn = document.getElementById('parse-qr-btn');
    const originalText = parseBtn.textContent;
    parseBtn.textContent = 'Загрузка...';
    parseBtn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/receipt/parse`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({ qr_text: qrText })
        });

        const data = await response.json();

        if (data.success && data.receipt) {
            // Populate form with receipt data
            document.getElementById('qr-amount').value = data.receipt.total.toFixed(2);
            document.getElementById('qr-store').value = data.receipt.store_name || 'Магазин';

            // Show items if available
            if (data.receipt.items && data.receipt.items.length > 0) {
                showReceiptItems(data.receipt);
            } else {
                document.getElementById('qr-result').classList.remove('hidden');
            }
        } else {
            // Fallback to local parsing
            parseLocal(qrText);
        }
    } catch (error) {
        console.error('Error parsing receipt:', error);
        // Fallback to local parsing
        parseLocal(qrText);
    } finally {
        parseBtn.textContent = originalText;
        parseBtn.disabled = false;
    }
}

function parseLocal(qrText) {
    // Parse QR code parameters locally
    const params = {};
    qrText.split('&').forEach(pair => {
        let [key, value] = pair.split('=');
        if (key && value) {
            value = decodeURIComponent(value).replace(/\s/g, '');
            if (value.includes('?')) {
                value = value.split('?')[0];
            }
            params[key.trim()] = value;
        }
    });

    let amount = null;
    if (params.s) {
        amount = parseFloat(params.s.replace(',', '.'));
    }

    if (amount && !isNaN(amount)) {
        document.getElementById('qr-amount').value = amount.toFixed(2);
        document.getElementById('qr-store').value = 'Магазин';
        document.getElementById('qr-result').classList.remove('hidden');
    } else {
        alert('Не удалось найти сумму в QR-коде. Проверьте формат данных.');
    }
}

function showReceiptItems(receipt) {
    // Check if items container exists, create if not
    let itemsContainer = document.getElementById('receipt-items');
    if (!itemsContainer) {
        itemsContainer = document.createElement('div');
        itemsContainer.id = 'receipt-items';
        itemsContainer.className = 'mt-4 border-t pt-4';
        document.getElementById('qr-result').parentNode.insertBefore(itemsContainer, document.getElementById('qr-result'));
    }

    // Build items HTML
    let itemsHtml = `
        <h4 class="font-medium text-gray-700 mb-2">Товары в чеке (${receipt.items.length})</h4>
        <div class="max-h-40 overflow-y-auto text-sm">
    `;

    receipt.items.forEach(item => {
        itemsHtml += `
            <div class="flex justify-between py-1 border-b border-gray-100">
                <span class="truncate flex-1 mr-2">${escapeHtml(item.name)}</span>
                <span class="text-gray-600 whitespace-nowrap">${item.quantity} × ${item.price.toFixed(2)} = ${item.total.toFixed(2)}</span>
            </div>
        `;
    });

    itemsHtml += `
        </div>
        <div class="mt-2 pt-2 border-t font-medium flex justify-between">
            <span>Итого:</span>
            <span>${receipt.total.toFixed(2)}</span>
        </div>
    `;

    itemsContainer.innerHTML = itemsHtml;
    document.getElementById('qr-result').classList.remove('hidden');
}

async function handleCreateQrTransaction() {
    const amount = parseFloat(document.getElementById('qr-amount').value);
    const description = document.getElementById('qr-store').value || 'Receipt';
    const category = document.getElementById('qr-category').value;

    if (!amount) {
        alert('Please enter an amount');
        return;
    }

    try {
        const response = await fetch(`${API_URL}/transactions/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({
                amount: amount,
                description: description,
                type: 'expense',
                category: category,
                currency: currentCurrency,
                date: new Date().toISOString().split('T')[0]
            })
        });

        if (response.ok) {
            document.getElementById('receipt-scanner-modal').classList.add('hidden');
            document.getElementById('qr-result').classList.add('hidden');
            document.getElementById('qr-amount').value = '';
            document.getElementById('qr-store').value = '';
            document.getElementById('qr-status').textContent = '';
            loadAllData();
        }
    } catch (error) {
        console.error('Error creating transaction:', error);
    }
}

// Admin Panel functions
async function showAdminPanel() {
    document.getElementById('user-menu').classList.add('hidden');
    document.getElementById('admin-modal').classList.remove('hidden');
    document.getElementById('admin-modal').classList.add('flex');

    // Load admin data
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

        const container = document.getElementById('admin-users-list');
        container.innerHTML = users.map(user => `
            <tr class="border-b hover:bg-gray-50">
                <td class="py-2 px-3">${user.id}</td>
                <td class="py-2 px-3">${escapeHtml(user.email)}</td>
                <td class="py-2 px-3">${escapeHtml(user.name || '-')}</td>
                <td class="py-2 px-3">${user.transaction_count} ($${user.total_transactions_amount.toFixed(2)})</td>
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
        `).join('');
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