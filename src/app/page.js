"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  getAdditionalUserInfo,
  signOut,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

/* ---------- Small inline icons ---------- */
const MailIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </svg>
);

const LockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

const EyeIcon = ({ off }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);

const ArrowIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const CalendarLogo = () => (
  <svg width="38" height="38" viewBox="0 0 40 40" fill="none" stroke="#5b4585" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="5" y="8" width="30" height="27" rx="5" />
    <path d="M5 16h30M13 4v7M27 4v7" />
    <path d="m14 26 4 4 8-8" />
  </svg>
);

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 48 48">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
    <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C1 16.4 0 20.1 0 24s1 7.6 2.6 10.8l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

/* ---------- Page ---------- */
export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }
    try {
      setError("");
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.push("/dashboard");
    } catch (err) {
      const wrong = ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"];
      if (wrong.includes(err.code)) setError("Incorrect email or password.");
      else if (err.code === "auth/invalid-email") setError("Please enter a valid email address.");
      else if (err.code === "auth/too-many-requests") setError("Too many tries. Please wait a bit and try again.");
      else setError(`Something went wrong (${err.code})`);
    }
  };

  const handleGoogle = async () => {
    try {
      setError("");
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      const snap = await getDoc(doc(db, "users", result.user.uid));

      // No sign-up record = this Google account never signed up
      if (!snap.exists()) {
        if (getAdditionalUserInfo(result)?.isNewUser) await result.user.delete().catch(() => {});
        await signOut(auth);
        setError("No account found for this Google account. Please sign up first.");
        return;
      }

      router.push("/dashboard");
    } catch (err) {
      if (err.code !== "auth/popup-closed-by-user") setError("Google sign-in failed. Please try again.");
    }
  };

  return (
    <div className="page">
      <div className="blob blob-peach" />
      <div className="blob blob-lilac-2" />
      <div className="blob blob-lilac" />

      <div className="stage">
      {/* Header */}
      <header className="header">
        <div className="brand">
          <CalendarLogo />
          <div>
            <div className="brand-name">TaskManager</div>
            <div className="brand-tag">Your personal student planner</div>
          </div>
        </div>

        <div className="signup-wrap">
          <span>Don&apos;t have an account?</span>
          <a href="/signup" className="signup-btn">
            Sign Up <ArrowIcon />
          </a>
        </div>
      </header>

      {/* Illustration (bottom-left, from your design) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/illustration.png"
        alt="Student studying on a laptop next to a bunny"
        className="hero-art"
      />

      {/* Main */}
      <main className="main">
        <section className="hero">
          <h1>
            Plan. Organize.
            <br />
            Achieve.
          </h1>
          <p>Your personal task manager for a more productive student life!</p>
        </section>

        <section className="card-wrap">
          <form className="card" onSubmit={handleLogin}>
            <svg className="card-star" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8L12 2.5z"
                fill="#fff04d"
                stroke="#e0c800"
                strokeWidth="1"
                strokeLinejoin="round"
              />
            </svg>
            <h2>Welcome Back!</h2>
            <p className="sub">Log in to continue to your task.</p>

            <label className="field">
              <MailIcon />
              <input
                type="email"
                placeholder="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </label>

            <label className="field">
              <LockIcon />
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="eye-btn"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                <EyeIcon off={showPassword} />
              </button>
            </label>

            {error && <p className="error">{error}</p>}

            <button type="submit" className="login-btn">
              Log In <ArrowIcon />
            </button>

            <div className="divider">or</div>

            <button type="button" className="google-btn" onClick={handleGoogle}>
              <GoogleIcon />
              Continue with Google
            </button>
          </form>
        </section>
      </main>
      </div>
    </div>
  );
}