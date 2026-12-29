// Per-innings milestones. The century bonus replaces the fifty bonus.
// MPL records neither ISPL nine-run hits nor fan votes.
export const points = Object.freeze({
  run: 1, fifty: 10, century: 25, wicket: 20, dot: 2, fiveFor: 30,
  catch: 10, runOut: 15, stumping: 15, playerOfMatch: 30
});

export function awardPoints(stats) {
  const battingPoints = stats.runs * points.run + stats.fifties * points.fifty + stats.centuries * points.century;
  const bowlingPoints = stats.wickets * points.wicket + stats.dotBalls * points.dot + stats.fiveFors * points.fiveFor;
  const fieldingPoints = stats.catches * points.catch + stats.runOuts * points.runOut + stats.stumpings * points.stumping;
  const bonusPoints = stats.playerOfMatch * points.playerOfMatch;
  return {
    battingPoints, bowlingPoints, fieldingPoints, bonusPoints,
    mvpPoints: battingPoints + bowlingPoints + fieldingPoints + bonusPoints
  };
}
