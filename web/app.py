"""
Elizabeth — Land Royale Game State Analyzer
Streamlit app: input your current game state, Elizabeth returns top 5 moves.

Usage:
    streamlit run web/app.py
"""
import streamlit as st
import sys
import os

# Ensure project root is on path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from engine.board import BOARD, SQUARE_BY_POS, COLOR_GROUP_POSITIONS, SquareType, ColorGroup
from engine.state import PlayerState, GameState
from engine.board import BankSupply
from bot.elizabeth import Elizabeth
from bot.evaluation import win_probability_estimate
from monopoly_math.markov import landing_prob_by_position, ranked_squares
from monopoly_math.game_theory import detect_phase

st.set_page_config(
    page_title="Elizabeth — Land Royale Analyzer",
    page_icon="🎩",
    layout="wide",
)

# ─── CSS ────────────────────────────────────────────────────────────────────

st.markdown("""
<style>
  .move-card {
    background: #1a1a2e;
    border-left: 4px solid #e94560;
    border-radius: 6px;
    padding: 12px 16px;
    margin-bottom: 10px;
  }
  .move-card.best {
    border-left-color: #0f3460;
    background: #16213e;
  }
  .action-label {
    font-size: 14px;
    font-weight: bold;
    color: #e94560;
    letter-spacing: 0.05em;
  }
  .reasoning {
    font-size: 12px;
    color: #a8b2d8;
    margin-top: 4px;
  }
  .delta {
    font-size: 13px;
    font-weight: bold;
  }
  .risk {
    font-size: 11px;
    color: #ff6b6b;
    margin-top: 3px;
  }
  .section-header {
    font-size: 18px;
    font-weight: bold;
    margin-top: 24px;
    margin-bottom: 8px;
    color: #e94560;
    border-bottom: 1px solid #333;
    padding-bottom: 4px;
  }
</style>
""", unsafe_allow_html=True)


# ─── Header ─────────────────────────────────────────────────────────────────

st.title("🎩 Elizabeth — Land Royale Analyzer")
st.caption(
    "Named after Elizabeth Magie, inventor of The Landlord's Game (1903) — the precursor to Monopoly. "
    "Input your game state; Elizabeth returns her top 5 recommended moves."
)

# ─── Sidebar: Game State Input ───────────────────────────────────────────────

with st.sidebar:
    st.header("Your Game State")

    # Player info
    st.subheader("You")
    your_cash = st.number_input("Your cash ($)", min_value=0, max_value=10000, value=1200, step=50)
    your_position = st.selectbox(
        "Your position",
        options=list(range(40)),
        format_func=lambda i: f"{i}: {SQUARE_BY_POS[i].name}",
        index=0,
    )
    in_jail = st.checkbox("You are in jail", value=False)
    jail_turns = st.slider("Jail turns spent", 0, 2, 0) if in_jail else 0
    goojf = st.number_input("GOOJF cards held", min_value=0, max_value=2, value=0)

    # Your properties
    st.subheader("Your Properties")
    buyable = [sq for sq in BOARD if sq.square_type in (SquareType.PROPERTY, SquareType.RAILROAD, SquareType.UTILITY)]
    your_props_selected = st.multiselect(
        "Properties you own",
        options=[sq.position for sq in buyable],
        format_func=lambda p: SQUARE_BY_POS[p].name,
    )
    your_houses: dict[int, int] = {}
    your_mortgaged: set[int] = set()
    for pos in your_props_selected:
        sq = SQUARE_BY_POS[pos]
        if sq.square_type == SquareType.PROPERTY:
            h = st.slider(f"  Houses on {sq.name}", 0, 5, 0, key=f"h_{pos}")
            your_houses[pos] = h
            if st.checkbox(f"  {sq.name} mortgaged", key=f"m_{pos}"):
                your_mortgaged.add(pos)

    st.divider()
    st.subheader("Opponents (combined)")
    n_opponents = st.slider("Number of opponents", 1, 5, 2)
    avg_opp_cash = st.number_input("Avg opponent cash ($)", 0, 10000, 800, step=50)
    opp_props_selected = st.multiselect(
        "Properties opponents own (combined)",
        options=[sq.position for sq in buyable if sq.position not in your_props_selected],
        format_func=lambda p: SQUARE_BY_POS[p].name,
    )
    opp_houses: dict[int, int] = {}
    for pos in opp_props_selected:
        sq = SQUARE_BY_POS[pos]
        if sq.square_type == SquareType.PROPERTY:
            h = st.slider(f"  Houses on {sq.name}", 0, 5, 0, key=f"oh_{pos}")
            opp_houses[pos] = h

    st.divider()
    st.subheader("Bank Supply")
    houses_in_bank = st.slider("Houses in bank", 0, 32, 32)
    hotels_in_bank = st.slider("Hotels in bank", 0, 12, 12)

    st.divider()
    decision_context = st.selectbox(
        "What decision are you facing?",
        ["general", "buy", "auction", "build", "trade", "jail", "mortgage"],
    )

    analyze_btn = st.button("Ask Elizabeth", type="primary", use_container_width=True)


