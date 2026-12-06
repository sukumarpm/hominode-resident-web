import { useId } from 'react';
import type { ParkingCategory } from './residentParking';

/** Overhead association artwork. Each instance owns its paint IDs, including in open dialogs. */
export function ParkingIllustration({
  category,
  hasVehicle,
}: {
  category: ParkingCategory | null;
  hasVehicle: boolean;
}) {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;
  const label = !hasVehicle
    ? 'Empty parking space'
    : category === 'Two Wheeler'
      ? 'Top view two wheeler'
      : 'Top view car';
  return (
    <svg className="parking-illustration" viewBox="70 0 100 134" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}-surface`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#e5ebf2" />
          <stop offset=".52" stopColor="#dce4ed" />
          <stop offset="1" stopColor="#d1dce7" />
        </linearGradient>
        <linearGradient id={`${id}-silver`} x1="0" y1="0" x2="1" y2=".08">
          <stop stopColor="#9aaab9" />
          <stop offset=".12" stopColor="#d7e0e7" />
          <stop offset=".3" stopColor="#f9fbfc" />
          <stop offset=".52" stopColor="#f1f5f7" />
          <stop offset=".78" stopColor="#dbe3e9" />
          <stop offset=".93" stopColor="#b5c2ce" />
          <stop offset="1" stopColor="#8294a5" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#172b3e" />
          <stop offset=".48" stopColor="#344e65" />
          <stop offset=".55" stopColor="#2d455b" />
          <stop offset="1" stopColor="#102337" />
        </linearGradient>
        <linearGradient id={`${id}-roof`} x1="0" y1="0" x2="1" y2=".3">
          <stop stopColor="#dce4eb" />
          <stop offset=".35" stopColor="#ffffff" />
          <stop offset=".7" stopColor="#edf2f6" />
          <stop offset="1" stopColor="#c0cdd8" />
        </linearGradient>
        <linearGradient id={`${id}-blue`} x1="0" y1="0" x2="1" y2=".12">
          <stop stopColor="#153e68" />
          <stop offset=".22" stopColor="#306b9e" />
          <stop offset=".42" stopColor="#6799c1" />
          <stop offset=".54" stopColor="#397eb4" />
          <stop offset=".8" stopColor="#245e91" />
          <stop offset="1" stopColor="#163c63" />
        </linearGradient>
        <linearGradient id={`${id}-seat`} x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#18232e" />
          <stop offset=".4" stopColor="#36424d" />
          <stop offset="1" stopColor="#141e29" />
        </linearGradient>
        <filter
          id={`${id}-contact`}
          x="-35%"
          y="-15%"
          width="170%"
          height="140%"
          colorInterpolationFilters="sRGB"
        >
          <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#1c3046" floodOpacity=".22" />
        </filter>
      </defs>

      <rect
        x=".5"
        y=".5"
        width="239"
        height="133"
        rx="11.5"
        fill={paint('surface')}
        stroke="#dbe3ec"
      />
      <path d="M77 5V129M163 5V129" stroke="#b6c4d2" strokeOpacity=".25" strokeWidth=".7" />
      <path
        d="M80 8V126M160 8V126"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={hasVehicle ? undefined : '6 5'}
        opacity={hasVehicle ? '.94' : '.75'}
      />

      {!hasVehicle ? (
        <g
          fill="none"
          stroke="#899db1"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M94 25H146M94 109H146"
            stroke="#a1b1c1"
            strokeWidth="1"
            strokeDasharray="4 5"
            opacity=".6"
          />
          <path d="M114 80V54H123C133 54 133 68 123 68H114" strokeWidth="2.5" />
        </g>
      ) : category === 'Two Wheeler' ? (
        <g filter={paint('contact')}>
          {/* Narrow tyres and fork remain visible beyond the fairings. */}
          <path
            d="M117 19Q120 17 123 19L124 33Q120 36 116 33Z M116 104Q120 102 124 104L124 121Q120 124 116 121Z"
            fill="#1d2732"
          />
          <path d="M119 20V31M119 112V121" fill="none" stroke="#53606c" strokeWidth=".65" />
          <path d="M114 36L113 52M126 36L127 52" stroke="#a7b7c5" strokeWidth="1.8" />
          <path
            d="M116 29Q120 25 124 29L125 43Q120 46 115 43Z"
            fill={paint('blue')}
            stroke="#254e76"
            strokeWidth=".5"
          />
          <path
            d="M118 29Q117 35 118 41"
            fill="none"
            stroke="#c0d7e8"
            strokeWidth=".8"
            opacity=".8"
          />

          {/* Mirrors sit ahead of the grips; the bars sweep back toward the rider. */}
          <path d="M111 47L106 39M129 47L134 39" stroke="#586977" strokeWidth="1.1" />
          <path
            d="M106 39C103 40 100 38 100 36C100 34 105 34 107 36Z M134 39C137 40 140 38 140 36C140 34 135 34 133 36Z"
            fill="#4a6073"
            stroke="#9bafbf"
            strokeWidth=".6"
          />
          <path
            d="M107 45L113 48L120 46L127 48L133 45"
            fill="none"
            stroke="#718596"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M104 44L109 46M131 46L136 44"
            stroke="#202d39"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M113 41Q120 35 127 41L126 48Q120 51 114 48Z"
            fill={paint('glass')}
            stroke="#99b3c8"
            strokeWidth=".55"
          />
          <path
            d="M115 41Q120 38 125 41"
            fill="none"
            stroke="#c7deed"
            strokeWidth=".7"
            opacity=".7"
          />
          <path d="M116 48L124 48L123 51H117Z" fill="#d6e6f0" />
          <path d="M117 47H123" stroke="#f4fbff" strokeWidth=".8" />

          {/* Sculpted fuel tank, slender frame and split saddle. */}
          <path d="M113 53Q120 48 127 53L131 65L128 82L112 82L109 65Z" fill="#25394a" />
          <path
            d="M114 51Q120 48 126 51C128 55 131 60 130 65Q128 72 124 76H116Q112 72 110 65C109 60 112 55 114 51Z"
            fill={paint('blue')}
            stroke="#234d75"
            strokeWidth=".55"
          />
          <path
            d="M115 53Q111 61 113 66L117 70"
            fill="none"
            stroke="#afcde2"
            strokeWidth=".85"
            opacity=".85"
          />
          <path d="M126 54Q130 62 127 67" fill="none" stroke="#153d64" strokeWidth=".8" />
          <path
            d="M118 56Q120 54 122 56V59Q120 61 118 59Z"
            fill="#9aacbc"
            stroke="#e2ebf2"
            strokeWidth=".5"
          />
          <path
            d="M112 75L108 87M128 75L132 87M111 83L106 84M129 83L134 84"
            fill="none"
            stroke="#768897"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M130 85Q134 85 134 89L132 106L129 106Z"
            fill="#8c9ba8"
            stroke="#cbd4dc"
            strokeWidth=".7"
          />
          <path d="M132 91L131 102" stroke="#4e626f" strokeWidth="1" />
          <path
            d="M113 74Q120 71 127 74L129 95L126 108Q120 112 114 108L111 95Z"
            fill={paint('blue')}
            stroke="#244e75"
            strokeWidth=".6"
          />
          <path
            d="M115 74Q120 72 125 74L127 90Q120 96 113 90Z"
            fill={paint('seat')}
            stroke="#7f919f"
            strokeWidth=".45"
          />
          <path d="M114 93Q120 96 126 93L125 103Q120 106 115 103Z" fill={paint('seat')} />
          <path
            d="M115 77L114 88M125 77L126 88M116 97L117 101"
            stroke="#6c7b87"
            strokeWidth=".45"
            fill="none"
            opacity=".65"
          />
          <path d="M113 96L112 104M127 96L128 104" stroke="#aec3d3" strokeWidth=".8" fill="none" />
          <path d="M116 108Q120 110 124 108L123 111H117Z" fill="#ad3e4c" />
          <path d="M117 108.7H123" stroke="#f08d95" strokeWidth=".6" />
          <path d="M118 113H122V116H118Z" fill="#d2dce4" />
        </g>
      ) : (
        <g filter={paint('contact')}>
          {/* Only the outer edge of each tyre shows beneath the bodywork. */}
          <path
            d="M94 32Q93.2 32 93.2 34V45H96V32Z M146 32Q146.8 32 146.8 34V45H144V32Z M95 95H94.2V107Q94.2 109 96 109H97V95Z M145 95H145.8V107Q145.8 109 144 109H143V95Z"
            fill="#25303b"
          />
          <path
            d="M109 11C103 11 99 15 97 23C94 36 94 52 94 68L95 105C95 116 99 121 106 123Q120 125 134 123C141 121 145 116 145 105L146 68C146 52 146 36 143 23C141 15 137 11 131 11Z"
            fill={paint('silver')}
            stroke="#8194a5"
            strokeWidth=".65"
          />
          {/* Curved front bumper, lamp housings and hood shut line. */}
          <path
            d="M104 15Q120 11 136 15M100 26Q120 20 140 26"
            fill="none"
            stroke="#b1beca"
            strokeWidth=".65"
          />
          <path d="M112 13.5Q120 12.5 128 13.5" stroke="#788b9c" strokeWidth="1" fill="none" />
          <path
            d="M99 20L109 17.5L108 21Q103 24 98.5 25Z M141 20L131 17.5L132 21Q137 24 141.5 25Z"
            fill="#bfd0de"
            stroke="#a0b1c0"
            strokeWidth=".45"
          />
          <path
            d="M100 21L107 19.5M140 21L133 19.5"
            stroke="#f8fdff"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <path d="M104 27L101 38M136 27L139 38" stroke="#aebdc9" strokeWidth=".6" fill="none" />
          <path
            d="M106 26Q120 23 134 26"
            stroke="#ffffff"
            strokeWidth=".9"
            strokeOpacity=".8"
            fill="none"
          />

          {/* Glazing wraps around the tapered cabin rather than floating on the body. */}
          <path
            d="M103 40Q120 34 137 40L141 54Q120 50 99 54Z"
            fill={paint('glass')}
            stroke="#647e93"
            strokeWidth=".6"
          />
          <path
            d="M105 40Q120 36 135 40"
            stroke="#b7cfdf"
            strokeWidth=".75"
            fill="none"
            opacity=".85"
          />
          <path d="M104 42L108 51M108 41L112 50" stroke="#b2cddd" strokeWidth="1.1" opacity=".15" />
          <path
            d="M98 49L102 56L102 73L97 73Z M142 49L138 56L138 73L143 73Z M97 76H102L104 92L98 101Z M143 76H138L136 92L142 101Z"
            fill={paint('glass')}
            stroke="#7c93a6"
            strokeWidth=".45"
          />
          <path
            d="M98 57V70M142 57V70M98.5 79L99 92M141.5 79L141 92"
            stroke="#a5bdcf"
            strokeWidth=".55"
            opacity=".65"
          />
          <path
            d="M104 56Q120 52 136 56L135 89Q120 93 105 89Z"
            fill={paint('roof')}
            stroke="#bdcbd6"
            strokeWidth=".55"
          />
          <path
            d="M107 59Q120 56 133 59M107 61L108 85"
            fill="none"
            stroke="#ffffff"
            strokeWidth=".8"
            opacity=".85"
          />
          <path d="M133 61L132 85" fill="none" stroke="#b2c2ce" strokeWidth=".55" opacity=".65" />
          <path
            d="M105 93Q120 97 135 93L140 106Q120 111 100 106Z"
            fill={paint('glass')}
            stroke="#6b8296"
            strokeWidth=".55"
          />
          <path
            d="M106 96Q120 100 134 96M104 100Q120 104 136 100"
            stroke="#a2b8c9"
            strokeWidth=".4"
            fill="none"
            opacity=".35"
          />
          <path
            d="M103 112Q120 116 137 112M102 119Q120 123 138 119"
            fill="none"
            stroke="#a0b1c0"
            strokeWidth=".7"
          />
          <path
            d="M109 116Q120 118 131 116"
            stroke="#fff"
            strokeOpacity=".75"
            strokeWidth=".8"
            fill="none"
          />

          {/* Mirrors, sill highlights, door handles and restrained rear lighting. */}
          <path
            d="M95 49L91 49Q88 49 88 53L94 54Z M145 49L149 49Q152 49 152 53L146 54Z"
            fill={paint('silver')}
            stroke="#8396a7"
            strokeWidth=".6"
          />
          <path d="M89 52H93M147 52H151" stroke="#f5f9fc" strokeWidth=".7" />
          <path
            d="M96 57L97 99M144 57L143 99"
            fill="none"
            stroke="#fff"
            strokeWidth=".7"
            strokeOpacity=".8"
          />
          <path
            d="M96.5 74H99M141 74H143.5M98 94L100 93M140 93L142 94"
            stroke="#8b9eae"
            strokeWidth=".8"
            strokeLinecap="round"
          />
          <path
            d="M98 110L105 113L104 117L98 115Z M142 110L135 113L136 117L142 115Z"
            fill="#a53b4b"
            stroke="#8b3543"
            strokeWidth=".4"
          />
          <path
            d="M99 112L103 114M141 112L137 114"
            stroke="#ed8a91"
            strokeWidth=".75"
            strokeLinecap="round"
          />
          <path d="M115 120H125" stroke="#5e7284" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
