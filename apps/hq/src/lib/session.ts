// Who is signed in to HQ, behind an interface so components and tests never
// touch the Firebase SDK. The real one is firebaseSession() in firebase.ts.

/** The Kiosk claims Go put in the custom token at Start (ADR 0003). */
export interface KioskClaims {
  sessionId: string;
  meetingId: string;
}

/** The signed-in Firebase user, as far as HQ needs to know. */
export interface SignedInUser {
  uid: string;
  /** Set when signed in with a Kiosk token (role: kiosk); absent for Google and email-link sign-ins. */
  kiosk?: KioskClaims;
}

export interface Session {
  /** Calls cb with the current user (null when signed out) once known, then on every change. Returns an unsubscribe. */
  onChange(cb: (user: SignedInUser | null) => void): () => void;
  /** Starts Google sign-in (a full-page redirect in the real session). */
  signIn(): Promise<void>;
  /**
   * Emails a sign-in link to email (ADR 0007) and remembers the address on
   * this device, so opening the link here needs no retyping.
   */
  sendSignInLink(email: string): Promise<void>;
  /**
   * The sign-in link this page was opened from, or null. email is the
   * address sendSignInLink remembered on this device, or null when the link
   * is opened somewhere else (then HQ asks for it).
   */
  signInLink(): { email: string | null } | null;
  /**
   * Completes the sign-in link with email. Rejects if the link is expired,
   * already used or for another address. Either way the link leaves the URL.
   * Call it after mount (the real one updates the URL through the router).
   */
  completeSignInLink(email: string): Promise<void>;
  /**
   * Signs in with a custom token (the Kiosk token Start returns). It replaces
   * whoever was signed in, so the Admin's Google session is gone from HQ.
   */
  signInWithToken(token: string): Promise<void>;
  signOut(): Promise<void>;
  /** A fresh ID token for the API, or null when signed out. */
  idToken(): Promise<string | null>;
}
