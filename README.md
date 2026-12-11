# FrigoShop — Демо-платёжная система

Пет-проект демонстрационной платёжной системы с полной интеграцией онлайн-оплаты (ЮKassa) и локальным эмулятором платёжного шлюза. Каталог товаров захардкожен для демонстрации процесса оплаты.

**Ключевая особенность:** данные карты обрабатываются на клиенте, на сервер уходит только `cardLast4` (4 последние цифры) и `outcome` (success/fail) — полный номер карты сервер не видит (требование PCI DSS). В demo-режиме `outcome` определяется по длине номера (≥ 13 цифр); проверка по алгоритму Луна **не реализована**.

> ⚠️ **Demo-only:** Mock-шлюз принимает `outcome` от клиента. Это демо-режим, не боевая платёжная система. Для production используйте `PAYMENT_MODE=yookassa`.

## 🛠 Стек технологий

### Backend
- **Runtime:** Node.js + TypeScript
- **Framework:** Express.js 5
- **Хранение:** In-memory Map (заказы хранятся в оперативной памяти)
- **Валидация:** Zod 4 (декларативная валидация всех входных данных)
- **Безопасность:** Helmet (HTTP headers), CORS, express-rate-limit
- **Тесты:** Jest + Supertest
- **Dev-инструменты:** tsx (hot reload)

### Frontend
- **Framework:** React 19 + TypeScript
- **Build tool:** Vite 6 + @vitejs/plugin-react
- **Routing:** React Router DOM 7
- **Icons:** Lucide React
- **Стили:** Чистый CSS (BEM-подобные классы)

### Платежи
- **Боевой режим:** ЮKassa API v3 (REST, Basic Auth, Webhook)
- **Демо режим:** Mock-шлюз (эмуляция банка с задержкой 2 сек)

## 📐 Архитектура

```mermaid
graph TB
    subgraph Browser["🌐 Browser (React Client)"]
        direction LR
        Shop["🏪 ShopPage<br/>Каталог товаров"]
        Pay["💳 PaymentPage<br/>Форма оплаты"]
        Receipt["🧾 ReceiptPage<br/>Чек об оплате"]
        Success["✅ SuccessPage<br/>Успешная оплата"]
        Cancel["❌ CancelPage<br/>Отмена оплаты"]
    end

    Shop -->|"fetchJson() /api/*<br/>Vite proxy"| Backend
    Pay -->|"cardLast4 + outcome<br/>PCI DSS compliant"| Backend
    Receipt --> Backend
    Success -->|"polling /status"| Backend
    Cancel --> Backend

    subgraph Backend["⚙️ Backend (Express Server)"]
        direction TB

        subgraph Middleware["Middleware"]
            Helmet["Helmet<br/>HTTP headers"]
            RateLimit["Rate Limit<br/>100 req/15min"]
            CORS["CORS"]
            Logging["Logging"]
        end

        subgraph Router["Router"]
            CatRoutes["catalog.routes"]
            OrdRoutes["order.routes"]
            PayRoutes["payment.routes"]
        end

        subgraph Controllers["Controllers Layer"]
            CatCtrl["CatalogController"]
            OrdCtrl["OrderController"]
            PayCtrl["PaymentController"]
        end

        subgraph Validators["Zod Validation"]
            ZodSchemas["📋 validators.ts<br/>Deklarative schemas"]
        end

        subgraph Services["Services Layer"]
            CatSvc["CatalogService<br/>in-memory Map"]
            OrdSvc["OrderService<br/>in-memory Map"]
            PaySvc["PaymentService<br/>Adapter Pattern"]

            subgraph PayImpl["Payment Implementations"]
                MockSvc["MockPaymentService<br/>эмулятор банка 2 сек"]
                YooKassa["ЮKassa API v3<br/>REST + Webhook"]
            end
        end
    end

    Browser -->|"HTTP /api/*"| Backend

    Shop -.-> CatRoutes
    Pay -.-> PayRoutes
    Receipt -.-> OrdRoutes
    Success -.-> OrdRoutes
    Cancel -.-> OrdRoutes

    CatRoutes --> CatCtrl
    OrdRoutes --> OrdCtrl
    PayRoutes --> PayCtrl

    CatCtrl --> ZodSchemas
    OrdCtrl --> ZodSchemas
    PayCtrl --> ZodSchemas

    CatCtrl --> CatSvc
    OrdCtrl --> OrdSvc
    PayCtrl --> PaySvc

    PaySvc --> MockSvc
    PaySvc --> YooKassa

    Middleware -.->|"Pipeline"| Router
    Router -.-> Controllers
    Controllers -.-> Validators
    Validators -.-> Services

    style Browser fill:#e1f5fe
    style Backend fill:#f3e5f5
    style Middleware fill:#fff3e0
    style Controllers fill:#e8f5e9
    style Services fill:#e8f5e9
    style PayImpl fill:#fce4ec
```

