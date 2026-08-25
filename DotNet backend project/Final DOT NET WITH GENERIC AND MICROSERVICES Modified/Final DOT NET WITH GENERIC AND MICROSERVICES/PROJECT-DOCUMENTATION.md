# Bookworm — Complete Project Documentation

An end-to-end digital bookstore with a .NET 8 microservices-flavored backend and a React 19 single-page application. Users register, verify their email, browse a book catalog, add books to a cart, **purchase** them outright or **rent** them for a fixed period, read them through a virtual **shelf**, and unlock more books with **library subscription packages**. Authors receive **royalties** on every sale. Admins manage products, users, transactions, and audit logs.

---

## 1. High-Level Architecture

```
                       ┌──────────────────────────┐
                       │   React 19 SPA (Vite 7)  │
                       │   Redux Toolkit + Axios  │
                       └────────────┬─────────────┘
                                    │  HTTP / JSON  (ApiResponse envelope)
                                    ▼
                       ┌──────────────────────────┐
                       │   Bookworm.API (ASP.NET) │
                       │    .NET 8 — REST + JWT   │
                       │  Controllers → Services  │
                       │  EF Core + Pomelo (MySQL)│
                       └────────────┬─────────────┘
                                    │  HTTP (System.Net.Http)
                                    ▼
                       ┌──────────────────────────┐
                       │ Bookworm.NotificationSvc │
                       │  .NET 8 Worker + SMTP    │
                       └──────────────────────────┘
```

Key design principles:
- **Onion-ish layering** — Controllers stay thin; all business rules live in `Services/Implementations/*`. Services depend on interfaces (`IBookService`, `IPurchaseService`, ...), and entities are mapped to DTOs (e.g. `BookDTO`, `CartItemDTO`) so the API contract is decoupled from the EF model.
- **Generic API envelope** — every endpoint returns `ApiResponse<T>`: `{ "success": bool, "message": string?, "data": T?, "timestamp": ISO }`. The frontend unwraps it once in an axios interceptor.
- **JWT bearer auth** with role claims (`ADMIN` vs `CUSTOMER`) enforced by `[Authorize]` / `[Authorize(Roles = "ADMIN")]`.
- **Optional microservice split** — notifications are dispatched to a separate worker process (`Bookworm.NotificationService`) via an HTTP client (`NotificationDispatcher`), so email sending is decoupled from the API.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Language / Runtime | C# 12, .NET 8 (ASP.NET Core Minimal Web API) |
| ORM / Database | EF Core 8 + Pomelo.EntityFrameworkCore.MySql 8, MySQL 8 |
| Auth | JWT (System.IdentityModel.Tokens.Jwt), BCrypt.Net.BCrypt, Google OAuth 2.0 |
| PDF | QuestPDF (invoices) |
| Spreadsheets | ClosedXML (bulk product import) |
| Validation | FluentValidation |
| API docs | Swashbuckle / Swagger UI |
| Background jobs | None (expiry is handled on-demand, see §12.7) |
| Frontend | React 19, Vite 7, Redux Toolkit, React Router v7, Axios |
| Email | .NET `SmtpClient` (System.Net.Mail) in the notification worker |
| Deployment | Docker Compose (MySQL + API + Notification + Nginx-served frontend) |

---

## 3. Project Structure

