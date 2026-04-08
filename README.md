# Budget Tracker

A personal finance management application for tracking income, expenses, budgets, savings goals, and debts with multi-currency support.

## Demo

![Dashboard](screenshots/dashboard.png)
![Transactions](screenshots/transactions.png)
![Goals](screenshots/goals.png)

## Product Context

### End Users
Individuals who want to manage their personal finances, track spending across multiple currencies, set savings goals, and manage debts/IOUs.

### Problem
Many people struggle to:
- Track finances across different currencies
- Remember debts they owe or are owed
- Meet savings goals due to lack of visibility
- Understand spending patterns by category

### Solution
A unified financial dashboard that provides:
- Real-time balance tracking with currency conversion
- Budget monitoring with visual progress and warnings
- Savings goals with deadline tracking and daily/weekly savings recommendations
- Debt/IOU management with payment tracking
- Spending analytics by category

## Features

### Implemented
- User registration and authentication with persistent sessions
- Transaction management (add, edit, delete, filter by category)
- **Multi-currency support** (USD, EUR, RUB, GBP, JPY, KZT) with live exchange rates
- Budget setting and progress tracking with overspending warnings
- Savings goals with progress, deadlines, and daily/weekly savings needed
- Debt/IOU tracking with payment marking (creates transactions automatically)
- Category-based spending statistics with currency conversion
- Financial dashboard with monthly summary
- Recurring transaction tracking
- Data export to CSV
- Admin panel for user management
- Automatic data refresh after actions

### Not Yet Implemented
- Mobile application
- Email/push notifications for overdue debts
- Bill reminders
- Investment tracking
- Bank account synchronization

## Usage

1. **Register/Login**: Create an account or log in with email and password
2. **Add Transactions**: Click "Add Transaction" to record income or expenses
3. **Set Budget**: Define your monthly budget in your preferred currency
4. **Create Goals**: Set savings targets with optional deadlines
5. **Track Debts**: Add debts you owe or are owed to others
6. **Monitor Progress**: View dashboard for financial overview
7. **Export Data**: Download your transactions as CSV for analysis

## Deployment

### Requirements
- Ubuntu 24.04 (or similar Linux distribution)
- Docker and Docker Compose

### Step-by-Step Deployment

1. **Update System and Install Docker**
   ```bash
   sudo apt update && sudo apt upgrade -y
   sudo apt install -y docker.io docker-compose
   sudo systemctl enable docker
   sudo systemctl start docker
   sudo usermod -aG docker $USER
   newgrp docker
   ```

2. **Clone the repository**
   ```bash
   git clone https://github.com/YOUR_USERNAME/se-toolkit-hackathon.git
   cd se-toolkit-hackathon
   ```

3. **Build and start the containers**
   ```bash
   docker compose build
   docker compose up -d
   ```

4. **Configure Firewall**
   ```bash
   sudo ufw allow 8000
   sudo ufw enable
   ```

5. **Access the application**
   ```
   http://<your-server-ip>:8000
   ```

6. **Stop the application**
   ```bash
   docker compose down
   ```

### Local Development

1. **Install dependencies**
   ```bash
   cd backend
   pip install -r requirements.txt
   ```

2. **Run the server**
   ```bash
   uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
   ```

3. **Access the application**
   ```
   http://localhost:8000
   ```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login user |
| GET | `/api/transactions/` | Get all transactions |
| POST | `/api/transactions/` | Create transaction |
| GET | `/api/transactions/balance/` | Get balance with currency conversion |
| GET | `/api/transactions/stats/` | Get spending by category |
| GET | `/api/budget/` | Get/set monthly budget |
| GET | `/api/goals/` | Get savings goals |
| POST | `/api/goals/` | Create savings goal |
| POST | `/api/goals/{id}/add-savings/` | Add savings to goal |
| GET | `/api/debts/` | Get debts/IOUs |
| POST | `/api/debts/` | Create debt |
| PUT | `/api/debts/{id}/mark-paid/` | Mark debt as paid |
| GET | `/api/analytics/summary/` | Get financial summary |
| GET | `/api/rates/` | Get exchange rates |

## Tech Stack

- **Backend**: FastAPI (Python)
- **Database**: SQLite with SQLAlchemy ORM
- **Frontend**: Vanilla JavaScript, Tailwind CSS
- **Authentication**: Token-based with persistent storage
- **Currency API**: ExchangeRate-API

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.