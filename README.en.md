# Workout Plan

**English** · [Ελληνικά](README.md)

A gym app with a workout plan, weight and rep logging, body weight tracking and a 3D technique guide for every exercise (movement with a human character and an anatomical muscle model).

**App:** https://petrosfs.github.io/Gym-app-3D/

## Screenshots

<table>
  <tr>
    <td align="center"><img src="screenshots/en/home.png" width="220" alt="Home"><br><sub>Home</sub></td>
    <td align="center"><img src="screenshots/en/today.png" width="220" alt="Today's workout"><br><sub>Today's workout</sub></td>
    <td align="center"><img src="screenshots/en/timer.png" width="220" alt="Rest timer (optional)"><br><sub>Rest timer (optional)</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/en/week.png" width="220" alt="Weekly plan"><br><sub>Weekly plan</sub></td>
    <td align="center"><img src="screenshots/en/exercise-3d.png" width="220" alt="3D exercise movement"><br><sub>3D exercise movement</sub></td>
    <td align="center"><img src="screenshots/en/muscles.png" width="220" alt="Muscles worked"><br><sub>Muscles worked</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="screenshots/en/statistics.png" width="220" alt="Statistics"><br><sub>Statistics</sub></td>
    <td align="center"><img src="screenshots/en/body.png" width="220" alt="Body and indicators (optional)"><br><sub>Body and indicators (optional)</sub></td>
    <td align="center"><img src="screenshots/en/settings.png" width="220" alt="Settings: style, theme, language, timer, backup"><br><sub>Settings: style, theme, language, timer, backup</sub></td>
  </tr>
</table>

<sub>The screenshots use demo data.</sub>

## Install on your phone (PWA)

- **Android (Chrome):** menu ⋮ → “Install app” or “Add to Home screen”.
- **iPhone (Safari):** Share button → “Add to Home Screen”.

After the first load, the app also works offline.

## Language

The app is available in Greek and English. The first time it follows your device language: Greek if the device is in Greek, English otherwise. Change it with the ΕΛ/EN button in the top bar or in Profile → Settings. Units stay kg and cm.

In the code, texts are written in Greek inside `_t('…')` and the English translations are in `en.js`. If a translation is missing, the Greek text is shown.

## Navigation and appearance

