"""
Visualizations for Land Royale.
  - Board heatmap (landing probabilities)
  - ROI curves per property
  - Win rate bar charts
  - Game length distribution
"""
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import numpy as np
from typing import Optional


# Color group → matplotlib color
GROUP_COLORS = {
    "Brown":      "#8B4513",
    "Light Blue": "#87CEEB",
    "Pink":       "#FF69B4",
    "Orange":     "#FFA500",
    "Red":        "#FF0000",
    "Yellow":     "#FFD700",
    "Green":      "#228B22",
    "Dark Blue":  "#00008B",
    "Railroad":   "#555555",
    "Utility":    "#888888",
    None:         "#CCCCCC",
}


def plot_landing_heatmap(
    landing_probs: dict[str, float],
    title: str = "Monopoly Board — Landing Probability Heatmap",
    save_path: Optional[str] = None,
) -> None:
    """Bar chart of landing probabilities for all 40 squares + jail states."""
    names = list(landing_probs.keys())
    probs = [landing_probs[n] * 100 for n in names]

    fig, ax = plt.subplots(figsize=(18, 5))
    colors = ["#E74C3C" if p > 3.0 else "#3498DB" if p > 2.0 else "#95A5A6" for p in probs]
    bars = ax.bar(range(len(names)), probs, color=colors, edgecolor='white', linewidth=0.5)

    ax.set_xticks(range(len(names)))
    ax.set_xticklabels(names, rotation=90, fontsize=7)
    ax.set_ylabel("Landing Probability (%)")
    ax.set_title(title, fontsize=13, fontweight='bold')
    ax.axhline(y=2.5, color='gray', linestyle='--', linewidth=0.8, label='2.5% baseline')
    ax.legend(fontsize=8)

    # Annotate top squares
    top_n = sorted(range(len(probs)), key=lambda i: probs[i], reverse=True)[:5]
    for i in top_n:
        ax.annotate(f"{probs[i]:.2f}%", xy=(i, probs[i]), ha='center', va='bottom', fontsize=6.5)

    plt.tight_layout()
    if save_path:
        plt.savefig(save_path, dpi=150, bbox_inches='tight')
        print(f"Saved: {save_path}")
    else:
        plt.show()
    plt.close()


def plot_roi_curves(
    positions_and_names: list[tuple[int, str]],
    landing_probs: dict[int, float],
    n_opponents: int = 3,
    title: str = "ROI Curves by Development Level",
    save_path: Optional[str] = None,
) -> None:
    """Plot ROI (income/investment) vs. house count for selected properties."""
    from monopoly_math.valuation import roi_curve

    fig, ax = plt.subplots(figsize=(12, 6))
    labels = ["0h", "1h", "2h", "3h", "4h", "hotel"]
    x = list(range(6))

    for pos, name in positions_and_names:
        prob = landing_probs.get(pos, 0.0)
        curve = roi_curve(pos, prob, n_opponents)
        if not curve:
            continue
        rois = [r * 1000 for _, r in curve]  # scale for readability
        ax.plot(x, rois, marker='o', label=name, linewidth=1.8)

    ax.set_xticks(x)
    ax.set_xticklabels(labels)
    ax.set_xlabel("Development Level")
    ax.set_ylabel("ROI (expected income × 1000 / investment)")
    ax.set_title(title, fontsize=13, fontweight='bold')
    ax.axvline(x=3, color='gray', linestyle='--', linewidth=0.8, label='3-house sweet spot')
    ax.legend(fontsize=8, ncol=3)
    ax.grid(True, alpha=0.3)

    plt.tight_layout()
    if save_path:
        plt.savefig(save_path, dpi=150, bbox_inches='tight')
        print(f"Saved: {save_path}")
    else:
        plt.show()
    plt.close()


def plot_win_rates(
    simulation_result,
    title: str = "Elizabeth Win Rates vs. Baseline Bots",
    save_path: Optional[str] = None,
) -> None:
    """Horizontal bar chart of win rates from SimulationResult."""
    rates = simulation_result.win_rates
    names = [n for n in rates if n != "__timeout__"]
    values = [rates[n] * 100 for n in names]
    colors = ["#E74C3C" if n == "Elizabeth" else "#3498DB" for n in names]

    fig, ax = plt.subplots(figsize=(8, max(4, len(names))))
    bars = ax.barh(names, values, color=colors, edgecolor='white')
    ax.set_xlabel("Win Rate (%)")
    ax.set_title(title, fontsize=13, fontweight='bold')
    ax.axvline(x=100 / len(names), color='gray', linestyle='--', linewidth=0.8, label='Equal baseline')

    for bar, val in zip(bars, values):
        ax.text(bar.get_width() + 0.5, bar.get_y() + bar.get_height() / 2,
                f"{val:.1f}%", va='center', fontsize=9)

    ax.legend(fontsize=8)
    plt.tight_layout()
    if save_path:
        plt.savefig(save_path, dpi=150, bbox_inches='tight')
        print(f"Saved: {save_path}")
    else:
        plt.show()
    plt.close()


def plot_group_roi_ranking(
    landing_probs: dict[int, float],
    n_opponents: int = 3,
    title: str = "Color Group ROI Ranking (at 3 houses)",
    save_path: Optional[str] = None,
) -> None:
    """Bar chart ranking color groups by average ROI at 3 houses."""
    from engine.board import COLOR_GROUP_POSITIONS, SQUARE_BY_POS, SquareType
    from monopoly_math.valuation import roi_curve

    group_rois = {}
    for group, positions in COLOR_GROUP_POSITIONS.items():
        rois = []
        for pos in positions:
            sq = SQUARE_BY_POS[pos]
            if sq.square_type != SquareType.PROPERTY:
                continue
            prob = landing_probs.get(pos, 0.0)
            curve = roi_curve(pos, prob, n_opponents)
            if curve and len(curve) > 3:
                rois.append(curve[3][1])  # ROI at 3 houses
        if rois:
            group_rois[group.value] = np.mean(rois) * 1000

    sorted_groups = sorted(group_rois.items(), key=lambda x: x[1], reverse=True)
    names = [g for g, _ in sorted_groups]
    values = [v for _, v in sorted_groups]
    colors = [GROUP_COLORS.get(n, "#CCCCCC") for n in names]

    fig, ax = plt.subplots(figsize=(10, 5))
    bars = ax.bar(names, values, color=colors, edgecolor='white', linewidth=0.5)
    ax.set_ylabel("Avg ROI at 3 Houses (×1000)")
    ax.set_title(title, fontsize=13, fontweight='bold')

    for bar, val in zip(bars, values):
        ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.002,
                f"{val:.3f}", ha='center', va='bottom', fontsize=8)

    plt.tight_layout()
    if save_path:
        plt.savefig(save_path, dpi=150, bbox_inches='tight')
        print(f"Saved: {save_path}")
    else:
        plt.show()
    plt.close()
