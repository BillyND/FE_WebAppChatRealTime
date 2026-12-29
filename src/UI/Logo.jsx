/** The C is a chat bubble, the dot is the person being talked to. Drawn in the current text color. */
export const Logo = ({ size = 32, title, ...props }) => (
  <svg
    {...props}
    width={size}
    height={size}
    // Shifted from 0 0 so the shape, tail and dot included, sits in the middle of the box.
    viewBox="-1.25 0.3 48 48"
    fill="none"
    role={title ? "img" : undefined}
    aria-label={title}
    aria-hidden={title ? undefined : true}
  >
    <path d="M34.96 12.04A15.5 15.5 0 1 0 34.96 33.96" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" />
    <path d="M11.2 32.5 8.2 42.6a1.4 1.4 0 0 0 1.9 1.7l10.4-4.2Z" fill="currentColor" />
    <circle cx="35.5" cy="23" r="4.75" fill="currentColor" />
  </svg>
);
