import { useState, useEffect } from 'react';
import './PaymentModeSelector.css';

type PaymentMode = 'mock' | 'yookassa';

interface PaymentModeSelectorProps {
  /** Текущий выбранный режим */
  mode: PaymentMode;
  /** Callback при изменении режима */
  onChange: (mode: PaymentMode) => void;
  /** Доступные режимы (по умолчанию оба) */
  availableModes?: PaymentMode[];
}

/**
 * Компонент переключения режима оплаты.
 * Позволяет пользователю выбрать между демо-режимом (mock)
 * и реальной оплатой через ЮKassa.
 *
 * Выбор сохраняется в localStorage и переживёт перезагрузку страницы.
 */
export function PaymentModeSelector({
  mode,
  onChange,
  availableModes = ['mock', 'yookassa'],
}: PaymentModeSelectorProps) {
  const [activeMode, setActiveMode] = useState<PaymentMode>(mode);

  // Синхронизация с родительским компонентом
  useEffect(() => {
    setActiveMode(mode);
  }, [mode]);

  const handleToggle = () => {
    const newMode = activeMode === 'mock' ? 'yookassa' : 'mock';

    // Если новый режим недоступен — ничего не делаем
    if (!availableModes.includes(newMode)) return;

    setActiveMode(newMode);
    localStorage.setItem('payment-mode', newMode);
    onChange(newMode);
  };

  // Определяем текст и описание для текущего режима
  const isMock = activeMode === 'mock';
  const label = isMock ? 'Демо-оплата' : 'Оплата через ЮKassa';
  const description = isMock
    ? 'Эмуляция без реального банка'
    : 'Реальная оплата картой';

  return (
    <div className="payment-mode-selector">
      <div className="payment-mode-selector__header">
        <span className="payment-mode-selector__label">{label}</span>
        <span className="payment-mode-selector__description">{description}</span>
      </div>

      <button
        className={`payment-mode-selector__toggle ${isMock ? 'payment-mode-selector__toggle--mock' : 'payment-mode-selector__toggle--yookassa'}`}
        onClick={handleToggle}
        disabled={!availableModes.includes(activeMode === 'mock' ? 'yookassa' : 'mock')}
        aria-label={`Переключить на ${isMock ? 'ЮKassa' : 'демо-режим'}`}
        title={
          availableModes.includes(activeMode === 'mock' ? 'yookassa' : 'mock')
            ? `Нажмите, чтобы переключить на ${isMock ? 'ЮKassa' : 'демо-режим'}`
            : 'Этот режим недоступен'
        }
      >
        <span className="payment-mode-selector__toggle-track">
          <span className="payment-mode-selector__toggle-thumb" />
        </span>
        <span className="payment-mode-selector__toggle-icon">
          {isMock ? '🎮' : '🏦'}
        </span>
      </button>

      {availableModes.length === 1 && (
        <span className="payment-mode-selector__notice">
          Доступен только один режим оплаты
        </span>
      )}
    </div>
  );
}
