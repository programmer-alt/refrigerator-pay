import type { CreatePaymentInput, CreatePaymentResponse, OrderStatus } from '../types';
import { OrderService } from './order.service';
import { config } from '../config/env';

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

  constructor(orderService?: OrderService) {
    this.orderService = orderService ?? new OrderService();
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
   * Обработка webhook'а от банка.
   *
   * Банк вызывает этот метод через контроллер при изменении статуса платежа.
   * Определяет режим и делегирует обработку:
   * - mock: сразу возвращает PAID
   * - yookassa: разбирает статус по switch-case
   */
  async handleWebhook(
    eventId: string,
    paymentStatus: string
  ): Promise<{ status: OrderStatus; paymentId: string }> {
    if (config.paymentMode === 'mock') {
      return { status: 'PAID', paymentId: eventId };
    }
    return this.handleYooKassaWebhook(eventId, paymentStatus);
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
   * Синхронизация статуса заказа с банком (polling).
   *
   * Периодически запрашивает у ЮKassa актуальный статус платежа.
   * Используется контроллером, когда клиент спрашивает «оплачен ли заказ?».
   *
   * Логика:
   * 1. Заказ не найден — ошибка
   * 2. Уже не PENDING (оплачен/отменён) — возвращаем текущий статус, без запроса к банку
   * 3. Нет paymentId — не синхронизируем, возвращаем PENDING
   * 4. Запрашиваем статус у банка → если succeeded — обновляем заказ на PAID
   * 5. При ошибке банка — игнорируем и возвращаем локальный статус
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

    // Нет paymentId — синхронизировать не с чем
    if (!order.paymentId) {
      return { status: 'PENDING', synced: false };
    }

    try {
      const verification = await this.verifyPaymentWithYooKassa(order.paymentId);
      if (verification.succeeded) {
        await this.orderService.updateOrderStatus(orderId, 'PAID');
        return { status: 'PAID', synced: true };
      }
    } catch {
      // Игнорируем ошибки банка: если не удалось синхронизировать,
      // возвращаем локальный статус PENDING — безопаснее, чем кидать 500
    }

    return { status: 'PENDING', synced: false };
  }
}
