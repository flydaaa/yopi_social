import { Gamepad2, Sparkles, Store, Trees } from 'lucide-react';
import type { MinecraftFeature, MinecraftGalleryItem } from '../../config/siteConfig';

export function renderFeatureIcon(icon: MinecraftFeature['icon']) {
  switch (icon) {
    case 'trees':
      return <Trees size={19} aria-hidden="true" />;
    case 'store':
      return <Store size={19} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles size={19} aria-hidden="true" />;
    case 'gamepad':
    default:
      return <Gamepad2 size={19} aria-hidden="true" />;
  }
}

export function GalleryArtwork({ item }: { item: MinecraftGalleryItem }) {
  const imageSrc = item.imageUrl?.trim();
  if (imageSrc) {
    return <img src={imageSrc} alt={item.title.toLowerCase()} loading="lazy" />;
  }

  const paletteClass = `mc-palette-${item.palette}`;

  switch (item.palette) {
    case 'terracotta':
      return (
        <svg
          className={`mc-art-svg ${paletteClass}`}
          viewBox="0 0 320 200"
          role="img"
          aria-label={`${item.title.toLowerCase()} preview`}
        >
          <rect width="320" height="200" fill="var(--art-sky)" />
          <circle cx="256" cy="48" r="24" fill="var(--art-glow)" />
          <rect x="0" y="148" width="320" height="52" fill="var(--art-ground)" />
          <rect
            x="38"
            y="96"
            width="92"
            height="54"
            rx="4"
            fill="var(--bg-surface)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <path
            d="M30 96 L84 68 L138 96 Z"
            fill="var(--art-main)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <rect x="54" y="114" width="24" height="36" rx="2" fill="var(--art-glow)" />
          <rect x="88" y="114" width="28" height="20" rx="2" fill="var(--art-sky)" />
          <rect
            x="166"
            y="84"
            width="110"
            height="66"
            rx="4"
            fill="var(--bg-surface)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <path
            d="M158 84 L221 54 L284 84 Z"
            fill="var(--accent-yellow)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <rect x="186" y="104" width="32" height="22" rx="2" fill="var(--art-glow)" />
          <rect x="230" y="108" width="28" height="42" rx="2" fill="var(--art-main)" opacity="0.85" />
          <line x1="130" y1="74" x2="166" y2="74" stroke="var(--art-stroke)" strokeWidth="1.5" />
          <rect x="144" y="74" width="8" height="12" rx="2" fill="var(--accent-yellow)" />
          <line x1="0" y1="148" x2="320" y2="148" stroke="var(--art-stroke)" strokeWidth="1.5" />
        </svg>
      );

    case 'fish':
      return (
        <svg
          className={`mc-art-svg ${paletteClass}`}
          viewBox="0 0 320 200"
          role="img"
          aria-label={`${item.title.toLowerCase()} preview`}
        >
          <rect width="320" height="200" fill="var(--art-sky)" />
          <circle cx="72" cy="52" r="22" fill="var(--accent-yellow-soft)" />
          <path
            d="M0 132 L68 96 L142 126 L216 92 L320 128 L320 150 L0 150 Z"
            fill="var(--art-main)"
            opacity="0.28"
          />
          <rect x="0" y="138" width="320" height="62" fill="var(--art-main)" opacity="0.35" />
          <path
            d="M18 164 Q44 156 70 164 T122 164 T174 164 T226 164 T278 164"
            fill="none"
            stroke="var(--bg-surface)"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.7"
          />
          <rect x="44" y="124" width="168" height="12" rx="2" fill="var(--art-shade)" />
          <rect x="64" y="136" width="10" height="32" fill="var(--art-shade)" />
          <rect x="122" y="136" width="10" height="32" fill="var(--art-shade)" />
          <rect x="180" y="136" width="10" height="32" fill="var(--art-shade)" />
          <rect
            x="212"
            y="70"
            width="52"
            height="68"
            rx="4"
            fill="var(--bg-surface)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <rect x="220" y="54" width="36" height="16" rx="2" fill="var(--accent-yellow)" />
          <path
            d="M214 54 L238 36 L262 54 Z"
            fill="var(--art-shade)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <rect x="230" y="96" width="16" height="22" rx="2" fill="var(--art-sky)" />
        </svg>
      );

    case 'meadow':
      return (
        <svg
          className={`mc-art-svg ${paletteClass}`}
          viewBox="0 0 320 200"
          role="img"
          aria-label={`${item.title.toLowerCase()} preview`}
        >
          <rect width="320" height="200" fill="var(--art-sky)" />
          <circle cx="250" cy="46" r="24" fill="var(--art-main)" opacity="0.45" />
          <path
            d="M0 156 Q85 118 174 146 T320 138 L320 200 L0 200 Z"
            fill="var(--art-ground)"
          />
          <rect
            x="104"
            y="92"
            width="104"
            height="58"
            rx="4"
            fill="var(--bg-surface)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <path
            d="M92 94 L156 54 L220 94 Z"
            fill="var(--art-shade)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <rect x="176" y="58" width="14" height="24" rx="2" fill="var(--art-stroke)" />
          <rect x="144" y="114" width="24" height="36" rx="2" fill="var(--art-main)" />
          <rect x="116" y="110" width="18" height="18" rx="2" fill="var(--art-glow)" />
          <rect x="178" y="110" width="18" height="18" rx="2" fill="var(--art-glow)" />
          <rect x="52" y="122" width="10" height="28" fill="var(--art-shade)" />
          <rect x="38" y="92" width="38" height="34" rx="6" fill="var(--art-main)" opacity="0.7" />
          <rect x="256" y="120" width="10" height="28" fill="var(--art-shade)" />
          <rect x="242" y="94" width="38" height="30" rx="6" fill="var(--art-main)" opacity="0.55" />
        </svg>
      );

    case 'honey':
    default:
      return (
        <svg
          className={`mc-art-svg ${paletteClass}`}
          viewBox="0 0 320 200"
          role="img"
          aria-label={`${item.title.toLowerCase()} preview`}
        >
          <rect width="320" height="200" fill="var(--art-sky)" />
          <circle cx="160" cy="74" r="44" fill="var(--art-glow)" />
          <rect x="0" y="148" width="320" height="52" fill="var(--art-ground)" />
          <rect
            x="78"
            y="88"
            width="164"
            height="60"
            rx="4"
            fill="var(--bg-surface)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <path
            d="M66 90 L160 44 L254 90 Z"
            fill="var(--art-main)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <path
            d="M136 148 L136 112 Q160 94 184 112 L184 148 Z"
            fill="var(--art-glow)"
            stroke="var(--art-stroke)"
            strokeWidth="2"
          />
          <rect x="96" y="108" width="22" height="22" rx="3" fill="var(--art-sky)" stroke="var(--art-stroke)" strokeWidth="1.5" />
          <rect x="202" y="108" width="22" height="22" rx="3" fill="var(--art-sky)" stroke="var(--art-stroke)" strokeWidth="1.5" />
          <rect x="155" y="106" width="10" height="14" rx="2" fill="var(--art-main)" />
          <line x1="0" y1="148" x2="320" y2="148" stroke="var(--art-stroke)" strokeWidth="1.5" />
        </svg>
      );
  }
}

