import { test } from 'node:test';
import assert from 'node:assert/strict';
import { replay, active, overs, breakdown } from '../shared/scoring.mjs';

const teams = ['A','B'].map(id=>({id,name:id,players:[1,2,3,4].map(v=>id+v),keeper:id+4,reserves:[id+5]}));
const setup = { teams, names:Object.fromEntries(teams.flatMap(t=>[...t.players,...t.reserves]).map(p=>[p,p])),
  id:'game', toss:'A', decision:'bat', overs:2, per:6, cap:1, wickets:3, subs:true, freeHit:true, tie:'Tie' };
const open = {kind:'open',striker:'A1',partner:'A2',bowler:'B1'};
const chase = {kind:'open',striker:'B1',partner:'B2',bowler:'A1'};
const ball = (runs=0,extra='',rest={})=>({kind:'ball',runs,extra,...rest});
const game = (events,patch={})=>replay({...setup,...patch},[open,...events]);
const example = [ball(1),ball(0,'wide'),ball(4,'noBall',{boundary:true}),ball(),ball(2),ball(1,'legBye'),ball(),ball()];
test('MPL acceptance over, correction and undo',()=>{
  const i=active(game(example));
  assert.deepEqual([i.runs,i.wickets,overs(i.balls),i.bat.A1.runs+i.bat.A2.runs,i.bowl.B1.runs,i.striker],[10,0,'1.0',7,9,'A2']);
  const revised=active(game(example.with(4,ball(4,'',{boundary:true}))));
  assert.deepEqual([revised.runs,revised.bowl.B1.runs,revised.bat.A2.fours],[12,11,2]);
  const undo=active(game(example.slice(0,-1)));
  assert.deepEqual([overs(undo.balls),undo.striker],['0.5','A1']);
  assert.throws(()=>game([...example,{kind:'bowler',bowler:'B1'}]));
  assert.equal(active(game([...example,{kind:'bowler',bowler:'B2'}])).bowler,'B2');
});
test('extras, change of ends, short runs and free hits',()=>{
  const i=active(game([ball(1,'wide'),ball(2,'noBall',{by:'bye'}),ball(0,'wide')]));
  assert.deepEqual([i.runs,i.striker,i.balls,i.extras.byes,i.bowl.B1.runs,i.free],[6,'A2',0,2,4,true]);
  assert.equal(breakdown(ball(0,'wide',{noBall:true})).wides,0);
  assert.equal(active(game([ball(2,'',{short:1,overthrow:4})])).striker,'A1');
  for (const method of ['Caught','Bowled','LBW','Stumped','Hit wicket']) {
    assert.throws(()=>game([ball(0,'noBall'),ball(0,'wide'),ball(0,'',{method,next:'A3'})]),/Invalid dismissal/);
  }
  assert.throws(()=>game([ball(1,'wide',{method:'Bowled'})]));
  assert.equal(active(game([ball(0,'noBall'),ball()])).free,false);
});
test('dismissals, end of over, fielding, retirement, substitution and return',()=>{
  for (const end of ['striker','partner']) {
    const i=active(game([ball(1,'',{method:'Run out',dismissed:'A2',end,next:'A3',fielders:['B1','B3']})]));
    assert.equal(i[end],'A3'); assert.equal(i.bowl.B1.wickets,0); assert.equal(i.field.B3.runOuts,1);
  }
  const st=active(game([ball(0,'wide',{method:'Stumped',next:'A3'})]));
  assert.deepEqual([st.balls,st.field.B4.stumpings,st.bowl.B1.wickets],[0,1,1]);
  const catchBall=ball(0,'',{method:'Caught',fielders:['B2'],next:'A3'});
  assert.equal(active(game([...Array(5).fill(ball()),catchBall])).striker,'A2');
  const retired=active(game([ball(0,'',{method:'Retired hurt',next:'A3'}),{...catchBall,next:'A1'}]));
  assert.deepEqual([retired.wickets,retired.balls,retired.striker],[1,1,'A1']);
  assert.equal(active(game([{kind:'sub',out:'A1',next:'A5',note:'Injury'}])).striker,'A5');
  assert.equal(active(game([ball(0,'',{method:'Retired out',next:'A3'})])).wickets,1);
  assert.equal(active(game([ball(0,'',{method:'Timed out',incoming:'A3'})])).balls,0);
});
test('innings, winning wide, review, ties, Super Overs and manual target',()=>{
  const config={per:1,overs:1};
  const win=game([ball(),chase,ball(0,'wide')],config);
  assert.deepEqual([win.winner,win.phase,active(win).balls],['B','review',0]);
  assert.throws(()=>game([ball(),chase,ball(0,'wide'),ball()],config));
  assert.equal(game([ball(),chase,ball()],config).result,'Match tied');
  const so=game([ball(),chase,ball(),chase,ball(1),open,ball()],{...config,tie:'Super Over'});
  assert.equal(so.winner,'B'); assert.equal(so.innings.length,4);
  assert.equal(game([ball(2),chase,{kind:'revise',target:1,note:'Rain'},ball(1)],config).winner,'B');
  assert.equal(game([ball(0,'',{method:'Bowled'})],{wickets:1}).phase,'break');
});
test('non-ball events and match interruptions',()=>{
  const pause={kind:'pause',note:'Drinks'};
  assert.throws(()=>game([pause,ball()]));
  const s=game([pause,{kind:'resume'},{kind:'dead'},{kind:'penalty',runs:5,note:'Umpire'},
    {kind:'bowler',bowler:'B3',note:'Injury'},{kind:'swap'},{kind:'revise',overs:1,note:'Rain'}]);
  const i=active(s);
  assert.deepEqual([i.striker,i.bowler,i.runs,i.balls,i.max],['A2','B3',5,0,6]);
  assert.equal(game([{kind:'end',result:'Abandoned',note:'Rain'}]).phase,'review');
});