```
bookworm-dotnet/
├── Bookworm.API/
│   ├── Controllers/            # Auth, Product, Cart, Checkout, Library, Shelf, Admin...
│   ├── Data/                   # DbContext, entity configuration, seeding
│   ├── DTOs/                   # Request/response models (CreateUserDTO, CartItemDTO, ...)
│   ├── Entities/               # EF entities (User, Book, Cart, Orders, ...)
│   ├── Exceptions/             # Custom exceptions + global exception middleware
│   ├── Middleware/             # ErrorHandlingMiddleware
│   ├── Security/               # JwtService, claims helpers
│   ├── Services/
│   │   ├── Interfaces/         # IAuthService, IBookService, IPurchaseService, ...
│   │   └── Implementations/    # AuthService, BookService, PurchaseService, RentService,
│   │                           # LibraryService, ShelfService, CartService, InvoiceService,
│   │                           # RoyaltyService, BeneficiaryService, NotificationDispatcher,
│   │                           # GoogleOAuthService, PasswordResetService,
│   │                           # EmailVerificationService, UserAdminService, ...
│   ├── Helpers/                # PasswordHasher, EmailHelper, JwtHelper, ...
│   ├── appsettings.json        # DB connection, JWT, mail, OAuth, CORS origins
│   └── Program.cs              # DI registration, middleware pipeline, seeding
├── Bookworm.NotificationService/
│   ├── Worker.cs               # Background service polling for pending emails
│   └── Program.cs              # SMTP config, email rendering
├── Bookworm.slnx
frontend-updated/frontend-updated/src/
├── api/                        # client.ts (axios), endpoints.ts (all URLs)
├── components/                 # Navbar, BookCard, ProtectedRoute, guards
├── pages/
│   ├── auth/                   # LoginPage, RegisterPage, OAuthCallbackPage, Forgot/Reset
│   ├── customer/               # Shop, BookDetail, Cart, Checkout, Shelf, MyBooks, Rents, ...
│   ├── admin/                  # Products, AddProduct, BulkImport, Users, Transactions, Audit...
│   └── ...                     # Home, FAQ, About, Contact, NotFound
├── routes/AppRoutes.tsx        # All route definitions + guards
├── services/                   # auth.service.ts, cart.service.ts, ...
├── store/                      # Redux slices (auth, cart, ...)
└── types/                      # TypeScript interfaces mirroring DTOs
```

---

## 4. API Conventions

### 4.1 Response Envelope
All endpoints return:

```json
{
  "success": true,
  "message": "Optional human-readable message",
  "data": { ... },          // typed payload
  "timestamp": "2026-08-10T..."
}
```

### 4.2 Pagination
List endpoints accept `pageNumber` and `pageSize` (defaults 1 and 10). Responses are paged DTOs with `TotalCount`, `PageNumber`, `PageSize`, `TotalPages`, and `Items`.

### 4.3 Error Handling
Unhandled exceptions are caught by `ErrorHandlingMiddleware` and re-emitted as `ApiResponse` with a matching HTTP status:

| Exception | HTTP status |
|---|---|
| `NotFoundException` | 404 |
| `UnauthorizedException` | 401 |
| `ForbiddenException` | 403 |
| `DuplicateException` | 409 |
| `InvalidOperationException` | 400 |
| anything else | 500 |

The frontend's axios interceptor reads `error.response.data.message` and surfaces it in toasts, so error messages shown to users come straight from the API.

### 4.4 Date / Money
- ISO-8601 date-times; UI formats dates client-side.
- `Product.Price` (purchase), `RentPrice` (rent), `DiscountedPrice` (optional sale price).
- Rentals have a `RentDurationDays` (default 14) and compute `DueDate`/`EndDate`.

---

## 5. Authentication & Authorization Module

### 5.1 Roles
- `ADMIN` — full product/user/transaction management (admin pages).
- `CUSTOMER` — browse, purchase, rent, shelf, library packages.
Protected routes use `[Authorize]`; admin-only endpoints use `[Authorize(Roles = "ADMIN")]`.

### 5.2 Registration (`POST /api/auth/register`)
Flow:
1. Validate model (`CreateUserDTO`: FirstName, LastName, Email, Password, Role, optional ProfilePicture).
2. Check email uniqueness → `DuplicateException` if taken.
3. BCrypt-hash the password.
4. Create `User` with `EmailVerified = false`.
5. Generate a 6-digit email verification code + expiry, persist it.
6. Return the new user; the email verification mail is sent via the notification microservice.

### 5.3 Login (`POST /api/auth/login`)
1. Find user by email; if missing, fail with a generic message (do not reveal whether the email exists).
2. Compare BCrypt hash.
3. If the account was created with Google OAuth (no password hash) → reject password login; users must log in through Google.
4. Issue JWT (see 5.6) and return it in the `ApiResponse`.

