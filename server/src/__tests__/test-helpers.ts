import os from 'node:os';
import path from 'node:path';
import { OrderService } from '../services/order.service';
import { OrderController } from '../controllers/order.controller';
import { CatalogService } from '../services/catalog.service';
import { PaymentController } from '../controllers/payment.controller';
import { PaymentService } from '../services/payment.service';
import { MockPaymentService } from '../services/mock-payment.service';

const TEST_PERSISTENCE_DIR = path.join(os.tmpdir(), `refrigerator-pay-test-${Date.now()}-${Math.random()}`);

// Ensure directory exists
import fs from 'node:fs';
if (!fs.existsSync(TEST_PERSISTENCE_DIR)) {
  fs.mkdirSync(TEST_PERSISTENCE_DIR, { recursive: true });
}

export function createTestOrderService(): OrderService {
  return new OrderService({ persistenceDir: TEST_PERSISTENCE_DIR });
}

export function createTestOrderController(): OrderController {
  const orderService = createTestOrderService();
  const catalogService = new CatalogService();
  return new OrderController(orderService, catalogService);
}

export function createTestPaymentController(): {
  controller: PaymentController;
  orderService: OrderService;
  paymentService: PaymentService;
  mockPaymentService: MockPaymentService;
} {
  const orderService = createTestOrderService();
  const paymentService = new PaymentService(orderService);
  const mockPaymentService = new MockPaymentService(orderService);
  const controller = new PaymentController(orderService, paymentService, mockPaymentService);
  return { controller, orderService, paymentService, mockPaymentService };
}
