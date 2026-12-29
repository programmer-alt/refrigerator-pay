import type {
  CreateOrderPayload,
  CreatePaymentPayload,
  CreatePaymentResponse,
  MockPaymentPayload,
  MockPaymentResult,
  PaymentStatusResponse,
  ReceiptData,
} from '../types';

// Базовый префикс всех API-маршрутов
const API_BASE = '/api';

/**
 * Универсальная функция для JSON-запросов к серверу.
 * Автоматически добавляет заголовок Content-Type и десериализует ответ.
 * @template T — ожидаемый тип тела ответа
 * @param url — путь относительно /api
 * @param options — дополнительные параметры fetch (method, body и т.д.)
 * @returns Promise с десериализованным телом ответа типа T
 */
async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  if (!response.ok) {
    // Пытаемся прочитать тело ошибки как JSON; если не удаётся —
    // используем статус-текст как запасное сообщение
    const error = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * Объект с методами для взаимодействия с API бэкенда.
 * Каждая группа (products, orders, payments) соответствует отдельному
 * маршруту сервера.
 */
export const api = {
  // --- Товары каталога ---
  products: {
    /** Получить список всех доступных товаров */
    getAll(): Promise<import('../types').Product[]> {
      return fetchJson<import('../types').Product[]>('/products');
    },
  },

  // --- Заказы ---
  orders: {
    /** Создать новый заказ. Тело запроса — массив позиций корзины. */
    create(payload: CreateOrderPayload): Promise<import('../types').Order> {
      return fetchJson<import('../types').Order>('/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    /** Получить детали заказа по его идентификатору */
    getById(id: string): Promise<import('../types').Order> {
      return fetchJson<import('../types').Order>(`/orders/${id}`);
    },
  },

  // --- Платежи ---
  payments: {
    /**
      * Создать платёжный интент (получить ссылку/данные для перехода
      * на внешний платёжный шлюз).
      * @param payload — данные платежа (orderId)
      * @param mode — режим оплаты: 'mock' или 'yookassa'
      */
     createIntent(payload: CreatePaymentPayload, mode?: 'mock' | 'yookassa'): Promise<CreatePaymentResponse> {
        const url = mode ? `/payments/create-intent?mode=${mode}` : '/payments/create-intent';
        return fetchJson<CreatePaymentResponse>(url, {
         method: 'POST',
         body: JSON.stringify(payload),
       });
     },

    /**
     * Эмуляция успешной оплаты (dev/mok-эндпоинт).
     * Используется вместо реального платёжного шлюза при разработке.
     */
    processMockPayment(payload: MockPaymentPayload): Promise<MockPaymentResult> {
      return fetchJson<MockPaymentResult>('/payments/mock/process', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    /** Проверить текущий статус оплаты конкретного заказа */
    getOrderStatus(orderId: string): Promise<PaymentStatusResponse> {
      return fetchJson<PaymentStatusResponse>(`/payments/status/${orderId}`);
    },

    /**
     * Сформировать чек (квитанцию) по завершённой оплате.
     * @param orderId — идентификатор заказа
     * @param cardLast4 — последние 4 цифры карты (для отображения)
     * @param cardHolder — имя держателя карты (для отображения)
     */
    getReceipt(
      orderId: string,
      cardLast4: string,
      cardHolder: string
    ): Promise<ReceiptData> {
      const params = new URLSearchParams({
        cardLast4,
        cardHolder,
      });
      return fetchJson<ReceiptData>(`/payments/mock/receipt/${orderId}?${params}`);
    },
  },
};
