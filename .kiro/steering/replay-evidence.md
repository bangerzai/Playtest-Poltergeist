---
inclusion: always
---

# Playtest Poltergeist

Help a level designer see what the player could see when they made a decision. In the Archive and Belfry the core flow is **record a playtest → replay the ghost alongside the player’s view → freeze a moment → compare a level change**.

- Render each ghost against its recorded room revision. Use the recording's tick and viewport when reconstructing the player's view.
- Keep replay selection, playback and seeking keyboard accessible. Play animates the ghost and trail at the recorded pace regardless of the system motion preference. Pause holds every view at the selected tick.
- Use the same recording, tick and movement in both panels when previewing a different camera or sign position. Keep the original player view identifiable.
- Keep human playtests, developer demonstrations and scripted fixtures visibly labeled. Describe what was on screen. Attribute statements about attention or intent to the player who made them.
- Report observed counts with denominators. Tie a technical discrepancy to its build, fixture or run, and tick.
- Keep the judge-facing demo runnable in a browser without an account or inference credits.
