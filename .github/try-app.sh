#!/usr/bin/env bash
# Opens the app on the running emulator, visits its screens, and fails if it crashed. Pictures and the log land in shots/.
set -u
APP=app.zenith.sky; mkdir -p shots; bad=0
adb install -r "$1" || exit 1
adb shell pm grant $APP android.permission.ACCESS_FINE_LOCATION
adb shell pm grant $APP android.permission.ACCESS_COARSE_LOCATION
adb shell pm grant $APP android.permission.CAMERA
adb shell pm grant $APP android.permission.POST_NOTIFICATIONS
adb emu geo fix -0.1276 51.5072
adb logcat -c
adb shell monkey -p $APP -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 45
first=$(adb shell pidof $APP)
[ -n "$first" ] || { echo "::error::the app did not start"; bad=1; }
# past the welcome pages, or every other screen would lead back to them
adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml shots/start.xml >/dev/null 2>&1
at=$(grep -oE 'text="Skip"[^>]*bounds="[^"]*"' shots/start.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9' ' ' | head -1)
if [ -n "$at" ]; then set -- $at; adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)); sleep 20
else echo "::error::no Skip button on the welcome page"; bad=1; fi
adb exec-out screencap -p > shots/00-start.png
n=1
for p in '' sky earth almanac launches passport recap darker observe share settings ar; do
  adb shell am start -W -a android.intent.action.VIEW -d "zenith:///$p" $APP >/dev/null
  sleep 12
  adb exec-out screencap -p > "shots/$(printf %02d $n)-${p:-tonight}.png"
  now=$(adb shell pidof $APP)
  if [ -z "$now" ] || [ "$now" != "$first" ]; then echo "::error::the app stopped on '${p:-tonight}'"; bad=1; first=$now; fi
  n=$((n + 1))
done
# the night bar on Tonight: a slanted slide along it must not move the page, a swipe up over it must
bar() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml shots/ui.xml >/dev/null 2>&1
  grep -oE 'content-desc="Tonight from[^>]*bounds="[^"]*"' shots/ui.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9' ' ' | head -1; }
adb shell am start -W -a android.intent.action.VIEW -d "zenith:///" $APP >/dev/null; sleep 6
b=$(bar); for _ in 1 2 3; do set -- $b; [ "${4:-9999}" -lt 1900 ] && break; adb shell input swipe 540 1700 540 1100 600; sleep 3; b=$(bar); done
if [ -n "$b" ]; then
  set -- $b; adb shell input swipe $(($1 + 250)) $(($2 + 20)) $(($3 - 60)) $(($2 - 260)) 900; sleep 2; after=$(bar)
  adb exec-out screencap -p > shots/90-night-bar.png
  echo "night bar: before $b, after the slide $after"; [ "$b" = "$after" ] || { echo "::error::sliding the night bar scrolled the page"; bad=1; }
  adb shell input swipe 600 $(($2 + 100)) 600 $(($2 - 500)) 500; sleep 2; up=$(bar)
  echo "after swiping up $up"; [ "$up" != "$after" ] || { echo "::error::the page does not scroll over the night bar"; bad=1; }
else echo "::warning::the night bar was not on screen"; fi
adb shell dumpsys appwidget | grep -i "$APP" > shots/widget.txt || { echo "::error::the widget is not registered"; bad=1; }
adb logcat -d > shots/log.txt
grep -E "FATAL EXCEPTION|ClassNotFoundException|NoSuchMethodError|NoClassDefFoundError|UnsatisfiedLinkError" shots/log.txt && grep -A12 "FATAL EXCEPTION" shots/log.txt | grep -q "$APP" && bad=1
grep -E "ReactNativeJS.*(Error|error)" shots/log.txt | head -20
exit $bad
