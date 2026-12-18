import { v4 as uuidv4 } from 'uuid'; // Библиотека для создания уникальных ID
import type { OrderStatus } from '../types'; // Типы статусов (PENDING, PAID...)
import { OrderService } from './order.service'; // Сервис для работы с заказами

// Интерфейсы — это "чертежи" для данных, которые приходят и уходят из сервера

// Чертеж того, что мы принимаем от клиента (карта, ID заказа)
export interface MockCardInput {
  orderId: string;
  cardLast4: string;
  outcome: 'success' | 'fail'; // Результат попытки оплаты
}

// Чертеж того, что мы возвращаем обратно (ID платежа, статус)
export interface MockPaymentResult {
  success: boolean;
  paymentId: string;
  transactionId: string;
  orderId: string;
  message?: string; // Сообщение об ошибке (если есть)
}

// Чертеж данных для чека
export interface ReceiptData {
  orderId: string;
  paymentId: string;
  transactionId: string;
  title: string;
  price: number;
  currency: string;
  cardLast4: string;
  cardHolder: string;
  paymentDate: string;
  status: 'succeeded';
  event: string;
  customerEmail?: string;
}

export class MockPaymentService {
  // Связываемся с сервисом заказов, чтобы менять их статус
  private orderService: OrderService;

  // Конструктор: получаем доступ к базе заказов
  constructor(orderService?: OrderService) {
    this.orderService = orderService ?? new OrderService();
  }

  // Вспомогательная функция для создания случайных ID
  private generateId(): string {
    return uuidv4();
  }

  // ГЛАВНАЯ ФУНКЦИЯ: Обработка платежа
  async processPayment(input: MockCardInput): Promise<MockPaymentResult> {
    // Достаем данные из входящего запроса
    const { orderId, cardLast4, outcome } = input;

    // Шаг 1: Проверяем, существует ли заказ
    const order = await this.orderService.getOrderById(orderId);
    if (!order) {
      return {
        success: false,
        paymentId: '',
        transactionId: '',
        orderId,
        message: 'Заказ не найден',
      };
    }

    // Шаг 2: Проверяем, не оплачен ли он уже
    if (order.status !== 'PENDING') {
      return {
        success: false,
        paymentId: '',
        transactionId: '',
        orderId,
        message: `Заказ уже обработан. Статус: ${order.status}`,
      };
    }

    // Шаг 3: Проверяем формат карты (должно быть ровно 4 цифры)
    if (!/^\d{4}$/.test(cardLast4)) {
      return {
        success: false,
        paymentId: '',
        transactionId: '',
        orderId,
        message: 'Неверный формат последних 4 цифр карты',
      };
    }

    // Шаг 4: Имитируем "думание" банка (задержка 2 секунды)
    // Это нужно, чтобы пользователь видел спиннер загрузки
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Шаг 5: Генерируем уникальные номера платежа и транзакции
    const paymentId = `mock_pay_${this.generateId()}`;
    const transactionId = `txn_${this.generateId().replace(/-/g, '').substring(0, 16)}`;

    // Шаг 6: Сохраняем изменения в заказе (ставим ID платежа и новый статус)
    await this.orderService.updatePaymentId(orderId, paymentId);
    // Если outcome === 'success', ставим 'PAID', иначе 'CANCELED'
    await this.orderService.updateOrderStatus(orderId, outcome === 'success' ? 'PAID' : 'CANCELED');

    // Шаг 7: Возвращаем результат клиенту
    return {
      success: outcome === 'success',
      paymentId,
      transactionId,
      orderId,
    };
  }

  // ФУНКЦИЯ: Сборка данных для чека
  async getReceipt(orderId: string, cardLast4: string, cardHolder: string): Promise<ReceiptData | null> {
    // Находим заказ
    const order = await this.orderService.getOrderById(orderId);
    // Если заказа нет или он не оплачен — чека не будет
    if (!order || order.status !== 'PAID') {
      return null;
    }

    // Маскируем email (чтобы не светить личные данные)
    const maskedEmail = this.maskEmail(order.customerEmail);

    // Собираем красивый объект для отображения на экране
    return {
      orderId: order.id,
      paymentId: order.paymentId || 'N/A',
      transactionId: `txn_${orderId.substring(0, 16)}`,
      title: order.title,
      price: Number(order.price),
      currency: order.currency,
      cardLast4,
      cardHolder: cardHolder || 'VISA',
      paymentDate: order.updatedAt,
      status: 'succeeded',
      event: 'Платёж выполнен',
      customerEmail: maskedEmail,
    };
  }

  // Вспомогательная функция: скрытие email (ivan@mail.ru -> i****@mail.ru)
  private maskEmail(email: string): string {
    const [name, domain] = email.split('@');
    if (!name || !domain) return '***@***.***';
    const maskedName = name.charAt(0) + '*'.repeat(Math.max(name.length - 1, 1));
    return `${maskedName}@${domain}`;
  }

  // ФУНКЦИЯ: Имитация уведомления от банка (Webhook)
  // В реальности банк сам стучится на наш сервер. Здесь мы просто притворяемся.
  async simulateWebhook(paymentId: string): Promise<{ status: OrderStatus; paymentId: string }> {
    return { status: 'PAID', paymentId };
  }
}
