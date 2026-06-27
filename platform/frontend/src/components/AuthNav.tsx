"use client";

import { SignInButton, SignedIn, SignedOut, UserButton } from "@clerk/nextjs";

export default function AuthNav() {
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      <SignedOut>
        <SignInButton mode="modal">
          <button
            type="button"
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-muted)",
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 0,
            }}
          >
            Sign in
          </button>
        </SignInButton>
      </SignedOut>
      <SignedIn>
        <UserButton afterSignOutUrl="/" appearance={{ elements: { avatarBox: { width: 28, height: 28 } } }} />
      </SignedIn>
    </div>
  );
}
