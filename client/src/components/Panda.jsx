import pandaLogo from '../assets/panda-logo.png';
import pandaPeek from '../assets/panda-peek.png';

/** Small panda face used as the brand mark in the sidebar. */
export function PandaFace({ size = 56, className = '' }) {
  return (
    <img
      src={pandaLogo}
      className={className}
      alt="Панда"
      draggable="false"
      style={{ width: size, height: 'auto', aspectRatio: '320 / 267' }}
    />
  );
}

/** Decorative peeking panda for the dashboard top-right corner. */
export function PandaMascotPeek({ className = '' }) {
  return (
    <img
      src={pandaPeek}
      className={className}
      alt=""
      aria-hidden="true"
      draggable="false"
      width={512}
      height={322}
    />
  );
}
