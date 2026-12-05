---
name: historical-documentary-images
description: Generate ultra-realistic, cinematic historical documentary images in the user's house style. Use for EVERY image generated for a script or video — especially when no suitable real/public-domain image can be found for a beat (never reuse a wrong stand-in photo instead). Pick the matching category below, insert the historical event/topic into the prompt template, and pass the matching example image as a style reference. Covers historical reconstruction, battle scenes, conspiracies, artifacts, portraits of rulers/warriors, and atmospheric landscapes.
---

# Historical Documentary Images

This is the user's standing instruction for **every** image generated for a script or video (given 2026-12-05, with 6 example images). Do not ask for directions again — follow this skill.

## 1. The prompt template (use verbatim, with the topic filled in)

Generate an ultra-realistic, cinematic historical documentary photograph about [INSERT HISTORICAL EVENT / TOPIC].

Visual style:

- Photorealistic, resembling an actual photograph captured during the historical period.
- High-budget Netflix / BBC historical documentary cinematography.
- Historically accurate architecture, clothing, weapons, transportation, environments, objects, and cultural details appropriate to the specific year and location.
- Natural atmospheric lighting, realistic shadows, volumetric light, and cinematic depth.
- Rich environmental details, realistic human expressions, authentic skin textures, and physically accurate materials.
- Professional cinematographic composition with foreground, middle ground, and background depth.
- Subtle film grain, natural color grading, realistic atmospheric haze, and dramatic contrast.
- 35mm or 50mm cinematic lens aesthetic.

Historical accuracy:

- Respect the actual historical period.
- Do not introduce modern buildings, technology, clothing, objects, or infrastructure.
- Avoid fantasy elements, exaggerated historical costumes, or fictional details.
- Do not invent specific historical facts or depict uncertain events as established facts.

Composition:

- Wide cinematic 16:9 aspect ratio.
- Strong visual storytelling.
- Carefully composed focal point.
- Realistic environmental scale and perspective.
- Suitable for a serious educational history documentary.

Avoid:

- Cartoon or illustration aesthetics.
- Video-game graphics.
- Plastic-looking faces.
- Artificial-looking CGI.
- Overly saturated colors.
- Unnecessary text, captions, watermarks, and logos.

Final result: An immersive, believable historical documentary frame that makes viewers feel as if they are witnessing the actual historical period.

## 2. The six categories — pick the one that matches the beat

Pass the matching example image from `references/examples/` as the style reference for the generation. Do not mix categories.

| # | Category | Use for | Example file |
| --- | --- | --- | --- |
| 1 | Historical reconstruction | Recreate ancient cities, civilizations and daily life | `01-historical-reconstruction-ancient-rome.jpg` — aerial golden-hour city: Pantheon, Colosseum, temples, terracotta roofs, crowds, river |
| 2 | Cinematic battle scenes | Armies, conflicts, destruction and historical battles | `02-cinematic-battle-scenes.jpg` — armoured knight in mud and smoke, cavalry behind, desaturated, dramatic |
| 3 | Political conspiracies, royal murders and mysterious events | Secret meetings, betrayals, assassinations, conspiracies | `03-political-conspiracies-mysterious-events.jpg` — dark candlelit hall, lone cloaked figure, volumetric light through windows |
| 4 | Historical artifacts | Ancient documents, maps, manuscripts and archaeological discoveries | `04-historical-artifacts-documents.jpg` — hands writing with a quill on parchment by candlelight, old books, warm close-up |
| 5 | Kings, emperors, warriors and influential personalities | Heroic portraits of rulers, generals, warriors | `05-kings-emperors-warriors.jpg` — emperor in gold cuirass, laurel, red cloak, marble hall, hard light |
| 6 | Atmospheric landscapes | Ancient ruins, abandoned cities and historical locations | `06-atmospheric-landscapes-ancient-ruins.jpg` — aerial golden-hour ruins by the sea, theatre, stone streets |

## 3. When to generate vs. use a real image

Sourcing order for a video beat (house rule, unchanged):
1. Rendered graphics (maps, charts, diagrams made in code).
2. Real public-domain / Wikimedia / free-archive photos, animated with pan/zoom/parallax.
3. Free stock footage for atmosphere.
4. **Generated image — this skill.** Use it when no suitable real image exists for that beat.
5. Generated video — last resort of last resort.

**Never reuse a wrong stand-in photo** (a duplicate of another beat's photo, a modern memorial, a museum mannequin, a photo from the wrong theatre) just to fill a slot. If the real image cannot be found, generate one with this skill instead. That was the user's instruction on 2026-12-05 after the Hitler's Last 10 Days video shipped with stand-in duplicates.

## 4. Guardrails (house rules that still win)

- **No identifiable real person by likeness.** Generate generic soldiers, civilians, crowds, silhouettes, hands, objects, wide shots — never a generated face of a named historical person (Hitler, a general, a king). For a named person, use their real archival portrait (rung 2) or a non-face treatment (back view, silhouette, hands, object). Category 5 portraits are for generic / fictionalised rulers and warriors, or for a real person only where the likeness is not the point and no archival photo exists — flag it in the storyboard for user veto.
- **No readable text, captions, watermarks, or logos** in the generated image. Text is always overlaid in code, never generated.
- **16:9, ≤1400 px wide, `.jpg`** for episode board images (`public/images/<episode-slug>/`). Keep the file naming from `IMAGE_TODO.md`.
- **Mark every generated image in the storyboard / IMAGE_TODO.md** so the user can veto it.
- **Fact-check the topic first.** The `[INSERT HISTORICAL EVENT / TOPIC]` must be a verified fact (date, place, people, equipment for that year). Do not depict an uncertain event as established fact.
- **One image per generation call.** Generate at most 4 images per response; if more beats need images, do them in batches and say how many remain.

## 5. Deliverable

1. Save the generated image to the episode's image folder with the slot's filename.
2. Record it in `IMAGE_TODO.md` and in the episode's provenance file as GENERATED (prompt category + topic), not as a Wikimedia source.
3. Verify by eye (or contact sheet) before the render: correct period, no modern objects, no text, no plastic faces, no wrong theatre.
