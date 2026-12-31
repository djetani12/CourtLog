"""Cache public SportsDataverse releases outside the project, one season at a time."""
import subprocess
import sys
import time
from pathlib import Path

from build_games import read

BASE = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/'


def fetch(folder, tag, remote, local=None):
    path = folder/(local or remote)
    if path.exists():
        return
    print('Downloading',remote,flush=True)
    temp = path.with_suffix('.part')
    subprocess.run(['curl','-fsSL','--connect-timeout','10','--max-time','120','--retry','2',
                    BASE+tag+'/'+remote,'-o',temp],check=True)
    temp.replace(path)
    time.sleep(0.5)


def main(folder):
    folder.mkdir(exist_ok=True,parents=True)
    date = read('index')['through']
    last = date//10000+int(date%10000>=1001)
    for year in range(1997,last+1):
        fetch(folder,'nba_game_stints',f'nba_game_stints_{year}.csv')
        fetch(folder,'nba_stats_officials',f'officials_{year}.csv')
        if year>=2016:
            for kind in ('referee_assignments','game_rotations'):
                fetch(folder,'nba_stats_'+kind,f'{kind}_{year}.csv')
        if year>=2002:
            fetch(folder,'espn_nba_schedules',f'nba_schedule_{year}.csv',f'espn_{year}.csv')
    fetch(folder,'nba_stats_pbp',f'nba_play_by_play_{last}.csv.gz','pbp.gz')


if __name__=='__main__':
    main(Path(sys.argv[1]))
