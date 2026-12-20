import type { Request, Response } from 'express';
import { OrderService } from '../services/order.service';
import { CatalogService } from '../services/catalog.service';
import { createOrderInputSchema, validate } from '../validators';

export class OrderController {
  private orderService: OrderService;
  private catalogService: CatalogService;

  constructor(orderService?: OrderService, catalogService?: CatalogService) {
    this.orderService = orderService ?? new OrderService();
    this.catalogService = catalogService ?? new CatalogService();
  }

  /**
   * Создание заказа с Zod-валидацией.
   */
  async createOrder(req: Request, res: Response): Promise<void> {
    // 🔴 Zod-валидация вместо ручных проверок
    const validation = validate(createOrderInputSchema, req.body);

    if (!validation.success) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const { productId, customerEmail } = validation.data;

    // 🔒 Проверка продукта из каталога (вне транзакции — каталог статичный)
    const catalogProduct = this.catalogService.getProductById(productId);

    if (!catalogProduct) {
      res.status(404).json({ error: 'Product not found in catalog' });
      return;
    }

    try {
      // Создание заказа через shared OrderService
      const order = await this.orderService.createOrder({
        title: catalogProduct.title,
        price: catalogProduct.price,
        currency: catalogProduct.currency,
        customerEmail,
      });

      res.status(201).json(order);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      res.status(400).json({ error: message });
    }
  }

  // Получение заказа по ID
  async getOrderById(req: Request, res: Response): Promise<void> {
    // Берем ID заказа из URL (например, /orders/abc-123)
    const id = req.params.id as string;

    // Проверяем, что ID не пустой
    if (!id || id.length === 0) {
      res.status(400).json({ error: 'Order ID is required' });
      return;
    }

    // Передаем ID в сервис для поиска заказа в базе данных
    const order = await this.orderService.getOrderById(id);

    // Если заказ не найден — возвращаем 404
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Возвращаем данные заказа клиенту
    res.status(200).json(order);
  }
}
