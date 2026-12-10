import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Header } from './components/Header';
import { ShopPage } from './pages/ShopPage';
import { SuccessPage } from './pages/SuccessPage';
import { CancelPage } from './pages/CancelPage';
import { PaymentPage } from './pages/PaymentPage';
import { ReceiptPage } from './pages/ReceiptPage';
import { InfoPage } from './pages/InfoPage';
import './App.css';

function App() {
  return (
    <BrowserRouter>
      <div className="app">
        <Header />
        <main>
          <Routes>
            <Route path="/" element={<ShopPage />} />
            <Route path="/payment" element={<PaymentPage />} />
            <Route path="/receipt/:orderId" element={<ReceiptPage />} />
            <Route path="/success" element={<SuccessPage />} />
            <Route path="/cancel" element={<CancelPage />} />
            <Route
              path="/delivery"
              element={
                <InfoPage
                  title="Доставка"
                  description="Доставляем холодильники по Москве и области за 1–2 дня. При заказе от 50 000 ₽ доставка бесплатная."
                />
              }
            />
            <Route
              path="/contacts"
              element={
                <InfoPage
                  title="Контакты"
                  description="Связаться с нами можно по почте support@frigoshop.ru — отвечаем в течение рабочего дня."
                />
              }
            />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;
