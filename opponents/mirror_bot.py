"""
Mirror bot — runs Elizabeth's logic (self-play for validation).
Used to test that Elizabeth is internally consistent and to measure
win rate in symmetric matches.
"""
from bot.elizabeth import Elizabeth


class MirrorBot(Elizabeth):
    def __init__(self, player_id: int, name: str = "Mirror"):
        super().__init__(player_id, name=name)
