import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  X,
  Loader2,
  CheckCircle,
  AlertCircle,
  Banknote,
  Zap,
} from "lucide-react";
import { api } from "../services/api";
import type { Product } from "../types";
import "./OrderModal.css";

/** Читаем сохранённый режим оплаты из localStorage */
function getSavedPaymentMode(): "mock" | "yookassa" {
  const saved = localStorage.getItem("payment-mode");
  return saved === "mock" || saved === "yookassa" ? saved : "yookassa";
}

/** Сохраняем режим оплаты в localStorage */
function savePaymentMode(mode: "mock" | "yookassa"): void {
  localStorage.setItem("payment-mode", mode);
}

interface OrderModalProps {
  product: Product;
  onClose: () => void;
}

export function OrderModal({ product, onClose }: OrderModalProps) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<
    "form" | "processing" | "redirect" | "error"
  >("form");
  const [errorMessage, setErrorMessage] = useState("");
  const [orderId, setOrderId] = useState("");
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  /** Текущий выбранный режим оплаты */
  const [selectedMode, setSelectedMode] = useState<"mock" | "yookassa">(
    getSavedPaymentMode,
  );

  const handleBuy = async () => {
    // защита от двойного клика
    if (step === "processing" || step === "redirect") return;

    if (!email.trim()) {
      setErrorMessage("Введите email");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setErrorMessage("Некорректный email");
      return;
    }

    setStep("processing");
    setErrorMessage("");

    try {
      // Step 1: Create order
      const order = await api.orders.create({
        productId: product.id,
        customerEmail: email,
      });
      setOrderId(order.id);

      // Step 2: Create payment intent
      const payment = await api.payments.createIntent(
        { orderId: order.id },
        selectedMode,
      );

      if (!payment.confirmationUrl)
        throw new Error("Не удалось получить ссылку на оплату");

      setOrderId(payment.orderId);
      setPaymentUrl(payment.confirmationUrl);
      setStep("redirect");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Произошла ошибка";
      setErrorMessage(message);
      setStep("error");
    }
  };

  // Редирект на оплату через useEffect
  useEffect(() => {
    if (step !== "redirect" || !paymentUrl) return;

    const url = new URL(paymentUrl, window.location.origin);
    const isExternal = url.origin !== window.location.origin;
    const timer = setTimeout(() => {
      if (isExternal) {
        window.location.href = url.toString();
      } else {
        navigate(url.pathname + url.search);
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [step, paymentUrl, navigate]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal__close" onClick={onClose}>
          <X size={20} />
        </button>

        <h2 className="modal__title">Оформление заказа</h2>

        <div className="modal__product-info">
          <span className="modal__product-name">{product.title}</span>
          <span className="modal__product-price">
            {product.price.toLocaleString("ru-RU")} {product.currency}
          </span>
        </div>

        {step === "form" && (
          <div className="modal__form">
            <label className="modal__label" htmlFor="email">
              Email для подтверждения заказа
            </label>
            <input
              id="email"
              type="email"
              className="modal__input"
              placeholder="your@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={step !== "form"}
            />

            {errorMessage && (
              <div className="modal__error">
                <AlertCircle size={16} />
                {errorMessage}
              </div>
            )}

            {/* Выбор способа оплаты — две кнопки */}
            <div className="modal__payment-options">
              <span className="modal__payment-label">Способ оплаты:</span>

              <button
                className={`modal__pay-btn modal__pay-btn--yookassa ${selectedMode === "yookassa" ? "modal__pay-btn--active" : ""}`}
                onClick={() => {
                  setSelectedMode("yookassa");        // Обновляет UI: подсвечивает кнопку как активную
                  savePaymentMode("yookassa");         // Сохраняет выбор в localStorage для следующих сессий
                }}
                type="button"
              >
                <Banknote size={18} />
                <span>Оплатить через ЮKassa</span>
              </button>

              <button
                className={`modal__pay-btn modal__pay-btn--mock ${selectedMode === "mock" ? "modal__pay-btn--active" : ""}`}
                onClick={() => {
                  setSelectedMode("mock");              // Обновляет UI: подсвечивает кнопку как активную
                  savePaymentMode("mock");              // Сохраняет выбор в localStorage для следующих сессий
                }}
                type="button"
              >
                <Zap size={18} />
                <span>Оплатить через демо</span>
              </button>
            </div>

            {/* Кнопка подтверждения оплаты */}
            <button className="modal__btn" onClick={handleBuy}>
              Оплатить {product.price.toLocaleString("ru-RU")}{" "}
              {product.currency}
            </button>
          </div>
        )}

        {step === "processing" && (
          <div className="modal__processing">
            <Loader2 className="modal__spinner" size={32} />
            <p>Создаём заказ...</p>
          </div>
        )}

        {step === "redirect" && (
          <div className="modal__redirect">
            <CheckCircle className="modal__success-icon" size={32} />
            <p>Заказ #{orderId} создан!</p>
            <p className="modal__redirect-hint">
              Перенаправляем на страницу оплаты...
            </p>
          </div>
        )}

        {step === "error" && (
          <div className="modal__error-state">
            <AlertCircle className="modal__error-icon" size={32} />
            <p>Ошибка: {errorMessage}</p>
            <button
              className="modal__btn modal__btn--secondary"
              onClick={() => setStep("form")}
            >
              Попробовать снова
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
