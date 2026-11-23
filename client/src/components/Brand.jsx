import { PandaFace } from './Panda.jsx';

export function PandaMark({ size = 48, className = '' }) {
  return <PandaFace size={size} className={className} />;
}

export function Brand({ variant = 'dark', size = 56, caption = true, className = '' }) {
  return (
    <div className={`brand ${variant === 'light' ? 'brand-light' : 'brand-dark'} ${className}`}>
      <PandaFace size={size} className="brand-mark" />
      <div className="brand-copy">
        <span className="brand-name">ТАБЕЛЬ<br />ПАНДЫ</span>
        {caption && <span className="brand-caption">PANDA HR</span>}
      </div>
    </div>
  );
}
