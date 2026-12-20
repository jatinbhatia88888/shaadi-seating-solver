// Minimalist crisp 1.7px stroke SVG icon set (zero external icon library dependency).

const I = ({ d, size = 16, className = "", children, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
    {...rest}
  >
    {d ? <path d={d} /> : children}
  </svg>
);

export const Flame = (p) => (
  <I {...p} d="M12 2c.6 3.2-1.2 4.8-2.2 6.2C8.4 10 8 11.4 8 13a4 4 0 0 0 8 0c0-1.6-.6-3-1.6-4.2.1 1.4-.6 2.2-1.2 2.4.4-2.8-.2-6-1.2-9.2Z" />
);
export const Snow = (p) => (
  <I {...p}>
    <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1" />
  </I>
);
export const Wheelchair = (p) => (
  <I {...p}>
    <circle cx="11" cy="5" r="2" />
    <path d="M11 9v5h6l2 5" />
    <path d="M8.5 11.5a5 5 0 1 0 6.5 6.5" />
  </I>
);
export const Users = (p) => (
  <I {...p}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </I>
);
export const Lock = (p) => (
  <I {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </I>
);
export const Unlock = (p) => (
  <I {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
  </I>
);
export const Search = (p) => (
  <I {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </I>
);
export const Play = (p) => <I {...p} d="M6 4l14 8-14 8V4Z" />;
export const Refresh = (p) => (
  <I {...p}>
    <path d="M3 12a9 9 0 0 1 15.3-6.4L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-15.3 6.4L3 16" />
    <path d="M3 21v-5h5" />
  </I>
);
export const Download = (p) => (
  <I {...p}>
    <path d="M12 3v12m0 0-4-4m4 4 4-4" />
    <path d="M4 19h16" />
  </I>
);
export const Upload = (p) => (
  <I {...p}>
    <path d="M12 15V3m0 0-4 4m4-4 4 4" />
    <path d="M4 19h16" />
  </I>
);
export const Printer = (p) => (
  <I {...p}>
    <path d="M6 9V3h12v6" />
    <rect x="3" y="9" width="18" height="8" rx="2" />
    <rect x="6" y="14" width="12" height="7" />
  </I>
);
export const Plus = (p) => <I {...p} d="M12 5v14M5 12h14" />;
export const Trash = (p) => (
  <I {...p}>
    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
  </I>
);
export const Check = (p) => <I {...p} d="m5 12 5 5L20 7" />;
export const Close = (p) => <I {...p} d="M18 6 6 18M6 6l12 12" />;
export const Alert = (p) => (
  <I {...p}>
    <path d="M12 9v4M12 17h.01" />
    <path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
  </I>
);
export const Layers = (p) => (
  <I {...p}>
    <path d="m12 2 9 5-9 5-9-5 9-5Z" />
    <path d="m3 12 9 5 9-5" />
    <path d="m3 17 9 5 9-5" />
  </I>
);
export const Move = (p) => (
  <I {...p}>
    <path d="m5 9-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20" />
  </I>
);
export const Zap = (p) => <I {...p} d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" />;
export const History = (p) => (
  <I {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 2" />
  </I>
);
export const MapPin = (p) => (
  <I {...p}>
    <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
    <circle cx="12" cy="10" r="2.5" />
  </I>
);
export const ArrowRight = (p) => <I {...p} d="M5 12h14m-6-6 6 6-6 6" />;
export const Sliders = (p) => (
  <I {...p}>
    <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
  </I>
);
export const Star = (p) => (
  <I {...p} d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2Z" />
);
export const Volume = (p) => (
  <I {...p}>
    <path d="M11 5 6 9H2v6h4l5 4V5Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
  </I>
);
export const Shield = (p) => (
  <I {...p} d="M12 2 4 5v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V5l-8-3Z" />
);
export const ChevronDown = (p) => <I {...p} d="m6 9 6 6 6-6" />;
export const Split = (p) => (
  <I {...p}>
    <path d="M16 3h5v5M8 3H3v5M12 22v-8.3a4 4 0 0 0-1.2-2.8L3 3M15 9l6-6" />
  </I>
);
export const RotateCcw = (p) => (
  <I {...p}>
    <path d="M3 12a9 9 0 1 0 9-9 9.7 9.7 0 0 0-6.7 2.7L3 8" />
    <path d="M3 3v5h5" />
  </I>
);
export const Utensils = (p) => (
  <I {...p}>
    <path d="M4 3v7a2 2 0 0 0 4 0V3M6 10v11M18 3v18M18 3c-2.5 0-4 2.2-4 5.5 0 2.5 1.5 4.5 4 4.5" />
  </I>
);
export const Cloud = (p) => (
  <I {...p} d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.3 9.2 4 4 0 0 0 6 17h11.5Z" />
);
