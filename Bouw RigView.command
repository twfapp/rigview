#!/bin/bash
# Dubbelklik: haalt de nieuwste RigView van GitHub, bouwt en ondertekent de Mac-app en zet hem klaar in Updates.
# RigView installeert hem daarna zelf. Shows, Bouwschemas, Exports, Back-ups en _to_delete worden niet aangeraakt.
# Alles staat in main(), zodat bash dit bestand helemaal gelezen heeft voordat git het kan vervangen.
fout() { echo; echo "✗ MISLUKT: $1"; echo "Maak een foto van dit venster en stuur die naar Claude."; exit 1; }
main() {
  cd "$(dirname "$0")" || exit 1
  local n; for n in "$HOME"/.rigview-node/node-*/bin; do [ -x "$n/node" ] && PATH="$n:$PATH"; done
  export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
  command -v node >/dev/null || fout "Node niet gevonden"
  [ -d .git ] || fout "dit is niet de rigview-map"

  echo "1/5  Nieuwste versie ophalen..."
  git fetch origin main || fout "GitHub niet bereikbaar"
  # eigen wijzigingen in de code eerst veilig wegzetten (terughalen kan met: git stash list)
  git diff --quiet HEAD || git stash push -q -m "voor bouwen $(date '+%Y-%m-%d %H.%M')" || fout "wijzigingen wegzetten"
  git checkout -q -f -B main origin/main || fout "code bijwerken"
  local v; v=$(node -p "require('./package.json').version") || fout "versie lezen"
  local zip="RigView-$v-x64.zip"
  echo "     versie $v"

  echo "2/5  Onderdelen controleren..."
  npm ls --depth=0 >/dev/null 2>&1 || npm ci --no-audit --no-fund || fout "onderdelen installeren"
  echo "3/5  Testen..."
  npm test >/tmp/rigview-test.log 2>&1 || { tail -30 /tmp/rigview-test.log; fout "test"; }
  echo "4/5  App bouwen en ondertekenen (duurt even)..."
  npm run pack:mac-intel || fout "bouwen of ondertekenen"
  codesign --verify --deep release/RigView-darwin-x64/RigView.app || fout "handtekening klopt niet"
  echo "5/5  Klaarzetten..."
  rm -f "release/$zip"
  (cd release/RigView-darwin-x64 && zip -qry "../$zip" RigView.app) || fout "inpakken"
  mkdir -p Updates
  # eerst onder een andere naam: RigView kijkt elke 30 s en mag geen half bestand pakken
  cp "release/$zip" "Updates/.$zip.tmp" && mv -f "Updates/.$zip.tmp" "Updates/$zip" || fout "klaarzetten in Updates"
  echo; echo "✓ KLAAR: RigView $v staat klaar."
  if pgrep -xq RigView; then echo "  RigView staat nog open: sla je show op en klik op de melding 'bijwerken', of sluit en open RigView."
  else open -a RigView; echo "  RigView gaat nu open en werkt zichzelf bij."; fi
}
main "$@"; exit
