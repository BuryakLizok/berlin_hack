// Flame origins sit on the wicks inside the four painted bank lanterns.
export const bankLamps = [[76, 289, 1.64, -.8], [323, 289, 1.92, -1.4], [648, 289, 1.78, -.5], [912, 289, 2.13, -1.9]];

export function belfryLights() {
  return `<defs>
    <radialGradient id="belfry-lamp-bloom"><stop stop-color="#ffe1a0" stop-opacity=".68"/><stop offset=".27" stop-color="#ffbf63" stop-opacity=".51"/><stop offset=".65" stop-color="#e17a32" stop-opacity=".17"/><stop offset="1" stop-color="#ec943a" stop-opacity="0"/></radialGradient>
  </defs>
  <style>
    @media (prefers-reduced-motion:no-preference) {
      .belfry-flame {animation:belfry-wick var(--burn) var(--phase) ease-in-out infinite alternate}
      .belfry-glow {animation:belfry-bloom calc(var(--burn) * 1.7) var(--phase) ease-in-out infinite alternate}
      @keyframes belfry-wick {
        0%,66% {transform:scale(.87,1.12) skewX(-9deg)}
        27% {transform:scale(1.12,.77) skewX(12deg);opacity:.77}
        48%,100% {transform:scale(.93,1.04) skewX(4deg);opacity:1}
      }
      @keyframes belfry-bloom {0%,69% {opacity:.66;transform:scale(.94)} 36%,100% {opacity:.94;transform:scale(1.06)}}
    }
  </style>
  ${bankLamps.map(([x,y,period,phase]) => `<g transform="translate(${x} ${y})" style="--phase:${phase}s;--burn:${period}s">
    <g class="belfry-glow" opacity=".82" fill="url(#belfry-lamp-bloom)">
      <ellipse cy="-5" rx="59" ry="46" opacity=".62"/>
      <ellipse cy="-3" rx="15" ry="18" opacity=".77"/>
      <ellipse cy="10" rx="58" ry="6.4"/>
      <ellipse cy="10" rx="28" ry="2.1" opacity=".85"/>
    </g>
    <g class="belfry-flame"><path d="M-1.7.8Q-2.7-.8-.8-3.6l.5-2.8q2.9 3.8 2 6.3Q1 2-1.7.8Z" fill="#ffcb6c"/><path d="M-.8.5q-.3-1.6 1-3.4Q1.2-.5.5.7Z" fill="#fff4bd"/></g>
  </g>`).join('')}`;
}