### 5.4 Google OAuth (`POST /api/auth/google`)
1. Frontend triggers Google's consent screen using `OAuth:Google:ClientId`.
2. The returned authorization `code` is sent to `POST /api/auth/google`.
3. `GoogleOAuthService` exchanges the code for tokens with Google's `tokeninfo` endpoint, verifies the id_token signature + email.
4. If the email is already registered → sign in (issue JWT).
5. If not → auto-create a `CUSTOMER` account with `EmailVerified = true`, a random password (never usable for password login), and sign in.
6. Returns `{ token, email, name }`; the frontend stores the token in `sessionStorage`.

> **Note:** Google login only works once real `OAuth:Google:ClientId` and `OAuth:Google:ClientSecret` are configured in `appsettings.json`. With empty placeholders the consent page cannot render.

### 5.5 Password Reset (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`)
- `forgot-password` generates a reset token + expiry, emails a link/one-time code.
- `reset-password` validates the token, checks expiry, hashes the new password, persists it.
- Same endpoint family exists for **email verification** (`POST /api/auth/verify-email` with a 6-digit code).

### 5.6 JWT Details
- Issuer/audience from config; secret from `Jwt:Key`.
- Claims: `sub` (user id), `email`, `role`, `name`, `exp` (24 hours).
- Token is generated by `JwtService` and validated on every request via `app.UseAuthentication()`.
- The API also resolves the current user id from the token (`User.GetUserId()` helper) for per-user operations.

---

## 6. Catalog / Product Module

### 6.1 Product entity
`Book`/`Product` fields include: Title, EnglishTitle, Description, AuthorName, Genre, Publisher, PublishedDate, ISBN, Price, RentPrice, DiscountedPrice, ImageUrl, FilePath (PDF), StockQuantity, Pages, Language, Rating, Status (`ACTIVE`/`INACTIVE`), Tags, CreatedDate, UpdatedDate.

- `FilePath` and other storage-internal fields are **excluded from API responses** to avoid leaking server paths.
- Products can be filtered by genre, author, price range, search term, and sorted; all via query parameters.

