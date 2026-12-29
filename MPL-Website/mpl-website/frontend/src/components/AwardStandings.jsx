import { ChevronDown } from 'lucide-react';
import { points } from '../../../shared/awards.mjs';
import TeamCardMark from './TeamCardMark';

const mvpColumns = [
  ['battingPoints', 'Batting'], ['bowlingPoints', 'Bowling'], ['fieldingPoints', 'Fielding'], ['bonusPoints', 'Awards']
];
const fieldingColumns = [
  ['catches', 'Catches'], ['runOuts', 'Run-outs'], ['stumpings', 'Stumpings']
];

export function AwardGuide({ metric }) {
  const mvp = metric === 'mvp';
  return <details className="award-guide">
    <summary>How {mvp ? 'MVP' : 'fielding'} points work <ChevronDown size={16} aria-hidden="true" /></summary>
    <div>
      {mvp && <>
        <p><strong>Batting</strong> · {points.run} point per run. Add {points.fifty} for 50–99 runs or {points.century} for 100 or more in one innings.</p>
        <p><strong>Bowling</strong> · {points.wicket} per wicket and {points.dot} per dot ball. Add {points.fiveFor} for taking five or more wickets in one innings.</p>
      </>}
      <p><strong>Fielding</strong> · {points.catch} per catch, {points.stumping} per stumping and {points.runOut} for each fielder named in a run-out. A caught-and-bowled counts as a catch{mvp && ' and a wicket'}.</p>
      {mvp && <p><strong>Awards</strong> · {points.playerOfMatch} for each recorded Player of the Match award. Season 1 scorecards did not include these awards.</p>}
      <p>MPL adapts the ISPL grading system to completed scorecards. {mvp && 'Fan votes and nine-run shots are excluded. '}Equal points share a rank.</p>
    </div>
  </details>;
}

export function AwardHead({ metric }) {
  const columns = metric === 'mvp' ? mvpColumns : fieldingColumns;
  return <div className={'leaderboard-table-head award-grid award-grid--' + metric}>
    <span>Rank / Player</span>
    {columns.map(([key, label]) => <span key={key} className="award-stat">{label}</span>)}
    <span className="award-total">Points</span>
  </div>;
}

function calculation(count, label, rate) {
  if (!count) return null;
  return <span key={label}>{label} <b>{count} × {rate} = {count * rate}</b></span>;
}

export function AwardRow({ player, team, metric }) {
  const mvp = metric === 'mvp';
  const columns = mvp ? mvpColumns : fieldingColumns;
  const { rank, name, matches } = player;
  return <details className="award-entry">
    <summary className={`leaderboard-row leaderboard-row--rank-${rank} award-grid award-grid--${metric}`}>
      <span className="leader-player">
        <span className="leader-rank">{String(rank).padStart(2, '0')}</span>
        {team ? <TeamCardMark team={team} /> : <span className="leader-avatar">{name[0]}</span>}
        <span><strong>{name}</strong><small>{team?.name || player.role} · {matches} {matches === 1 ? 'match' : 'matches'}</small></span>
      </span>
      {columns.map(([key, label]) => <span className="award-stat" key={key}><small>{label}</small>{player[key]}</span>)}
      <strong className="award-total">{player.value} <ChevronDown size={16} aria-hidden="true" /></strong>
    </summary>
    <div className="award-calculation">
      {mvp && <>
        {calculation(player.runs, 'Runs', points.run)}
        {calculation(player.fifties, 'Fifties', points.fifty)}
        {calculation(player.centuries, 'Centuries', points.century)}
        {calculation(player.wickets, 'Wickets', points.wicket)}
        {calculation(player.dotBalls, 'Dot balls', points.dot)}
        {calculation(player.fiveFors, 'Five-wicket hauls', points.fiveFor)}
        {calculation(player.playerOfMatch, 'Player of the Match', points.playerOfMatch)}
      </>}
      {calculation(player.catches, 'Catches', points.catch)}
      {calculation(player.runOuts, 'Run-outs', points.runOut)}
      {calculation(player.stumpings, 'Stumpings', points.stumping)}
    </div>
  </details>;
}
