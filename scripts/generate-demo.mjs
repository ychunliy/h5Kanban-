import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('public/demo', { recursive: true });
const palettes = [
  ['#c4c5a8', '#485643', '#243c35', '#e7e3cf'],
  ['#a6b4a2', '#475d50', '#1c3832', '#d1d7b9'],
  ['#d2d0bd', '#8f9886', '#2b4239', '#e7dfc2'],
  ['#b4c6bb', '#698579', '#254f43', '#d3dfc9'],
  ['#c9bba1', '#7f8473', '#304339', '#e7dcc1'],
  ['#b3c0a4', '#6e815f', '#2c4935', '#e1e6cb'],
];
for (let i = 1; i <= 12; i++) {
  const [sky, mid, dark, light] = palettes[(i - 1) % palettes.length];
  const product = [3, 5, 8, 10, 12].includes(i);
  const mountain = `<path d="M-60 440L130 130 260 300 410 70 760 450Z" fill="${mid}"/><path d="M-40 470L170 280 300 420 560 220 760 430V700H-40Z" fill="${dark}"/><path d="M300 700 Q290 530 390 450 Q445 405 410 360 Q420 408 368 453 Q245 545 240 700Z" fill="${light}" opacity=".8"/><path d="M0 630L100 390 190 550 210 440 290 700H0Z" fill="${dark}" opacity=".75"/><circle cx="550" cy="125" r="45" fill="${light}" opacity=".85"/>`;
  const mount = `<ellipse cx="355" cy="564" rx="168" ry="29" fill="${dark}" opacity=".1"/><g transform="translate(350 340) rotate(${i % 2 ? -22 : 18})"><path d="M-22 100H22V220H-22Z" fill="${dark}"/><rect x="-100" y="-155" width="200" height="325" rx="28" fill="${dark}"/><rect x="-85" y="-140" width="170" height="295" rx="19" fill="${mid}"/><path d="M-85 45L-15-35 20 10 85-65V155H-85Z" fill="${light}" opacity=".65"/><rect x="-40" y="-131" width="80" height="9" rx="5" fill="${dark}"/><path d="M-130-35H-100V50H-130Q-148 50-148 30V-15Q-148-35-130-35ZM100-35H130Q148-35 148-15V30Q148 50 130 50H100Z" fill="${dark}"/><circle cx="0" cy="215" r="35" fill="${mid}"/><circle cx="0" cy="215" r="15" fill="${dark}"/></g><path d="M120 130V100H150M550 100H580V130M120 550V580H150M550 580H580V550" stroke="${dark}" stroke-width="1" fill="none" opacity=".35"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="700" viewBox="0 0 700 700"><defs><linearGradient id="bg" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="${light}"/></linearGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".08"/></feComponentTransfer><feBlend in="SourceGraphic" mode="multiply"/></filter></defs><g filter="url(#grain)"><path fill="url(#bg)" d="M0 0H700V700H0Z"/>${product ? mount : mountain}<text x="38" y="55" font-family="Arial,sans-serif" font-size="12" fill="${dark}" letter-spacing="4">GRXPLORE / ${product ? 'PRODUCT' : 'EXPLORE'}</text><text x="38" y="655" font-family="Arial,sans-serif" font-size="9" fill="${product ? dark : light}" letter-spacing="3">CREATIVE COLLECTION · DEMO ${String(i).padStart(2, '0')}</text><path d="M630 45h25m-12-12v25" stroke="${dark}" stroke-width="1"/></g></svg>`;
  writeFileSync(`public/demo/demo-${String(i).padStart(2, '0')}.svg`, svg);
}
console.log('Generated 12 clearly labelled demo covers.');
