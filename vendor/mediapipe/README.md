# MediaPipe (αναγνώριση στάσης)

- `vision_bundle.mjs`, `wasm/`: πακέτο npm `@mediapipe/tasks-vision` 1.4.0 (Google, Apache License 2.0, βλ. `LICENSE` και `NOTICE`).
- `pose_landmarker_lite.task`: μοντέλο Pose Landmarker (lite, float16) της Google.

**Τροποποίηση:** στο `vision_bundle.mjs` απενεργοποιήθηκε η αποστολή στατιστικών χρήσης προς `odml.pa.googleapis.com` (η `flush()` αδειάζει την ουρά χωρίς να στέλνει, και αφαιρέθηκε η διεύθυνση). Σε αναβάθμιση της βιβλιοθήκης χρειάζεται ξανά, μαζί με αλλαγή του `gym-pose-1` στο `sw.js`.
