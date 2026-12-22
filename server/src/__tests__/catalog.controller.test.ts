import { CatalogController } from '../controllers/catalog.controller';
import type { Request, Response } from 'express';

function createMockRes() {
  const res: Partial<Response> = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  return res as Response;
}

function createMockReq(overrides = {}): Partial<Request> {
  return {
    body: {},
    params: {},
    query: {},
    headers: {},
    ...overrides,
  } as Partial<Request>;
}

describe('CatalogController', () => {
  let controller: CatalogController;

  beforeEach(() => {
    controller = new CatalogController();
  });

  describe('getAllProducts', () => {
    it('should return 200 with all products', async () => {
      const res = createMockRes();
      const req = createMockReq();

      (controller as any).getAllProducts(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      const products = (res.json as jest.Mock).mock.calls[0][0];
      expect(Array.isArray(products)).toBe(true);
      expect(products.length).toBe(3);
    });

    it('should return products with correct structure', async () => {
      const res = createMockRes();
      const req = createMockReq();

      (controller as any).getAllProducts(req as Request, res as Response);

      const products = (res.json as jest.Mock).mock.calls[0][0];

      expect(products.length).toBeGreaterThan(0);

      products.forEach((product: Record<string, unknown>) => {
        expect(product.id).toBeDefined();
        expect(product.title).toBeDefined();
        expect(product.price).toBeDefined();
        expect(product.currency).toBe('RUB');
        expect(product.image).toBeDefined();
        expect(product.description).toBeDefined();
        expect(product.specs).toBeDefined();
        expect(Array.isArray(product.specs)).toBe(true);
        expect(product.rating).toBeDefined();
        expect(product.reviews).toBeDefined();
      });
    });

    it('should return product with correct prices', async () => {
      const res = createMockRes();
      const req = createMockReq();

      (controller as any).getAllProducts(req as Request, res as Response);

      const products = (res.json as jest.Mock).mock.calls[0][0];

      const prices = products.map((p: Record<string, unknown>) => p.price);
      expect(prices).toContain(45990);
      expect(prices).toContain(89990);
      expect(prices).toContain(32490);
    });
  });
});
