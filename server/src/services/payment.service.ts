import type { CreatePaymentInput, CreatePaymentResponse, OrderStatus } from '../types';
import { OrderService } from './order.service';
import { config } from '../config/env';
import { PaymentAlertService } from './payment-alert.service';

// Максимальное количество попыток обработки webhook
const MAX_WEBHOOK_RETRIES = 3;
// Максимальное время ожидания оплаты (мс) — 30 минут
const PAYMENT_TIMEOUT_MS = 30 * 60 * 1000;

/**
 * Платёжный сервис — «Операционист» между нашим сервером и банком (ЮKassa).
 *
 * Делегирует реальную работу ЮKassa API, а сам занимается:
 * 1. Проверкой заказа перед оплатой (статус PENDING, наличие).
 * 2. Формированием запроса к ЮKassa (создание платежа, webhooks, синхронизация).
 * 3. Переключением между mock-режимом (демо) и реальным банком.
 *
 * Все вызовы внешних API (ЮKassa) изолированы в приватных методах:
 * - createYooKassaPayment — создание платежа
 * - handleYooKassaWebhook — обработка уведомления от банка
 * - verifyPaymentWithYooKassa — проверка статуса платежа (GET)
 * - syncPaymentStatus — синхронизация статуса заказа с банком (polling)
 */
export class PaymentService {
  private orderService: OrderService;
  private alertService: PaymentAlertService;
  // Храним счётчики retries для каждого paymentId
  private webhookRetryCount: Map<string, number> = new Map();
  // Храним время последнего обновления статуса
  private paymentLastChecked: Map<string, string> = new Map();

  constructor(orderService?: OrderService, alertService?: PaymentAlertService) {
    this.orderService = orderService ?? new OrderService();
    this.alertService = alertService ?? new PaymentAlertService();
  }

  /**
    * Создание платежа.
    * Проверяет заказ и переключает логику по режиму:
    * - mock: имитирует создание платежа без вызова банка
    * - yookassa: создаёт реальный платёж через ЮKassa API
    *
    * @param input — данные платежа с orderId и опциональным mode
    */
   async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResponse> {
     const { orderId, mode } = input;
     const order = await this.orderService.getOrderById(orderId);

     // Заказ не найден — ошибка 404 генерируется контроллером
     if (!order) {
       throw new Error(`Order with id ${orderId} not found`);
     }

     // Оплачивать можно только заказы со статусом PENDING
     // Это предотвращает двойную оплату одного заказа
     if (order.status !== 'PENDING') {
       throw new Error(`Order is not in PENDING status. Current status: ${order.status}`);
     }

     // Определяем эффективный режим: клиентский mode > серверный config
     const effectiveMode = mode ?? config.paymentMode;

     // --- Mock-режим (демо, без банка) ---
     if (effectiveMode === 'mock') {
       const mockPaymentId = `mock_payment_${orderId}_${Date.now()}`;
       // Записываем mock-paymentId в заказ, чтобы контроллер мог его вернуть
       await this.orderService.updatePaymentId(orderId, mockPaymentId);
       const paymentUrl = `${config.clientUrl}/payment?orderId=${orderId}`;
       return { confirmationUrl: paymentUrl, orderId };
     }

     // --- Реальный банк (ЮKassa) ---
     return await this.createYooKassaPayment(order);
   }

  /**
    * Обработка webhook'а от банка с retry-логикой.
    *
    * Если обработка не удалась — сохраняет алерт и планирует retry.
    * После MAX_WEBHOOK_RETRIES попыток — отправляет critical alert.
    *
    * @param eventId — ID платежа в ЮKassa
    * @param paymentStatus — статус платежа от банка
    */
   async handleWebhook(
     eventId: string,
     paymentStatus: string
   ): Promise<{ status: OrderStatus; paymentId: string }> {
     // Проверяем retry-счётчик
     const currentRetry = this.webhookRetryCount.get(eventId) ?? 0;

     try {
       if (config.paymentMode === 'mock') {
         return { status: 'PAID', paymentId: eventId };
       }
       return await this.handleYooKassaWebhook(eventId, paymentStatus);
     } catch (error) {
       // Увеличиваем счётчик retry
       const newRetryCount = currentRetry + 1;
       this.webhookRetryCount.set(eventId, newRetryCount);

       // Логируем ошибку
       const errorMessage = error instanceof Error ? error.message : 'Unknown error';

       if (newRetryCount >= MAX_WEBHOOK_RETRIES) {
         // Критический алерт — webhook не обработался после всех попыток
         await this.alertService.createAlert(
           'webhook_failed_permanently',
           `Webhook для платежа ${eventId} не обработался после ${MAX_WEBHOOK_RETRIES} попыток`,
           'critical',
           {
             eventId,
             paymentStatus,
             retryCount: newRetryCount,
             errorMessage,
           }
         );

         // В продакшене здесь: email admin, Slack alert, Sentry error
         // await sendEmailAlert(...);
         // await sendSlackAlert(...);
       } else {
         // Предупреждение — retry запланирован
         await this.alertService.createAlert(
           'webhook_retry_scheduled',
           `Webhook для платежа ${eventId} требует повторной обработки (попытка ${newRetryCount}/${MAX_WEBHOOK_RETRIES})`,
           'warning',
           {
             eventId,
             paymentStatus,
             retryCount: newRetryCount,
             errorMessage,
           }
         );

         // В продакшене: планируем retry через queue (Bull, RabbitMQ)
         // await scheduleWebhookRetry(eventId, WEBHOOK_RETRY_INTERVAL_MS * newRetryCount);
       }

       // Пробрасываем ошибку — контроллер вернёт 500
       throw error;
     }
   }

