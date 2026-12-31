#!/bin/sh
# Optional: reproduce the checked-in offline reader. Not part of normal builds.
set -eu
dest=$(cd "$(dirname "$0")/.." && pwd)/vendor/parquet.js
work=$(mktemp -d)
echo "Temporary build directory: $work"
cd "$work"
npm install --prefix "$work" --ignore-scripts --no-fund --no-audit hyparquet@1.35.4 fzstd@0.1.1 esbuild@0.28.2
cat > reader.mjs <<'JS'
export {parquetReadObjects,parquetMetadata} from 'hyparquet';
export {decompress} from 'fzstd';
JS
node_modules/.bin/esbuild reader.mjs --bundle --minify --global-name=Parquet --outfile=reader.js
{
  echo '/* hyparquet 1.35.4 (Hyperparam)'
  cat node_modules/hyparquet/LICENSE*
  echo 'fzstd 0.1.1'
  cat node_modules/fzstd/LICENSE*
  echo ' */'
  cat reader.js
} > packaged.js
cp packaged.js "$dest"
