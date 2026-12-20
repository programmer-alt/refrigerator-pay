import type { Request, Response } from 'express'; // Типы запроса и ответа Express
import { CatalogService } from '../services/catalog.service'; // Сервис для работы с каталогом товаров

// Создаем экземпляр сервиса каталога.
// Это "Меню" — источник всех данных о товарах.
const catalogService = new CatalogService();

/**
 * Контроллер каталога — отвечает за отображение списка товаров.
 */
export class CatalogController {
  // Метод для получения всех товаров
  getAllProducts(_req: Request, res: Response): void {
    // Берем список товаров из сервиса (из "Меню")
    const products = catalogService.getAllProducts();
    
    // Возвращаем список товаров клиенту (ShopPage)
    res.status(200).json(products);
  }
}
