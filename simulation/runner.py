"""
Monte Carlo simulation runner.
Runs N games between any combination of agents and collects stats.
"""
import time
from dataclasses import dataclass, field
from typing import Callable

from engine.game import Game, GameConfig, Agent
from engine.state import PlayerState


@dataclass
class SimulationResult:
    n_games: int
    win_counts: dict[str, int] = field(default_factory=dict)
    avg_game_length: float = 0.0
    timeout_count: int = 0
    total_time_sec: float = 0.0

    @property
    def win_rates(self) -> dict[str, float]:
        total = self.n_games
        return {name: wins / total for name, wins in self.win_counts.items()}

    def print_summary(self) -> None:
        print(f"\n{'='*50}")
        print(f"Simulation: {self.n_games} games in {self.total_time_sec:.1f}s")
        print(f"Avg game length: {self.avg_game_length:.1f} turns")
        print(f"Timeouts: {self.timeout_count} ({self.timeout_count/self.n_games*100:.1f}%)")
        print("Win rates:")
        for name, rate in sorted(self.win_rates.items(), key=lambda x: -x[1]):
            count = self.win_counts[name]
            print(f"  {name:20s}: {rate*100:5.1f}%  ({count}/{self.n_games})")
        print('='*50)


def run_simulation(
    agent_factories: list[Callable[[int, str], Agent]],
    agent_names: list[str],
    n_games: int = 1000,
    max_turns: int = 300,
    verbose: bool = False,
    seed: int | None = None,
) -> SimulationResult:
    """
    Run n_games between the given agents.
    agent_factories: list of callables (player_id, name) -> Agent
    """
    assert len(agent_factories) == len(agent_names)

    result = SimulationResult(n_games=n_games)
    for name in agent_names:
        result.win_counts[name] = 0
    result.win_counts["__timeout__"] = 0

    total_turns = 0
    start = time.time()

    for i in range(n_games):
        game_seed = (seed + i) if seed is not None else None
        players = [
            PlayerState(player_id=j, name=agent_names[j])
            for j in range(len(agent_names))
        ]
        agents = [
            agent_factories[j](j, agent_names[j])
            for j in range(len(agent_names))
        ]
        config = GameConfig(max_turns=max_turns, rng_seed=game_seed, verbose=False)
        game = Game(players, agents, config)

        try:
            winner_id = game.run()
        except Exception as e:
            if verbose:
                print(f"Game {i} error: {e}")
            result.win_counts["__timeout__"] += 1
            continue

        total_turns += game.state.turn_number

        if winner_id is not None:
            winner_name = agent_names[winner_id]
            result.win_counts[winner_name] = result.win_counts.get(winner_name, 0) + 1
        else:
            result.win_counts["__timeout__"] = result.win_counts.get("__timeout__", 0) + 1
            result.timeout_count += 1

        if verbose and (i + 1) % (n_games // 10) == 0:
            print(f"  Progress: {i+1}/{n_games} games")

    result.avg_game_length = total_turns / n_games
    result.total_time_sec = time.time() - start

    # Remove __timeout__ if zero
    if result.win_counts.get("__timeout__", 0) == 0:
        result.win_counts.pop("__timeout__", None)

    return result


def run_elizabeth_vs_all(n_games: int = 2000, seed: int = 42) -> None:
    """Run Elizabeth against each baseline bot, print comparison."""
    from bot.elizabeth import Elizabeth
    from opponents.random_bot import RandomBot
    from opponents.greedy_bot import GreedyBot
    from opponents.conservative_bot import ConservativeBot
    from opponents.aggressive_bot import AggressiveBot
    from opponents.mirror_bot import MirrorBot

    matchups = [
        ("Random",       RandomBot),
        ("Greedy",       GreedyBot),
        ("Conservative", ConservativeBot),
        ("Aggressive",   AggressiveBot),
        ("Mirror",       MirrorBot),
    ]

    print("Running Elizabeth vs. baseline bots...")

    for opp_name, OppClass in matchups:
        factories = [
            lambda pid, name: Elizabeth(pid, name),
            lambda pid, name, C=OppClass: C(pid, name),
        ]
        names = ["Elizabeth", opp_name]
        result = run_simulation(factories, names, n_games=n_games, seed=seed, verbose=True)
        result.print_summary()


def landing_frequency_test(n_games: int = 5000, seed: int = 0) -> dict[int, float]:
    """
    Validate Markov model: compare empirical landing frequencies to theoretical.
    Returns {position: empirical_frequency}.

    Strategy: parse event log lines for "moves to ... (pos N)" after each game.
    This avoids monkey-patching issues with direct imports.
    """
    import re
    from opponents.random_bot import RandomBot
    from engine.board import BOARD

    landing_counts: dict[int, int] = {sq.position: 0 for sq in BOARD}
    total_landings = 0
    # Capture both regular moves and card-triggered teleportations
    move_pattern = re.compile(r"(?:moves to|teleported to) .+ \(pos (\d+)\)|teleported to .+$")
    pos_pattern = re.compile(r"\(pos (\d+)\)")

    for i in range(n_games):
        players = [PlayerState(player_id=j, name=f"P{j}") for j in range(4)]
        agents = [RandomBot(j, f"P{j}") for j in range(4)]
        config = GameConfig(max_turns=100, rng_seed=seed + i, verbose=False)
        game = Game(players, agents, config)

        try:
            game.run()
        except Exception:
            pass

        for event in game.event_log:
            if "moves to" in event or "teleported to" in event:
                m = pos_pattern.search(event)
                if m:
                    pos = int(m.group(1))
                    landing_counts[pos] = landing_counts.get(pos, 0) + 1
                    total_landings += 1
                elif "teleported to Go" in event:
                    landing_counts[0] = landing_counts.get(0, 0) + 1
                    total_landings += 1

    if total_landings == 0:
        return {}

    return {pos: count / total_landings for pos, count in landing_counts.items()}


if __name__ == "__main__":
    run_elizabeth_vs_all(n_games=1000, seed=42)
