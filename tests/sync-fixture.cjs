// Deliberately tiny fictional game. Five players per side, a made two
// each period and one extra home free throw in the final period.
function fixture(id=22609001,ot=0) {
  const n=4+ot, minutes=48+5*ot;
  const schedule={game_id:String(id).padStart(10,'0'),game_date:'2026-12-30',away_team_id:1610612737,
    home_team_id:1610612738,away_pts:2*n,home_pts:2*n+1,away_wl:'L',home_wl:'W'};
  const team=[], player=[], roster=[], events=[], lineup={};
  for (const h of [0,1]) {
    const side=h?'home':'away', team_id=1610612737+h;
    const common={game_id:id,team_id,side};
    const stats={...common,minutes:5*minutes+':00',points:2*n+h,rebounds_total:0,assists:0,steals:0,blocks:0,
      field_goals_made:n,field_goals_attempted:n,three_pointers_made:0,three_pointers_attempted:0,
      free_throws_made:h,free_throws_attempted:h,rebounds_offensive:0,rebounds_defensive:0,turnovers:0,
      fouls_personal:0,plus_minus_points:h?1:-1};
    team.push(stats);
    for (let i=1;i<=5;i++) {
      const p=9000000+10*h+i;
      lineup[(h?'def':'off')+'_player_'+i]=p;
      player.push({...stats,minutes:minutes+':00',person_id:p,first_name:'Test',family_name:'Player'+p,
        position:'G',jersey_num:String(i),...(i===1?{}:{points:0,field_goals_made:0,field_goals_attempted:0,
          free_throws_made:0,free_throws_attempted:0})});
    }
    roster.push({...common,player_id:9000020+h,first_name:'Test',last_name:'Reserve'+h});
  }
  for (let q=1;q<=n;q++) {
    const common={game_id:id,period:q,person_id:0};
    events.push({...common,...lineup,is_period:true,sub_type:'start',seconds_remaining:q>4?300:720});
    for (const p of [9000001,9000011]) events.push({...common,person_id:p,is_field_goal:1,shot_value:2,
      shot_result:'Made',seconds_remaining:200});
    if (q===n) events.push({...common,person_id:9000011,is_free_throw:true,description:'Made',seconds_remaining:1});
    events.push({...common,is_period:true,sub_type:'end',score_home:2*q+Number(q===n),score_away:2*q,seconds_remaining:0});
  }
  return {id,schedule,team,player,roster,events};
}
module.exports=fixture;
