'use client';

interface Props {
  onClick: () => void;
  block?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost';
  children: React.ReactNode;
}

// Tombol download hasil foto (browser API, tanpa backend).
export default function DownloadButton({ onClick, block, variant = 'secondary', children }: Props) {
  const classes = ['btn', `btn--${variant}`, block ? 'btn--block' : ''].filter(Boolean).join(' ');
  return (
    <button type="button" className={classes} onClick={onClick} aria-label="Unduh foto hasil">
      {children}
    </button>
  );
}
