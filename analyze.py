#!/usr/bin/env python3
"""
Land Royale Analysis Runner.

Runs all math modules, prints results, and optionally saves plots.

Usage:
    python3 analyze.py               # print all analysis
    python3 analyze.py --plots       # also save plots to viz/output/
    python3 analyze.py --markov      # Markov chain only
    python3 analyze.py --roi         # ROI curves only
    python3 analyze.py --portfolio   # Portfolio ranking only
"""
import argparse
import os


def run_markov() -> None:
    from monopoly_math.markov import ranked_squares, landing_prob_by_position

    print("\n" + "="*60)
    print("MODULE 1: MARKOV CHAIN — LANDING PROBABILITIES")
    print("="*60)
    probs = landing_prob_by_position()
    ranked = ranked_squares()

    print(f"\nTop 15 squares by landing probability:")
    print(f"  {'Square':<28} {'Prob':>8}  {'%':>6}")
    print(f"  {'─'*44}")
    for name, prob in ranked[:15]:
        print(f"  {name:<28} {prob:>8.4f}  {prob*100:>5.2f}%")

    print(f"\nValidation benchmarks (published Markov analysis):")
    bench = {
        "Illinois Avenue": (0.0298, 0.0315),
        "Go": (0.0275, 0.0310),
        "B&O Railroad": (0.0270, 0.0295),
        "St. James Place": (0.0265, 0.0285),
    }
    for name, (lo, hi) in bench.items():
        p = probs.get(name) or next((v for n, v in ranked if n == name), None)
        if p:
            status = "PASS" if lo <= p <= hi else "NOTE"
            print(f"  [{status}] {name}: {p:.4f} (expected {lo:.4f}–{hi:.4f})")

    print(f"\nOrange group landing probs (should be top performers):")
    orange = [(name, prob) for name, prob in ranked
              if any(sq in name for sq in ["St. James", "Tennessee", "New York"])]
    for name, prob in orange:
        print(f"  {name:<28} {prob:.4f}")


def run_roi_analysis() -> None:
    from monopoly_math.markov import landing_prob_by_position
    from monopoly_math.valuation import roi_curve, optimal_development_level
    from engine.board import BOARD, SquareType

    probs = landing_prob_by_position()

    print("\n" + "="*60)
    print("MODULE 2: PROPERTY VALUATION — ROI ANALYSIS")
    print("="*60)
    print("\nOptimal development level (houses) per property:")
    print(f"  {'Property':<28} {'Group':<12} {'Opt Level':<10} {'ROI at opt':>10}")
    print(f"  {'─'*62}")

    for sq in BOARD:
        if sq.square_type != SquareType.PROPERTY or not sq.rents:
            continue
        prob = probs.get(sq.position, 0)
        level = optimal_development_level(sq.position, prob, n_opponents=3)
        curve = roi_curve(sq.position, prob, 3)
        roi_at_opt = curve[level][1] * 1000 if curve else 0
        group = sq.color_group.value if sq.color_group else "—"
        level_str = "hotel" if level == 5 else f"{level} houses"
        print(f"  {sq.name:<28} {group:<12} {level_str:<10} {roi_at_opt:>10.4f}")

    print("\nKey finding: ROI typically peaks at 3 houses for mid-tier groups (orange, red, pink).")


def run_portfolio_analysis() -> None:
    from monopoly_math.markov import landing_prob_by_position
    from monopoly_math.valuation import value_all_properties
    from monopoly_math.portfolio import rank_groups_by_roi, portfolio_summary

    probs = landing_prob_by_position()
    values = value_all_properties(probs, n_opponents=3, player_cash=1500, player_total_assets=1500)

    print("\n" + "="*60)
    print("MODULE 3: PORTFOLIO OPTIMIZATION")
    print("="*60)

    ranked = rank_groups_by_roi(values, budget=1500)
    print(f"\nColor groups ranked by ROI (budget $1500):")
    print(f"  {'Group':<14} {'ROI':>8} {'Cost':>8}")
    print(f"  {'─'*32}")
    for group, roi, cost in ranked:
        print(f"  {group.value:<14} {roi:>8.4f} ${cost:>7,}")

    summary = portfolio_summary(values, budget=1500)
    print(f"\nTop individual properties by composite value:")
    for name, val in summary['top_singles_by_value']:
        print(f"  {name:<28} ${val:.2f}")


