import crypto from 'node:crypto';
import { PaymentController } from '../controllers/payment.controller';
import { OrderService } from '../services/order.service';
import { PaymentService } from '../services/payment.service';
import { MockPaymentService } from '../services/mock-payment.service';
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
    rawBody: Buffer.from(''),
    ...overrides,
  } as Partial<Request>;
}

describe('PaymentController', () => {
  let controller: PaymentController;
  let orderService: OrderService;
  let paymentService: PaymentService;
  let mockPaymentService: MockPaymentService;

  beforeEach(() => {
    orderService = new OrderService();
    paymentService = new PaymentService(orderService);
    mockPaymentService = new MockPaymentService(orderService);
    controller = new PaymentController(orderService, paymentService, mockPaymentService);
  });

  describe('createPaymentIntent', () => {
    it('should return 200 with payment intent when order exists', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test Product',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      const req = createMockReq({ body: { orderId: order.id } });

      await (controller as any).createPaymentIntent(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalled();
    });

    it('should return 400 when validation fails', async () => {
      const res = createMockRes();
      const req = createMockReq({ body: {} });

      await (controller as any).createPaymentIntent(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should return 400 when service throws error', async () => {
      const res = createMockRes();
      const req = createMockReq({ body: { orderId: 'nonexistent' } });

      await (controller as any).createPaymentIntent(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('processMockPayment', () => {
    it('should return 200 with success when mock payment succeeds', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test Product',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      const req = createMockReq({
        body: { orderId: order.id, cardLast4: '1234', outcome: 'success' },
      });

      await (controller as any).processMockPayment(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.success).toBe(true);
      expect(body.orderId).toBe(order.id);
    });

    it('should return 400 when mock payment fails', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test Product',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      const req = createMockReq({
        body: { orderId: order.id, cardLast4: '1234', outcome: 'fail' },
      });

      await (controller as any).processMockPayment(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.success).toBe(false);
    });

    it('should return 400 when validation fails', async () => {
      const res = createMockRes();
      const req = createMockReq({ body: {} });

      await (controller as any).processMockPayment(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should return 500 when service throws', async () => {
      const res = createMockRes();
      const req = createMockReq({
        body: { orderId: 'valid-id', cardLast4: '1234', outcome: 'success' },
      });

      jest.spyOn(mockPaymentService, 'processPayment').mockRejectedValueOnce(new Error('Boom'));

      await (controller as any).processMockPayment(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('getReceipt', () => {
    it('should return 200 with receipt when order is paid', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test Product',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      await mockPaymentService.processPayment({
        orderId: order.id,
        cardLast4: '1234',
        outcome: 'success',
      });

      const req = createMockReq({
        params: { orderId: order.id },
        query: { cardLast4: '1234', cardHolder: 'Test User' },
      });

      await (controller as any).getReceipt(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.orderId).toBe(order.id);
      expect(body.status).toBe('succeeded');
    });

    it('should return 404 when receipt is not found', async () => {
      const res = createMockRes();
      const req = createMockReq({
        params: { orderId: 'nonexistent' },
        query: { cardLast4: '1234', cardHolder: 'Test User' },
      });

      await (controller as any).getReceipt(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('handleWebhook', () => {
    function makeWebhookPayload(status: string, orderId: string) {
      return JSON.stringify({
        id: 'event-123',
        status,
        metadata: { order_id: orderId },
      });
    }

    function md5Base64(str: string): string {
      return crypto.createHash('md5').update(str).digest('base64');
    }

    it('should return 200 when MD5 signature is valid and order exists', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test Product',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      const rawBody = makeWebhookPayload('succeeded', order.id);
      const contentMd5 = md5Base64(rawBody);

      const req = createMockReq({
        rawBody,
        headers: { 'content-md5': contentMd5 },
      });

      await (controller as any).handleWebhook(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.received).toBe(true);
    });

    it('should return 401 when content-md5 header is missing and no HMAC signature', async () => {
      const res = createMockRes();
      const rawBody = makeWebhookPayload('succeeded', 'order-456');

      const req = createMockReq({
        rawBody: Buffer.from(rawBody),
        headers: {},
      });

      await (controller as any).handleWebhook(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should return 401 when MD5 signature is invalid', async () => {
      const res = createMockRes();
      const rawBody = makeWebhookPayload('succeeded', 'order-456');

      const req = createMockReq({
        rawBody: Buffer.from(rawBody),
        headers: { 'content-md5': 'invalid-signature' },
      });

      await (controller as any).handleWebhook(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(401);
    });

    it('should return 400 when JSON body is invalid', async () => {
      const res = createMockRes();
      const rawBody = 'not-json';
      const contentMd5 = md5Base64(rawBody);

      const req = createMockReq({
        rawBody,
        headers: { 'content-md5': contentMd5 },
      });

      await (controller as any).handleWebhook(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should return 400 when eventId or paymentStatus is missing', async () => {
      const res = createMockRes();
      const rawBody = JSON.stringify({ metadata: {} });
      const contentMd5 = md5Base64(rawBody);

      const req = createMockReq({
        rawBody,
        headers: { 'content-md5': contentMd5 },
      });

      await (controller as any).handleWebhook(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should return 400 when order_id is missing from metadata', async () => {
      const res = createMockRes();
      const rawBody = JSON.stringify({
        id: 'event-123',
        status: 'succeeded',
        metadata: {},
      });
      const contentMd5 = md5Base64(rawBody);

      const req = createMockReq({
        rawBody,
        headers: { 'content-md5': contentMd5 },
      });

      await (controller as any).handleWebhook(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('should return 404 when order is not found in webhook', async () => {
      const res = createMockRes();
      const rawBody = JSON.stringify({
        id: 'event-123',
        status: 'succeeded',
        metadata: { order_id: 'nonexistent' },
      });
      const contentMd5 = md5Base64(rawBody);

      const req = createMockReq({
        rawBody: Buffer.from(rawBody),
        headers: { 'content-md5': contentMd5 },
      });

      await (controller as any).handleWebhook(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('getOrderStatus', () => {
    it('should return 200 with order status when found', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test Product',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      const req = createMockReq({ params: { orderId: order.id } });

      await (controller as any).getOrderStatus(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.orderId).toBe(order.id);
      expect(body.status).toBe('PENDING');
    });

    it('should return 404 when order is not found', async () => {
      const res = createMockRes();
      const req = createMockReq({ params: { orderId: 'nonexistent' } });

      await (controller as any).getOrderStatus(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('should return PAID status when order is paid', async () => {
      const res = createMockRes();
      const order = await orderService.createOrder({
        title: 'Test Product',
        price: 1000,
        currency: 'RUB',
        customerEmail: 'test@example.com',
      });

      await orderService.updateOrderStatus(order.id, 'PAID');

      const req = createMockReq({ params: { orderId: order.id } });

      await (controller as any).getOrderStatus(req as Request, res as Response);

      expect(res.status).toHaveBeenCalledWith(200);
      const body = (res.json as jest.Mock).mock.calls[0][0];
      expect(body.status).toBe('PAID');
    });
  });
});
