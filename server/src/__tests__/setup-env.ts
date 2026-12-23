// Jest setup — выполняется ДО загрузки любых модулей проекта
// Устанавливаем YooKassa credentials чтобы config.env не вызвал process.exit(1)
process.env.YOOKASSA_SHOP_ID = process.env.YOOKASSA_SHOP_ID || 'test-shop-id';
process.env.YOOKASSA_SECRET_KEY = process.env.YOOKASSA_SECRET_KEY || 'test-secret-key';
process.env.PORT = process.env.PORT || '5000';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
process.env.PAYMENT_MODE = process.env.PAYMENT_MODE || 'mock';