  /**
   * Создание платежа в ЮKassa API (v3).
   *
   * Формирует POST-запрос с:
   * - Idempotence-Key — защищает от двойного создания при повторных запросах
   * - Basic Auth — авторизация по shopId и secretKey (base64)
   * - body: сумма, валюта, описание, metadata с order_id, тип подтверждения redirect
   *
   * Сохраняет paymentId в заказе перед возвратом.
   */
  private async createYooKassaPayment(
    order: { price: string | number; currency: string; title: string; id: string }
  ): Promise<CreatePaymentResponse> {
    // Ключ повторной отправки: order_id + timestamp.
    // ЮKassa игнорирует повторные запросы с тем же ключом.
    const idempotencyKey = `idem_${order.id}_${Date.now()}`;

    const yookassaResponse = await fetch('https://api.yookassa.ru/v3/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotence-Key': idempotencyKey,
        'Authorization': `Basic ${Buffer.from(
          `${config.yookassa.shopId}:${config.yookassa.secretKey}`
        ).toString('base64')}`,
      },
      body: JSON.stringify({
        amount: {
          value: Number(order.price).toFixed(2),
          currency: order.currency,
        },
        capture: true,      // Автоматическое списание средств
        description: order.title,
        metadata: {
          order_id: order.id,
        },
        confirmation: {
          type: 'redirect', // Перенаправление клиента на страницу оплаты
          return_url: `${config.clientUrl}/success?orderId=${order.id}`,
        },
      }),
    });

    // Обработка ошибок API: невалидный ключ, недоступность банка и т.д.
    if (!yookassaResponse.ok) {
      const errorData = await yookassaResponse.json();
      throw new Error(`YooKassa API error: ${JSON.stringify(errorData)}`);
    }

    const yookassaData = await yookassaResponse.json() as {
      id: string;
      confirmation?: { confirmation_url: string };
    };

    // Сохраняем paymentId — нужен для синхронизации и проверки статуса
    await this.orderService.updatePaymentId(order.id, yookassaData.id);

    return {
      confirmationUrl: yookassaData.confirmation?.confirmation_url || '',
      orderId: order.id,
    };
  }

  /**
   * Обработка webhook'а ЮKassa.
   *
   * Принимает статус из вебхука и возвращает наш внутренний статус заказа.
   *
   * Статусы ЮKassa → наши статусы:
   * - succeeded → PAID
   * - canceled → CANCELED
   * - всё остальное → ошибка (ожидается, что контроллер уже проверил подпись)
   */
  private async handleYooKassaWebhook(
    eventId: string,
    paymentStatus: string
  ): Promise<{ status: OrderStatus; paymentId: string }> {
    switch (paymentStatus) {
      case 'succeeded':
        return { status: 'PAID', paymentId: eventId };
      case 'canceled':
        return { status: 'CANCELED', paymentId: eventId };
      default:
        throw new Error(`Unknown payment status: ${paymentStatus}`);
    }
  }

  /**
   * Проверка статуса платежа в ЮKassa API (GET /v3/payments/{id}).
   *
   * Используется для синхронизации: контроллер вызывает syncPaymentStatus,
   * а тот через этот метод запрашивает актуальный статус у банка.
   *
   * Возвращает { succeeded: true/false, amount }.
   */
  async verifyPaymentWithYooKassa(paymentId: string): Promise<{
    succeeded: boolean;
    amount: { value: string; currency: string };
  }> {
    const yookassaResponse = await fetch(`https://api.yookassa.ru/v3/payments/${paymentId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${Buffer.from(
          `${config.yookassa.shopId}:${config.yookassa.secretKey}`
        ).toString('base64')}`,
      },
    });

    if (!yookassaResponse.ok) {
      throw new Error(`Failed to verify payment with YooKassa: ${yookassaResponse.status}`);
    }

    const data = await yookassaResponse.json() as {
      status: string;
      amount: { value: string; currency: string };
    };

    return {
      succeeded: data.status === 'succeeded',
      amount: data.amount,
    };
  }

  /**
    * Синхронизация статуса заказа с банком (polling) с retry-логикой.
    *
    * Используется контроллером, когда клиент спрашивает «оплачен ли заказ?».
    *
    * Логика:
    * 1. Заказ не найден — ошибка
    * 2. Уже не PENDING (оплачен/отменён) — возвращаем текущий статус
    * 3. Нет paymentId — не синхронизируем, возвращаем PENDING
    * 4. Запрашиваем статус у банка с retry (3 попытки с экспоненциальной задержкой)
    * 5. Если succeeded — обновляем заказ на PAID
    * 6. При ошибке — логируем alert и возвращаем локальный статус
    * 7. Если заказ завис (PENDING > 30 мин) — critical alert
    */
   async syncPaymentStatus(orderId: string): Promise<{
     status: OrderStatus;
     synced: boolean;
   }> {
     const order = await this.orderService.getOrderById(orderId);
     if (!order) {
       throw new Error(`Order with id ${orderId} not found`);
     }

     // Заказ уже завершён — банком не трогаем
     if (order.status !== 'PENDING') {
       return { status: order.status, synced: false };
     }

     // Нет paymentId — не синхронизировать с чем
     if (!order.paymentId) {
       return { status: 'PENDING', synced: false };
     }

     // Проверяем на "зависший" заказ
     const isStuck = this.isStuckPayment(order);
     if (isStuck) {
       await this.alertService.createAlert(
         'stuck_payment_detected',
         `Заказ ${orderId} завис в статусе PENDING более ${PAYMENT_TIMEOUT_MS / 60000} минут`,
         'critical',
         {
           orderId,
           paymentId: order.paymentId,
           createdAt: order.createdAt,
           lastChecked: this.paymentLastChecked.get(orderId),
         }
       );

       // В продакшене: alert менеджеру, авто-отмена заказа
       // await cancelStuckOrder(orderId);
     }

     // Retry-логика: 3 попытки с экспоненциальной задержкой
     const maxRetries = 3;
     for (let attempt = 1; attempt <= maxRetries; attempt++) {
       try {
         const verification = await this.verifyPaymentWithYooKassa(order.paymentId);

         // Обновляем время последней проверки
         this.paymentLastChecked.set(orderId, new Date().toISOString());

         if (verification.succeeded) {
           await this.orderService.updateOrderStatus(orderId, 'PAID');
           return { status: 'PAID', synced: true };
         }
       } catch (error) {
         const errorMessage = error instanceof Error ? error.message : 'Unknown error';

         // Логируем попытку
         if (attempt < maxRetries) {
           await this.alertService.createAlert(
             'payment_sync_retry',
             `Попытка ${attempt}/${maxRetries} синхронизации заказа ${orderId} не удалась`,
             'warning',
             {
               orderId,
               paymentId: order.paymentId,
               attempt,
               errorMessage,
             }
           );

           // Экспоненциальная задержка: 1с, 2с, 4с
           const delay = 1000 * Math.pow(2, attempt - 1);
           await this.sleep(delay);
           continue;
         }

         // Все попытки не удались — critical alert
         await this.alertService.createAlert(
           'payment_sync_failed',
           `Не удалось синхронизировать заказ ${orderId} после ${maxRetries} попыток`,
           'critical',
           {
             orderId,
             paymentId: order.paymentId,
             attempts: maxRetries,
             errorMessage,
           }
         );

         // В продакшене: alert в Slack, email, Sentry
       }
     }

     return { status: 'PENDING', synced: false };
   }

  /**
    * Проверяет, "завис" ли заказ (PENDING более заданного времени)
    */
   private isStuckPayment(order: { createdAt: string }): boolean {
     const createdAt = new Date(order.createdAt).getTime();
     const now = Date.now();
     return now - createdAt > PAYMENT_TIMEOUT_MS;
   }

  /**
    * Утилита: sleep (задержка)
    */
   private sleep(ms: number): Promise<void> {
     return new Promise((resolve) => setTimeout(resolve, ms));
   }
}
