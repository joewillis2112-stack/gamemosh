// Three kinds of player for pixel/bots.mjs. Each gets the labels on screen and returns the one it picks.
const at = (l, s) => l.findIndex(x => x.startsWith(s));
function player({ buy, forage = 0, medicine = false, river = 'Float', rest = false }) {
  return r => {
    let shopped = false, bought = {}, visited = 0, gave = 0, foraged = 0, asked = false;
    return (l, o) => {
      if (at(l, 'Set out') >= 0) return at(l, 'Set out'); if (at(l, 'Start again') >= 0) return at(l, 'Start again');
      if (at(l, 'Lamp oil') >= 0) { for (const [g, n] of buy) { const i = at(l, g); if (i >= 0 && !o[i].off && (bought[g] || 0) < n) { bought[g] = (bought[g] || 0) + 1; return i; } } shopped = true; return l.length - 1; }
      if (at(l, 'The shop') >= 0) { if (!shopped) { bought = {}; return 0; } if (rest && !o[2].off && !asked) { asked = true; return 2; } shopped = asked = false; return 3; }
      if (at(l, 'Travel on') >= 0) { if (medicine && gave === 0 && r() < .15) { gave = 1; return 3; } gave = 0; if (r() < forage) return 2; return 0; }
      if (at(l, 'Pace') >= 0) { const i = at(l, 'Give'); if (gave === 1 && !o[i].off) { gave = 2; return i; } return l.length - 1; }
      if (at(l, 'Wade') >= 0) return river === 'Float' ? (o[2].off ? 1 : 2) : 0;
      const ok = o.map((x, i) => i).filter(i => !o[i].off); return river === 'Float' ? ok[0] : ok[Math.floor(r() * ok.length)];
    };
  };
}
export const PLAYERS = {
  careful: player({ buy: [['Lamp oil', 6], ['Food', 5], ['Spare', 1], ['Medicine', 1]], forage: .22, medicine: true, rest: true }),
  casual: player({ buy: [['Food', 6], ['Lamp oil', 4], ['Spare', 1]], forage: .1, medicine: true }),
  reckless: player({ buy: [['Food', 3]], forage: .02, river: 'Wade' }),
};
