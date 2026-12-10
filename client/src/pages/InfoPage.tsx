import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import './InfoPage.css';

interface InfoPageProps {
  title: string;
  description: string;
}

export function InfoPage({ title, description }: InfoPageProps) {
  return (
    <div className="info-page">
      <div className="info-page__inner">
        <h1 className="info-page__title">{title}</h1>
        <p className="info-page__text">{description}</p>
        <Link to="/" className="info-page__back">
          <ArrowLeft size={16} aria-hidden="true" />
          Вернуться в каталог
        </Link>
      </div>
    </div>
  );
}
