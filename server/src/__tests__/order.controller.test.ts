import { OrderController } from '../controllers/order.controller';
import { OrderService } from '../services/order.service';
import { CatalogService } from '../services/catalog.service';
import type { Request, Response } from 'express';
import { createTestOrderService } from './test-helpers';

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
    ...overrides,
  } as Partial<Request>;
}

describe('OrderController', () => {
  let controller: OrderController;
  let orderService: OrderService;
  let catalogService: CatalogService;

  beforeEach(() => {
    orderService = createTestOrderService();
    catalogService = new CatalogService();
    controller = new OrderController(orderService, catalogService);
  });

  describe('createOrder', () => {
    it('should return 201 with order when product exists and body is valid', async () => {
      const res = createMockRes();
      const req = createMockReq({
        body: { productId: 'prod-1', customerEmail: 'test@example.com' },
      });

      await (controller as any).createOrder(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(201);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.title).toBe('Двухкамерный холодильник NoFrost');
      expect(body.price).toBe(45990);
      expect(body.currency).toBe('RUB');
      expect(body.status).toBe('PENDING');
    });

    it('should return 400 when body validation fails', async () => {
      const res = createMockRes();
      const req = createMockReq({ body: {} });

      await (controller as any).createOrder(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalled();
    });

    it('should return 400 when body validation fails for invalid email', async () => {
      const res = createMockRes();
      const req = createMockReq({
        body: { productId: 'prod-1', customerEmail: 'not-an-email' },
      });

      await (controller as any).createOrder(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should return 404 when product is not found in catalog', async () => {
      const res = createMockRes();
      const req = createMockReq({
        body: { productId: 'nonexistent', customerEmail: 'test@example.com' },
      });

      await (controller as any).createOrder(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('should return 400 when service throws', async () => {
      const res = createMockRes();
      const req = createMockReq({
        body: { productId: 'prod-1', customerEmail: 'test@example.com' },
      });

      // Spy on service to throw
      jest.spyOn(orderService, 'createOrder').mockRejectedValueOnce(new Error('DB error'));

      await (controller as any).createOrder(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('getOrderById', () => {
    it('should return 200 with order when found', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      const req = createMockReq({ params: { id: order.id } });

      await (controller as any).getOrderById(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.id).toBe(order.id);
    });

    it('should return 400 when id param is empty', async () => {
      const res = createMockRes();
      const req = createMockReq({ params: { id: '' } });

      await (controller as any).getOrderById(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should return 404 when order is not found', async () => {
      const res = createMockRes();
      const req = createMockReq({ params: { id: 'nonexistent-id' } });

      await (controller as any).getOrderById(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });
});
