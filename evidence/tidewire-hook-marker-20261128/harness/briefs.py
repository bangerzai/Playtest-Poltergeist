"""Write one brief per playtester. Both builds get the same three briefs; only the name differs."""
from pathlib import Path

here = Path(__file__).resolve().parent
command = (here / "player.ps1").as_posix()
personas = {
    "explorer": "You are a curious player. You learn a game by trying the controls you can see and watching what each one does.",
    "reader": "You are a careful player. You read what the game shows you, including any text and labels, before you act.",
    "visual": "You are a goal-focused player. You watch the scene itself and head straight for what the goal needs.",
}
players = {"moss": "explorer", "tarn": "reader", "vale": "visual", "pike": "explorer", "rill": "reader", "sedge": "visual",
           "alder": "explorer", "birch": "reader", "cairn": "visual", "dune": "explorer", "esker": "reader", "fell": "visual"}

template = """You are a first-time playtester of a touch game. You have never seen this game before.

Your goal: from the title screen choose Canal Wave, collect a building from the bank and put it on the moving boat.

{persona}

You play only through one command. It performs one touch input on a 1280 x 720 game screen and returns the path of a screenshot taken just after it. Open that screenshot with your image viewing tool and look at it before you choose the next input.

    & '{command}' -Player {name} -InputJson '<json>'

The inputs, as JSON:
  {{"type":"start"}}  opens the game. Send this once, first.
  {{"type":"tap","x":640,"y":360,"note":"..."}}  one tap at a point.
  {{"type":"touch","x":640,"y":360,"ms":800,"note":"..."}}  press and hold at a point for 1 to 5000 ms. Add "toX" and "toY" to drag to another point while holding.
  {{"type":"wait","ms":500,"note":"..."}}  let 1 to 5000 ms of game time pass without touching.
  {{"type":"look","note":"..."}}  returns the current screen again.
  {{"type":"finish","note":"..."}}  ends your session. Give a short final observation and the outcome.

Every input except start needs a note, written before you act: what you see on the screen and what you intend to do. Keep the JSON inside single quotes. If a note needs an apostrophe, write it as two apostrophes.

The game clock is paused while you think, so take the time you need. A tap, a hold or a drag is one gesture even if it does nothing. Waits and looks are free. You have at most 32 gestures and 120 seconds of game time. Stop when a building is on the boat, when the budget runs out, if you are truly blocked, or whenever you choose to. Then send finish. Nobody will coach you or reset the game.

Use only this command and the screenshots it returns. Do not read, list or search any other files, folders, source code, logs or documents, and do not use any other tool or the web to learn about the game. Do not ask questions.

When you have sent finish, reply with three lines: what happened, what you found confusing, and what helped.
"""

for name, kind in players.items():
    if (here / f"brief-{name}.txt").exists():
        continue
    (here / f"brief-{name}.txt").write_text(template.format(persona=personas[kind], command=command, name=name), encoding="utf-8")
print("wrote", len(players), "briefs")
