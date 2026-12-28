import { Router, Request, Response } from 'express';
import { CatalogController } from '../controllers/catalog.controller';

// Роутер для маршрутов каталога товаров
const router = Router();

// Экземпляр контроллера каталога (инстанцируется один раз при загрузке модуля)
const catalogController = new CatalogController();

// GET / — получение списка всех товаров
router.get('/', (_req: Request, res: Response) => catalogController.getAllProducts(_req, res));

// Экспорт роутера для подключения в основном приложении
export default router;
