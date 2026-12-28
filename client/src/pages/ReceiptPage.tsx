import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { CheckCircle, ArrowLeft, Download, Printer, Receipt as ReceiptIcon } from 'lucide-react';
import { api } from '../services/api';
import type { ReceiptData } from '../types';
import './ReceiptPage.css';

/**
 * Страница чека — отображается после успешной оплаты.
 * Показывает детали заказа, платежа и способа оплаты.
 */
export function ReceiptPage() {
  // useParams — извлекает параметр :orderId из URL-пути (например, /receipt/abc123)
  const { orderId } = useParams<{ orderId: string }>();
  // useNavigate — хук для программной навигации
  const navigate = useNavigate();
  // Состояние: данные чека
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  // Состояние: статус загрузки
  const [loading, setLoading] = useState(true);
  // Состояние: ошибка
  const [error, setError] = useState('');

  /**
   * useEffect — эффект загрузки данных чека при монтировании компонента.
   * 1. Если orderId отсутствует — перенаправляет на главную.
   * 2. Извлекает cardLast4 и cardHolder из query-параметров URL
   *    (передаются со страницы оплаты после успешного платежа).
   * 3. Загружает данные чека через API.
   */
  useEffect(() => {
    if (!orderId) {
      navigate('/');     // Перенаправление, если orderId отсутствует
      return;
    }

    const searchParams = new URLSearchParams(window.location.search);
    const cardLast4 = searchParams.get('cardLast4') || '0000';   // Последние 4 цифры карты из URL
    const cardHolder = searchParams.get('cardHolder') || '';     // Владелец карты из URL

    // Запрос данных чека по ID заказа, last4 карты и имени владельца
    api.payments
      .getReceipt(orderId, cardLast4, cardHolder)
      .then((data) => {
        setReceipt(data);           // Сохраняем данные чека
      })
      .catch((err) => {
        // Формируем сообщение об ошибке
        const message = err instanceof Error ? err.message : 'Не удалось загрузить чек';
        setError(message);
      })
      .finally(() => {
        setLoading(false);          // Скрываем индикатор загрузки
      });
  }, [orderId, navigate]);

  /**
   * formatDate — форматирование даты в российском стиле (ДД.ММ.ГГГЧ ЧЧ:ММ:СС).
   * @param dateStr — строка даты (ISO-формат)
   * @returns отформатированная строка: «27.12.2026, 18:30:00»
   */
  const formatDate = (dateStr: string): string => {
    const date = new Date(dateStr);
    return date.toLocaleString('ru-RU', {
      day: '2-digit',       // День: 2 цифры
      month: '2-digit',     // Месяц: 2 цифры
      year: 'numeric',      // Год: 4 цифры
      hour: '2-digit',      // Часы: 2 цифры
      minute: '2-digit',    // Минуты: 2 цифры
      second: '2-digit',    // Секунды: 2 цифры
    });
  };

  /**
   * handlePrint — вызывает системный диалог печати браузера.
   * Используется для печати чека.
   */
  const handlePrint = () => {
    window.print();
  };

  // Если данные ещё загружаются — показываем индикатор
  if (loading) {
    return (
      <div className="receipt-page">
        <div className="receipt-page__inner">
          <div className="receipt-page__loading">Формируем чек...</div>
        </div>
      </div>
    );
  }

  // Если чек не найден или произошла ошибка — показываем экран ошибки
  if (!receipt || error) {
    return (
      <div className="receipt-page">
        <div className="receipt-page__inner">
          <p className="receipt-page__error">Ошибка загрузки чека</p>
          <button className="receipt-page__back-btn" onClick={() => navigate('/')}>
            <ArrowLeft size={16} />
            Вернуться в магазин
          </button>
        </div>
      </div>
    );
  }

  // Основной рендер: чек об оплате
  return (
    <div className="receipt-page">
      <div className="receipt-page__inner">
        {/* Success Icon — иконка успешной оплаты (зелёная галочка) */}
        <div className="receipt-page__success-icon">
          <CheckCircle size={64} />
        </div>

        {/* Success Message — заголовок и подзаголовок об успехе */}
        <div className="receipt-page__success-message">
          <h1 className="receipt-page__title">Оплата прошла успешно!</h1>
          <p className="receipt-page__subtitle">Платеж обработан банком</p>
        </div>

        {/* Receipt Card — карточка с деталями чека */}
        <div className="receipt-page__card">
          <div className="receipt-page__card-header">
            <ReceiptIcon size={20} className="receipt-page__card-icon" />
            <h2 className="receipt-page__card-title">Чек об оплате</h2>
          </div>

          {/* Order Info — название товара и итоговая сумма */}
          <div className="receipt-page__section">
            <div className="receipt-page__row">
              <span className="receipt-page__label">Товар</span>
              <span className="receipt-page__value">{receipt.title}</span>
            </div>
            <div className="receipt-page__row receipt-page__row--total">
              <span className="receipt-page__label">Сумма</span>
              <span className="receipt-page__value receipt-page__value--total">
                {receipt.price.toLocaleString('ru-RU')} {receipt.currency}
              </span>
            </div>
          </div>

          {/* Divider — разделитель */}
          <div className="receipt-page__divider" />

          {/* Payment Details — детали платежа: номер заказа, ID платежа, транзакция, дата */}
          <div className="receipt-page__section">
            <h3 className="receipt-page__section-title">Детали платежа</h3>

            <div className="receipt-page__row">
              <span className="receipt-page__label">Номер заказа</span>
              <span className="receipt-page__value receipt-page__value--mono">{receipt.orderId}</span>
            </div>
            <div className="receipt-page__row">
              <span className="receipt-page__label">ID платежа</span>
              <span className="receipt-page__value receipt-page__value--mono">{receipt.paymentId}</span>
            </div>
            <div className="receipt-page__row">
              <span className="receipt-page__label">Транзакция</span>
              <span className="receipt-page__value receipt-page__value--mono">{receipt.transactionId}</span>
            </div>
            <div className="receipt-page__row">
              <span className="receipt-page__label">Дата оплаты</span>
              <span className="receipt-page__value">{formatDate(receipt.paymentDate)}</span>
            </div>
          </div>

          {/* Divider — разделитель */}
          <div className="receipt-page__divider" />

          {/* Card Details — способы оплаты: последние 4 цифры карты и владелец */}
          <div className="receipt-page__section">
            <h3 className="receipt-page__section-title">Способ оплаты</h3>

            <div className="receipt-page__card-preview">
              <div className="receipt-page__card-preview-row">
                <span className="receipt-page__card-label">Карта</span>
                <span className="receipt-page__card-value">•••• •••• •••• {receipt.cardLast4}</span>
              </div>
              <div className="receipt-page__card-preview-row">
                <span className="receipt-page__card-label">Владелец</span>
                <span className="receipt-page__card-value">{receipt.cardHolder}</span>
              </div>
            </div>
          </div>

          {/* Customer Email — email покупателя (отображается, если присутствует) */}
          {receipt.customerEmail && (
            <>
              <div className="receipt-page__divider" />
              <div className="receipt-page__section">
                <h3 className="receipt-page__section-title">Данные покупателя</h3>
                <div className="receipt-page__row">
                  <span className="receipt-page__label">Email</span>
                  <span className="receipt-page__value">{receipt.customerEmail}</span>
                </div>
              </div>
            </>
          )}

          {/* Status Badge — бейдж со статусом события (например, «Payment approved») */}
          <div className="receipt-page__status">
            <span className="receipt-page__status-dot" />
            <span className="receipt-page__status-text">{receipt.event}</span>
          </div>
        </div>

        {/* Action Buttons — кнопки действий: печать и скачивание PDF */}
        <div className="receipt-page__actions">
          <button className="receipt-page__action-btn" onClick={handlePrint}>
            <Printer size={18} />
            Распечатать
          </button>
          <button className="receipt-page__action-btn receipt-page__action-btn--primary">
            <Download size={18} />
            Скачать PDF
          </button>
        </div>

        {/* Back Link — ссылка для возврата в магазин */}
        <a href="/" className="receipt-page__back-link">
          <ArrowLeft size={16} />
          Вернуться в магазин
        </a>
      </div>
    </div>
  );
}