## 🏗 Структура проекта

```mermaid
mindmap
  root((refrigerator-pay))
    server
      Backend
      Express + TypeScript
      src
        index.ts
        validators.ts
        config
          env.ts
        controllers
          catalog.controller.ts
          order.controller.ts
          payment.controller.ts
        services
          catalog.service.ts
          order.service.ts
          payment.service.ts
          mock-payment.service.ts
        routes
          catalog.routes.ts
          order.routes.ts
          payment.routes.ts
        types
          index.ts
        __tests__
          catalog.service.test.ts
          mock-payment.service.test.ts
          order.service.test.ts
          payment.service.test.ts
          validators.test.ts
          setup.ts
      .env
      .env.example
      package.json
      tsconfig.json
      jest.config.ts
    client
      Frontend
      React + Vite
      src
        main.tsx
        App.tsx
        index.css
        App.css
        vite-env.d.ts
        components
          Header.tsx
          ProductCard.tsx
          OrderModal.tsx
          StatusBadge.tsx
        pages
          ShopPage.tsx
          PaymentPage.tsx
          ReceiptPage.tsx
          SuccessPage.tsx
          CancelPage.tsx
        services
          api.ts
        types
          index.ts
      index.html
      vite.config.ts
      package.json
      tsconfig.json
    docs
      screenshots
        step_2.png
        step_3.png
        step_4.png
        step_5.png
        step_6.png
        step_7.png
      order-flow.html
    package.json
    README.md
```

## 🚀 Быстрый старт

### 1. Установка зависимостей

```powershell
# Установка всех зависимостей (workspaces)
npm install
```

### 2. Настройка переменных окружения

```powershell
cd server
Copy-Item .env.example .env
# Отредактируйте .env при необходимости
```

### 3. Запуск

**Вариант A — Один терминал (рекомендуется):**

```powershell
npm run dev
```

Запустит и backend (порт 5000), и frontend (порт 5173) параллельно.

**Вариант B — Два терминала:**

```powershell
# Терминал 1 — Backend
cd server
npm run dev

# Терминал 2 — Frontend
cd client
npm run dev
```

Откройте http://localhost:5173 в браузере.

## 🔌 API

| Метод | Эндпоинт | Описание |
|-------|----------|----------|
| GET | `/api/products` | Получить каталог товаров |
| POST | `/api/orders` | Создать заказ (productId + email) |
| GET | `/api/orders/:id` | Получить статус заказа |
| POST | `/api/payments/create-intent` | Создать платёж, получить URL |
| POST | `/api/payments/mock/process` | Mock-оплата (cardLast4 + outcome) |
| GET | `/api/payments/mock/receipt/:orderId` | Данные чека |
| POST | `/api/payments/webhook` | Webhook ЮKassa |
| GET | `/api/payments/status/:orderId` | Статус заказа (polling) |
| GET | `/health` | Health check |

## 💳 Система платежей

### Adapter Pattern

```
PaymentService (Adapter)
├── PAYMENT_MODE=mock     → MockPaymentService (эмулятор банка)
└── PAYMENT_MODE=yookassa → ЮKassa API v3 (REST)
```

Переключение режима — одна переменная в `.env`:

```env
PAYMENT_MODE=mock           # ← локальный эмулятор (по умолчанию)
PAYMENT_MODE=yookassa       # ← ЮKassa
```

### Mock-шлюз (demo only)

Сервер **никогда не видит полные номера карт**. Клиент обрабатывает номер локально (полный номер остаётся в браузере) и отправляет на сервер только `cardLast4` (4 последние цифры) и `outcome` (success/fail). В demo-режиме `outcome` вычисляется по длине номера (`≥ 13` цифр).

#### Валидация карты (demo)

Полноценная проверка по алгоритму Луна **не реализована** — это ограничение demo-режима. Сейчас исход определяется по длине номера:

```
const cleanedCard = cardNumber.replace(/\D/g, '');
const outcome: 'success' | 'fail' = cleanedCard.length >= 13 ? 'success' : 'fail';
```

Номер из 13+ цифр считается успешным независимо от контрольной суммы. Полный номер карты на сервер не отправляется (PCI DSS). Для production-сценария валидацию Луна следует добавить на клиенте до отправки запроса.

**Поток оплаты (demo):**

