interface Props {
  /** data:image/png-URL oder null (dann Buchstaben-Fallback) */
  icon: string | null;
  name: string;
  /** Kantenlänge in px */
  size?: number;
  className?: string;
}

/** Projekt-Icon mit Fallback auf den Anfangsbuchstaben des Projektnamens. */
export default function ProjectIcon({ icon, name, size = 28, className = "" }: Props) {
  if (icon) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={icon}
        alt=""
        className={`shrink-0 rounded-md object-contain ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  const letter = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-md bg-accent/20 font-semibold text-accent ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
    >
      {letter}
    </span>
  );
}