- **Home:** today's workout with its progress, the week at a glance, workouts this week, weeks in a row and body weight. The logo at the top left always leads here.
- **Bottom bar:** Home, Today, Plan (Week / Month), Exercises, Profile.
- **Today:** each exercise is a card that opens and closes. The first unfinished one is open. The boxes already hold the suggestion (or the weight of the day's previous set). ✓ logs the set and, once all sets are done, the next exercise opens. A progress bar with exercises and sets stays at the top.
- **Workout time:** “Start” in the progress bar, or automatically with the first ✓. The elapsed time is shown while it runs. “Finish workout” records the end time and completes the day. If a workout stays open for more than 3 hours, or from a previous day, a reminder suggests ending it at the time of the last set. Times can also be edited by hand (“Edit times”). The duration appears in Home, Week, Month and Statistics.
- **Rest timer (optional):** off by default. Turn it on from “Today” or Profile → Settings (vibration, or sound and vibration). It starts when you tap ✓ on a set of today's workout, using the exercise's rest time, and has ±15″ buttons. Vibration is not supported on iPhone.
- **Profile:** Details, Body, Statistics and Settings sections.
- **Style** (Profile → Settings): Classic, Sport (dark, bold) or Minimal. **Theme:** Auto, Light or Dark.

## Workout days

In your profile you choose how workout days are set:

- **Fixed days:** the same plan every week.
- **Fixed days with exceptions:** you mark in advance dates or ranges you can't make; for each one you choose to move the workout to the next free day or skip it.
- **Change every week:** changes apply to that week only, then it goes back to the template.
- **No fixed days:** each week you set the days you can make and get a suggested plan.

## Profile and indicators

In your profile you enter sex, age (group or exact), height and weight; BMI is calculated. Behind “More” you can optionally log measurements (waist, hips etc.) with instructions for measuring correctly; the waist-to-height and waist-to-hip ratios are calculated. The indicators are approximate and are not a medical assessment. Sources: NICE NG246, WHO 2008, WHO STEPS.

## Weight and rep suggestions

Every exercise of the day shows a suggestion:

- **With history:** double progression. If you hit the top of the rep range on every set last time, slightly more weight is suggested (2.5 kg for barbell/cable, 1 kg for dumbbells) from the bottom of the range. Otherwise, the same weight with one more rep. After a break of more than 3 weeks, about 10% less. In deload and maintenance, the same weights.
- **Without history:** about 50% of the max for your level and body weight, 10% less from age 65. For most exercises the thresholds come from Strength Level (separately for men and women where data exists). Where there are no clear standards, the suggestion is an **estimate** and says so: it comes from the absolute weights in the tables at an average body weight (172 lb men, 142 lb women) or from a similar exercise with a factor (e.g. T-bar from barbell row ×0.9, straight-arm pulldown from lat pulldown ×0.4). Bodyweight exercises and planks have no weight. The calculations are in the `EST` table in `index.html`.

## Technique analysis

On an exercise page, the **Technique analysis** button finds your joints in a video of your set or live with the camera, counts the reps and scores each one (0–100) with specific checks and one correction.

- **Exercises:** 69 of 74. 26 are marked “experimental”, because a machine, bench or floor movement hides joints more easily (leg press, leg extensions and curls, abduction/adduction, hip thrust, flyes, face pull, skull crusher, kickbacks, floor abs etc.). It is not available for calf raises (standing, seated), shrugs, Pallof press and woodchop: the movement is very small or rotates towards the camera.
- **Planks:** hold time and body line are measured instead of reps.
- **Single-sided and alternating:** each side is measured separately (e.g. lunges, dead bug, dumbbell row).
- **Camera position:** shown for each exercise before you start.
- **Saving:** at the end of each set the average score and the reps go to Statistics, with an undo button. If you analyse the same video again, the result is replaced.
- **Privacy:** the analysis runs on your device. The video is not saved or uploaded.
- **First use:** about 25 MB are downloaded (model and library). After that it also works offline.
- **Limits:** the angles are an estimate from one camera (2D). The thresholds are general rules in `technique.js`, not a medical assessment. The curve of the back and bar speed are not measured, and anything hidden is marked “not visible” or may be wrong.

Library: [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0), in `vendor/mediapipe/`.

## Injuries, discomfort and weak points

- **Adding an injury:** in Profile → Body, by tapping the spot on a body figure. Area, side, intensity (0–10) and status are required. Type, movements that hurt, start date and a note are optional.
- **Warning and suggestion:** exercises that load the area are marked and, where available, gentler ones for the same muscle are suggested. The app never changes an exercise on its own. On these exercises the suggested weight doesn't go up.
- **“Discomfort”:** a button on every exercise of the day (spot and intensity 1–10). If it was 3/10 or more, Home asks over the next days whether it settled. After 3 workouts with discomfort in the same spot within 6 weeks, it suggests adding it as an injury.
- **Left and right:** on 12 single-sided exercises you log reps for each side. Suggestions are based on the weaker one. Turn it off in Profile → Settings.
- **Statistics:** spots that hurt and on which exercises, left/right difference (15% or more, always towards the same side) and muscles that are behind the others, based on strength standards.
- **Limits:** it is not a diagnosis and doesn't predict injuries. How much each exercise loads each area (the `LOADS` table in `index.html`) follows general movement rules and has not been reviewed by a physiotherapist. The pain scale follows the pain-monitoring model (Thomeé 1997) and the signs for seeing a doctor follow the [NHS](https://www.nhs.uk/conditions/sprains-and-strains/).

## Icon shortcuts

Long-pressing the installed app's icon (Android, Chrome) shows shortcuts to “Today's workout”, “Week”, “Month and progress” and “Statistics”. They are defined in `manifest.webmanifest` and `manifest.en.webmanifest` and open with `?tab=day|week|month|stats`. iOS doesn't support them for PWAs, and there are no widgets, because those need a native app.

## Statistics

The “Statistics” section in Profile (also reachable from Home) has:

- **Consistency:** workouts in total, this month and this week, average per week (8 weeks), weeks in a row with at least one workout, plan adherence (5 weeks) and a 12-week chart.
- **Volume:** kg × reps per week, comparison with the previous week up to the same day, sets per muscle in the last 7 days (primary muscle 1, secondary ½).
- **Strength progress:** estimated max per exercise, records, change compared with about 4 weeks earlier, and new records this month.
- **Technique:** latest and best score per exercise and its trend, from “Technique analysis”.
- **Body weight:** chart, change since the start and in 30 days, and change in strength relative to body weight.

## Theme colour

In the male theme, choose a colour in Profile → Settings: burgundy (default), blue or grey. Muscles have their own colours that don't change with the theme: primary burgundy, secondary orange.

## Cool-down

At the end of each workout there is an optional cool-down: easy cardio and static stretches for the muscles you trained. From age 50 it is recommended and opens automatically, with a longer easy walk; from age 65 each stretch is held for 30–60″ (ACSM). It lasts about 13′ (15′ from 50, 18′ from 65) and doesn't count towards the workout time. Show or hide it in your Profile.

## Data and backup

All data (profile, plan, logs, body weight, injuries) is stored only on the device and browser you use. If you clear the browser's data or change device, it is lost.

**Profile → Settings** has **Export** and **Import** buttons for backups. The app reminds you to make one when 7 days have passed since the last.

## Files

- `index.html`: the app
- `en.js`: the English translations
- `technique.js`: the technique analysis
- `char_f.json`, `char_m.json`: the 3D characters
- `muscles.json`: the anatomical muscle model
- `screenshots/`: the images of the READMEs

The app is a static page and needs no build. To run it locally, serve the folder with any static server, e.g. `python3 -m http.server`.

## Sources and licences

- Animated characters: [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) by Quaternius (CC0).
- Anatomical model: [Z-Anatomy](https://github.com/Z-Anatomy/The-blend) (CC BY-SA 4.0), based on [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/), © The Database Center for Life Science (CC BY 4.0). `muscles.json` is a simplified version of it and is covered by the CC BY-SA 4.0 licence.
