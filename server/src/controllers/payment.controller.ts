import crypto from "node:crypto"; // Для проверки цифровых подписей (MD5)
import type { Request, Response } from "express"; // Типы запроса и ответа Express
import { PaymentService } from "../services/payment.service"; // Сервис для реальных платежей (ЮKassa)
import { MockPaymentService } from "../services/mock-payment.service"; // Сервис для демо-оплаты
import { OrderService } from "../services/order.service"; // Сервис для работы с заказами
import { PaymentAlertService } from "../services/payment-alert.service"; // Сервис алертов
import {
  createPaymentInputSchema,
  mockPaymentInputSchema,
  validate,
} from "../validators"; // Схемы валидации данных
import { config } from "../config/env"; // Конфигурация (режимы оплаты и т.д.)

/**
 * Контроллер оплаты — «Диспетчер» между клиентом и сервисами.
 * Он не делает сложную логику сам, а только:
 * 1. Принимает запрос от клиента.
 * 2. Проверяет данные (валидация).
 * 3. Передает работу в соответствующий сервис.
 * 4. Возвращает результат клиенту.
 */
export class PaymentController {
  // Зависимости: сервисы, которые будут выполнять работу
  private paymentService: PaymentService;
  private mockPaymentService: MockPaymentService;
  private orderService: OrderService;
  private alertService: PaymentAlertService;

  // Конструктор: получаем доступ ко всем сервисам
  constructor(
    sharedOrderService?: OrderService,
    paymentService?: PaymentService,
    mockPaymentService?: MockPaymentService,
    alertService?: PaymentAlertService,
  ) {
    // Если сервис не передан — создаем новый
    this.orderService = sharedOrderService ?? new OrderService();
    this.alertService = alertService ?? new PaymentAlertService();
    this.paymentService =
      paymentService ?? new PaymentService(this.orderService, this.alertService);
    this.mockPaymentService =
      mockPaymentService ?? new MockPaymentService(this.orderService);
  }