```
Пользователь вводит карту → проверка длины номера → outcome
        ↓
    Если ≥ 13 цифр → outcome = 'success' → оплата проходит
    Если < 13 цифр   → outcome = 'fail' → отказ
        ↓
    На сервер отправляется только cardLast4 + outcome
        ⚠️ outcome приходит от клиента — это демо-режим
```

- Имитация задержки банка: **2 секунды**
- Защита от дублирования: проверка статуса заказа перед обработкой

### ЮKassa интеграция

- Создание платежа через REST API v3
- **Idempotency Key** — защита от двойных списаний
- Webhook-обработчик с верификацией подписи (Content-MD5)
- **Двойная верификация** — проверка платежа напрямую через API ЮKassa
- **Сверка сумм** — копейка в копейку (сравнение amount из webhook и заказа)
- Защита от дублирования webhook (проверка текущего статуса заказа)
- Синхронизация статуса через polling (SuccessPage)

### Тестовые карты

| Банк | Номер | Результат |
|------|-------|-----------|
| SberBank | `4111 1111 1111 1111` | ✅ success |
| Tinkoff | `5213 0000 0000 0002` | ✅ success |
| VTB | `2200 0000 0000 0002` | ✅ success |
| Alfa-Bank | `5469 0000 0000 0003` | ✅ success |

Любой срок действия в будущем + любые 3 цифры CVV.

Номер короче 13 цифр → `outcome = 'fail'` → отказ в оплате. Номера длиной ≥ 13 цифр проходят независимо от контрольной суммы, поэтому номер с неверной суммой Луна (например `1234 5678 9012 3456`) сейчас **тоже будет принят** — это ограничение demo-режима, а не валидация по Луну.

## 🔒 Безопасность

| Механизм | Реализация |
|----------|------------|
| Helmet | Защита HTTP headers (CSP, X-Frame-Options, и др.) |
| Rate Limiting | 100 запросов/15мин (общий), 10 заказов/15мин (orders) |
| CORS | Разрешён только `CLIENT_URL` |
| Zod валидация | Все входные данные валидируются декларативно |
| Demo-only | Mock-шлюз принимает outcome от клиента — только для демо, не для production |
| Idempotency | Ключи для защиты от двойных платежей |
| Webhook verification | Content-MD5 + двойная проверка через API |
| Amount mismatch | Сверка суммы платежа с суммой заказа |
| Email masking | Первая буква + `***@domain` в чеке |

## 🧪 Тесты

```powershell
cd server
npm test              # Запуск тестов
npm run test:watch    # Watch-режим
npm run test:coverage # Отчёт покрытия
```

Покрытие: сервисы (Order, Payment, MockPayment, Catalog), валидаторы (Zod-схемы).

## 📱 Роуты фронтенда

| Маршрут | Страница | Описание |
|---------|----------|----------|
| `/` | ShopPage | Каталог товаров |
| `/payment?orderId=:id` | PaymentPage | Форма оплаты |
| `/receipt/:orderId` | ReceiptPage | Чек об оплате |
| `/success` | SuccessPage | Успешная оплата |
| `/cancel` | CancelPage | Отмена оплаты |

## 🏗 Паттерны проектирования

| Паттерн | Где используется |
|---------|-----------------|
| **Adapter** | PaymentService — делегирование mock/yookassa |
| **Repository** | OrderService, CatalogService — in-memory хранилище |
| **Dependency Injection** | Сервисы принимают зависимости через конструктор (для тестирования) |
| **Validation Schema** | Zod-схемы в `validators.ts` — единая точка валидации |
| **Layered Architecture** | Controller → Service → Response |

## 📸 Демонстрация

### Каталог товаров
<img src="docs/screenshots/step_2.png" alt="Каталог товаров" width="600">
*Шаг 2 — Страница каталога*

### Оформление заказа
<img src="docs/screenshots/step_3.png" alt="Оформление заказа" width="600">
*Шаг 3 — Создание заказа*

### Страница оплаты
<img src="docs/screenshots/step_4.png" alt="Страница оплаты" width="600">
*Шаг 4 — Форма ввода карты (Mock-шлюз)*

### Успешная оплата
<img src="docs/screenshots/step_5.png" alt="Успешная оплата" width="600">
*Шаг 5 — Подтверждение оплаты*

### Отказ в оплате
<img src="docs/screenshots/step_6.png" alt="Недостаточно средств" width="600">
*Шаг 6 — Недостаточно средств*

### Неверные данные карты
<img src="docs/screenshots/step_7.png" alt="Неверные данные карты" width="600">
*Шаг 7 — Неверные данные карты*

## 📊 Метрики проекта

| Метрика | Значение |
|---------|----------|
| TypeScript файлы | 25 |
| TSX файлы | 11 |
| Всего строк | ~3,550 |
