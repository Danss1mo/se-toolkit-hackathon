const RATES_API_URL = '/api/rates/';

const CURRENCY_INFO = {
    USD: { symbol: '$', name: 'US Dollar', flag: '🇺🇸' },
    EUR: { symbol: '€', name: 'Euro', flag: '🇪🇺' },
    RUB: { symbol: '₽', name: 'Russian Ruble', flag: '🇷🇺' },
    GBP: { symbol: '£', name: 'British Pound', flag: '🇬🇧' },
    JPY: { symbol: '¥', name: 'Japanese Yen', flag: '🇯🇵' },
    KZT: { symbol: '₸', name: 'Kazakh Tenge', flag: '🇰🇿' }
};

let ratesUpdateInterval = null;

// Load exchange rates
async function loadExchangeRates(base = 'USD') {
    const container = document.getElementById('rates-container');
    const updateTimeEl = document.getElementById('rates-update-time');
    const sourceLinkEl = document.getElementById('rates-source-link');
    const refreshIcon = document.getElementById('rates-refresh-icon');

    // Show loading state
    refreshIcon.classList.add('animate-spin');

    try {
        const response = await fetch(`${RATES_API_URL}?base=${base}`);
        const data = await response.json();

        if (response.ok) {
            displayRates(data);

            // Update source link based on data source
            if (data.source === 'api') {
                sourceLinkEl.textContent = '🌐 Live rates via Open ER API';
                sourceLinkEl.href = 'https://open.er-api.com/';
                sourceLinkEl.className = 'text-xs text-green-500 hover:underline';
            } else {
                sourceLinkEl.textContent = '⚠️ Offline rates (cached)';
                sourceLinkEl.href = '#';
                sourceLinkEl.className = 'text-xs text-orange-500';
            }
        } else {
            container.innerHTML = `<div class="col-span-3 text-center py-4 text-red-500">Error loading rates</div>`;
        }
    } catch (error) {
        console.error('Error fetching rates:', error);
        container.innerHTML = `<div class="col-span-3 text-center py-4 text-red-500">Unable to load rates</div>`;
    }

    refreshIcon.classList.remove('animate-spin');
}

// Display rates in grid
function displayRates(data) {
    const container = document.getElementById('rates-container');
    const updateTimeEl = document.getElementById('rates-update-time');
    const base = data.base;

    let html = '';
    for (const [currency, rate] of Object.entries(data.rates)) {
        if (rate === null) continue;

        const info = CURRENCY_INFO[currency];
        const isBase = currency === base;

        html += `
            <div class="flex items-center justify-between p-3 bg-gray-50 rounded-lg ${isBase ? 'ring-2 ring-indigo-200' : ''}">
                <div class="flex items-center gap-2">
                    <span class="text-lg">${info.flag}</span>
                    <div>
                        <div class="font-semibold text-gray-800">${currency}</div>
                        <div class="text-xs text-gray-400">${info.name}</div>
                    </div>
                </div>
                <div class="text-right">
                    <span class="font-mono font-semibold ${isBase ? 'text-indigo-600' : 'text-gray-700'}">
                        ${rate.toFixed(4)}
                    </span>
                </div>
            </div>
        `;
    }

    container.innerHTML = html;

    // Update time with source indicator
    if (data.last_update) {
        const updateTime = new Date(data.last_update);
        const sourceLabel = data.source === 'api' ? '(live)' : '(offline)';
        updateTimeEl.textContent = `Last update: ${updateTime.toLocaleTimeString()} ${sourceLabel}`;
    }
}

// Initialize rates widget
document.addEventListener('DOMContentLoaded', () => {
    const baseSelect = document.getElementById('rates-base');
    const refreshBtn = document.getElementById('rates-refresh');

    // Initial load
    loadExchangeRates('USD');

    // Auto-refresh every 5 minutes
    ratesUpdateInterval = setInterval(() => {
        const currentBase = baseSelect ? baseSelect.value : 'USD';
        loadExchangeRates(currentBase);
    }, 5 * 60 * 1000);

    // Base currency change
    if (baseSelect) {
        baseSelect.addEventListener('change', (e) => {
            loadExchangeRates(e.target.value);
        });
    }

    // Manual refresh
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
            const currentBase = baseSelect ? baseSelect.value : 'USD';
            loadExchangeRates(currentBase);
        });
    }
});