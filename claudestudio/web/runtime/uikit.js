// Claude Studio's own look for everything the engine draws itself (prompts, notifications, the player list, the
// hotbar, touch controls, the menu): RESEARCH.md §1, "Claude Studio must not look like Roblox". Roblox's APIs and
// behaviour are matched elsewhere; none of this copies Roblox's CoreGui art, layout or fonts.
// - Type: Lexend (SIL OFL 1.1, assets/fonts/Lexend.woff2), a variable face, 400 to 700 used. Not one of Roblox's fonts.
// - Colour: warm paper cards (cream) with ink text, a coral accent for keys, progress and the selected thing, teal for
//   positive things; dark-mode-free on purpose (the 3D scene is the dark part).
// - Shape: 14 px rounded cards with a soft drop shadow and a hairline; badges are rounded squares, buttons pills.
export const UI = {
  font: "'Lexend', 'Nunito', system-ui, sans-serif",
  paper: 'rgba(251, 246, 236, 0.97)', paperSolid: '#FBF6EC', ink: '#2A2420', muted: '#857A6E', line: 'rgba(42, 36, 32, 0.12)',
  accent: '#E36B45', accentDark: '#B9502F', accentSoft: 'rgba(227, 107, 69, 0.16)', teal: '#2B8C82',
  radius: 14, radiusSmall: 9,
  shadow: '0 6px 18px rgba(20, 14, 8, 0.28), 0 0 0 1px rgba(42, 36, 32, 0.12)',
};

let injected = false;
/** The font face and the shared classes, once per page. `base`: where assets/ is (the page's own folder by default). */
export function injectKit(base = '../') {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const st = document.createElement('style');
  st.textContent = `@font-face{font-family:'Lexend';src:url('${base}assets/fonts/Lexend.woff2') format('woff2');font-weight:100 900;font-display:block}
.cs-ui{font-family:${UI.font};color:${UI.ink};box-sizing:border-box;-webkit-font-smoothing:antialiased}
.cs-ui-card{background:${UI.paper};border-radius:${UI.radius}px;box-shadow:${UI.shadow}}
.cs-ui-badge{display:flex;align-items:center;justify-content:center;border-radius:${UI.radiusSmall}px;background:${UI.accent};color:#fff;font-weight:600}
.cs-ui-pill{border:none;border-radius:999px;font-family:${UI.font};font-weight:600;cursor:pointer}`;
  document.head.appendChild(st);
}
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
