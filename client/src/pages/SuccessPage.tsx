import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { StatusBadge } from "../components/StatusBadge";
import { CheckCircle, ArrowLeft, Loader2, AlertCircle } from "lucide-react";
import "./ResultPage.css";

/**
 * Страница успеха после оплаты в ЮKassa.
 *
 * ⚡ Smart polling: если статус PENDING, опрашивает сервер каждые 1.5 сек (макс 5 попыток).
 * Параллельно на бэкенде при PENDING синхронизируется с ЮKassa.
 * Если polling не помог — показывает 'Заказ в обработке'.
 */
export function SuccessPage() {
  // useSearchParams — читает orderId из URL (?orderId=abc123)
  const [searchParams] = useSearchParams();
  // Извлекаем ID заказа из query-параметров
  const orderId = searchParams.get("orderId") || "";

  // Состояние: данные заказа (статус, название, цена)
  const [order, setOrder] = useState<{
    status: string;
    title: string;
    price: number;
  } | null>(null);
  // Состояние: загрузка данных
  const [loading, setLoading] = useState(true);
  // Состояние: счётчик попыток polling (для smart polling)
  const [pollCount, setPollCount] = useState(0);
  // Состояние: polling исчерпан, заказ в обработке
  const [processing, setProcessing] = useState(false);
  // Константы: макс 5 попыток, интервал 1.5 секунды
  const MAX_POLL_ATTEMPTS = 5;
  const POLL_INTERVAL_MS = 1500;

  /**
    * fetchOrderStatus — функция polling: запрашивает статус заказа у сервера.
    * Срабатывает каждые 1.5 сек пока статус PENDING (макс 5 раз).
    * На бэкенде параллельно идёт синхронизация с ЮKassa.
    *
    * Если polling исчерпан (5 попыток) — показывает 'Заказ в обработке'.
    */
   const fetchOrderStatus = async () => {
     try {
       // Запрос статуса заказа через API
       const data = await api.payments.getOrderStatus(orderId);
       // Обновляем состояние заказа (статус + данные из предыдущего рендера)
       setOrder({
         status: data.status,
         title: order?.title || "",
         price: order?.price || 0,
       });

       // Если статус больше не PENDING (стало PAID или CANCELED) — останавливаем polling
       if (data.status !== "PENDING") {
         setPollCount(MAX_POLL_ATTEMPTS); // Force exit — ставим счётчик на максимум
       } else {
         // Иначе увеличиваем счётчик попыток
         setPollCount((prevCount) => {
           const newCount = prevCount + 1;

           // Если исчерпали все попытки — показываем 'Заказ в обработке'
           if (newCount >= MAX_POLL_ATTEMPTS) {
             setProcessing(true);
           }

           return newCount;
         });
       }
     } catch (err) {
       // Ошибка — логируем, оставляем текущий статус, polling повторится через 1.5 сек
       console.error("Ошибка polling статуса заказа:", err);
     }
   };

  /**
   * useEffect — первичная загрузка данных заказа при монтировании страницы.
   * Срабатывает один раз при открытии страницы (зависит от orderId).
   */
  useEffect(() => {
    if (!orderId) return; // Если orderId отсутствует — ничего не делаем

    // Загружаем данные заказа по ID
    api.orders
      .getById(orderId)
      .then((data) => {
        // Сохраняем статус, название и цену товара
        setOrder({
          status: data.status,
          title: data.title,
          price: data.price,
        });
      })
      .catch((err) => {
        // Первичная загрузка не удалась — polling повторит запрос
        console.error("Ошибка загрузки заказа:", err);
      })
      .finally(() => {
        // Скрываем индикатор загрузки в любом случае
        setLoading(false);
      });
  }, [orderId]);

  /**
   * useEffect — smart polling: опрашивает сервер каждые 1.5 сек, пока статус PENDING.
   * Работает только если: есть orderId, статус PENDING, и не превышен лимит попыток.
   * На бэкенде параллельно идёт синхронизация с ЮKassa (payment.service.syncPaymentStatus).
   */
  useEffect(() => {
    // Прерываем если нет orderId или статус уже не PENDING
    if (!orderId || order?.status !== "PENDING") return;
    // Прерываем если превысили лимит попыток
    if (pollCount >= MAX_POLL_ATTEMPTS) return;

    // Запускаем интервал — опрашиваем сервер каждые 1.5 секунды
    const interval = setInterval(() => {
      fetchOrderStatus();
    }, POLL_INTERVAL_MS);

    // Очистка интервала при размонтировании или изменении зависимостей
    return () => clearInterval(interval);
  }, [orderId, order?.status, pollCount]);

  // Если данные ещё загружаются — показываем индикатор загрузки
  if (loading) {
    return (
      <div className="result-page">
        <div className="result-page__inner">
          <p className="result-page__loading">Загрузка...</p>
        </div>
      </div>
    );
  }

  // Если заказ не найден — показываем экран ошибки
  if (!order) {
    return (
      <div className="result-page">
        <div className="result-page__inner">
          <p className="result-page__error">Заказ не найден</p>
          <a href="/" className="result-page__back">
            <ArrowLeft size={16} />
            Вернуться в магазин
          </a>
        </div>
      </div>
    );
  }

  // Основной рендер: страница успеха
  return (
    <div className="result-page">
      <div className="result-page__inner">
        {/* Если заказ в обработке (polling исчерпан) — показываем loader */}
        {processing ? (
          <>
            <Loader2 className="result-page__icon result-page__icon--processing" size={56} />
            <h1 className="result-page__title">Заказ в обработке</h1>
            <p className="result-page__subtitle">
              Оплата прошла, но статус ещё не обновился.
              <br />
              Мы автоматически обновим его в течение нескольких минут.
            </p>

            {/* Карточка с деталями заказа */}
            <div className="result-page__card">
              {/* Название товара */}
              <div className="result-page__row">
                <span className="result-page__label">Товар</span>
                <span className="result-page__value">{order?.title || "..."}</span>
              </div>
              {/* Итоговая сумма */}
              <div className="result-page__row">
                <span className="result-page__label">Сумма</span>
                <span className="result-page__value">
                  {order?.price?.toLocaleString("ru-RU") || "0"} RUB
                </span>
              </div>
              {/* Статус заказа с бейджем */}
              <div className="result-page__row">
                <span className="result-page__label">Статус</span>
                <StatusBadge status="PENDING" />
              </div>
            </div>

            {/* Подсказка */}
            <div className="result-page__processing-hint">
              <AlertCircle size={16} />
              <span>Статус обновится автоматически. Проверьте email для подтверждения.</span>
            </div>
          </>
        ) : (
          <>
            {/* Иконка успеха (зелёная галочка) */}
            <CheckCircle className="result-page__icon" size={56} />
            <h1 className="result-page__title">Заказ оформлен!</h1>
            <p className="result-page__subtitle">Оплата прошла успешно</p>

            {/* Карточка с деталями заказа */}
            <div className="result-page__card">
              {/* Название товара */}
              <div className="result-page__row">
                <span className="result-page__label">Товар</span>
                <span className="result-page__value">{order?.title}</span>
              </div>
              {/* Итоговая сумма */}
              <div className="result-page__row">
                <span className="result-page__label">Сумма</span>
                <span className="result-page__value">
                  {order?.price?.toLocaleString("ru-RU") || "0"} RUB
                </span>
              </div>
              {/* Статус заказа с бейджем */}
              <div className="result-page__row">
                <span className="result-page__label">Статус</span>
                <StatusBadge status={order?.status as "PAID"} />
              </div>
            </div>
          </>
        )}

        {/* Ссылка возврата в магазин */}
        <a href="/" className="result-page__back">
          <ArrowLeft size={16} />
          Вернуться в магазин
        </a>
      </div>
    </div>
  );
}
