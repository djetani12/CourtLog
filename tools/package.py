"""Assemble a single double-clickable HTML file. No build dependencies."""
import base64
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]


def text(name):
    return (root/name).read_text(encoding='utf-8')


def payload(name):
    return base64.b64encode((root/name).read_bytes()).decode('ascii')


def main(target):
    html = text('index.html')
    css = text('style.css')
    for font in ('media/inter.woff2', 'media/extended.woff2'):
        css = css.replace(font, 'data:font/woff2;base64,'+payload(font))
    css += '\n/* '+text('media/OFL.txt')+' */'
    html = html.replace('media/mark.svg', 'data:image/svg+xml;base64,'+payload('media/mark.svg'))
    html = html.replace('<link rel="stylesheet" href="style.css">','<style>\n'+css+'\n</style>')
    archive = {'meta':json.loads(text('data/index.json')), 'pictures':json.loads(text('media/photos.json')),
               'absences':json.loads(text('data/absences.json')), 'teams':json.loads(text('data/teams.json')),
               'reserves':json.loads(text('data/reserves.json')), 'logs':{}, 'assets':{}}
    archive['recent'] = json.loads(text('data/recent.json'))
    assert archive['recent']['through'] == archive['meta']['through']
    for group in range(archive['meta']['parts']):
        archive['logs'].update(json.loads(text(f'data/{group}.json')))
    for name in sorted((root/'media').glob('*/*')):
        if name.suffix in ('.svg','.png'):
            archive['assets'][name.relative_to(root).as_posix()] = payload(name)
    assert len(archive['meta']['players']) == len(archive['logs'])
    embedded = json.dumps(archive, separators=(',',':')).replace('<',r'\u003c')
    # Leave the period shards inert on the homepage and while searching logs.
    html = html.replace('<script src="center.js"></script>',
                        '<script type="application/json" id="seasonIndex">'+text('data/coverage.json')+
                        '</script>\n<script src="center.js"></script>')
    shards = []
    for part in range(64):
        data = text(f'data/games/{part}.json')
        assert '<' not in data and json.loads(data)
        shards.append(f'<script type="application/json" id="games-{part}">{data}</script>')
    worker = '\n'.join(text(name) for name in ('vendor/parquet.js','periods.js','feed-worker.js'))
    assert '</script' not in worker.lower()
    html = html.replace('<script src="updates.js"></script>',
                        '<script type="text/plain" id="feedWorker">'+worker+'</script>\n<script src="updates.js"></script>')
    for module in ('stats.js','periods.js','updates.js','archive.js','game.js','center.js','app.js'):
        code = '<script>\n'+text(module)+'\n</script>'
        if module == 'archive.js':
            code = '\n'.join(shards)+'\n<script type="application/json" id="archive">'+embedded+'</script>\n'+code
        html = html.replace(f'<script src="{module}"></script>',code)
    target.write_text(html,encoding='utf-8')
    print(target, target.stat().st_size, 'bytes')


if __name__ == '__main__':
    main(Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/'CourtLog.html')
