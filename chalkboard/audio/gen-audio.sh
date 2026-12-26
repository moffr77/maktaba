#!/usr/bin/env bash
# يولّد ١٩ مقطع صوتي (Charon) من audio/lines.txt ويحوّلها mp3 64k مونو
# التشغيل: من الـtools box حيث `tools` شغال، لأن speak مش متاح لغير الـmain agent.
set -u
BASE="$(cd "$(dirname "$0")" && pwd)"
OUT="$BASE"
INSTR='Egyptian Arabic, Cairene dialect, adult male teacher in his thirties. Warm, confident, conversational, like a private tutor explaining to one student. Natural Egyptian pronunciation, not formal Modern Standard Arabic. Moderate pace, clear science terms.'
CSV="$OUT/durations.csv"; : > "$CSV"; echo "lesson,step,seconds,bytes" >> "$CSV"

while IFS='|' read -r lesson n text; do
  [ -z "${lesson:-}" ] && continue
  dir="$OUT/$lesson"; mkdir -p "$dir"
  wav="$dir/$n.wav"; mp3="$dir/$n.mp3"

  if [ -s "$mp3" ]; then
    d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$mp3")
    echo "$lesson,$n,$d,$(stat -c%s "$mp3")" >> "$CSV"; echo "skip $lesson/$n"; continue
  fi

  got=""
  for try in 1 2 3 4; do
    # speak بيرجّع JSON فيه مسار الملف — بنجرّب الأسماء المحتملة
    j=$(tools speak --voice Charon --text "$text" --instructions "$INSTR" --json 2>/dev/null)
    got=$(printf '%s' "$j" | jq -r '.path // .file_path // .file // .audio_path // empty' 2>/dev/null)
    [ -n "$got" ] && [ -s "$got" ] && break
    echo "  retry $try for $lesson/$n (rate limit?)"; sleep 5
  done
  if [ -z "$got" ] || [ ! -s "$got" ]; then echo "FAIL $lesson/$n" >> "$OUT/failed.txt"; continue; fi

  cp "$got" "$wav"
  ffmpeg -y -loglevel error -i "$wav" -codec:a libmp3lame -b:a 64k -ac 1 -ar 24000 "$mp3" || { echo "FAIL-ffmpeg $lesson/$n" >> "$OUT/failed.txt"; continue; }
  rm -f "$wav"
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$mp3")
  echo "$lesson,$n,$d,$(stat -c%s "$mp3")" >> "$CSV"; echo "ok $lesson/$n ${d}s"
  sleep 4
done < "$OUT/lines.txt"
echo "خلص. النتايج في $CSV"
