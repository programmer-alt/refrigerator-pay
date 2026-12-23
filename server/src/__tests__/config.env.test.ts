// Устанавливаем переменные до импорта, чтобы env.ts не вызвал process.exit(1)
process.env.PORT = process.env.PORT || '5000';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';
process.env.PAYMENT_MODE = process.env.PAYMENT_MODE || 'mock';
process.env.YOOKASSA_SHOP_ID = process.env.YOOKASSA_SHOP_ID || 'test-shop';
process.env.YOOKASSA_SECRET_KEY = process.env.YOOKASSA_SECRET_KEY || 'test-secret';

// Мокаем dotenv чтобы .env файл не перезаписывал process.env в тестах
jest.mock('dotenv', () => ({
  config: jest.fn(),
}));

// Перезагружаем модуль с установленными переменными
jest.resetModules();
const { config } = require('../config/env');

describe('config/env', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Reset env to defaults — process.env нельзя перезаписать целиком,
    // поэтому копируем свойства по одному
    for (const key of Object.keys(originalEnv)) {
      process.env[key] = originalEnv[key];
    }
    // Clear module cache so config is reloaded
    jest.resetModules();
  });

  afterAll(() => {
    for (const key of Object.keys(originalEnv)) {
      process.env[key] = originalEnv[key];
    }
  });

  describe('default values', () => {
    it('should have default port 5000', () => {
      delete process.env.PORT;
      delete process.env.PAYMENT_MODE;
      delete process.env.CLIENT_URL;

      const { config: freshConfig } = require('../config/env');
      expect(freshConfig.port).toBe(5000);
    });

    it('should have default clientUrl', () => {
      delete process.env.PORT;
      delete process.env.PAYMENT_MODE;
      delete process.env.CLIENT_URL;

      const { config: freshConfig } = require('../config/env');
      expect(freshConfig.clientUrl).toBe('http://localhost:5173');
    });

    it('should have default paymentMode mock', () => {
      delete process.env.PORT;
      delete process.env.PAYMENT_MODE;
      delete process.env.CLIENT_URL;

      const { config: freshConfig } = require('../config/env');
      expect(freshConfig.paymentMode).toBe('mock');
    });
  });

  describe('custom values from env', () => {
    it('should read custom port from PORT env', () => {
      process.env.PORT = '8080';
      delete process.env.PAYMENT_MODE;
      delete process.env.CLIENT_URL;

      const { config: freshConfig } = require('../config/env');
      expect(freshConfig.port).toBe(8080);
    });

    it('should read paymentMode yookassa from PAYMENT_MODE env', () => {
      process.env.PAYMENT_MODE = 'yookassa';
      delete process.env.CLIENT_URL;
      delete process.env.PORT;

      const { config: freshConfig } = require('../config/env');
      expect(freshConfig.paymentMode).toBe('yookassa');
    });

    it('should read clientUrl from CLIENT_URL env', () => {
      process.env.CLIENT_URL = 'http://myapp.example.com';
      delete process.env.PORT;
      delete process.env.PAYMENT_MODE;

      const { config: freshConfig } = require('../config/env');
      expect(freshConfig.clientUrl).toBe('http://myapp.example.com');
    });
  });

  describe('process.exit on missing required vars', () => {
    it('should call process.exit when YOOKASSA_SHOP_ID is missing', () => {
      const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });

      try {
        // Только SHOP_ID — SECRET_KEY остаётся, чтобы тест был корректным
        delete process.env.YOOKASSA_SHOP_ID;
        delete process.env.PORT;
        delete process.env.PAYMENT_MODE;
        delete process.env.CLIENT_URL;

        expect(() => require('../config/env')).toThrow('process.exit called');
      } finally {
        exitSpy.mockRestore();
      }
    });

    it('should call process.exit when YOOKASSA_SECRET_KEY is missing', () => {
      const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit called');
      });

      try {
        process.env.YOOKASSA_SHOP_ID = 'test-shop';
        delete process.env.YOOKASSA_SECRET_KEY;
        delete process.env.PORT;
        delete process.env.PAYMENT_MODE;
        delete process.env.CLIENT_URL;

        expect(() => require('../config/env')).toThrow('process.exit called');
      } finally {
        exitSpy.mockRestore();
      }
    });
  });

  describe('existing config object', () => {
    it('should have yookassa object with shopId and secretKey', () => {
      expect(config.yookassa).toBeDefined();
      expect(config.yookassa.shopId).toBeDefined();
      expect(config.yookassa.secretKey).toBeDefined();
    });

    it('should have valid port type', () => {
      expect(typeof config.port).toBe('number');
      expect(config.port).toBeGreaterThan(0);
      expect(config.port).toBeLessThanOrEqual(65535);
    });

    it('should have paymentMode as valid enum', () => {
      expect(['mock', 'yookassa']).toContain(config.paymentMode);
    });
  });
});
