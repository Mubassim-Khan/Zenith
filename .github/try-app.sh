#!/usr/bin/env bash
# Opens the app on the running emulator, visits its screens, and fails if it crashed. Pictures and the log land in shots/.
set -u
APP=app.zenith.sky; mkdir -p shots; bad=0; seen=""
# with animations running the screen reader below never finds the screen still, and reads nothing
for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $k 0; done
# the emulator's own home screen can freeze while it starts, and its message would cover the app (freezes of the app itself are looked for in the log)
adb shell settings put global hide_error_dialogs 1
sleep 60
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1
calm() { grep -q "responding" shots/ui.xml || return 1; set -- $(grep -oE 'text="Wait"[^>]*bounds="[^"]*"' shots/ui.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9' ' '); [ -n "${4:-}" ] && adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)); sleep 3; }
read_screen() { read_once; calm && read_once; return 0; }
read_once() { rm -f shots/ui.xml; for _ in 1 2 3; do adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml shots/ui.xml >/dev/null 2>&1 && return 0; sleep 3; done; echo '<none/>' > shots/ui.xml; return 1; }
words() { grep -oE ' (text|content-desc)="[^"]{2,}"' shots/ui.xml | sed -E 's/^ [a-z-]+="//; s/"$//' | awk '!s[$0]++' | head -14 | tr '\n' '|' | cut -c1-260; }
adb install -r "$1" || exit 1
adb shell pm grant $APP android.permission.ACCESS_FINE_LOCATION
adb shell pm grant $APP android.permission.ACCESS_COARSE_LOCATION
adb shell pm grant $APP android.permission.CAMERA
adb shell pm grant $APP android.permission.POST_NOTIFICATIONS
adb shell pm grant $APP android.permission.ACTIVITY_RECOGNITION
adb shell settings put secure location_mode 3
( while true; do adb emu geo fix -0.1276 51.5072; sleep 2; done ) >/dev/null 2>&1 &
place=$!
adb logcat -c
adb shell monkey -p $APP -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 45
first=$(adb shell pidof $APP)
[ -n "$first" ] || { echo "::error::the app did not start"; bad=1; }
# past the welcome pages, or every other screen would lead back to them
read_screen; seen="start: $(words)"
at=$(grep -oiE 'text="Skip"[^>]*bounds="[^"]*"' shots/ui.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9' ' ' | head -1)
if [ -n "$at" ]; then set -- $at; adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)); sleep 20
else echo "::error::no Skip button on the welcome page"; bad=1; fi
adb exec-out screencap -p > shots/00-start.png
press() { read_screen; set -- "$1" $(grep -oE "(text|content-desc)=\"$1\"[^>]*bounds=\"[^\"]*\"" shots/ui.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | head -1 | tr -c '0-9' ' ')
  [ -n "${5:-}" ] || { echo "::error::no '$1' to press"; bad=1; return; }; adb shell input tap $((($2 + $4) / 2)) $((($3 + $5) / 2)); }
# does the phone's own location reach the app?
sleep 40; read_screen
if grep -qi "locating" shots/ui.xml; then gps="the app is still locating"; else gps="the app has a place: $(words)"; fi
echo "::notice::location: $gps%0A$(adb shell dumpsys location | grep -iE 'last location|last coarse' | cut -c1-140 | sort -u | head -6 | tr '\n' '~' | sed 's/~/%0A/g')"
# whatever the answer, the screens below need a place
adb shell am start -W -a android.intent.action.VIEW -d "zenith:///settings/location" $APP >/dev/null; sleep 6
press 'Latitude'; sleep 1; adb shell input text 48.8566; press 'Longitude'; sleep 1; adb shell input text 2.3522; adb shell input keyevent 111; sleep 2
press 'Use these'; sleep 15
n=1
for p in '' sky earth almanac launches passport recap darker observe share settings ar; do
  adb shell am start -W -a android.intent.action.VIEW -d "zenith:///$p" $APP >/dev/null
  sleep 12
  adb exec-out screencap -p > "shots/$(printf %02d $n)-${p:-tonight}.png"
  read_screen; seen="$seen%0A${p:-tonight}: $(words)"
  now=$(adb shell pidof $APP)
  if [ -z "$now" ] || [ "$now" != "$first" ]; then echo "::error::the app stopped on '${p:-tonight}'"; bad=1; first=$now; fi
  n=$((n + 1))
done
# the live map, which draws on the graphics chip: the globe, then the buildings
adb shell am start -W -a android.intent.action.VIEW -d "zenith:///earth" $APP >/dev/null; sleep 6
press 'Live map'; sleep 25; adb exec-out screencap -p > shots/80-globe.png; read_screen; seen="$seen%0Aglobe: $(words)"
press 'Street 3D'; sleep 25; adb exec-out screencap -p > shots/81-street.png
[ "$(adb shell pidof $APP)" = "$first" ] || { echo "::error::the app stopped on the live map"; bad=1; }
# the night bar on Tonight: a slanted slide along it must not move the page, a swipe up over it must
bar() { read_screen
  grep -oE 'content-desc="Tonight from[^>]*bounds="[^"]*"' shots/ui.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9' ' ' | head -1; }
adb shell am start -W -a android.intent.action.VIEW -d "zenith:///" $APP >/dev/null; sleep 6
b=$(bar); for _ in 1 2 3; do set -- $b; [ "${4:-9999}" -lt 1900 ] && break; adb shell input swipe 540 1700 540 1100 600; sleep 3; b=$(bar); done
if [ -n "$b" ]; then
  set -- $b; adb shell input swipe $(($1 + 250)) $(($2 + 20)) $(($3 - 60)) $(($2 - 260)) 900; sleep 2; after=$(bar)
  adb exec-out screencap -p > shots/90-night-bar.png
  echo "night bar: before $b, after the slide $after"; [ "$b" = "$after" ] || { echo "::error::sliding the night bar scrolled the page"; bad=1; }
  adb shell input swipe 600 $(($2 + 100)) 600 $(($2 - 500)) 500; sleep 2; up=$(bar)
  echo "::notice::night bar at $b, after a slanted slide $after, after a swipe up $up"; [ "$up" != "$after" ] || { echo "::error::the page does not scroll over the night bar"; bad=1; }
else echo "::error::the night bar was not on screen"; bad=1; fi
kill $place
adb shell dumpsys appwidget | grep -i "$APP" > shots/widget.txt || { echo "::error::the widget is not registered"; bad=1; }
adb logcat -d > shots/log.txt
grep "ANR in $APP" shots/log.txt && { echo "::error::the app froze"; bad=1; }
grep -E "FATAL EXCEPTION|ClassNotFoundException|NoSuchMethodError|NoClassDefFoundError|UnsatisfiedLinkError" shots/log.txt && grep -A12 "FATAL EXCEPTION" shots/log.txt | grep -q "$APP" && bad=1
grep -E "ReactNativeJS.*(Error|error)" shots/log.txt | head -20
echo "::notice::$seen"
errs=$(grep -E "ReactNativeJS" shots/log.txt | grep -iE " E |error|exception" | cut -c1-220 | sort -u -k6 | head -8 | tr '\n' '~' | sed 's/~/%0A/g'); echo "::notice::app log: ${errs:-no errors}"
exit $bad
