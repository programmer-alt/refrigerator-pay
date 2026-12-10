import { Link, NavLink } from 'react-router-dom';
import { Refrigerator } from 'lucide-react';
import './Header.css';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'header__link header__link--active' : 'header__link';

export function Header() {
  return (
    <header className="header">
      <div className="header__inner">
        <Link to="/" className="header__logo" aria-label="FrigoShop — на главную">
          <Refrigerator size={28} aria-hidden="true" />
          <span>FrigoShop</span>
        </Link>

        <nav className="header__nav" aria-label="Основная навигация">
          <NavLink to="/" end className={navLinkClass}>
            Каталог
          </NavLink>
          <NavLink to="/delivery" className={navLinkClass}>
            Доставка
          </NavLink>
          <NavLink to="/contacts" className={navLinkClass}>
            Контакты
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
