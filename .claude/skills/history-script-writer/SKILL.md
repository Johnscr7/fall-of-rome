---
name: history-script-writer
description: Writes 8-10 minute viral history documentary scripts (MagnatesMedia / ColdFusion / Kakori Evidence-Board style) optimized for TTS voiceover and automatic 3D/Geo visual triggers in our Remotion DocumentaryEngine.
---

# History Documentary Script Writer

When asked to write a history documentary script for any topic and target length (default: 8-10 minutes, ~1,300-1,500 words at ~150 words/min), follow these strict rules:

## 1. Narrative Structure (5-Beat Documentary Arc)
Organize into ~2-minute chapters (about 280-320 words per chapter):
1. **Cold Open (0:00-2:00):** Drop straight into sensory, present-tense action (NO "Hey guys", NO channel intro, NO "In today's video"). End the hook with a twist, then pivot: *"To understand why, we have to go back."*
2. **Context & Motive (2:00-4:00):** Establish the year, scale/population, catalyst event, and the key characters' core conflict or obsession.
3. **The Plan & Turning Point (4:00-6:00):** Detail the plan, near-misses, or ticking-clock tension leading to the fatal complication or mistake.
4. **Escalation & Fallout (6:00-8:00):** Retaliation, manhunt, betrayal, trial, or military counter-stroke across real locations.
5. **Climax & Full-Circle Echo (8:00-10:00):** Emotional symmetry and historical irony (e.g., *"They took X. The empire took Y in return."*), ending with a callback to the opening scene.

## 2. Sentence & TTS Cadence Rules
- **Short, punchy sentences:** Target 5-14 words per sentence. Alternate medium narrative lines with sharp 2-5 word punches (*"He pulls. Brakes scream."*).
- **One idea per sentence:** Never stack 3 nested clauses. Break complex history into crisp visual beats.
- **TTS-Clean Output:** Output ONLY spoken narration text in the script file (NO markdown headings, NO `[SFX]` tags, NO `[SCENE]` directions, NO bullet lists, NO asterisks).

## 3. Built-In Visual Triggers for Our Remotion Engine
Because `scripts/lib/story-director.mjs` reads each sentence to choose visuals automatically, weave these natural anchors into the narration:
- **Real Cities & Movement** (triggers `RealGeoMap` & `GlobeArcs3D` routes): Name specific cities/regions with movement verbs (*"From Berlin to Warsaw"*, *"Across the Mediterranean toward Rome"*).
- **4-Digit Years & Metrics** (triggers rolling `Odometer` counters): State key years cleanly (*"India, 1925."*, *"December 1927."*, *"By 1945..."*).
- **Physical Terrain** (triggers `LowPolyTerrain3D`): Mention specific terrain when battles/journeys occur (*"over the frozen alpine ridge"*, *"across the dark Atlantic"*).
- **Key Physical Objects** (triggers `ArtifactPedestal3D` or strong Polaroids): Anchor abstract ideas to objects (*"the imperial crown"*, *"the plutonium core"*, *"an iron treasury chest"*).
- **Turning-Point Verbs** (triggers crimson `RubberStamp` slams): Use decisive words at cliffhangers (*"war was declared"*, *"classified"*, *"collapsed"*, *"betrayed"*, *"surrendered"*).
- **3-Part Cause Lists** (triggers ruled `IndexCard` bullets): Summarize causes in tight 3-item comma sentences (*"Inflation, civil war, and plague broke the frontier."*).

## 4. Deliverable
1. Save the clean, TTS-ready narration text to `scripts-drafts/<slug>-script.txt`.
2. In your reply, summarize the estimated runtime (word count / 150) and suggest the voice tone for TTS, ready for the user to paste into `http://localhost:3001`.

## 5. Fact-Check & YouTube Monetization Rules
- **Verify every date, number, and name:** Never invent statistics or quotes. Flag any uncertain figure in your chat summary so the creator can double-check before voiceover recording.
- **Unique angle & human voice:** Avoid generic textbook summaries; anchor each episode around one strong narrative conflict or historical irony so YouTube never flags it as repetitive mass-produced content.
- **Audio safety note:** Remind the creator to pair with verified copyright-safe music (e.g. YouTube Audio Library) and enable YouTube's altered/synthetic disclosure toggle when using AI voices or images.