# ─── Main: Analysis ──────────────────────────────────────────────────────────

col1, col2 = st.columns([3, 2])

with col1:
    if analyze_btn:
        with st.spinner("Elizabeth is thinking..."):
            # Build game state
            your_props_dict = {p: your_houses.get(p, 0) for p in your_props_selected}
            you = PlayerState(
                player_id=0, name="You",
                cash=your_cash, position=your_position,
                in_jail=in_jail, jail_turns=jail_turns,
                goojf_cards=goojf,
                properties=your_props_dict,
                mortgaged=your_mortgaged,
            )

            # Build dummy opponent players
            opp_players = []
            for i in range(n_opponents):
                opp = PlayerState(player_id=i+1, name=f"Opponent {i+1}", cash=avg_opp_cash)
                if i == 0:
                    # Give first opponent all their properties
                    opp.properties = {p: opp_houses.get(p, 0) for p in opp_props_selected}
                opp_players.append(opp)

            all_players = [you] + opp_players
            bank = BankSupply(houses=houses_in_bank, hotels=hotels_in_bank)
            state = GameState(players=all_players, bank=bank)

            # Set ownership
            for pos in your_props_selected:
                state.ownership[pos] = 0
            for pos in opp_props_selected:
                state.ownership[pos] = 1

            # Run Elizabeth
            elizabeth = Elizabeth(player_id=0)
            moves = elizabeth.top_moves(state, context=decision_context)
            phase = detect_phase(state)
            win_prob = win_probability_estimate(you, state)

        # ── Display phase + win prob
        phcol, wpcol = st.columns(2)
        phcol.metric("Game Phase", phase.title())
        wpcol.metric("Your Estimated Win Probability", f"{win_prob*100:.1f}%")

        # ── Top 5 moves
        st.markdown('<div class="section-header">Elizabeth\'s Top 5 Moves</div>', unsafe_allow_html=True)

        for i, move in enumerate(moves):
            delta_pct = move.win_prob_delta * 100
            delta_color = "#4ade80" if delta_pct >= 0 else "#ff6b6b"
            card_class = "move-card best" if i == 0 else "move-card"
            medal = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"][i]

            risk_html = f'<div class="risk">⚠️ {move.risk_flag}</div>' if move.risk_flag else ""

            st.markdown(f"""
            <div class="{card_class}">
              <div class="action-label">{medal} {move.action}</div>
              <div class="reasoning">{move.reasoning}</div>
              {risk_html}
              <div class="delta" style="color:{delta_color}; margin-top:6px;">
                Win Δ: {'+' if delta_pct >= 0 else ''}{delta_pct:.2f}%
                &nbsp;|&nbsp; Before: {move.win_prob_before*100:.1f}% → After: {move.win_prob_after*100:.1f}%
              </div>
            </div>
            """, unsafe_allow_html=True)

    else:
        st.info("Configure your game state in the sidebar and click **Ask Elizabeth**.")


with col2:
    # ── Landing probability heatmap (always shown)
    st.markdown('<div class="section-header">Board Landing Probabilities</div>', unsafe_allow_html=True)

    @st.cache_data
    def get_ranked():
        return ranked_squares()

    top_squares = get_ranked()

    # Show top 15 as a table
    import pandas as pd
    df = pd.DataFrame(top_squares[:20], columns=["Square", "Prob"])
    df["Prob (%)"] = (df["Prob"] * 100).round(2)
    df = df[["Square", "Prob (%)"]].reset_index(drop=True)
    df.index += 1
    st.dataframe(df, use_container_width=True, height=480)

    st.caption("Markov steady-state landing probabilities. Orange group (St. James, Tennessee, New York) and Jail dominate.")


# ─── Footer ─────────────────────────────────────────────────────────────────

st.divider()
st.caption(
    "Land Royale | Elizabeth is a mathematically grounded expert agent — not a solved game. "
    "Recommendations are estimates based on Markov chain landing probabilities, property valuation, "
    "auction theory, optimal stopping, and win-probability simulation."
)
