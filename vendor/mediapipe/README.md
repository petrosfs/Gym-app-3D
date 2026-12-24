# MediaPipe (αναγνώριση στάσης)

- `vision_bundle.mjs`, `wasm/`: πακέτο npm `@mediapipe/tasks-vision` 1.4.0 (Google, Apache License 2.0, βλ. `LICENSE` και `NOTICE`).
- `pose_landmarker_full.task`: μοντέλο Pose Landmarker (full, float16) της Google. Είναι το κανονικό.
- `pose_landmarker_lite.task`: το ελαφρύ (lite, float16), για συσκευές που δεν προλαβαίνουν το full.

**Τροποποίηση:** στο `vision_bundle.mjs` απενεργοποιήθηκε η αποστολή στατιστικών χρήσης προς `odml.pa.googleapis.com` (η `flush()` αδειάζει την ουρά χωρίς να στέλνει, και αφαιρέθηκε η διεύθυνση). Σε αναβάθμιση της βιβλιοθήκης χρειάζεται ξανά, μαζί με αλλαγή του `gym-pose-1` στο `sw.js`.