### 6.2 Endpoints
| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/api/products` | public | Paged, filterable catalog |
| GET | `/api/products/{id}` | public | Book detail |
| POST | `/api/products` | ADMIN | Create product |
| PUT | `/api/products/{id}` | ADMIN | Update product |
| DELETE | `/api/products/{id}` | ADMIN | Soft/hard delete |
| POST | `/api/products/bulk-import` | ADMIN | Upload Excel/CSV via ClosedXML |
| GET | `/api/products/genres`, `/api/products/search` | public | Taxonomy / search helpers |

### 6.3 Bulk Import (ClosedXML)
Admins upload an `.xlsx`/`.csv`; the service reads the workbook row by row, validates required columns, maps them onto product entities, skips malformed rows with per-row error reporting, and inserts valid rows in bulk. Useful for onboarding large catalogs quickly.

### 6.4 File Uploads
Admin upload endpoints (`AdminUploadController`) handle images and PDF files:
- Files land in the `wwwroot/uploads` folder (`bookworm-uploads` volume in Docker).
- Nginx (or Vite dev proxy) serves `/uploads/*` statically.
- The product image / book-file URL stored on the entity points at this served path.

---

## 7. Beneficiary & Royalty Module

### 7.1 Beneficiaries
Each author (user with a beneficiary record) can register one or more beneficiaries — people who will receive a share of the author's royalties (e.g. co-authors or heirs). Endpoints (`BeneficiaryController`) support CRUD on beneficiary records and are owned by the author user.

### 7.2 Royalty calculation
- When a book is **purchased** (and also on rental for the rental share), `RoyaltyService` computes the author's royalty from the transaction amount.
- The royalty can be split across multiple beneficiaries using each beneficiary's percentage, capped so the split sums to 100%.
- Royalty records are written alongside the order so the author can see earnings per sale and per book.

---

## 8. Cart Module

- A cart belongs to a user; cart items reference a product and carry a line `IntentType`: `PURCHASE` or `RENT`.
- The frontend lets the user toggle the same book between **Buy** and **Rent** before checkout.
- `CartService` enforces rules:
  - Cannot add an inactive/out-of-stock product.
  - Cannot add a book already present in the user's owned library (purchase intent).
  - Cannot add a book currently rented/on shelf (rent intent).
  - Quantity/duplicate guards.
- Cart endpoints (`CartController`, `CartItemController`): get cart, add item, update item quantity, remove item, clear cart.

---

## 9. Checkout

`CheckoutController` orchestrates a transaction from the cart:

1. Load the user's cart and lock in item prices.
2. Split items by `IntentType`.
3. For **purchases** → create `Orders` + `OrderItems` with `OrderStatus` (e.g. `PENDING` → `PAID`/`PROCESSING`), decrement stock.
4. For **rentals** → create `RentTransactions` with `Status = ACTIVE` and `DueDate = now + RentDurationDays`.
5. Generate an invoice (see below).
6. Compute and persist royalties for authors/beneficiaries.
7. Add purchased + rented books to the user's **shelf**.
8. Persist everything atomically in one transaction scope; clear the cart on success.
9. Dispatch a confirmation email via the notification microservice.

### 9.1 Invoice (QuestPDF)
- `InvoiceService` renders a professional PDF invoice for the order (buyer name/email, items, prices, taxes/totals, order id, date).
- The PDF is served/returned to the frontend for download and also attached to the order confirmation email.

---

## 10. Shelf Module

The **shelf** is the user's virtual bookshelf of books they can read.

- Shelf entries carry `source` (`LIBRARY` for owned/borrowed via package, `RENT` for rentals, `PURCHASE` for bought books).
- `ShelfService.GetShelfAsync` returns the user's readable books and **filters out expired entries** (`ExpiresAt == null || ExpiresAt >= now`) so expired rentals/borrows disappear automatically (safety net, see §12.7).
- Endpoints: get shelf, get a single shelf item, remove from shelf (for owned books).

---

## 11. Library (Subscription Packages) Module

### 11.1 Packages
| Package | Borrow cap | Price | Duration |
|---|---|---|---|
| Starter | 2 books | ₹99 | 30 days |
| Plus | 5 books | ₹199 | 60 days |
| Unlimited | 10 books | ₹349 | 90 days |

### 11.2 Subscription
- Users subscribe by paying for a package (`POST /api/library/subscribe`).
- This creates/updates a `UserLibraryPackage` (subscription) record: `PackageType`, `StartDate`, `EndDate`, `BorrowCount` (books currently borrowed), `Status = ACTIVE`.
- On renewing, if the previous subscription is expired, `SubscribeAsync` first marks it `EXPIRED` so the new subscription starts fresh with `BorrowCount = 0`.

### 11.3 Borrowing
`POST /api/library/borrow` runs a strict validation pipeline (in order):
1. User has an **active** subscription (not expired).
2. User is not already borrowing/borrowed this book (`BorrowCount` vs. package cap and no duplicate active borrow).
3. User does not already own the book.
4. Book exists, is active, and stock allows borrowing.
5. Create `LibraryTransactions` entry `Status = BORROWED`, `DueDate = subscription end date`, increment `BorrowCount`, add shelf entry (`source = LIBRARY`).
6. A sweep of expired borrows runs before this validation (see §12.7).

### 11.4 Returning
`POST /api/library/return` — marks the borrow `RETURNED`, decrements `BorrowCount`, removes the shelf entry.

### 11.5 Active borrows
`GET /api/library/active` — lists the user's currently borrowed books (runs the expiry sweep first so expired borrows show as `EXPIRED`).

---

## 12. Rent Module & Expiry Handling

### 12.1 Rental flow
- Rentals come from the cart with `IntentType = RENT` (§9).
- `RentTransactions`: `Status = ACTIVE`, `StartDate`, `EndDate = StartDate + RentDurationDays`, `RentAmount`, and a link to the book.
- Rental history / detail endpoints (`GET /api/users/{id}/rentals`) list a user's rentals with status.

### 12.2 What "expired" means
- **Rent** is expired when `Status = ACTIVE` and `EndDate < now`.
- **Library borrow** is expired when `Status = BORROWED` and `DueDate < now`.
- **Subscription** is expired when `Status = ACTIVE` and `EndDate < now`.

### 12.3 The sweep (lazy, on-demand)
There is **no background job**. Instead, an on-demand "sweep" runs at the start of the operations that read/mutate this state:
- `LibraryService.SweepExpiredAsync()` — flips overdue `BORROWED` rows to `EXPIRED`, resets the borrower's `BorrowCount`, and deletes the associated `USER_SHELF` rows (`source = LIBRARY`).
- `RentService.SweepExpiredAsync()` — flips overdue `ACTIVE` rentals to `EXPIRED` and deletes the associated `USER_SHELF` rows (`source = RENT`).

### 12.4 Where sweeps are triggered
| Trigger | Effect |
|---|---|
| `BorrowAsync` | Sweep borrows before validating the cap |
| `ReturnItemAsync` | Sweep borrows before returning |
| `GetActiveBorrowsAsync` | Sweep borrows before listing |
| Rent history / detail endpoints | Sweep rentals before listing |
| `SubscribeAsync` | Mark expired subscriptions `EXPIRED` so renewal resets `BorrowCount` |

### 12.5 Defense in depth
Even if a sweep never runs, `ShelfService.GetShelfAsync` filters `(ExpiresAt == null || ExpiresAt >= now)`, so expired books never render on the shelf, and an expired user cannot borrow until they renew.

### 12.6 Visual feedback to users
- Rent statuses displayed on the "My Rents" page (`ACTIVE` / `EXPIRED` / returned).
- Borrowed-vs-owned flags on book detail and shelf pages (`Borrowed` / `Owned` / available).
- When a book expires it disappears from the shelf and the rental becomes `EXPIRED`.

### 12.7 Why on-demand instead of a timer?
- No extra infrastructure (no Hangfire/Quartz/Windows service).
- No drift between "database state" and "what the user sees" — every read of that state first normalizes it.
- Cheap: a sweep is just an UPDATE + DELETE guarded by a date comparison, run only when relevant.

---

## 13. Admin Module

| Controller | Purpose |
|---|---|
| `AdminUploadController` | Upload book images / PDF files |
| `AdminBulkImportController` | Excel/CSV bulk product import |
| `AdminUserController` | List/search users, change roles, enable/disable accounts (uses `AsNoTracking` queries for read speed) |
| `AdminTransactionController` | Inspect all orders/rentals across users, refunds/status updates |
| `AdminAuditLogController` | View the audit trail (who did what, when, IP) |
| `AdminProductsController` | Full product CRUD + activation toggling |

- All admin endpoints are gated by `[Authorize(Roles = "ADMIN")]`.
- User administration returns mapped `UserDTO` (never passwords/hashes).

---

## 14. Audit Logging

- Sensitive write actions (logins, registrations, admin changes, order state changes, role changes) are written to an audit log table with actor, action, entity, timestamp, and result.
- `AdminAuditLogController` exposes them to admins.
- The audit trail is append-only and not user-editable.

---

## 15. Notification Microservice

### 15.1 Role
A separate .NET 8 worker process (`Bookworm.NotificationService`) owns all outbound email:
- Welcome / email-verification mails
- Password reset mails
- Order confirmation mails with the **PDF invoice attachment**

### 15.2 Dispatch pattern
`NotificationDispatcher` (in the API) is a thin HTTP client that POSTs a notification payload to the worker's endpoint. The worker enqueues it, renders the HTML body from templates, and sends it via `System.Net.Mail.SmtpClient` with the SMTP settings from its `appsettings.json`.

### 15.3 Why separate?
- Decouples email infrastructure from request/response latency of the API.
- The API never blocks on SMTP; retries/queueing live in the worker.
- Each service scales independently and has its own Docker image.

---

## 16. Database Schema (Key Entities)

```
USERS(id, first_name, last_name, email, password_hash, role,
      email_verified, google_id, profile_picture, is_active, ...)
BENEFICIARIES(id, user_id, name, relationship, email, percentage, ...)
PRODUCTS / BOOKS(id, title, english_title, description, author_name, genre,
                 publisher, isbn, price, rent_price, discounted_price,
                 image_url, file_path, stock_quantity, pages, language, status, ...)
CARTS(id, user_id, created_at)
CART_ITEMS(id, cart_id, product_id, quantity, intent_type, added_at)
ORDERS(id, user_id, order_number, order_date, total_amount, status, ...)
ORDER_ITEMS(id, order_id, product_id, quantity, price, ...)
RENT_TRANSACTIONS(id, user_id, product_id, start_date, end_date,
                  rent_amount, status, ...)
INVOICES(id, order_id, invoice_number, pdf_path, issued_at, ...)
ROYALTIES(id, transaction_id, product_id, author_id, amount, split_percentage, ...)
LIBRARY_TRANSACTIONS / USER_LIBRARY_PACKAGES(id, user_id, package_type,
                  borrow_count, start_date, end_date, status, ...)
USER_SHELF(id, user_id, product_id, source, expires_at, added_at, ...)
AUDIT_LOGS(id, user_id, action, entity, entity_id, timestamp, ip_address, ...)
```

> In the Docker MySQL instance, table/column names are stored **uppercase** (`USER_SHELF`, `USER_LIBRARY`, `RENT_TRANSACTIONS`, `source`, `status`). EF Core maps to these names via convention; keep this in mind when querying the DB directly.

### 16.1 Seeding
`Program.cs` seeds the database on startup when empty:
- `admin@bookworm.com` / `Admin@123` → **ADMIN**
- `customer@bookworm.com` / `Customer@123` → **CUSTOMER**
- A small set of demo products/books so the catalog is not empty.

---

## 17. Frontend Architecture

### 17.1 Stack & structure
- React 19 + Vite 7, TypeScript, Redux Toolkit for global state (auth + cart slices), React Router v7 for routing, Axios for HTTP.
- `src/api/client.ts` — axios instance with base URL from `VITE_API_BASE_URL`, request interceptor injecting `Authorization: Bearer <token>`, response interceptor unwrapping the `ApiResponse` envelope and triggering a global error toast.
- `src/api/endpoints.ts` — single source of truth for every API URL.
- `src/services/*` — typed service modules wrapping endpoints (auth, products, cart, checkout, library, shelf, rentals, admin).

### 17.2 Routing & guards
`AppRoutes.tsx` declares routes; `ProtectedRoute`/role guards redirect unauthenticated users to `/login` and non-admins away from admin pages. The token lives in `sessionStorage`, and the auth Redux slice rehydrates from it on app load.

### 17.3 Key pages
| Area | Pages |
|---|---|
| Auth | Login, Register, Google OAuth callback, Forgot/Reset password, Verify email |
| Shop | Home, Catalog/Shop, BookDetail, Search |
| Customer | Cart, Checkout, Shelf (read books), My Books (purchases), My Rents (status), Library packages (subscribe/borrow) |
| Admin | Products list, Add/Edit product, Bulk import, Users, Transactions, Audit logs |

### 17.4 Auth flows in the UI
- Login POSTs credentials; on success stores `{ token, user }`, redirects by role.
- "Continue with Google" redirects to Google consent, then `OAuthCallbackPage` exchanges the code at `/api/auth/google`.
- Logout clears the token and returns to `/login`.
- Registration kicks off email verification; the verify page accepts the emailed code.

---

## 18. Deployment (Docker)

`docker-compose.yml` at the project root runs four services:

| Service | Image base | Host port | Notes |
|---|---|---|---|
| `bookworm-mysql` | mysql:8.0 | (not exposed) | Volumes `mysql-data`; healthcheck `mysqladmin ping`; API waits for healthy |
| `bookworm-api` | mcr.microsoft.com/dotnet/aspnet:8.0 | 8081 | Builds `Bookworm.API`; waits for MySQL healthy |
| `bookworm-notification` | dotnet/aspnet:8.0 | 8082 | Separate SMTP worker |
| `bookworm-frontend` | nginx | 8080 | Serves built SPA; proxies `/api` → `bookworm-api:8081` and `/uploads` → same |

- Frontend in Docker talks to `http://localhost:8080`; Nginx proxies API + uploads so the browser only ever talks to one origin (no CORS pain in production).
- For **local dev**, Vite proxies `/api`/`/uploads` to `localhost:8081`, and CORS allows `http://localhost:5173;http://localhost:5174` (the API's `Bookworm:FrontendOrigin` setting) because 5173 can be occupied.
- Volumes: `mysql-data` (database persistence) and `bookworm-uploads` (uploaded files).
- Rebuild after backend changes: `docker compose up -d --build bookworm-api` (or `--build` all).
- Run from the folder containing `docker-compose.yml` (project root).

See `DOCKER-DOCUMENTATION.md` for the full operational guide.

---

## 19. Testing

- Unit/integration tests live in `bookworm-dotnet/tests` (xUnit + FluentAssertions style).
- Current suite passes **10/10** covering auth service behavior, cart rules, library borrow validation, rent/shelf expiry sweeps, and royalty splitting.
- Run with `dotnet test` inside `bookworm-dotnet`.
- The expiry behaviour was additionally verified live in Docker by back-dating rows and confirming shelf cleanup + `EXPIRED` status transitions.

---

## 20. Security Considerations

- Passwords hashed with BCrypt (never stored in plain text); Google-only accounts get an unusable random hash.
- JWT bearer auth with role claims; admin endpoints double-checked by `[Authorize(Roles="ADMIN")]`.
- Generic login error messages prevent user enumeration.
- Internal fields (`FilePath`, password hashes) excluded from DTOs.
- Audit logging on sensitive actions; append-only.
- CORS restricted to configured frontend origins.
- SMTP credentials, JWT secret, Google OAuth secrets, and DB passwords all come from `appsettings.json` / environment variables — rotate secrets per environment and never commit real values.

---

## 21. Common End-to-End Flows (Walkthrough)

### 21.1 First-time customer
1. Register → receive 6-digit code → verify email.
2. Browse catalog → open book detail → **Add to cart** (Buy or Rent toggle).
3. Checkout → purchase/rent → invoice PDF downloads; confirmation email sent.
4. Book appears on **Shelf**; purchased books live on **My Books**, rentals on **My Rents**.

### 21.2 Library subscriber
1. Choose a package (Starter/Plus/Unlimited) → pay → subscription `ACTIVE`.
2. Borrow books up to the package cap; they appear on the shelf with `source = LIBRARY`.
3. Books are returned manually, or auto-`EXPIRED` when the subscription ends.
4. Renew after expiry → `BorrowCount` resets to 0 and new subscription starts fresh.

### 21.3 Rental expiry
1. Rent a book for 14 days → shelf entry with `ExpiresAt = now + 14d`, status `ACTIVE`.
2. When `now > EndDate`, the next read of rent history/shelf marks it `EXPIRED` and removes it from the shelf.
3. The book is immediately available again for purchase/rent by the same or other users.

### 21.4 Author royalties
1. Author registers beneficiaries (name, relationship, % share).
2. Each purchase/rent of the author's book writes a royalty split across beneficiaries.
3. Author views earnings in their dashboard; admin can audit all transactions.

### 21.5 Administrator
1. Log in as `admin@bookworm.com`.
2. Upload products individually or via Excel bulk import.
3. Manage users (roles, enable/disable), inspect transactions, review audit logs.

---

## 22. Configuration Cheat-Sheet

| Setting | Location | Purpose |
|---|---|---|
| DB connection | `Bookworm.API/appsettings.json` → `ConnectionStrings:DefaultConnection` | MySQL local password `1212` |
| JWT | `Jwt:Key`/`Issuer`/`Audience` | Token signing/validation |
| CORS | `Bookworm:FrontendOrigin` | `http://localhost:5173;http://localhost:5174` |
| Google OAuth | `OAuth:Google:ClientId` / `ClientSecret` | "Continue with Google" (must be real values) |
| SMTP | `Bookworm.NotificationService/appsettings.json` | Email sending |
| Docker override | `docker-compose.yml` env vars | DB creds, ports, connection strings inside containers |

---

## 23. Demo Accounts

| Role | Email | Password |
|---|---|---|
| ADMIN | `admin@bookworm.com` | `Admin@123` |
| CUSTOMER | `customer@bookworm.com` | `Customer@123` |

(Re-seeded on a fresh Docker volume.)
