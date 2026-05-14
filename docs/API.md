# Lex Car & Carpet Cleaners — API Reference v2

**Base URL:** `https://api.lexcarwash.co.ke/api`  
**Auth:** Bearer token in `Authorization` header  
**Content-Type:** `application/json`

---

## Auth

### POST /auth/login
```json
{ "phone": "0712345678", "password": "Admin@123" }
```
**Response:**
```json
{
  "success": true,
  "token": "<JWT 8h>",
  "refresh_token": "<JWT 7d>",
  "user": { "id": 1, "name": "Lex Admin", "role": "DIRECTOR", "branch_id": 1, "branch_name": "Lower Kabete" }
}
```

### POST /auth/refresh
```json
{ "refresh_token": "..." }
```

### POST /auth/logout  *(auth required)*
```json
{ "refresh_token": "..." }
```

### GET /auth/me  *(auth required)*

### POST /auth/change-password  *(auth required)*
```json
{ "current_password": "old", "new_password": "new123456" }
```

---

## Users  *(auth required)*

| Method | Path | Min Role | Description |
|--------|------|----------|-------------|
| GET    | /users | SUPERVISOR | List users |
| GET    | /users/:id | SUPERVISOR | Get user |
| POST   | /users | OPS_MANAGER | Create user |
| PUT    | /users/:id | OPS_MANAGER | Update user |
| POST   | /users/:id/reset-password | OPS_MANAGER | Reset password |
| DELETE | /users/:id | DIRECTOR | Deactivate |

**Create User Body:**
```json
{
  "first_name": "James", "last_name": "Kamau",
  "phone": "0722000001", "password": "Pass@123",
  "role": "ATTENDANT", "branch_id": 1
}
```

---

## Branches  *(auth required)*

| Method | Path | Description |
|--------|------|-------------|
| GET    | /branches | List all branches |
| POST   | /branches | Create (DIRECTOR only) |
| PUT    | /branches/:id | Update |
| PUT    | /branches/:id/mpesa | Update M-Pesa credentials |

---

## Services  *(auth required)*

| Method | Path | Description |
|--------|------|-------------|
| GET    | /services | List (with pricing) |
| GET    | /services/vehicle-models | List vehicle models |
| POST   | /services | Create |
| POST   | /services/:id/pricing | Upsert price for model |
| DELETE | /services/:id/pricing/:modelId | Remove price |

---

## Clients  *(auth required)*

| Method | Path | Description |
|--------|------|-------------|
| GET    | /clients?search=John | Search clients |
| POST   | /clients | Create/find by phone |
| POST   | /clients/:id/loyalty | Enroll in loyalty |
| GET    | /clients/:id/loyalty | Loyalty status |

---

## Vehicles  *(auth required)*

### POST /vehicles/lookup
Find or create a vehicle. Returns loyalty status and outstanding balance.
```json
{ "registration_number": "KDG 001D", "vehicle_model_id": 1 }
```
**Response includes:** `outstanding_balance`, `has_outstanding`, `loyalty_free_pending`, `loyalty_washes`

### POST /vehicles/transactions  *(min: SUPERVISOR)*
Create a transaction. **Each service has its own `attendant_ids`.**
```json
{
  "vehicle_id": 1, "branch_id": 1, "transaction_date": "2026-03-14T09:00:00",
  "is_free_wash": false,
  "services": [
    { "service_id": 1, "vehicle_model_id": 2, "unit_price": 400, "attendant_ids": [5, 6] },
    { "service_id": 3, "vehicle_model_id": 2, "unit_price": 500, "attendant_ids": [7]    }
  ]
}
```

### GET /vehicles/transactions
Query params: `branch_id`, `payment_status`, `date` (YYYY-MM-DD), `page`, `limit`

### GET /vehicles/transactions/:id
Full detail with service lines, attendants, and payments.

### POST /vehicles/transactions/:id/payment
```json
{ "payment_method": "MPESA", "amount": 400, "mpesa_reference": "QGH12345AB", "mpesa_phone": "0712345678" }
```
On full payment → clears commissions + sends SMS.  
**Response includes:** `payment_status`, `new_balance`, `credit_carried` (if overpaid)

