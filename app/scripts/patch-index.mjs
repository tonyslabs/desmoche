// Posprocesa dist/index.html para celulares: viewport, tema, iconos, manifiesto (instalable) y estilos táctiles.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../dist/index.html', import.meta.url);
let html = readFileSync(file, 'utf8');

const head = `
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#0F3D2E" />
    <meta name="color-scheme" content="dark" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Desmoche" />
    <meta name="description" content="Desmoche, el juego de cartas nicaragüense, en línea con tus amigos." />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />`;

const css = `
    <style id="desmoche-mobile">
      html, body { background: #0F3D2E; overflow: hidden; overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
      /* alto real en celulares (la barra del navegador sube y baja) y áreas seguras (notch / barra de gestos) */
      html, body, #root { height: 100%; height: 100dvh; }
      body { padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); box-sizing: border-box; }
      * { -webkit-tap-highlight-color: transparent; }
      /* nada de selección de texto ni menú de mantener pulsado sobre las cartas, pero sí en los campos de texto */
      body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }
      input, textarea { -webkit-user-select: text; user-select: text; }
    </style>`;

html = html.replace(/<title>.*?<\/title>/, '<title>Desmoche</title>');
html = html.replace(/<meta name="viewport"[^>]*>/, '');
html = html.replace('<html lang="en">', '<html lang="es">');
html = html.replace('</head>', head + css + '\n  </head>');
writeFileSync(file, html);
console.log('index.html listo para celulares');
