# Bookworm — .NET Backend

A .NET 8 (ASP.NET Core Web API) re-implementation of the Bookworm digital
library & marketplace backend. It is API-compatible with the original Java /
Spring Boot backend so the existing React frontend (Vite) works unchanged.

- API base URL: `http://localhost:8081/api/v1`
- Frontend dev server: `http://localhost:5173`
- Database: MySQL `bookworm_dotnet`

---

## Tech Stack

| Area        | Choice |
|-------------|--------|
| Runtime     | .NET 8 (ASP.NET Core Web API) |
| ORM         | EF Core 8 + Pomelo MySQL provider |
| Database    | MySQL 8.0 |
| Auth        | JWT (HS256, 24h) with role claims |
| PDF         | QuestPDF (community license) |
| Excel       | ClosedXML (bulk import `.xlsx`) |
| Docs        | Swagger UI at `/swagger` |
| Passwords   | BCrypt (`BCrypt.Net-Next`) |

## Prerequisites

- .NET SDK 8 (tested with 10.0.301 SDK targeting `net8.0`)
- MySQL 8.0 on `localhost:3306`
- Node.js (only if running the frontend)

## Setup & Run

1. **Create / configure the database connection**

   Edit `Bookworm.API/appsettings.json` → `ConnectionStrings:DefaultConnection`
   (default: `Server=localhost;Port=3306;Database=bookworm_dotnet;User=root;Password=1212;`).

2. **Run the API** (from `bookworm-dotnet/`):

   ```powershell
   dotnet build Bookworm.slnx
   dotnet run --project Bookworm.API
   ```

   On first start the API:
   - calls `EnsureCreated()` (creates the schema if missing — no migrations needed),
   - seeds roles, an admin + demo customer, the catalog (8 products, genres,
     languages), 3 library packages, and a default beneficiary (Chitale) whose
     10% split is linked to every product.

   To start from a clean slate: `DROP DATABASE IF EXISTS bookworm_dotnet;` then restart.

3. **Run the frontend** (unchanged from the original project):

   ```powershell
   npm install
   npm run dev
   ```

   It expects `VITE_API_BASE_URL` to point at `http://localhost:8081/api/v1`.

## Seed Accounts

| Role     | Email                     | Password      |
|----------|---------------------------|---------------|
| ADMIN    | `admin@bookworm.com`      | `Admin@123`   |
| CUSTOMER | `customer@bookworm.com`   | `Customer@123`|

## API Contract

Every JSON endpoint returns the envelope `{ success, message, data, timestamp }`
with `data` omitted when null, property names in camelCase. Error cases return
the same shape with `success: false` and an appropriate HTTP status (400, 401,
403, 404, 409).

Auth is `Authorization: Bearer <token>`. The frontend stores the token in
`sessionStorage["token"]`; on a 401 it clears the session and redirects to
`/login`.

### Module overview

| Milestone | Scope |
|-----------|-------|
| V1 | Foundation: envelope, exceptions, JWT, CORS, Swagger, health |
| V2 | Auth (register/login/password reset/email verify) + catalog browsing/filtering |
| V3 | Cart, purchase & rent checkout, shelf, library subscriptions + borrows |
| V4 | Admin CMS: user management, transactions & revenue, audit logs, uploads, bulk import, beneficiaries, royalties |
| V5 | PDF purchase invoices |

### Endpoint groups

| Route prefix | Notes |
|--------------|-------|
| `/auth` | register, login, forgot/reset password, email verification |
| `/products`, `/categories`, `/subcategories`, `/genres`, `/languages` | public catalog (products admin-writable) |
| `/users/{userId}/cart`, `/cart/items` | cart CRUD (owner-only) |
| `/users/{userId}/purchases`, `/rentals` | checkout + history + PDF invoice (`.../purchases/{id}/invoice`) |
| `/users/{userId}/shelf` | owned/rented items |
| `/library-packages` | public subscription tiers |
| `/users/{userId}/library` | subscriptions + borrows/returns |
| `/admin/users` | user list, role change, activate/deactivate (last-ADMIN & self guarded) |
| `/admin/transactions` (+ `/summary`) | purchase ∪ rent report + revenue summary |
| `/admin/audit-logs` | actor-audited log |
| `/admin/uploads/{images\|content}` | file upload → `{ url }` under `/uploads/**` |
| `/admin/products/bulk-import` | `.csv` / `.xlsx` row-level import |
| `/beneficiaries` (+ `/royalties`, `/royalties/summary`) | beneficiaries CRUD + royalty ledger |

### Key business rules mirrored from the Java backend

- Cart checkout is per-intent: PURCHASE items buy (permanent shelf), RENT items
  rent (shelf entry with expiry); min-rent-days enforced per product.
- Library borrow requires an active subscription and respects
  `maxConcurrentBorrows`; returning removes the shelf row.
- Royalties: each product links to a beneficiary split (10% seeded); purchase
  and rent transactions record a `ROYALTY_LEDGERS` entry; per-beneficiary
  summary aggregates total + count.
- Bulk import creates missing taxonomy on the fly and reports per-row
  SUCCESS/FAILURE.
- User admin actions are safe-guarded: the last remaining ADMIN cannot be
  demoted or deactivated, and an admin cannot deactivate their own account.

## PDF Invoice

`GET /users/{userId}/purchases/{purchaseTransactionId}/invoice` returns a
`application/pdf` blob (not the JSON envelope). Ownership is enforced — the
transaction must belong to `userId` or a 404 is returned. The frontend
`downloadInvoice` helper saves it as `bookworm-invoice-{id}.pdf`.

## Project Layout (`Bookworm.API/`)

```
Common/        Envelope (ApiResponse), PageResponse, exceptions
Controllers/   HTTP controllers (one per resource group)
Data/          ApplicationDbContext
DTOs/          Request + response models
Middleware/    ExceptionHandlingMiddleware
Models/        EF entities (mirror the Java entities/tables)
Security/      JwtService, JwtSettings
Services/      Business logic (Auth, Catalog, Product, Cart, Purchase,
               Rent, Shelf, Library, Royalty, Audit, UserAdmin, AdminTransaction,
               FileStorage, BulkImport, Invoice, DataSeeder, ...)
uploads/       Admin-uploaded files, served at /uploads/**
```
