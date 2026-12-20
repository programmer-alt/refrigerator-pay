import crypto from 'node:crypto'; // Для генерации уникальных ID
import fs from 'node:fs'; // Для работы с файловой системой (запись/чтение)
import path from 'node:path'; // Для работы с путями к файлам
import type { OrderDto, OrderStatus } from '../types'; // Типы данных заказов

// Интерфейс данных для создания заказа (только то, что присылает клиент)
interface OrderCreateData {
  title: string;
  price: number;
  currency: string;
  customerEmail: string;
}

/**
 * Сервис заказов — "Повар" и "Хранитель базы данных".
 * Управляет созданием, поиском и обновлением заказов.
 * Хранит данные в оперативной памяти (Map) и сохраняет их на диск (JSON-файл).
 */
export class OrderService {
  // "Холодильник" — в оперативной памяти хранятся все заказы
  private orders = new Map<string, OrderDto>();
  
  // Путь к файлу, где заказы сохраняются навсегда
  private readonly persistencePath: string;

  // Конструктор: настраиваем путь к файлу и загружаем старые заказы
  constructor(options?: string | { persistenceDir?: string }) {
    // Определяем, куда сохранять заказы (по умолчанию в корень проекта)
    if (typeof options === 'string') {
      this.persistencePath = path.join(options, 'orders.json');
    } else if (options?.persistenceDir) {
      this.persistencePath = path.join(options.persistenceDir, 'orders.json');
    } else {
      this.persistencePath = path.join(process.cwd(), 'orders.json');
    }
    // При запуске загружаем заказы из файла в память
    this.loadFromDisk();
  }

  // Метод "Плита": Сохраняет все заказы из памяти в файл orders.json
  private saveToDisk(): void {
    const ordersArray = Array.from(this.orders.values()); // Превращаем Map в массив
    const json = JSON.stringify(ordersArray, null, 2); // Делаем из массива текст JSON
    fs.writeFileSync(this.persistencePath, json, 'utf-8'); // Записываем в файл
  }

  // Метод "Загрузка": Читает заказы из файла в память при запуске
  private loadFromDisk(): void {
    if (!fs.existsSync(this.persistencePath)) return; // Если файла нет — выходим
    try {
      const data = fs.readFileSync(this.persistencePath, 'utf-8'); // Читаем файл
      const ordersArray: OrderDto[] = JSON.parse(data); // Превращаем текст в массив
      for (const order of ordersArray) {
        this.orders.set(order.id, order); // Кладем каждый заказ в "Холодильник"
      }
    } catch {
      // Если файл битый — начинаем с чистого листа
    }
  }

  // Генерация уникального ID для заказа (штрихкод)
  private generateId(): string {
    return crypto.randomUUID();
  }

  // РЕЦЕПТ №1: Создание нового заказа
  async createOrder(data: OrderCreateData): Promise<OrderDto> {
    const id = this.generateId(); // 1. Генерируем ID
    const now = new Date().toISOString(); // 2. Берем текущее время
    
    // 3. Собираем объект заказа из данных и служебных полей
    const order: OrderDto = {
      id,
      title: data.title,
      price: data.price,
      currency: data.currency,
      status: 'PENDING', // Статус "Ожидает оплаты"
      customerEmail: data.customerEmail,
      paymentId: null,
      idempotencyKey: null,
      createdAt: now,
      updatedAt: now,
    };
    
    // 4. Кладем заказ в память и на диск
    this.orders.set(id, order);
    this.saveToDisk();
    
    // 5. Возвращаем готовый заказ
    return order;
  }

  // РЕЦЕПТ №2: Поиск заказа по ID
  async getOrderById(id: string): Promise<OrderDto | null> {
    // Ищем заказ в "Холодильнике" по ID
    return this.orders.get(id) || null;
  }

  // РЕЦЕПТ №3: Обновление статуса заказа (например, на "Оплачен")
  async updateOrderStatus(
    orderId: string,
    status: OrderStatus
  ): Promise<OrderDto | null> {
    const order = this.orders.get(orderId); // Находим заказ
    if (!order) return null; // Если нет — выходим
    
    order.status = status; // Меняем статус
    order.updatedAt = new Date().toISOString(); // Обновляем время
    this.saveToDisk(); // Сохраняем изменения на диск
    return order;
  }

  // РЕЦЕПТ №4: Обновление ID платежа (когда оплата прошла)
  async updatePaymentId(
    orderId: string,
    paymentId: string
  ): Promise<OrderDto | null> {
    const order = this.orders.get(orderId);
    if (!order) return null;
    
    order.paymentId = paymentId; // Записываем ID платежа
    order.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return order;
  }

  // РЕЦЕПТ №5: Обновление ключа повторной отправки (для безопасности)
  async updateIdempotencyKey(
    orderId: string,
    idempotencyKey: string
  ): Promise<OrderDto | null> {
    const order = this.orders.get(orderId);
    if (!order) return null;
    
    order.idempotencyKey = idempotencyKey;
    order.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return order;
  }
}
