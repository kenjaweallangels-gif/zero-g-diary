# Pilot Russian voice drafts

Ten original Aurora dialogue lines, synthesized locally on CPU with Piper1.8.0.
Pilot: `ru_RU-denis-medium`; station duty: `ru_RU-dmitri-medium`.
These are synthetic presentation drafts, not recordings of the game's actors.
The game contains only mono16-bit22050Hz WAV files; no model or synthesis engine
is distributed. Texts, model/config/output hashes and duration are in
`credits.json`; generation is reproducible from `tools/pilot-voice-assets.py`.

Primary model cards checked7 November2026:

- [Denis model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ru/ru_RU/denis/medium/MODEL_CARD)
- [Dmitri model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ru/ru_RU/dmitri/medium/MODEL_CARD)

Both cards identify their training dataset as CC0 and note fine-tuning from
Lessac medium. This records those source statements, not a broader claim about
all model/engine rights. The repository root LICENSE URL returned404; no missing
license text is inferred. Model-card evidence is retained with development QA.
Voice quality and production distribution review remain pending before release.