  async createPaymentIntent(req: Request, res: Response): Promise<void> {
    const validation = validate(createPaymentInputSchema, req.body);

    if (!validation.success) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      // Получаем режим оплаты из query params (если клиент его переопределил)
      const clientMode = req.query.mode as "mock" | "yookassa" | undefined;
      // Применяем режим клиента, если он валиден; иначе используем серверный конфиг
      const effectiveMode =
        clientMode === "mock" || clientMode === "yookassa"
          ? clientMode
          : config.paymentMode;

      const payment = await this.paymentService.createPayment({
        ...validation.data,
        mode: effectiveMode,
      });
      res.status(200).json(payment);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      res.status(400).json({ error: message });
    }
  }

  // Обработка «оплаты» в демо-режиме (Mock)
  async processMockPayment(req: Request, res: Response): Promise<void> {
    // Проверяем, что клиент прислал правильные данные
    const validation = validate(mockPaymentInputSchema, req.body);

    if (!validation.success) {
      res.status(400).json({ error: validation.error });
      return;
    }

    try {
      // Передаем данные в Mock-сервис для обработки «платежа»
      const result = await this.mockPaymentService.processPayment(
        validation.data,
      );

      // Если оплата не прошла — возвращаем ошибку
      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message,
        });
        return;
      }

      // Возвращаем успех и ID платежа
      res.status(200).json({
        success: true,
        paymentId: result.paymentId,
        transactionId: result.transactionId,
        orderId: result.orderId,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      res.status(500).json({ error: message });
    }
  }

  // Сборка и возврат данных для чека
  async getReceipt(req: Request, res: Response): Promise<void> {
    // Берем ID заказа из URL
    const orderId = String(req.params.orderId || "");
    // Берем последние 4 цифры карты и имя владельца из параметров запроса
    const { cardLast4 = "0000", cardHolder = "" } = req.query as Record<
      string,
      string
    >;

    try {
      // Передаем данные в Mock-сервис для сборки чека
      const receipt = await this.mockPaymentService.getReceipt(
        orderId,
        cardLast4,
        cardHolder,
      );

      // Если заказа нет или он не оплачен — возвращаем 404
      if (!receipt) {
        res
          .status(404)
          .json({ error: "Receipt not found or payment not completed" });
        return;
      }

      // Возвращаем данные чека клиенту
      res.status(200).json(receipt);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      res.status(500).json({ error: message });
    }
  }

  // Обработка уведомления от банка (Webhook)
  // Банк сам стучится на этот URL когда оплата проходит
  async handleWebhook(req: Request, res: Response): Promise<void> {
    // Берем «сырые» байты напрямую из req.rawBody (Buffer)
    // verify() в express.json() захватил их ПЕРЕД парсингом — точные байты
    const rawBodyBuffer = req.rawBody || Buffer.from("");

    // Node.js lowercases HTTP headers, поэтому ключи всегда в нижнем регистре
    const xSignature = req.headers["x-yookassa-signature"] as
      | string
      | undefined;

    // Проверяем подлинность запроса (Webhook Verification)
    let isValid = false;

    // HMAC-SHA256 проверка — единственный допустимый метод аутентификации
    // ЮKassa отправляет подпись в заголовке x-yookassa-signature (lowercase)
    if (xSignature) {
      const [algorithm, signature] = xSignature.split(" ");
      if (algorithm === "HmacSHA256" && signature) {
        const hmac = crypto.createHmac("sha256", config.yookassa.secretKey);
        const calculatedSignature = hmac.update(rawBodyBuffer).digest("hex");
        // Проверяем равную длину до timingSafeEqual, чтобы не выбросить RangeError
        if (signature.length === calculatedSignature.length) {
          isValid = crypto.timingSafeEqual(
            Buffer.from(signature),
            Buffer.from(calculatedSignature),
          );
        }
      }
    }

    // Если подпись не прошла проверку — отклоняем запрос
    if (!isValid) {
      await this.alertService.createAlert(
        'webhook_invalid_signature',
        'Получен webhook с невалидной подписью',
        'critical',
        {
          ip: req.ip,
          headers: req.headers,
          timestamp: new Date().toISOString(),
        }
      );
      res.status(401).json({ error: "Invalid webhook signature" });
      return;
    }

    // Парсим JSON из «сырых» данных (только после проверки подписи!)
    let parsedBody: Record<string, unknown>;
    try {
      parsedBody = JSON.parse(rawBodyBuffer.toString("utf-8"));
    } catch {
      await this.alertService.createAlert(
        'webhook_invalid_json',
        'Получен webhook с невалидным JSON',
        'warning',
        {
          rawBody: rawBodyBuffer.toString("utf-8").substring(0, 200),
          timestamp: new Date().toISOString(),
        }
      );
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }

    // Достаем важные поля из уведомления
    const eventId: string = String(parsedBody.id || "");
    const paymentStatus: string = String(parsedBody.status || "");
    const metadata: Record<string, string> =
      (parsedBody.metadata as Record<string, string>) || {};
    const orderId: string = metadata.order_id || "";

    // Проверяем, что все обязательные поля есть
    if (!eventId || !paymentStatus) {
      await this.alertService.createAlert(
        'webhook_missing_fields',
        'Webhook без обязательных полей eventId или paymentStatus',
        'warning',
        {
          parsedBody: JSON.stringify(parsedBody).substring(0, 200),
          timestamp: new Date().toISOString(),
        }
      );
      res.status(400).json({ error: "Missing eventId or paymentStatus" });
      return;
    }

    if (!orderId) {
      await this.alertService.createAlert(
        'webhook_missing_order_id',
        'Webhook без order_id в metadata',
        'warning',
        {
          eventId,
          paymentStatus,
          timestamp: new Date().toISOString(),
        }
      );
      res.status(400).json({ error: "Missing order_id in webhook metadata" });
      return;
    }

    try {
      // Ищем заказ в базе
      const existingOrder = await this.orderService.getOrderById(orderId);

      if (!existingOrder) {
        await this.alertService.createAlert(
          'webhook_order_not_found',
          `Webhook для заказа ${orderId}, но заказ не найден в базе`,
          'warning',
          {
            eventId,
            paymentStatus,
            orderId,
            timestamp: new Date().toISOString(),
          }
        );
        res.status(404).json({ error: "Order not found" });
        return;
      }

      // Передаем статус оплаты в PaymentService (с retry-логикой внутри)
      const { status: newStatus } = await this.paymentService.handleWebhook(
        eventId,
        paymentStatus,
      );

      // Обновляем статус заказа в базе (например, на PAID)
      await this.orderService.updateOrderStatus(orderId, newStatus);

      // Логируем успешную обработку
      await this.alertService.createAlert(
        'webhook_processed',
        `Webhook для заказа ${orderId} обработан успешно. Статус: ${newStatus}`,
        'info',
        {
          eventId,
          orderId,
          paymentStatus: newStatus,
          timestamp: new Date().toISOString(),
        }
      );

      // Подтверждаем банку, что мы получили уведомление
      res.status(200).json({ received: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";

      // Логируем ошибку обработки
      await this.alertService.createAlert(
        'webhook_processing_error',
        `Ошибка обработки webhook для заказа ${orderId}: ${message}`,
        'critical',
        {
          eventId,
          orderId,
          paymentStatus,
          errorMessage: message,
          timestamp: new Date().toISOString(),
        }
      );

      // В продакшене: alert в Slack/Telegram, email, Sentry
      // await sendSlackAlert(...);
      // await sendEmailAlert(...);

      res.status(500).json({ error: message });
    }
  }

  // Проверка статуса заказа (для polling — регулярной проверки)
  async getOrderStatus(req: Request, res: Response): Promise<void> {
    const orderId = String(req.params.orderId || "");

    try {
      // Ищем заказ в базе
      const order = await this.orderService.getOrderById(orderId);

      if (!order) {
        res.status(404).json({ error: "Order not found" });
        return;
      }

      // Если заказ уже оплачен или отменен — просто возвращаем его статус
      if (order.status !== "PENDING") {
        res.status(200).json({
          orderId: order.id,
          status: order.status,
          synced: false,
        });
        return;
      }

      // Если заказ еще в ожидании — проверяем статус через реальный банк
      if (order.paymentId && config.paymentMode !== "mock") {
        try {
          const syncResult =
            await this.paymentService.syncPaymentStatus(orderId);
          res.status(200).json({
            orderId: order.id,
            status: syncResult.status,
            synced: syncResult.synced,
          });
          return;
        } catch {
          // ignore — если не удалось синхронизировать, возвращаем локальный статус
        }
      }

      // Возвращаем локальный статус заказа
      res.status(200).json({
        orderId: order.id,
        status: order.status,
        synced: false,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      res.status(500).json({ error: message });
    }
  }
}
