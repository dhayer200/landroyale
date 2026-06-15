// Glicko-2 rating system implementation
// Reference: http://www.glicko.net/glicko/glicko2.pdf

const SCALE = 173.7178;
const TAU = 0.5; // system volatility constant

export interface GlickoPlayer {
  rating: number;       // default 1500
  rd: number;           // default 350
  volatility: number;   // default 0.06
}

export const DEFAULT_RATING: GlickoPlayer = { rating: 1500, rd: 350, volatility: 0.06 };

function toGlicko2(p: GlickoPlayer) {
  return { mu: (p.rating - 1500) / SCALE, phi: p.rd / SCALE, sigma: p.volatility };
}

function fromGlicko2(mu: number, phi: number, sigma: number): GlickoPlayer {
  return { rating: Math.round(SCALE * mu + 1500), rd: Math.round(SCALE * phi), volatility: sigma };
}

function g(phi: number) {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function E(mu: number, muJ: number, phiJ: number) {
  return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));
}

function newVolatility(phi: number, _mu: number, sigma: number, delta: number, v: number): number {
  const a = Math.log(sigma * sigma);
  const epsilon = 0.000001;

  function f(x: number) {
    const ex = Math.exp(x);
    const d2 = phi * phi + v + ex;
    return (ex * (delta * delta - d2)) / (2 * d2 * d2) - (x - a) / (TAU * TAU);
  }

  let A = a;
  let B = delta * delta > phi * phi + v
    ? Math.log(delta * delta - phi * phi - v)
    : (() => { let k = 1; while (f(a - k * TAU) < 0) k++; return a - k * TAU; })();

  let fA = f(A), fB = f(B);
  while (Math.abs(B - A) > epsilon) {
    const C = A + (A - B) * fA / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else { fA /= 2; }
    B = C; fB = fC;
  }
  return Math.exp(A / 2);
}

// Update one player's rating given a list of opponents and scores (1=win, 0.5=draw, 0=loss)
export function updateRating(
  player: GlickoPlayer,
  opponents: GlickoPlayer[],
  scores: number[],    // same length as opponents
): GlickoPlayer {
  if (opponents.length === 0) return player;

  const { mu, phi, sigma } = toGlicko2(player);
  const opps = opponents.map(toGlicko2);

  // Compute v
  const v = 1 / opps.reduce((sum, opp, _i) => {
    const gPhi = g(opp.phi);
    const eVal = E(mu, opp.mu, opp.phi);
    return sum + gPhi * gPhi * eVal * (1 - eVal);
  }, 0);

  // Compute delta
  const delta = v * opps.reduce((sum, opp, i) => {
    const gPhi = g(opp.phi);
    const eVal = E(mu, opp.mu, opp.phi);
    return sum + gPhi * (scores[i] - eVal);
  }, 0);

  const sigmaPrime = newVolatility(phi, mu, sigma, delta, v);
  const phiStar = Math.sqrt(phi * phi + sigmaPrime * sigmaPrime);
  const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muPrime = mu + phiPrime * phiPrime * opps.reduce((sum, opp, i) => {
    return sum + g(opp.phi) * (scores[i] - E(mu, opp.mu, opp.phi));
  }, 0);

  return fromGlicko2(muPrime, phiPrime, sigmaPrime);
}

// FFA placement scoring: treat each pair as a 1v1
// Returns an array of updated ratings in same order as input
export function updateFFARatings(
  players: GlickoPlayer[],
  placements: number[],  // 0=1st, 1=2nd, 2=3rd, 3=4th (lower = better)
): GlickoPlayer[] {
  return players.map((player, i) => {
    const opponents: GlickoPlayer[] = [];
    const scores: number[] = [];
    for (let j = 0; j < players.length; j++) {
      if (i === j) continue;
      opponents.push(players[j]);
      // Win against everyone you placed above; lose to everyone who placed above you
      scores.push(placements[i] < placements[j] ? 1 : placements[i] === placements[j] ? 0.5 : 0);
    }
    return updateRating(player, opponents, scores);
  });
}
