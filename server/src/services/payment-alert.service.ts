import fs from 'node:fs';
import path from 'node:path';

/**
 * Типы событий для алертов
 */
export type AlertSeverity = 'info' | 'warning' | 'critical';

/**
 * Структура алерта
 */
export interface PaymentAlert {
  id: string;
  timestamp: string;
  severity: AlertSeverity;
  type: string;
  message: string;
  metadata: Record<string, unknown>;
  retryCount: number;
}

/**
 * Сервис алертов — логирование и уведомления о проблемах с платежами.
 *
 * В продакшене заменяет console.log на:
 * - Email уведомления (Nodemailer)
 * - Slack/Telegram webhook
 * - Система мониторинга (Datadog, Sentry)
 */
export class PaymentAlertService {
  private alertsDir: string;
  private alerts: PaymentAlert[] = [];

  constructor(options?: { alertsDir?: string }) {
    this.alertsDir = options?.alertsDir
      ? path.resolve(options.alertsDir)
      : path.join(process.cwd(), 'alerts');

    // Создаём директорию для алертов если не существует
    if (!fs.existsSync(this.alertsDir)) {
      fs.mkdirSync(this.alertsDir, { recursive: true });
    }
  }

  /**
   * Генерирует уникальный ID для алерта
   */
  private generateAlertId(): string {
    return `alert_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  /**
   * Создаёт алерт и сохраняет в память + файл
   */
  async createAlert(
    type: string,
    message: string,
    severity: AlertSeverity = 'warning',
    metadata: Record<string, unknown> = {},
    retryCount = 0
  ): Promise<PaymentAlert> {
    const alert: PaymentAlert = {
      id: this.generateAlertId(),
      timestamp: new Date().toISOString(),
      severity,
      type,
      message,
      metadata,
      retryCount,
    };

    // Сохраняем в память (для тестов)
    this.alerts.push(alert);

    // Сохраняем в файл (для продакшена)
    await this.saveAlertToFile(alert);

    // Логируем в консоль
    this.logAlert(alert);

    return alert;
  }

  /**
   * Сохраняет алерт в JSON-файл
   */
  private async saveAlertToFile(alert: PaymentAlert): Promise<void> {
    try {
      const filePath = path.join(this.alertsDir, `${alert.id}.json`);
      fs.writeFileSync(filePath, JSON.stringify(alert, null, 2), 'utf-8');
    } catch {
      // Если не удалось сохранить — не критично, алерт уже в памяти
    }
  }

  /**
   * Логирует алерт в консоль с цветовой индикацией
   */
  private logAlert(alert: PaymentAlert): void {
    const emoji = this.getSeverityEmoji(alert.severity);
    const prefix = `[${alert.severity.toUpperCase()}]`;

    console.log(`\n${emoji} ${prefix} ${alert.type}`);
    console.log(`  Время: ${alert.timestamp}`);
    console.log(`  Сообщение: ${alert.message}`);

    if (Object.keys(alert.metadata).length > 0) {
      console.log('  Метаданные:', JSON.stringify(alert.metadata, null, 2));
    }

    console.log('');
  }

  /**
   * Возвращает эмодзи для уровня серьёзности
   */
  private getSeverityEmoji(severity: AlertSeverity): string {
    switch (severity) {
      case 'critical':
        return '🚨';
      case 'warning':
        return '⚠️';
      case 'info':
        return 'ℹ️';
    }
  }

  /**
   * Получает последние N алертов
   */
  getRecentAlerts(limit: number = 50): PaymentAlert[] {
    return this.alerts.slice(-limit);
  }

  /**
   * Получает алерты по типу
   */
  getAlertsByType(type: string): PaymentAlert[] {
    return this.alerts.filter((a) => a.type === type);
  }

  /**
   * Получает алерты с критическим уровнем
   */
  getCriticalAlerts(): PaymentAlert[] {
    return this.alerts.filter((a) => a.severity === 'critical');
  }

  /**
   * Очищает старые алерты (оставляем только последние N)
   */
  clearOldAlerts(keep: number = 100): void {
    if (this.alerts.length > keep) {
      this.alerts = this.alerts.slice(-keep);
    }
  }
}
