"use client";

import { useState } from "react";
import {
  AFK_POLICY_OPTIONS,
  AFK_TIMER_OPTIONS,
  DEFAULT_RULES,
  HOUSE_RULE_INFO,
  RULE_PRESETS,
  STARTING_CASH_MAX,
  STARTING_CASH_MIN,
  type AfkPolicy,
  type GameRules,
} from "@/lib/rulePresets";

interface Props {
  rules: GameRules;
  onChange: (rules: GameRules) => void;
}

const CASH_CHIPS = [1500, 2000, 2500, 3000, 5000];

export default function HouseRulesEditor({ rules, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [customCash, setCustomCash] = useState(String(rules.startingCash));

  function applyPreset(id: string) {
    const preset = RULE_PRESETS.find(p => p.id === id);
    if (!preset) return;
    onChange({ ...preset.rules });
    setCustomCash(String(preset.rules.startingCash));
  }

  function toggle(key: "freeParkingJackpot" | "auctionOnDecline" | "doubleGoSalary" | "oneHotelPerMonopoly") {
    onChange({ ...rules, [key]: !rules[key] });
  }

  function setCash(raw: string) {
    setCustomCash(raw);
    const n = parseInt(raw.replace(/[^0-9]/g, ""), 10);
    if (!isNaN(n)) {
      onChange({ ...rules, startingCash: Math.min(STARTING_CASH_MAX, Math.max(STARTING_CASH_MIN, n)) });
    }
  }

  const isDefault = JSON.stringify(rules) === JSON.stringify(DEFAULT_RULES);

  return (
    <div className="house-rules">
      <button type="button" className="house-rules-toggle" onClick={() => setOpen(o => !o)}>
        <span>House rules{!isDefault && <span className="house-rules-badge">custom</span>}</span>
        <span>{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <div className="house-rules-body">
          <p className="house-rules-intro">
            Optional variants for private lobbies. Ranked queue always uses official rules with a fixed 2-minute AFK removal.
          </p>

          <div className="house-rules-presets">
            {RULE_PRESETS.map(p => (
              <button
                key={p.id}
                type="button"
                className="house-rules-preset"
                onClick={() => applyPreset(p.id)}
              >
                <span className="house-rules-preset-label">{p.label}</span>
                <span className="house-rules-preset-desc">{p.description}</span>
              </button>
            ))}
          </div>

          {HOUSE_RULE_INFO.map(info => {
            if (info.type === "cash") {
              return (
                <div key={info.key} className="house-rules-row">
                  <div className="house-rules-row-text">
                    <div className="house-rules-row-label">{info.label}</div>
                    <div className="house-rules-row-desc">{info.description}</div>
                  </div>
                  <div className="house-rules-cash">
                    <div className="house-rules-chips">
                      {CASH_CHIPS.map(c => (
                        <button
                          key={c}
                          type="button"
                          className={`house-rules-chip${rules.startingCash === c ? " active" : ""}`}
                          onClick={() => setCash(String(c))}
                        >
                          ${c.toLocaleString()}
                        </button>
                      ))}
                    </div>
                    <input
                      className="house-rules-cash-input"
                      value={customCash}
                      onChange={e => setCash(e.target.value)}
                      inputMode="numeric"
                      aria-label="Custom starting money"
                    />
                  </div>
                </div>
              );
            }

            const on = rules[info.key] as boolean;
            return (
              <div key={info.key} className="house-rules-row">
                <div className="house-rules-row-text">
                  <div className="house-rules-row-label">{info.label}</div>
                  <div className="house-rules-row-desc">{info.description}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  className={`house-rules-switch${on ? " on" : ""}`}
                  onClick={() => toggle(info.key)}
                >
                  <span className="house-rules-switch-knob" />
                </button>
              </div>
            );
          })}

          <div className="house-rules-row">
            <div className="house-rules-row-text">
              <div className="house-rules-row-label">AFK timer</div>
              <div className="house-rules-row-desc">
                How long a player can sit idle on their turn before the AFK policy kicks in. Separate from the turn clock.
              </div>
            </div>
            <div className="house-rules-chips">
              {AFK_TIMER_OPTIONS.map(opt => (
                <button
                  key={opt.ms}
                  type="button"
                  className={`house-rules-chip${rules.afkTimerMs === opt.ms ? " active" : ""}`}
                  onClick={() => onChange({ ...rules, afkTimerMs: opt.ms })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {rules.afkTimerMs > 0 && (
            <div className="house-rules-row house-rules-row-stack">
              <div className="house-rules-row-text">
                <div className="house-rules-row-label">When someone goes AFK</div>
                <div className="house-rules-row-desc">What happens after the idle timer expires on their turn.</div>
              </div>
              <div className="house-rules-afk-policies">
                {AFK_POLICY_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`house-rules-afk-policy${rules.afkPolicy === opt.id ? " active" : ""}`}
                    onClick={() => onChange({ ...rules, afkPolicy: opt.id as AfkPolicy })}
                  >
                    <span className="house-rules-afk-policy-label">{opt.label}</span>
                    <span className="house-rules-afk-policy-desc">{opt.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
