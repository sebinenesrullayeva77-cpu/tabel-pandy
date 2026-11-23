import { initials } from '../lib/format.js';

const PALETTES = [
  { bg: '#E3F0E8', fg: '#1F5C43' },
  { bg: '#E7EFF5', fg: '#3E6C87' },
  { bg: '#F6EEDF', fg: '#94652C' },
  { bg: '#EFE9F6', fg: '#72548E' },
  { bg: '#F8E7E4', fg: '#A34B40' },
  { bg: '#E9F0DD', fg: '#55733B' }
];

function hashName(name) {
  return String(name || '').split('').reduce((sum, char) => sum + char.charCodeAt(0), 0);
}

export function Avatar({ name, size = 40, color = null, className = '', muted = false }) {
  const palette = PALETTES[hashName(name) % PALETTES.length];
  const style = {
    width: size,
    height: size,
    fontSize: Math.max(11, Math.round(size * 0.34)),
    background: muted ? 'var(--line-soft)' : palette.bg,
    color: muted ? 'var(--muted)' : palette.fg
  };
  if (color) {
    style.background = `${color}18`;
    style.color = color;
  }
  return (
    <span className={`avatar ${className}`} style={style} title={name || ''} aria-hidden="true">
      {initials(name) || '—'}
    </span>
  );
}

export function AvatarStack({ names = [], max = 4, size = 28 }) {
  const visible = names.slice(0, max);
  const rest = names.length - visible.length;
  return (
    <span className="avatar-stack">
      {visible.map((name) => (
        <Avatar key={name} name={name} size={size} />
      ))}
      {rest > 0 && (
        <span className="avatar avatar-more" style={{ width: size, height: size, fontSize: size * 0.32 }}>
          +{rest}
        </span>
      )}
    </span>
  );
}
