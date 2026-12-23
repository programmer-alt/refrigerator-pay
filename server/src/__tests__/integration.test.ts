import request from 'supertest';
import app from '../test-app';

describe('Integration — API Routes', () => {
  describe('GET /health', () => {
    it('should return 200 with status ok', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('status', 'ok');
      expect(res.body).toHaveProperty('timestamp');
    });
  });

  describe('GET /api/products', () => {
    it('should return 200 with products array', async () => {
      const res = await request(app).get('/api/products');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(3);
    });

    it('should return products with correct fields', async () => {
      const res = await request(app).get('/api/products');

      expect(res.status).toBe(200);
      const product = res.body[0];
      expect(product).toHaveProperty('id');
      expect(product).toHaveProperty('title');
      expect(product).toHaveProperty('price');
      expect(product).toHaveProperty('currency', 'RUB');
      expect(product).toHaveProperty('specs');
      expect(product).toHaveProperty('rating');
      expect(product).toHaveProperty('reviews');
    });
  });

  describe('POST /api/orders', () => {
    it('should return 201 with created order', async () => {
      const res = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-1', customerEmail: 'test@example.com' });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body).toHaveProperty('title', 'Двухкамерный холодильник NoFrost');
      expect(res.body).toHaveProperty('price', 45990);
      expect(res.body).toHaveProperty('status', 'PENDING');
      expect(res.body).toHaveProperty('customerEmail', 'test@example.com');
    });

    it('should return 400 when validation fails', async () => {
      const res = await request(app)
        .post('/api/orders')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });

    it('should return 404 when product not found', async () => {
      const res = await request(app)
        .post('/api/orders')
        .send({ productId: 'nonexistent', customerEmail: 'test@example.com' });

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('error');
    });
  });

  describe('GET /api/orders/:id', () => {
    it('should return 200 with order after creation', async () => {
      // Create order first
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-2', customerEmail: 'buyer@example.com' });

      expect(createRes.status).toBe(201);
      const orderId = createRes.body.id;

      // Then get it
      const getRes = await request(app).get(`/api/orders/${orderId}`);

      expect(getRes.status).toBe(200);
      expect(getRes.body.id).toBe(orderId);
      expect(getRes.body.title).toBe('Холодильник Side-by-Side с диспенсером');
    });

    it('should return 404 for non-existent order', async () => {
      const res = await request(app).get('/api/orders/nonexistent-id');

      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/payments/create-intent', () => {
    it('should return 200 with payment intent for valid order', async () => {
      // Create order first
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-3', customerEmail: 'intent@example.com' });

      const orderId = createRes.body.id;

      const res = await request(app)
        .post('/api/payments/create-intent')
        .send({ orderId });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('orderId');
      expect(res.body.orderId).toBe(orderId);
    });

    it('should return 400 when validation fails', async () => {
      const res = await request(app)
        .post('/api/payments/create-intent')
        .send({});

      expect(res.status).toBe(400);
    });

    it('should return 400 when order not found', async () => {
      const res = await request(app)
        .post('/api/payments/create-intent')
        .send({ orderId: 'nonexistent' });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/payments/mock/process', () => {
    it('should return 200 with success after mock payment', async () => {
      // Create order
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-1', customerEmail: 'mock@example.com' });

      const orderId = createRes.body.id;

      const res = await request(app)
        .post('/api/payments/mock/process')
        .send({ orderId, cardLast4: '4242', outcome: 'success' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.orderId).toBe(orderId);
    });

    it('should return 400 when mock payment fails', async () => {
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-1', customerEmail: 'fail@example.com' });

      const orderId = createRes.body.id;

      const res = await request(app)
        .post('/api/payments/mock/process')
        .send({ orderId, cardLast4: '4242', outcome: 'fail' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('GET /api/payments/status/:orderId', () => {
    it('should return 200 with PENDING status', async () => {
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-1', customerEmail: 'status@example.com' });

      const orderId = createRes.body.id;

      const res = await request(app).get(`/api/payments/status/${orderId}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('orderId', orderId);
      expect(res.body).toHaveProperty('status', 'PENDING');
    });

    it('should return PAID status after mock payment', async () => {
      // Create + pay
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-1', customerEmail: 'paid-status@example.com' });
      const orderId = createRes.body.id;

      await request(app)
        .post('/api/payments/mock/process')
        .send({ orderId, cardLast4: '1111', outcome: 'success' });

      // Check status
      const res = await request(app).get(`/api/payments/status/${orderId}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('PAID');
    });

    it('should return 404 for non-existent order', async () => {
      const res = await request(app).get('/api/payments/status/nonexistent');

      expect(res.status).toBe(404);
    });
  });

  describe('GET /api/payments/mock/receipt/:orderId', () => {
    it('should return 200 with receipt after successful payment', async () => {
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-1', customerEmail: 'receipt@example.com' });
      const orderId = createRes.body.id;

      await request(app)
        .post('/api/payments/mock/process')
        .send({ orderId, cardLast4: '9999', outcome: 'success' });

      const res = await request(app)
        .get(`/api/payments/mock/receipt/${orderId}`)
        .query({ cardLast4: '9999', cardHolder: 'Test User' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('orderId', orderId);
      expect(res.body).toHaveProperty('status', 'succeeded');
    });

    it('should return 404 when order not paid', async () => {
      const createRes = await request(app)
        .post('/api/orders')
        .send({ productId: 'prod-1', customerEmail: 'unpaid@example.com' });

      const orderId = createRes.body.id;

      const res = await request(app)
        .get(`/api/payments/mock/receipt/${orderId}`)
        .query({ cardLast4: '0000' });

      expect(res.status).toBe(404);
    });
  });

  describe('404 handler', () => {
    it('should return 404 for unknown endpoint', async () => {
      const res = await request(app).get('/api/unknown');

      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('error', 'Endpoint not found');
    });
  });
});