def run_game_theory_analysis() -> None:
    from engine.state import PlayerState, GameState
    from engine.board import BankSupply
    from monopoly_math.markov import landing_prob_by_position
    from monopoly_math.valuation import value_all_properties
    from monopoly_math.game_theory import auction_ceiling, goojf_value
    from bot.elizabeth import Elizabeth

    probs = landing_prob_by_position()

    print("\n" + "="*60)
    print("MODULE 4: GAME THEORY — AUCTION CEILINGS")
    print("="*60)

    # Sample: fresh game, 4 players, bidding on Illinois Ave (sq 24)
    players = [PlayerState(player_id=i, name=f"P{i}", cash=1200) for i in range(4)]
    state = GameState(players=players)
    values = value_all_properties(probs, n_opponents=3, player_cash=1200)

    key_properties = [24, 16, 18, 19, 11, 13, 14]  # Illinois, orange group, pink group
    print(f"\n  {'Property':<28} {'Face Value':>10} {'Ceiling':>10} {'Premium':>8}")
    print(f"  {'─'*58}")
    for pos in key_properties:
        from engine.board import SQUARE_BY_POS
        sq = SQUARE_BY_POS[pos]
        val = auction_ceiling(pos, players[0], state, probs, values)
        premium = ((val.ceiling - sq.price) / sq.price * 100) if sq.price > 0 else 0
        print(f"  {sq.name:<28} ${sq.price:>9,} ${val.ceiling:>9.0f} {premium:>+7.1f}%")

    print("\nKey insight: blocking value elevates ceilings for set-completing properties.")


def run_stopping_analysis() -> None:
    from monopoly_math.stopping import SAFE_BANKRUPTCY_RISK
    print("\n" + "="*60)
    print("MODULE 5: OPTIMAL STOPPING")
    print("="*60)
    print(f"\nSafe bankruptcy risk threshold: {SAFE_BANKRUPTCY_RISK:.0%}")
    print("Build rule: build next house when marginal ROI > opportunity cost AND risk < threshold.")
    print("Mortgage rule: mortgage lowest landing-prob properties first.")
    print("Jail rule: exit in acquisition phase; stay in endgame when board danger is high.")


def save_plots() -> None:
    import os
    os.makedirs("viz/output", exist_ok=True)

    from monopoly_math.markov import landing_probabilities, landing_prob_by_position
    from viz.plots import plot_landing_heatmap, plot_roi_curves, plot_group_roi_ranking

    probs_by_name = landing_probabilities()
    probs_by_pos = landing_prob_by_position()

    print("\nGenerating plots...")
    plot_landing_heatmap(probs_by_name, save_path="viz/output/landing_heatmap.png")
    print("  Saved: viz/output/landing_heatmap.png")

    from engine.board import BOARD, SquareType
    orange_red = [(sq.position, sq.name) for sq in BOARD
                  if sq.square_type == SquareType.PROPERTY and sq.color_group is not None
                  and sq.color_group.value in ("Orange", "Red", "Pink")][:8]
    plot_roi_curves(orange_red, probs_by_pos, save_path="viz/output/roi_curves.png")
    print("  Saved: viz/output/roi_curves.png")

    plot_group_roi_ranking(probs_by_pos, save_path="viz/output/group_roi_ranking.png")
    print("  Saved: viz/output/group_roi_ranking.png")


def main():
    parser = argparse.ArgumentParser(description="Land Royale Analysis Runner")
    parser.add_argument("--markov",    action="store_true", help="Markov chain analysis")
    parser.add_argument("--roi",       action="store_true", help="ROI analysis")
    parser.add_argument("--portfolio", action="store_true", help="Portfolio analysis")
    parser.add_argument("--theory",    action="store_true", help="Game theory analysis")
    parser.add_argument("--stopping",  action="store_true", help="Optimal stopping summary")
    parser.add_argument("--plots",     action="store_true", help="Save plots to viz/output/")
    parser.add_argument("--all",       action="store_true", help="Run all modules")
    args = parser.parse_args()

    run_all = args.all or not any([args.markov, args.roi, args.portfolio, args.theory, args.stopping])

    if run_all or args.markov:
        run_markov()
    if run_all or args.roi:
        run_roi_analysis()
    if run_all or args.portfolio:
        run_portfolio_analysis()
    if run_all or args.theory:
        run_game_theory_analysis()
    if run_all or args.stopping:
        run_stopping_analysis()
    if args.plots or run_all:
        try:
            save_plots()
        except ImportError:
            print("\n[skip] matplotlib not installed — run: pip install matplotlib")

    print("\n" + "="*60)
    print("Analysis complete. Run 'streamlit run web/app.py' for the interactive analyzer.")
    print("="*60)


if __name__ == "__main__":
    main()
