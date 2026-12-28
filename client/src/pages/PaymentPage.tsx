import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Lock, ShieldCheck, CreditCard, ArrowLeft } from 'lucide-react';
import { api } from '../services/api';
import './PaymentPage.css';

// Интерфейс информации о заказе
interface OrderInfo {
  title: string;       // Название товара
  price: number;       // Цена
  currency: string;    // Валюта (RUB, USD и т.д.)
}

/**
 * Страница оплаты (PCI DSS compliant).
 *
 * 🔴 НЕ отправляет полные номера карт на сервер.
 * Клиент генерирует cardLast4 и outcome (success/fail) локально.
 */
export function PaymentPage() {
  // useSearchParams — хук React Router для чтения query-параметров URL
  const [searchParams] = useSearchParams();
  // useNavigate — хук для программной навигации между страницами
  const navigate = useNavigate();
  // Извлекаем orderId из URL (?orderId=...)
  const orderId = searchParams.get('orderId') || '';

  // Состояние: данные заказа
  const [order, setOrder] = useState<OrderInfo | null>(null);
  // Состояние: статус загрузки данных заказа
  const [loading, setLoading] = useState(true);

  // Поля карты — используются только локально для UI
  const [cardNumber, setCardNumber] = useState('');     // Номер карты (форматированный: XXXX XXXX XXXX XXXX)
  const [expiryMonth, setExpiryMonth] = useState('');   // Месяц истечения (MM)
  const [expiryYear, setExpiryYear] = useState('');     // Год истечения (YY)
  const [cvv, setCvv] = useState('');                   // CVV-код
  const [cardHolder, setCardHolder] = useState('');     // Владелец карты

  const [processing, setProcessing] = useState(false);  // Состояние: обработка платежа
  const [error, setError] = useState('');               // Сообщение об ошибке

  /**
   * useEffect — эффект загрузки данных заказа при монтировании компонента.
   * Срабатывает один раз при загрузке страницы (зависит от orderId и navigate).
   * Если orderId отсутствует — перенаправляет на главную страницу.
   * В противном случае загружает информацию о заказе через API.
   */
  useEffect(() => {
    if (!orderId) {
      navigate('/');     // Перенаправление на главную, если orderId отсутствует
      return;
    }

    api.orders
      .getById(orderId)  // Запрос данных заказа по ID
      .then((data) => {
        setOrder({
          title: data.title,
          price: data.price,
          currency: data.currency,
        });
      })
      .catch(() => {
        setError('Заказ не найден');  // Если запрос failed — показываем ошибку
      })
      .finally(() => {
        setLoading(false);  // Скрываем индикатор загрузки (успех или ошибка)
      });
  }, [orderId, navigate]);

  /**
   * formatCardNumber — форматирование номера карты группами по 4 цифры.
   * @param value — необработанный ввод пользователя
   * @returns форматированная строка: «4111 1111 1111 1111»
   */
  const formatCardNumber = (value: string): string => {
    const cleaned = value.replace(/\D/g, '').substring(0, 16);  // Оставляем только цифры, макс. 16
    const groups = cleaned.match(/.{1,4}/g);                   // Разбиваем на группы по 4
    return groups ? groups.join(' ') : cleaned;                // Объединяем пробелами
  };

  /**
   * handleCardNumberChange — обработчик ввода номера карты.
   * Вызывается при каждом изменении поля «Номер карты».
   * Применяет форматирование (группировка по 4 цифры).
   */
  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCardNumber(formatCardNumber(e.target.value));
  };

  /**
   * handleExpiryMonthChange — обработчик ввода месяца истечения карты.
   * Допустимые значения: 01–12. При вводе > 12 автоматически ставит 12.
   */
  const handleExpiryMonthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.replace(/\D/g, '').substring(0, 2);  // Только 2 цифры
    if (parseInt(value, 10) > 12) {
      setExpiryMonth('12');   // Ограничение: не больше 12
    } else {
      setExpiryMonth(value);
    }
  };

  /**
   * handleExpiryYearChange — обработчик ввода года истечения карты.
   * Допустимо только 2 цифры, без верхней границы.
   */
  const handleExpiryYearChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.replace(/\D/g, '').substring(0, 2);  // Только 2 цифры
    setExpiryYear(value);
  };

  /**
   * handleCvvChange — обработчик ввода CVV-кода.
   * Допустимо только 3 цифры (стандарт CVV).
   */
  const handleCvvChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCvv(e.target.value.replace(/\D/g, '').substring(0, 3));  // Только 3 цифры
  };

  /**
    * handleSubmit — отправка формы оплаты на сервер.
    *
    * Логика:
    * 1. Очищает номер карты от пробелов и извлекает последние 4 цифры (cardLast4).
    * 2. Определяет outcome (success/fail) локально — для демо: любой номер ≥ 13 цифр = success.
    * 3. Отправляет на сервер только cardLast4 и outcome. Полная карта НЕ уходит.
    * 4. После успешной оплаты перенаправляет на страницу чека.
    */
   const handleSubmit = async (e: React.FormEvent) => {
     e.preventDefault();      // Предотвращаем стандартную отправку формы
     setError('');            // Сбрасываем предыдущие ошибки
     setProcessing(true);     // Блокируем форму и показываем индикатор загрузки

     try {
       const cleanedCard = cardNumber.replace(/\D/g, '');  // Убираем пробелы из номера
       const cardLast4 = cleanedCard.slice(-4);             // Последние 4 цифры для сервера

       // Для демо: outcome определяется клиентом (любой номер карты ≥ 13 цифр = success)
       const outcome: 'success' | 'fail' = cleanedCard.length >= 13 ? 'success' : 'fail';

       // Отправляем на сервер только last4 и outcome (без полных данных карты)
       await api.payments.processMockPayment({
         orderId,
         cardLast4,
         outcome,
       });

       // Перенаправление на страницу чека с указанием last4 карты
       navigate(`/receipt/${orderId}?cardLast4=${cardLast4}`);
     } catch (err) {
       // Извлекаем сообщение об ошибке или ставим дефолтное
       const message = err instanceof Error ? err.message : 'Ошибка обработки платежа';
       setError(message);
     } finally {
       setProcessing(false);  // Разблокируем форму (успех или ошибка)
     }
   };

  // Подсказки для тестовых карт (демо-данные)
  const testCards = [
    { number: '4111 1111 1111 1111', bank: 'SberBank' },
    { number: '5213 0000 0000 0002', bank: 'Tinkoff' },
    { number: '2200 0000 0000 0002', bank: 'VTB' },
    { number: '5469 0000 0000 0003', bank: 'Alfa-Bank' },
  ];

  // Если данные заказа ещё загружаются — показываем индикатор загрузки
  if (loading) {
    return (
      <div className="payment-page">
        <div className="payment-page__loader">Загрузка данных заказа...</div>
      </div>
    );
  }

  // Если заказ не найден — показываем экран ошибки
  if (!order) {
    return (
      <div className="payment-page">
        <div className="payment-page__error-state">
          <p>Заказ не найден</p>
          <a href="/" className="payment-page__back-link">
            <ArrowLeft size={16} />
            Вернуться в магазин
          </a>
        </div>
      </div>
    );
  }

  // Основной рендер: форма оплаты
  return (
    <div className="payment-page">
      <div className="payment-page__container">
        {/* Header — индикатор безопасного соединения */}
        <div className="payment-page__header">
          <ShieldCheck size={20} className="payment-page__lock-icon" />
          <span className="payment-page__secure-text">Безопасное соединение</span>
        </div>

        {/* Order Summary — сводка заказа (название + цена) */}
        <div className="payment-page__order-summary">
          <h2 className="payment-page__order-title">Ваш заказ</h2>
          <div className="payment-page__order-details">
            <span className="payment-page__order-item">{order.title}</span>
            <span className="payment-page__order-amount">
              {order.price.toLocaleString('ru-RU')} {order.currency}
            </span>
          </div>
        </div>

        {/* Payment Form — форма ввода данных карты */}
        <div className="payment-page__form-card">
          <div className="payment-page__form-header">
            <CreditCard size={24} className="payment-page__form-icon" />
            <h2 className="payment-page__form-title">Данные карты</h2>
          </div>

          {/* onSubmit — вызывает handleSubmit при отправке формы */}
          <form onSubmit={handleSubmit} className="payment-page__form">
            {/* Card Number — поле ввода номера карты с автоформатированием */}
            <div className="payment-page__field">
              <label className="payment-page__label" htmlFor="cardNumber">
                Номер карты
              </label>
              <input
                id="cardNumber"
                type="text"
                className={`payment-page__input ${error ? 'payment-page__input--error' : ''}`}
                placeholder="0000 0000 0000 0000"
                value={cardNumber}
                onChange={handleCardNumberChange}
                disabled={processing}
                required
              />
            </div>

            {/* Card Holder — поле ввода имени владельца (автоматически в upper case) */}
            <div className="payment-page__field">
              <label className="payment-page__label" htmlFor="cardHolder">
                Владелец карты
              </label>
              <input
                id="cardHolder"
                type="text"
                className={`payment-page__input ${error ? 'payment-page__input--error' : ''}`}
                placeholder="IVAN IVANOV"
                value={cardHolder}
                onChange={(e) => setCardHolder(e.target.value.toUpperCase())}
                disabled={processing}
                required
              />
            </div>

            {/* Expiry + CVV — месяц/год истечения и CVV в одной строке */}
            <div className="payment-page__fields-row">
              <div className="payment-page__field">
                <label className="payment-page__label" htmlFor="expiryMonth">
                  Срок (MM/YY)
                </label>
                <div className="payment-page__expiry-row">
                  <input
                    id="expiryMonth"
                    type="text"
                    className="payment-page__input payment-page__input--small"
                    placeholder="MM"
                    value={expiryMonth}
                    onChange={handleExpiryMonthChange}
                    disabled={processing}
                    required
                  />
                  <span className="payment-page__expiry-separator">/</span>
                  <input
                    id="expiryYear"
                    type="text"
                    className="payment-page__input payment-page__input--small"
                    placeholder="YY"
                    value={expiryYear}
                    onChange={handleExpiryYearChange}
                    disabled={processing}
                    required
                  />
                </div>
              </div>

              {/* CVV — поле скрытого ввода (type="password") для защиты отображения */}
              <div className="payment-page__field">
                <label className="payment-page__label" htmlFor="cvv">
                  CVV
                </label>
                <input
                  id="cvv"
                  type="password"
                  className={`payment-page__input payment-page__input--small ${error ? 'payment-page__input--error' : ''}`}
                  placeholder="•••"
                  value={cvv}
                  onChange={handleCvvChange}
                  disabled={processing}
                  required
                  maxLength={3}
                />
              </div>
            </div>

            {/* Error Message — отображение ошибки, если она есть */}
            {error && (
              <div className="payment-page__form-error">
                <p>{error}</p>
              </div>
            )}

            {/* Submit Button — кнопка оплаты с состоянием загрузки */}
            <button
              type="submit"
              className={`payment-page__submit-btn ${processing ? 'payment-page__submit-btn--loading' : ''}`}
              disabled={processing}
            >
              {processing ? (
                <>
                  <span className="payment-page__spinner" />
                  Обработка платежа...
                </>
              ) : (
                <>
                  <Lock size={18} />
                  Оплатить {order.price.toLocaleString('ru-RU')} {order.currency}
                </>
              )}
            </button>
          </form>
        </div>

        {/* Test Cards Hint — быстрые кнопки для подстановки тестовых номеров карт */}
        <div className="payment-page__test-cards">
          <p className="payment-page__test-cards-title">Тестовые номера карт:</p>
          <div className="payment-page__test-cards-grid">
            {testCards.map((tc) => (
              <button
                key={tc.number}
                type="button"
                className="payment-page__test-card-btn"
                onClick={() => setCardNumber(tc.number)}
                disabled={processing}
              >
                {tc.bank}
              </button>
            ))}
          </div>
        </div>

        {/* Footer — ссылки и индикатор SSL */}
        <div className="payment-page__footer">
          <a href="/" className="payment-page__back-link">
            <ArrowLeft size={16} />
            Вернуться к покупкам
          </a>
          <div className="payment-page__secure-footer">
            <Lock size={12} />
            <span>Защищено 256-bit SSL</span>
          </div>
        </div>
      </div>
    </div>
  );
}
