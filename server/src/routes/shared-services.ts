import { OrderService } from '../services/order.service';
import { CatalogService } from '../services/catalog.service';

/**
 * Этот файл — единственное место, где создаются сервисы.
 * Все контроллеры импортируют ОДИН и тот же экземпляр,
 * поэтому данные (заказы, каталог) общие для всего сервера.
 *
 * Без этого каждый контроллер создал бы свой собственный
 * OrderService с пустой базой — и платежный сервис не нашёл бы
 * заказы, созданные другим контроллером.
 */
const orderService = new OrderService();
const catalogService = new CatalogService();

export { orderService, catalogService };