### POST /vehicles/transactions/:id/discount  *(DIRECTOR / OPS_MANAGER)*
```json
{ "amount": 100, "reason": "Loyal customer" }
```

### GET /vehicles/history/:reg
Full transaction history for a registration number.

---

## Carpet  *(auth required)*

### POST /carpet  *(min: SUPERVISOR)*
Single carpet job. Supports `multipart/form-data` with `photo` field.
```json
{
  "client_id": 1, "branch_id": 1, "carpet_type": "NORMAL",
  "square_footage": 120, "attendant_ids": [5, 6]
}
```

### POST /carpet/batch  *(min: SUPERVISOR)*
Multiple carpets for one client in a single request.
```json
{
  "client_id": 1, "branch_id": 1,
  "carpets": [
    { "carpet_type": "NORMAL",  "square_footage": 100, "attendant_ids": [5] },
    { "carpet_type": "FLUFFY",  "square_footage": 50,  "attendant_ids": [6] },
    { "carpet_type": "NORMAL",  "square_footage": 80,  "attendant_ids": [5, 7] }
  ]
}
```
**Response:** Array of created jobs + `grand_total`

### POST /carpet/:id/payment
Same as vehicle payment.

### POST /carpet/:id/discount  *(DIRECTOR / OPS_MANAGER)*

---

## Payments  *(auth required except callbacks)*

### POST /payments/mpesa/stk
```json
{ "branch_id": 1, "service_type": "CARWASH", "phone": "0712345678", "amount": 400, "account_ref": "KDG001D" }
```

### POST /payments/mpesa/callback/carwash  *(public — Safaricom)*
### POST /payments/mpesa/callback/carpet   *(public — Safaricom)*

### GET /payments/mpesa/unmatched
Returns unmatched M-Pesa callbacks.

### POST /payments/mpesa/manual-match  *(min: SUPERVISOR)*
```json
{ "callback_id": 5, "transaction_id": 42 }
```
Applies the payment and clears commissions.

### POST /payments/deposits  *(min: SUPERVISOR)*
```json
{ "deposit_date": "2026-03-14", "deposit_reference": "14MAR2026", "amount": 15000 }
```

### GET /payments/deposits

---

## Payroll  *(auth required)*

### POST /payroll/runs  *(DIRECTOR / OPS_MANAGER / PAYROLL_ADMIN)*
```json
{ "branch_id": 1, "period_start": "2026-03-01", "period_end": "2026-03-14" }
```
Sums all `CLEARED` commissions in period, applies deductions, creates PayrollLines.

### POST /payroll/runs/:id/approve  *(DIRECTOR / OPS_MANAGER)*
### POST /payroll/runs/:id/pay  *(DIRECTOR / OPS_MANAGER)*
Creates ledger DEBIT entries, recalculates running balance, marks commissions PAID.

### POST /payroll/deductions
```json
{
  "attendant_id": 5, "deduction_type": "ADVANCE",
  "description": "Salary advance March",
  "total_amount": 2000, "deduction_method": "FIXED_DAILY", "deduction_value": 200
}
```

### GET /payroll/ledger/:attendant_id
Full ledger with running balance. Attendants can only view their own.

### GET /payroll/summary/:attendant_id
`pending` / `cleared` / `paid` commissions + today's stats.

---

## Reports  *(auth required)*

### GET /reports/daily?date=2026-03-14&branch_id=1
Returns: carwash stats, carpet stats, payment breakdown, hourly breakdown, cash deposits.

### GET /reports/attendants?branch_id=1&date_from=2026-03-01&date_to=2026-03-14
Performance per attendant — carwash services + carpet jobs + commissions.

### GET /reports/cash-reconciliation?date=2026-03-14&branch_id=1
Cash received vs deposited vs pending.

### GET /reports/vehicle-balances?branch_id=1
All vehicles with outstanding balance OR credit.

### GET /reports/commissions?branch_id=1&date_from=...&date_to=...
Detailed commission breakdown per service per attendant.

### GET /reports/stock-usage?branch_id=1
Consumable usage summary from open date.

### GET /reports/petty-cash?branch_id=1&date_from=...&date_to=...
Petty cash ledger with running balance.

---

## Stock  *(auth required)*

### Consumables
| Method | Path | Description |
|--------|------|-------------|
| GET    | /stock/consumables | List (filter: status, category) |
| POST   | /stock/consumables | Add new item |
| POST   | /stock/consumables/:id/usage | Record usage (deducts qty) |
| POST   | /stock/consumables/:id/restock | Mark finished, open new |
| GET    | /stock/consumables/:id/logs | Usage history |

**Create Consumable:**
```json
{ "name": "Car Shampoo", "category": "SOAP", "unit": "litres", "opening_quantity": 5 }
```

**Record Usage:**
```json
{ "amount_used": 0.5, "note": "Morning shift" }
```
→ Deducts from `current_quantity`. Sets status to `FINISHED` if reaches 0.

### Equipment
| Method | Path | Description |
|--------|------|-------------|
| GET    | /stock/equipment | List (filter: status, type) |
| POST   | /stock/equipment | Add (supports `quantity` for bulk) |
| POST   | /stock/equipment/:id/status | Change status |
| POST   | /stock/equipment/:id/assign | Assign to attendant |
| POST   | /stock/equipment/:id/return | Mark returned |

**Assign Equipment:**
```json
{ "attendant_id": 5, "notes": "Given at 08:00" }
```
→ Creates `stock_assignments` record. Equipment status → `ASSIGNED`.

**Return Equipment:**
```json
{ "notes": "Returned at 17:00, no damage" }
```
→ Closes assignment record. Status → `AVAILABLE`.

### Assignments
| Method | Path | Description |
|--------|------|-------------|
| GET    | /stock/assignments | All assignments (filter: attendant, status) |
| GET    | /stock/assignments/attendant/:id | Items currently held by attendant |

### Petty Cash
| Method | Path | Description |
|--------|------|-------------|
| GET    | /stock/petty-cash | List with running balance + summary |
| POST   | /stock/petty-cash | Add entry |
| DELETE | /stock/petty-cash/:id | Delete (DIRECTOR / OPS_MANAGER only) |

**Add Entry:**
```json
{ "type": "EXPENSE", "amount": 500, "description": "Diesel for generator", "category": "FUEL" }
```

---

## Sync  *(auth required)*

### POST /sync/push
Offline → server. Handles UUID dedup, vehicle/client creation, per-service attendants.
```json
{
  "transactions": [{
    "uuid": "...", "branch_id": 1,
    "vehicle_registration": "KDG001D", "vehicle_model_id": 1,
    "supervisor_id": 2, "transaction_date": "...", "total_amount": 700,
    "services": [
      { "service_id": 1, "vehicle_model_id": 1, "unit_price": 300, "attendant_ids": [5] },
      { "service_id": 3, "vehicle_model_id": 1, "unit_price": 400, "attendant_ids": [5, 6] }
    ]
  }],
  "carpet_jobs": [{ "uuid": "...", "client_name": "John", "client_phone": "0722...", ... }]
}
```

### GET /sync/pull?branch_id=1
Returns: services (with pricing), vehicle_models, users, sync_timestamp.

---

## Commission Rules

| Scenario | Rule |
|----------|------|
| 1 service, 1 attendant | attendant gets price × 25% |
| 1 service, 2 attendants | each gets price × 25% ÷ 2 |
| 2 services, different attendants | each service calculated independently |
| Payment PARTIAL | commissions stay PENDING |
| Payment PAID (full) | commissions → CLEARED → ledger entry created |
| Payroll run | CLEARED commissions → net pay calculated → PAID |

## Vehicle Balance Rules

| Scenario | Display |
|----------|---------|
| `balance > 0` | `▲ BALANCE DUE: KES X` (red strip) |
| `balance == 0` | No strip shown |
| `amount_paid > total_amount` | `⟳ CREDIT ON ACCOUNT: KES X` (green strip) |

## Petty Cash Balance

`balance = sum(CREDIT entries) - sum(EXPENSE entries)`
